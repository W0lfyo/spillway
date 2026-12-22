# Security model

Spillway is a hackathon project on Stellar **testnet**. It has not been audited. This document lists what the vault protects, the assumptions it makes, how it is tested, and its known limits.

## What the vault holds

- **Stablecoin** deposited by liquidity providers (LPs), owed to them through `spLP` shares and the withdrawal queue.
- **Fund shares** bought from exiting holders, held by the vault or waiting at the issuer's redemption desk.

`total_assets = cash + fund shares (held + at the desk, unsettled) × latest NAV − queued withdrawal debt − exit fees not released yet` ([decision 0004](decisions/0004-vault-accounting.md), [decision 0010](decisions/0010-fee-release-redemption-size-weekends.md)).

This page describes the current build, which the tests, the demo and the long-lived dEON vault run. The long-lived dOVN and dGOV vaults run earlier builds: see [the first known limit](#known-limits).

## Actors and trust

| Actor | Can do | Trusted for |
|---|---|---|
| Fund holder | Sell fund shares through `instant_exit` | Nothing: signs its own exit, checked against the fund's KYC and every guard |
| LP | `deposit`, `mint`, `withdraw`, `redeem`, `request_withdraw` | Nothing |
| Keeper (anyone) | `submit_redemptions`, `settle`, `claim` | Nothing: each call can only move value along a fixed path (vault → desk → vault, vault → the receiver fixed at request) |
| `guardian` role | `pause` | Availability only: a pause stops deposits and exits, never LP withdrawals, claims or keeper calls |
| `admin` | Set risk parameters within hard bounds, set the reference NAV feed, grant roles, unpause | Choosing sane parameters and a real second source; cannot move funds |
| Fund issuer (token, KYC registry, NAV oracle, desk) | Publish the NAV, run the allowlist, redeem shares | **The NAV and the redemption.** The vault prices exits and LP shares on the issuer's NAV and relies on the desk to pay |
| Reference NAV feed (another party) | Publish a second NAV of the fund | **Liveness only.** It never sets the price: while it is set, the issuer's NAV must agree with it, so a wrong or silent reference feed stops exits but cannot misprice them |

The vault cannot be upgraded and has no function that lets the admin take funds.

## Threats and mitigations

| Threat | Mitigation |
|---|---|
| A holder exits at a wrong or stale NAV | NAV must be at most `max_nav_age` old, Saturdays and Sundays not counted (26 h by default; 7 days on the long-lived testnet deployment, see [decision 0008](decisions/0008-live-nav-age.md); bounds 1 h to 7 days) and within `max_nav_jump_bps` (0.5%, bound 5%) of the previous NAV; with a reference feed set, also within `max_nav_divergence_bps` (0.10%, bound 5%) of a second NAV that is itself fresh ([decision 0007](decisions/0007-custodial-payouts-and-second-nav-source.md)); holder's `min_out` slippage check |
| A compromised NAV publisher walks the price away, one small step at a time | The jump guard bounds each step; the reference feed bounds the total: the issuer's NAV can never be more than 0.10% away from the second source, which is less than the 0.20% exit fee |
| A custodian uses sub-account IDs to get around caps or KYC | A muxed holder address only tags the payout: authorization, KYC and the per-holder cap are those of the underlying account, and the payout goes to that same account |
| A large holder drains the vault, or many exits on bad news (a run) | Caps per transaction, per holder per day and per vault per day; exits only use free cash (not cash owed to queued LPs); the fee (0.20%, bound 2%) |
| An ineligible account sells shares | Eligibility through the fund's own rule: its identity verifier for a SEP-57 token (`fund.identity_verifier().verify_identity`, the check the token runs on transfers), the issuer's trustline authorization for a classic asset (`authorized` on its asset contract), the holder role in the issuer's permission manager for a fund behind an adapter. A missing, unapproved or frozen trustline is refused ([decision 0009](decisions/0009-classic-regulated-assets.md)) |
| The vault opens a trustline the holder did not ask for | `trust` runs only inside an `instant_exit` the holder signed, only for the vault's own stablecoin, and the holder's signature covers that call when it creates the trustline |
| An LP deposits just before a large exit to take its fee, then leaves | Each exit fee is released to the LPs evenly over the desk's settlement delay, so an exit does not move the share price ([decision 0010](decisions/0010-fee-release-redemption-size-weekends.md)) |
| Dust exits use up the open redemption slots and hold back real redemptions | While one is open, a redemption must be worth at least 1/16 of the vault or take all that is left of the daily gate (`RedemptionTooSmall`) |
| Someone closes the vault's redemption at a fund behind the adapter with a token payment | The adapter closes a request only when it holds the value of the shares at the latest NAV, minus at most 0.50% (bound 10%). Requests close oldest first, and everything it receives goes to the vault. Property test: every unit paid reaches the vault, whatever the order of payments, cancellations and settlements |
| A fund holder uses up the adapter's next idempotency key to block a redemption | The key depends on the number of shares, so the next exit changes it ([decision 0011](decisions/0011-spiko-adapter.md)) |
| An LP enters or leaves at a stale price | LP deposits and withdrawals need a NAV that passes the guards whenever the vault holds fund shares; the `max_*` views return 0 otherwise |
| First-depositor inflation attack | OpenZeppelin vault's virtual shares and assets (offset 3) |
| Rounding drains value | Every conversion of the vault rounds in the vault's favour; checked by property tests and fuzzing (below). The issuer desk's own rounding is the one exception (known limits) |
| LPs locked in while the cash is at the desk | ERC-7540-style queue: `request_withdraw` fixes the amount owed; `claim` pays first-in, first-out; anyone can call it; a pause never blocks it |
| A desk settlement counted twice | The desk is the source of truth: the vault reads `desk.request(id).settled` when valuing open redemptions |
| Unbounded loops | At most 16 open desk redemptions; per-holder caps live in temporary storage and expire by themselves |
| Arithmetic overflow | Checked arithmetic and `overflow-checks = true` in release; typed `MathOverflow` error |

## Known limits

- **The long-lived dOVN and dGOV vaults have three known weaknesses, fixed in the current build only** ([decision 0010](decisions/0010-fee-release-redemption-size-weekends.md)). They keep the builds they were deployed with, so that their addresses and history stay. On them, an LP can deposit just before a large exit, take most of its fee and leave; sixteen dust exits, each sent to the desk, can hold back redemptions until the next settlement (one minute there); and weekends count in the age of a NAV, which their 7-day limit covers. They hold test tokens only.
- **A NAV can be older than it looks.** Weekends do not count in its age, so with the 26-hour limit Friday evening's NAV is valid until Monday evening. News of the weekend is not in it. Caps bound the loss and the guardian can pause. Bank holidays are not known on chain: the admin raises `max_nav_age` before one.
- **A small redemption can wait.** A few shares left in the vault while a redemption is open go to the desk only once it has settled, or with the next large exit. They earn the fund's yield meanwhile.
- **The two NAV feeds are trusted together.** With a reference feed set, one compromised feed can move the price at most 0.10% or stop exits; both feeds compromised together can still misprice (within the jump guard per publication). Without a reference feed, the issuer's feed alone is trusted, as before. **On testnet both feeds of dOVN and dGOV are simulated, and those of dEON are copies of two independent public feeds of eurSAFO, signed by one keeper key on the long-lived deployment. In the demo and the checks each has its own admin and publisher key; on the long-lived deployment the same keeper key publishes both**, so there the guard is real but the independence of the two sources is not.
- **Fund risk stays with the LPs.** The vault buys at the last NAV and is paid at the NAV of the redemption day (forward pricing). If the fund loses value, or the issuer does not pay, LPs bear the loss. The fee and caps price and bound this; they do not remove it.
- **The issuer can freeze or claw back the vault's shares.** A classic asset with `AUTH_REVOCABLE` and `AUTH_CLAWBACK_ENABLED` lets its issuer freeze any holder or take its shares back, the vault included; SEP-57 tokens have equivalent powers. When the vault is frozen, new exits and redemptions fail with `VaultNotAuthorized` (#25), LP cash stays withdrawable, and the fund shares wait for the issuer. After a clawback, LPs bear the loss.
- **Trustlines of other receivers.** Only `instant_exit` opens a trustline. With a classic stablecoin, an LP who withdraws or claims to an account needs a trustline there first; without one the payment fails and the LP can add the trustline and call again, or, for an immediate withdrawal, name another receiver. An exit that opens a trustline also needs the holder to have the XLM reserve of one more ledger entry (0.5 XLM); otherwise it fails and nothing moves.
- **The issuer desk's rounding.** The vault values all its fund shares in one sum at the latest NAV, rounded down once; the desk pays each redemption rounded down separately. Settling a redemption at the NAV the vault already uses can therefore lower `total_assets` by one raw unit (10⁻⁷ tUSD) per redemption, a loss shared by all LPs. Found by the property tests in CI; covered by `settling_loses_at_most_the_desk_rounding`.
- **Liveness depends on the NAV feeds.** If either feed publishes nothing for `max_nav_age`, or the two disagree by more than `max_nav_divergence_bps`, instant exits stop, and LP deposits and withdrawals pause while the vault holds fund shares. Queued withdrawals that are already claimable still pay. On testnet both NAVs are published by our keeper, scheduled on GitHub Actions, which often starts runs late or skips them; the long-lived deployment therefore accepts NAVs up to 7 days old, so its exits stop 7 days after the keeper last ran ([decision 0008](decisions/0008-live-nav-age.md)). A NAV that old is about 0.08% below the accrued value of the simulated fund (4% a year), less than the 0.20% fee, and the gap favours the vault.
- **A redemption behind the adapter rests on the issuer's payment, which nothing on chain announces.** Spiko's operator burns the shares, then pays with a separate transfer. Between the two, the vault still counts the shares at the latest NAV, slightly more than it will receive (about 0.01% for one day of yield), and an LP who leaves then is paid that much too much by the others. If the issuer pays short by more than the tolerance, the request waits until the admin raises it; if it never pays, LPs bear the loss. A payment that arrives after its request was closed by another payment waits in the adapter for the next redemption.
- **The adapter's admin** can change the tolerance, the delay and the permission manager's address, not the vault, the fund or the stablecoin. A wrong permission manager only closes exits, because the token checks every transfer itself.
- **Spiko's contracts are upgradeable by Spiko.** The adapter was written for the bytecode of December 2026 (hashes in [`spiko-stack.ts`](../scripts/lib/spiko-stack.ts)); a new version may need a new adapter. A vault keeps its desk for life, so that also means a new vault.
- **The desk's daily gate** (10% of the fund supply per day on testnet; Spiko's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) sets 25% of net assets for the SAFO funds and 10% for the T-bill funds) limits how fast the vault turns fund shares back into cash. Queued LPs wait for it.
- **Keeper key.** The testnet keeper key holds only the `publisher` role of the two simulated NAV feeds. Leaking it lets someone publish wrong NAVs on both for the simulated fund, within the jump guard; the deployer can revoke the roles.
- **Single admin key** on testnet (a Stellar CLI identity). A production deployment would use a multisig or a timelocked governance contract.
- **Dependencies.** OpenZeppelin Stellar Contracts are pinned to an unreleased commit (`a3725b8`, the first on `soroban-sdk` 30); OpenZeppelin's audits cover released versions ([decision 0001](decisions/0001-openzeppelin-version.md)).
- **Web dependencies.** `npm audit` reports 29 advisories (8 high), all in packages pulled in by the wallet connection library, `@creit.tech/stellar-wallets-kit` 2.8.0, its latest version; the only fix npm offers is an older, incompatible major version. We searched the built app for the packages concerned (WalletConnect, elliptic, secp256k1 and others) and found none: the app loads only the wallet modules it uses. The scripts and the demo do not use that library.
- **Simulated environment.** The funds, KYC registry, oracle, desk and stablecoins are our own contracts and test assets; the KYC registry's `self_verify`, the desk's `self_authorize` and the `join` and `pay` of dEON's simulated operator, which any visitor may call, are testnet-only shortcuts. The simulated desk counts the supply of the classic fund itself (an asset contract reports none): dGOV sent back to its issuer account is burned without the desk knowing, which would only make the daily gate slightly larger. A real deployment would integrate the issuer's contracts and legal agreements (the vault must be an approved holder of the fund).
- **Web app.** The demo account is a throwaway testnet key kept in the browser's `localStorage`; it is labelled as such and must never hold real value.

