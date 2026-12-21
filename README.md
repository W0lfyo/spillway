# Spillway

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml)

**Instant exits for gated tokenized funds on Stellar.**

Spillway is a liquidity vault for tokenized money-market funds whose shares only allowlisted wallets may hold. An eligible holder sells fund shares to the vault and gets stablecoins in one transaction, at the fund's NAV minus a small fee. The vault is itself an approved holder: it redeems the shares with the issuer on the fund's normal T+1 schedule, and its liquidity providers earn the fee plus the fund's yield in the meantime.

> **Status: hackathon MVP on Stellar testnet** (Stellar Hacks: Full Orbit, December 2026). No tokenized money-market fund exists on testnet, so the fund, its KYC registry, its NAV feeds and its redemption desk are **simulated by our own contracts**. The vault is the product. See [What's real vs simulated](#whats-real-vs-simulated).

**Try it in the browser: https://w0lfyo.github.io/spillway/** (Stellar testnet; start with a demo account, no wallet needed, or connect a testnet wallet).

| Instant exit | Vault dashboard |
|---|---|
| [![Instant exit screen: amount to sell, estimated payout, eligibility and guard checks](docs/screenshots/exit.jpg)](https://w0lfyo.github.io/spillway/#/exit) | [![Vault dashboard: total assets, free liquidity, guard status, redemptions at the issuer](docs/screenshots/vault.jpg)](https://w0lfyo.github.io/spillway/#/vault) |

Home page: [`docs/screenshots/home.png`](docs/screenshots/home.png). Screenshots taken on 2026-12-21 from the web app, reading the long-lived testnet deployment.

## Who it is for

- **Fund holders** who need stablecoins now, not after the issuer's T+1 redemption on the next business day.
- **Liquidity providers** who want a stablecoin yield backed by short-term fund shares: exit fees, plus the fund's own yield while the shares wait for redemption.
- **Issuers** who want their holders to have a fast exit without opening the allowlist to a public market: the vault is one more approved holder, and the shares still leave through the issuer's own redemption.

## The problem

[RedStone's October 2026 research](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) finds that **83% of RWA value on Stellar (about $2.94B of $3.56B) has no on-chain market**: a $100K sell into USDC finds no buyer. Most of it sits in tokenized money-market funds such as the Spiko SAFO family and Franklin BENJI. Only allowlisted wallets may hold their shares, and the only way out is the issuer's redemption: daily at NAV, settled T+1, and for SAFO with a gate of 10% of net assets per day. RedStone lists exits and liquidity for gated collateral among the missing pieces.

## What's new

- **An exit market for gated funds on Stellar.** On other chains, [Ondo Nexus](https://ondo.finance/nexus) redeems tokenized funds into stablecoins from a liquidity buffer, and [Symbiotic Liquid Lane](https://symbiotic.fi/liquid-lane) quotes them by request-for-quote while curators redeem with the issuer. We found no equivalent on Stellar.
- **Open and on-chain end to end.** Spillway prices exits at the fund's own NAV feed behind on-chain guards, not a dealer's quote. Anyone can provide the liquidity (an ERC-4626 vault) and earns the exit fee plus the fund's yield; anyone can act as keeper and move the shares through the issuer's redemption.
- **Compliance stays with the issuer.** The vault asks the fund's own identity verifier whether the seller is eligible (SEP-57, the OpenZeppelin RWA token interface), and it is itself an allowlisted holder: the shares never leave the allowlist, and the issuer changes nothing in its token.
- **Built on what Stellar shipped in 2026.** Protocol 30 (November 2026) extends muxed addresses to contracts ([CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)). The vault takes the holder as a `MuxedAddress`, so a custodian, whether an account (`M…`) or a contract (`W…`), receives an exit on a client sub-account; both cases are tested. The contracts use `soroban-sdk` 30 and OpenZeppelin Stellar Contracts (RWA token, fungible vault, access control, pausable).

## How it works

```
                 fund shares (dOVN)                     fund shares
  holder ───────────────────────────►  Spillway  ──────────────────────►  issuer's
         ◄───────────────────────────    vault   ◄──────────────────────  redemption desk
           stablecoin now: NAV − 0.20%     ▲  │      stablecoin at T+1, at the next NAV
                                           │  │
                              stablecoin   │  │  spLP vault shares
                                          LPs (value: cash + fund shares × NAV − queued withdrawals)
```

1. **Instant exit** (`quote_exit`, `instant_exit`). The vault checks, in order: the holder's signature; the holder's eligibility through **the fund's own identity verifier**, so it works with any SEP-57 (OpenZeppelin RWA) token; the NAV guards (published at most `max_nav_age` ago, 26 h by default and 7 days on the long-lived testnet deployment, see [below](#whats-real-vs-simulated); at most 0.5% from the previous NAV, and at most 0.10% from a fresh second NAV feed, meant to come from another party; simulated on testnet); the holder's minimum payout; free liquidity; caps per exit, per holder per day and per vault per day. It pays the NAV value minus a 0.20% fee.
   **Custodians** holding shares for many clients in one omnibus account pass a muxed address (`M…` for an account, `W…` for a contract, [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)) as the holder: the payout goes to the custodian's own account, and the stablecoin transfer event and the vault's `InstantExit` event carry the client's sub-account ID. KYC, caps and the signature stay those of the custodian's account.
2. **Redemption** (`submit_redemptions`, `settle`). Anyone can act as keeper: send the vault's fund shares to the issuer's desk within its daily gate, then collect the stablecoin once the redemption has settled.
3. **Liquidity providers** (OpenZeppelin `FungibleVault`, ERC-4626). `deposit` and `redeem` price the `spLP` shares on cash + fund shares × NAV − queued withdrawals. When the cash is at the desk, `request_withdraw` fixes the amount owed and `claim` pays it, first in, first out (an ERC-7540-style queue).
4. **Safety.** A `guardian` can pause deposits and exits, never LP withdrawals or claims. Admin parameters have hard bounds. Every state change emits an event, and errors are typed. The vault's own rounding always favours the vault; the issuer desk's rounding can cost LPs at most 10⁻⁷ tUSD per redemption ([known limits](docs/SECURITY.md#known-limits)).

Architecture and diagrams: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Security model: [`docs/SECURITY.md`](docs/SECURITY.md). Design decisions: [0001 OpenZeppelin version](docs/decisions/0001-openzeppelin-version.md), [0002 demo stablecoin](docs/decisions/0002-demo-stablecoin.md), [0003 simulated fund](docs/decisions/0003-simulated-fund-environment.md), [0004 vault accounting](docs/decisions/0004-vault-accounting.md), [0005 testnet deployment and demo](docs/decisions/0005-testnet-deploy-and-demo.md), [0006 web app and keeper](docs/decisions/0006-web-app-and-keeper.md), [0007 custodial payouts and a second NAV source](docs/decisions/0007-custodial-payouts-and-second-nav-source.md), [0008 NAV age limit of the live deployment](docs/decisions/0008-live-nav-age.md).

## How to run (one command)

Requirements: **Node.js 22.12 or later** and an internet connection. No Rust toolchain, no wallet, no secret.

```sh
git clone https://github.com/W0lfyo/spillway.git
cd spillway
npm install
npm run demo
```

In about 4 minutes and 28 testnet transactions, the demo:

1. creates four throwaway accounts with Friendbot: a simulated fund issuer, a liquidity provider, a fund holder and a keeper;
2. deploys its own simulated fund, its two NAV feeds and a Spillway vault (from the Wasm already on testnet, or from [`deployments/wasm`](deployments/wasm) if testnet no longer has it);
3. has the holder pass the simulated KYC and buy 100,000 fund shares, then shows that the fund's token refuses a transfer to a buyer without KYC;
4. has the LP deposit 20,000 tUSD;
5. makes the second NAV feed publish a price 0.5% off, shows that the vault then refuses to price any exit, and restores it;
6. has the holder sell 5,000 shares to the vault and receive 4,990 tUSD at once, then sell 1,000 more on behalf of a client, paid to a muxed address with the client's sub-account ID;
7. sends the shares to the issuer's desk, waits for the settlement delay (T+1, compressed to 60 seconds on testnet), publishes the next NAV and settles;
8. has the LP withdraw everything, with a profit equal to the exit fees plus the fund's yield.

Every transaction is printed with a [stellar.expert](https://stellar.expert/explorer/testnet) link. Add `-- --markdown` for a Markdown table of the transactions. If Friendbot or the public RPC is briefly unavailable, run it again; to use another RPC, copy `.env.example` to `.env`.

## On-chain evidence (testnet)

Full lists of contract IDs and transaction hashes: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

**Long-lived deployment** (`npm run deploy`, recorded in [`deployments/testnet.json`](deployments/testnet.json); the web app and the keeper use it):

| Contract | ID |
|---|---|
| `spillway-vault` | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) |
| `mock-fund` (dOVN, simulated) | [`CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ`](https://stellar.expert/explorer/testnet/contract/CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ) |
| `mock-kyc` (simulated) | [`CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB`](https://stellar.expert/explorer/testnet/contract/CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB) |
| `mock-compliance` (simulated) | [`CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2`](https://stellar.expert/explorer/testnet/contract/CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2) |
| `nav-oracle`, the fund's NAV feed (simulated) | [`CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G`](https://stellar.expert/explorer/testnet/contract/CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G) |
| `nav-oracle`, the reference NAV feed (simulated) | [`CAGL3BMDCXKZZR44PFN2CNRSKY55FBURVFEN2YNCTY63EMEKOEVXME63`](https://stellar.expert/explorer/testnet/contract/CAGL3BMDCXKZZR44PFN2CNRSKY55FBURVFEN2YNCTY63EMEKOEVXME63) |
| `redemption-desk` (simulated) | [`CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE`](https://stellar.expert/explorer/testnet/contract/CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE) |
| `test-usd` (tUSD, simulated) | [`CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX`](https://stellar.expert/explorer/testnet/contract/CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX) |

**A demo run** (2026-12-21), key transactions:

| Step | Transaction |
|---|---|
| LP deposits 20,000 tUSD | [`d41975f4…`](https://stellar.expert/explorer/testnet/tx/d41975f4673c01322bb4c5c81c24f86a5eb8abf0dbeb85c321c422ad6b449491) |
| Second NAV feed publishes a NAV 0.5% off: exits are then refused with `NavDivergence` (#23) | [`5b2a97d7…`](https://stellar.expert/explorer/testnet/tx/5b2a97d7943847a2ee0266f68acb5d2faaac73d8d5777864f419e57ef7917b81) |
| Holder sells 5,000 dOVN, receives 4,990 tUSD (`instant_exit`) | [`d008fdb6…`](https://stellar.expert/explorer/testnet/tx/d008fdb63f0ea3d0c8cb8849d3179908b020b1b9ad18fb02d1f32dec2e6746e3) |
| Holder sells 1,000 dOVN for client #1042: 998 tUSD to its muxed address, events carry `muxed_id: 1042` | [`b53d7402…`](https://stellar.expert/explorer/testnet/tx/b53d74024e878ecaec32cec6f9e31625de5d0631b6999ce242dff00dbbd7b757) |
| Keeper sends the shares to the desk (`submit_redemptions`) | [`964436cd…`](https://stellar.expert/explorer/testnet/tx/964436cd7b78373d9e960456aed50137c2a12eb3e2bda91e932afba581be153b) |
| Keeper collects 6,000.0006 tUSD (`settle`) | [`e4817a95…`](https://stellar.expert/explorer/testnet/tx/e4817a95312714af6a30d5a199f06ab63582e8283c15204e4353ccb5ffeef2e7) |
| LP withdraws 20,012.0005999 tUSD (`redeem`) | [`ff12954c…`](https://stellar.expert/explorer/testnet/tx/ff12954cd853533fa96142efe61a88ec83e4693bd413c2b23f5ee6746365ae82) |

A run from a fresh `git clone` in an empty folder (2026-12-21, 28 transactions in 215 s) and earlier runs are listed in [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

## What's real vs simulated

| Part | Status | Notes |
|---|---|---|
| Spillway vault ([`contracts/spillway-vault`](contracts/spillway-vault)) | **Real**: the product | Deployed on testnet. Works with any SEP-57 fund token, its identity verifier, a NAV feed with a SEP-40 `lastprice` and a desk with the same interface. |
| Fund share token, dOVN ([`mock-fund`](contracts/mock-fund)) | Simulated | A real OpenZeppelin RWA token (SEP-57), but no real fund behind it. Stands in for funds such as Spiko SAFO. |
| KYC registry ([`mock-kyc`](contracts/mock-kyc)) | Simulated | An allowlist the issuer sets. Its `self_verify` (any account adds itself) is a testnet-only shortcut, on in the long-lived deployment and off in the demo. |
| Compliance ([`mock-compliance`](contracts/mock-compliance)) | Simulated | OpenZeppelin compliance contract with no module. |
| Fund NAV feed ([`nav-oracle`](contracts/nav-oracle)) | Simulated | NAV published by the simulated issuer, read through a SEP-40-style interface. The demo grows it at 4% a year. |
| Reference NAV feed (a second [`nav-oracle`](contracts/nav-oracle)) | Simulated | The second source the vault checks the fund's NAV against. The divergence guard is real; the independence is not: on testnet the same keeper key publishes both feeds, where a real deployment would use another party (an administrator or a price oracle). |
| Redemption desk ([`redemption-desk`](contracts/redemption-desk)) | Simulated | Settlement after a delay at the next NAV, with a gate of 10% of the fund supply per day, as in Spiko's prospectus. No business days or cut-off times. |
| Stablecoin, tUSD ([`test-usd`](contracts/test-usd)) | Simulated | A faucet token. The vault takes any SEP-41 token, such as USDC's Stellar Asset Contract. |
| T+1 settlement | Compressed | 60 seconds on testnet so the demo can show it; the Rust tests use one day. |
| Web app ([`apps/web`](apps/web)) | **Real**, on testnet | Instant exit (optionally to a client sub-account), LP deposit and withdrawal, vault dashboard with recent activity read from contract events, permissionless keeper calls. Sign with a demo account (throwaway testnet key in the browser) or a wallet through Stellar Wallets Kit. Live at https://w0lfyo.github.io/spillway/ (GitHub Pages); locally `npm run dev -w @spillway/web`. |
| Tests and CI | **Real** | Unit, integration and property tests, fuzzing, lint and builds on every push: see [Build and test](#build-and-test). Threat model and known limits: [`docs/SECURITY.md`](docs/SECURITY.md). |
| Audit | None | OpenZeppelin Stellar Contracts are pinned to an unreleased commit (`a3725b8`, the first on `soroban-sdk` 30); OpenZeppelin's audits cover released versions. |

The long-lived deployment's two NAVs are published by a keeper key that holds the `publisher` role of both feeds and nothing else (`npm run keeper`, scheduled every 30 minutes by [`.github/workflows/keeper.yml`](.github/workflows/keeper.yml)). GitHub may delay or skip scheduled runs, so this deployment accepts NAVs up to 7 days old (`max_nav_age`, the contract's upper bound) instead of the 26-hour default that the tests and the demo use ([decision 0008](docs/decisions/0008-live-nav-age.md)): its exits stop only if the keeper has not run for 7 days. `npm run demo` is not affected (it deploys its own stack and publishes its own NAVs).

## From testnet to mainnet

What a real deployment would still need, beyond this hackathon:

- **An issuer partner** that puts the vault on its fund's allowlist and gives it access to the redemption desk (or an equivalent interface in front of its transfer agent).
- **Real NAV sources**: the issuer's NAV feed and a second, independent one (the fund administrator or a price oracle), instead of one keeper publishing both.
- **USDC** (its Stellar Asset Contract) as the vault's asset instead of tUSD; the vault already takes any SEP-41 token.
- **Classic regulated assets** such as Franklin BENJI, an `AUTH_REQUIRED` classic asset reached through its Stellar Asset Contract; Spillway's vault supports SEP-57 Soroban tokens today.
- **Governance and review**: a multisig or timelocked admin, parameters set from the fund's real NAV calendar and redemption gate, and an audit (see [`docs/SECURITY.md`](docs/SECURITY.md)).

## Build and test

Requirements for the contracts: Rust (stable) with the `wasm32v1-none` target, and Stellar CLI 30.0.1. The TypeScript side needs Node.js 22.12 or later.

```sh
cd contracts
cargo fmt --all --check
cargo clippy --all-targets -- -D warnings
cargo test                                   # 120 tests, see below (about 2 minutes)
cd ..
npm install
npm run typecheck                            # strict TypeScript: scripts and generated clients
npm run lint                                 # ESLint (typescript-eslint strict, type-aware)
npm test                                     # web app unit tests (Vitest)
npm run build -w @spillway/web               # web app production build
npm run build:contracts                      # release Wasm into deployments/wasm
npm run bindings                             # regenerate the TypeScript clients
npm run deploy                               # long-lived testnet deployment (needs a deployer key, see .env.example)
```

What the tests cover:

| Suite | Where | What |
|---|---|---|
| Unit tests | `src/test.rs` of `mock-fund`, `mock-kyc`, `nav-oracle`, `redemption-desk`, `test-usd` | The simulated contracts on their own: roles, errors, events, edge cases (the vault is tested across all the contracts, next row) |
| Integration tests | [`contracts/integration-tests/tests`](contracts/integration-tests/tests) | The vault against the whole simulated environment: LP side (`vault_lp`), instant exits and every guard (`vault_exit`), payouts to custodians' sub-accounts (`vault_custody`), the second NAV source (`vault_nav_sources`), keeper and LP queue (`vault_keeper`), the full scenario (`vault_scenario`), the fund's own lifecycle (`fund_lifecycle`) |
| Property tests | [`vault_props.rs`](contracts/integration-tests/tests/vault_props.rs) on [`model.rs`](contracts/integration-tests/src/model.rs) | Random sequences of deposits, exits (some to random sub-accounts), keeper calls, days, redemptions, queued withdrawals and claims (48 cases by default, `PROPTEST_CASES` to change). After every step: the LP share price never falls (except by the issuer desk's own rounding, at most 10⁻⁷ tUSD of the vault's total per settled redemption, found by proptest), LP claims never exceed the vault's assets, every payment matches its quote; a deposit-redeem round trip never returns more than it put in; everything winds down until only share dust worth nothing remains |
| Fuzzing | [`contracts/fuzz`](contracts/fuzz) | libFuzzer drives the same model with arbitrary inputs: `cargo +nightly fuzz run vault_ops` in `contracts/fuzz` (Linux or macOS, needs `cargo install cargo-fuzz`) |
| Web unit tests | [`apps/web/src/lib`](apps/web/src/lib) | Amount parsing and formatting, sub-account IDs, error messages, event descriptions |

[CI](.github/workflows/ci.yml) runs all of it on every push, plus a release Wasm build with the Stellar CLI and two minutes of fuzzing.

`npm run deploy` is idempotent: it reuses Wasm already on testnet and contracts already deployed with the same Wasm and arguments, and skips wiring steps already done.

## Repository layout

```
contracts/              Rust workspace (soroban-sdk 30)
  spillway-vault/       the product: LP vault, instant exit, keeper, LP queue
  mock-fund/            simulated fund share token (OpenZeppelin RWA token, dOVN)
  mock-kyc/             simulated KYC registry
  mock-compliance/      simulated compliance contract
  nav-oracle/           simulated NAV feed (SEP-40-style reads): the fund's feed and the reference feed
  redemption-desk/      simulated issuer desk: subscribe, T+1 redemption, daily gate
  test-usd/             faucet stablecoin (tUSD)
  sep40/                shared SEP-40 types (library)
  integration-tests/    shared test fixture, cross-contract scenarios, property tests
  fuzz/                 cargo-fuzz harness (own workspace, nightly)
packages/contracts/     TypeScript clients generated from the Wasm (npm run bindings)
scripts/                demo.ts, deploy.ts, keeper.ts, bindings.ts and their shared lib/
deployments/            testnet.json (long-lived deployment) and the deployed Wasm
apps/web/               web app (Vite, React, Stellar Wallets Kit), deployed to GitHub Pages
docs/                   architecture, security model, decisions, deployments and tx hashes, mockups, screenshots
```

## License and credits

MIT, see [`LICENSE`](LICENSE). Built on [OpenZeppelin Stellar Contracts](https://github.com/OpenZeppelin/stellar-contracts) (MIT), the [Stellar Rust SDK](https://github.com/stellar/rs-soroban-sdk) and the [Stellar JavaScript SDK](https://github.com/stellar/js-stellar-sdk) (Apache-2.0).
