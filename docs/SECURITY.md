# Security model

Spillway is a hackathon project on Stellar **testnet**. It has not been audited. This document lists what the vault protects, the assumptions it makes, how it is tested, and its known limits.

## What the vault holds

- **Stablecoin** deposited by liquidity providers (LPs), owed to them through `spLP` shares and the withdrawal queue.
- **Fund shares** bought from exiting holders, held by the vault or waiting at the issuer's redemption desk.

`total_assets = cash + fund shares (held + at the desk, unsettled) × latest NAV − queued withdrawal debt` ([decision 0004](decisions/0004-vault-accounting.md)).

## Actors and trust

| Actor | Can do | Trusted for |
|---|---|---|
| Fund holder | Sell fund shares through `instant_exit` | Nothing: signs its own exit, checked against the fund's KYC and every guard |
| LP | `deposit`, `mint`, `withdraw`, `redeem`, `request_withdraw` | Nothing |
| Keeper (anyone) | `submit_redemptions`, `settle`, `claim` | Nothing: each call can only move value along a fixed path (vault → desk → vault, vault → the receiver fixed at request) |
| `guardian` role | `pause` | Availability only: a pause stops deposits and exits, never LP withdrawals, claims or keeper calls |
| `admin` | Set risk parameters within hard bounds, grant roles, unpause | Choosing sane parameters; cannot move funds |
| Fund issuer (token, KYC registry, NAV oracle, desk) | Publish the NAV, run the allowlist, redeem shares | **The NAV and the redemption.** The vault prices exits and LP shares on the issuer's NAV and relies on the desk to pay |

The vault cannot be upgraded and has no function that lets the admin take funds.

## Threats and mitigations

| Threat | Mitigation |
|---|---|
| A holder exits at a wrong or stale NAV | NAV must be at most `max_nav_age` old (26 h on testnet, bounds 1 h to 7 days) and within `max_nav_jump_bps` (0.5%, bound 5%) of the previous NAV; holder's `min_out` slippage check |
| A large holder drains the vault, or many exits on bad news (a run) | Caps per transaction, per holder per day and per vault per day; exits only use free cash (not cash owed to queued LPs); the fee (0.20%, bound 2%) |
| An ineligible account sells shares | Eligibility through the fund's own identity verifier (`fund.identity_verifier().verify_identity`), the same check the fund token runs on transfers |
| An LP enters or leaves at a stale price | LP deposits and withdrawals need a NAV that passes the guards whenever the vault holds fund shares; the `max_*` views return 0 otherwise |
| First-depositor inflation attack | OpenZeppelin vault's virtual shares and assets (offset 3) |
| Rounding drains value | Every conversion rounds in the vault's favour; checked by property tests and fuzzing (below) |
| LPs locked in while the cash is at the desk | ERC-7540-style queue: `request_withdraw` fixes the amount owed; `claim` pays first-in, first-out; anyone can call it; a pause never blocks it |
| A desk settlement counted twice | The desk is the source of truth: the vault reads `desk.request(id).settled` when valuing open redemptions |
| Unbounded loops | At most 16 open desk redemptions; per-holder caps live in temporary storage and expire by themselves |
| Arithmetic overflow | Checked arithmetic and `overflow-checks = true` in release; typed `MathOverflow` error |

## Known limits

- **The NAV publisher is trusted.** The jump guard bounds one publication, not a series: a compromised publisher can move the NAV 0.5% per publication. A production version would add a second source and a divergence check (planned as step 8b), and a daily move limit.
- **Fund risk stays with the LPs.** The vault buys at the last NAV and is paid at the NAV of the redemption day (forward pricing). If the fund loses value, or the issuer does not pay, LPs bear the loss. The fee and caps price and bound this; they do not remove it.
- **Liveness depends on the NAV feed.** If no NAV is published for `max_nav_age`, instant exits stop, and LP deposits and withdrawals pause while the vault holds fund shares. Queued withdrawals that are already claimable still pay. On testnet the NAV is published by our keeper every 30 minutes (GitHub Actions); exits stop 26 hours after it last ran.
- **The desk's daily gate** (10% of the fund supply per day on testnet, as in Spiko's prospectus) limits how fast the vault turns fund shares back into cash. Queued LPs wait for it.
- **Keeper key.** The testnet keeper key holds only the simulated oracle's `publisher` role. Leaking it lets someone publish wrong NAVs for the simulated fund, within the jump guard; the deployer can revoke the role.
- **Single admin key** on testnet (a Stellar CLI identity). A production deployment would use a multisig or a timelocked governance contract.
- **Dependencies.** OpenZeppelin Stellar Contracts are pinned to an unreleased commit (`a3725b8`, the first on `soroban-sdk` 30); OpenZeppelin's audits cover released versions ([decision 0001](decisions/0001-openzeppelin-version.md)).
- **Simulated environment.** The fund, KYC registry, oracle, desk and stablecoin are our own contracts; the KYC registry's `self_verify` is a testnet-only shortcut. A real deployment would integrate the issuer's contracts and legal agreements (the vault must be an approved holder of the fund).
- **Web app.** The demo account is a throwaway testnet key kept in the browser's `localStorage`; it is labelled as such and must never hold real value.

## How it is tested

- **Unit tests** in every contract crate, and **cross-contract integration tests** (`contracts/integration-tests`) on a shared fixture that deploys the whole environment the way `scripts/deploy.ts` does.
- **Property tests** (`proptest`, `tests/vault_props.rs`): random sequences of deposits, exits, keeper calls, days passing, redemptions, queued withdrawals and claims, with amounts from one raw unit to large positions. After every operation: the LP share price never falls, LP claims never exceed the vault's assets, exits and redemptions pay exactly their quote or preview, queued withdrawals pay the amount fixed at request. At the end everything settles and every LP is paid; only share dust worth less than one stablecoin unit may remain (found by the fuzzer: the vault refuses to redeem it for zero). And a deposit-then-redeem round trip never returns more than it put in.
- **Fuzzing** (`cargo-fuzz`, `contracts/fuzz`): libFuzzer drives the same operation model with arbitrary inputs; CI runs it for two minutes on every push.
- **CI** ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)): rustfmt, clippy with warnings as errors, all tests, release Wasm build with the Stellar CLI, fuzzing, TypeScript typecheck, ESLint, web tests and build.
- **On testnet**: the one-command demo runs the whole scenario on fresh accounts and prints every transaction ([`DEPLOYMENTS.md`](DEPLOYMENTS.md)).

## Reporting

This is a hackathon prototype holding only testnet tokens. Please open a GitHub issue for any problem you find.