## How it is tested

- **Unit tests** in every contract crate, and **cross-contract integration tests** (`contracts/integration-tests`) on a shared fixture that deploys the whole environment the way `scripts/deploy.ts` does.
- **Property tests** (`proptest`, `tests/vault_props.rs`): random sequences of deposits, exits (some paid to random sub-accounts), keeper calls, days passing, redemptions, queued withdrawals and claims, with amounts from one raw unit to large positions. After every operation: the LP share price never falls, except by the issuer desk's own rounding (found by proptest: the vault values its fund shares in one sum, rounded down once, while the desk pays each redemption rounded down separately, so settling at the same NAV can lower the vault's total by one raw unit, 10⁻⁷ tUSD, per redemption); LP claims never exceed the vault's assets, exits and redemptions pay exactly their quote or preview, queued withdrawals pay the amount fixed at request. At the end everything settles and every LP is paid; only share dust worth less than one stablecoin unit may remain (found by the fuzzer: the vault refuses to redeem it for zero). And a deposit-then-redeem round trip, with someone else's exit in between, never returns more than it put in.
- **Fuzzing** (`cargo-fuzz`, `contracts/fuzz`): libFuzzer drives the same operation model with arbitrary inputs; CI runs it for two minutes on every push.
- **CI** ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)): rustfmt, clippy with warnings as errors, all tests, release Wasm build with the Stellar CLI, fuzzing, TypeScript typecheck, ESLint, script and web tests, web build.
- **Classic assets**: `vault_classic` and `classic_fund` run the vault against real accounts and trustlines in the test ledger, including who must sign what when the exit opens a trustline.
- **Scripts and web app**: the keeper's decisions, the addresses of the live vaults (`npm run deploy` must find them again, never replace them), the app's amounts, checks and error messages, and each screen rendered for typical accounts.
- **In a real browser** (`apps/web/e2e`, Playwright): a new visitor becomes a holder, sells to the live dEON vault and finishes the redemption, on testnet; the fund switch; every screen at phone width. It depends on a public network, so it runs by hand and when the test changes ([`browser.yml`](../.github/workflows/browser.yml)), not on every push.
- **Spiko's funds**: `vault_spiko` runs the vault and the adapter against small stand-ins with the same interface (approval, revocation, decimals, short and merged payments, cancellation, a used-up key); `npm run demo` runs them against the real bytecode on testnet.
- **On testnet**: `npm run demo`, `npm run check:sep57` and `npm run check:classic` run the whole scenario on fresh accounts and print every transaction ([`DEPLOYMENTS.md`](DEPLOYMENTS.md)). Each sends one exit the vault must refuse, so the refusal itself is on chain.

## Reporting

This is a hackathon prototype holding only testnet tokens. Please open a GitHub issue for any problem you find.
