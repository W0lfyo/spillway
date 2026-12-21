# Spillway

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml)

**Instant exits for gated tokenized funds on Stellar.**

Spillway is a liquidity vault for tokenized money-market funds whose shares only allowlisted wallets may hold. An eligible holder sells fund shares to the vault and gets stablecoins in one transaction, at the fund's NAV minus a small fee. The vault is itself an approved holder: it redeems the shares with the issuer on the fund's normal T+1 schedule, and its liquidity providers earn the fee plus the fund's yield in the meantime.

> **Status: hackathon MVP on Stellar testnet** (Stellar Hacks: Full Orbit, December 2026). No tokenized money-market fund exists on testnet, so the fund, its KYC registry, its NAV feed and its redemption desk are **simulated by our own contracts**. The vault is the product. See [What's real vs simulated](#whats-real-vs-simulated).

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

On other chains, Ondo Nexus and Symbiotic Liquid Lane offer near-instant redemption for tokenized funds. We found no equivalent on Stellar.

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

1. **Instant exit** (`quote_exit`, `instant_exit`). The vault checks, in order: the holder's signature; the holder's eligibility through **the fund's own identity verifier**, so it works with any SEP-57 (OpenZeppelin RWA) token; the NAV guards (published at most 26 h ago, at most 0.5% from the previous NAV); the holder's minimum payout; free liquidity; caps per exit, per holder per day and per vault per day. It pays the NAV value minus a 0.20% fee.
2. **Redemption** (`submit_redemptions`, `settle`). Anyone can act as keeper: send the vault's fund shares to the issuer's desk within its daily gate, then collect the stablecoin once the redemption has settled.
3. **Liquidity providers** (OpenZeppelin `FungibleVault`, ERC-4626). `deposit` and `redeem` price the `spLP` shares on cash + fund shares × NAV − queued withdrawals. When the cash is at the desk, `request_withdraw` fixes the amount owed and `claim` pays it, first in, first out (an ERC-7540-style queue).
4. **Safety.** A `guardian` can pause deposits and exits, never LP withdrawals or claims. Admin parameters have hard bounds. Every state change emits an event, and errors are typed. Rounding always favours the vault.

Architecture and diagrams: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Security model: [`docs/SECURITY.md`](docs/SECURITY.md). Design decisions: [0001 OpenZeppelin version](docs/decisions/0001-openzeppelin-version.md), [0002 demo stablecoin](docs/decisions/0002-demo-stablecoin.md), [0003 simulated fund](docs/decisions/0003-simulated-fund-environment.md), [0004 vault accounting](docs/decisions/0004-vault-accounting.md), [0005 testnet deployment and demo](docs/decisions/0005-testnet-deploy-and-demo.md), [0006 web app and keeper](docs/decisions/0006-web-app-and-keeper.md).

## Run the demo (one command)

Requirements: **Node.js 22.12 or later** and an internet connection. No Rust toolchain, no wallet, no secret.

```sh
git clone https://github.com/W0lfyo/spillway.git
cd spillway
npm install
npm run demo
```

In about 3 minutes and 22 testnet transactions, the demo:

1. creates four throwaway accounts with Friendbot: a simulated fund issuer, a liquidity provider, a fund holder and a keeper;
2. deploys its own simulated fund and Spillway vault (from the Wasm already on testnet, or from [`deployments/wasm`](deployments/wasm) if testnet no longer has it);
3. has the holder pass the simulated KYC and buy 100,000 fund shares, then shows that the fund's token refuses a transfer to a buyer without KYC;
4. has the LP deposit 20,000 tUSD;
5. has the holder sell 5,000 shares to the vault and receive 4,990 tUSD at once;
6. sends the shares to the issuer's desk, waits for the settlement delay (T+1, compressed to 60 seconds on testnet), publishes the next NAV and settles;
7. has the LP withdraw everything, with a profit equal to the exit fee plus the fund's yield.

Every transaction is printed with a [stellar.expert](https://stellar.expert/explorer/testnet) link. Add `-- --markdown` for a Markdown table of the transactions. If Friendbot or the public RPC is briefly unavailable, run it again; to use another RPC, copy `.env.example` to `.env`.

## On-chain evidence (testnet)

Full lists of contract IDs and transaction hashes: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

**Long-lived deployment** (`npm run deploy`, recorded in [`deployments/testnet.json`](deployments/testnet.json); the web app and the keeper use it):

| Contract | ID |
|---|---|
| `spillway-vault` | [`CDFQK3FIAUMYTAPJXYTW2QS5XF45TFQCD4HZLQGHUDIXJISSTSI2MJFN`](https://stellar.expert/explorer/testnet/contract/CDFQK3FIAUMYTAPJXYTW2QS5XF45TFQCD4HZLQGHUDIXJISSTSI2MJFN) |
| `mock-fund` (dOVN, simulated) | [`CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ`](https://stellar.expert/explorer/testnet/contract/CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ) |
| `mock-kyc` (simulated) | [`CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB`](https://stellar.expert/explorer/testnet/contract/CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB) |
| `mock-compliance` (simulated) | [`CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2`](https://stellar.expert/explorer/testnet/contract/CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2) |
| `nav-oracle` (simulated) | [`CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G`](https://stellar.expert/explorer/testnet/contract/CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G) |
| `redemption-desk` (simulated) | [`CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE`](https://stellar.expert/explorer/testnet/contract/CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE) |
| `test-usd` (tUSD, simulated) | [`CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX`](https://stellar.expert/explorer/testnet/contract/CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX) |

**A demo run from a fresh clone** (2026-12-15), key transactions:

| Step | Transaction |
|---|---|
| LP deposits 20,000 tUSD | [`3f0f9d15…`](https://stellar.expert/explorer/testnet/tx/3f0f9d1549051f2930dcf466a16dc4c0f0a03a7f1010950527a5060a20b1d45a) |
| Holder sells 5,000 dOVN, receives 4,990 tUSD (`instant_exit`) | [`c1a06c24…`](https://stellar.expert/explorer/testnet/tx/c1a06c24b3f8a65561ff8ca2b2f3b18f69ba135437a42eae0911d5763fb49e62) |
| Keeper sends the shares to the desk (`submit_redemptions`) | [`98c58343…`](https://stellar.expert/explorer/testnet/tx/98c58343e591357ec73275e4e0e86878be869cafc668b210a96914728d23ae3d) |
| Keeper collects 5,000.0005 tUSD (`settle`) | [`96d92b9e…`](https://stellar.expert/explorer/testnet/tx/96d92b9eb3c973efa5dda8ade4f0634157165020dbd9135f373311b42c911355) |
| LP withdraws 20,010.0004999 tUSD (`redeem`) | [`bc47d718…`](https://stellar.expert/explorer/testnet/tx/bc47d71879664b27b7464097dae02fa162dbb82e4307c1115cb1e4f89dd7e559) |

## What's real vs simulated

| Part | Status | Notes |
|---|---|---|
| Spillway vault ([`contracts/spillway-vault`](contracts/spillway-vault)) | **Real**: the product | Deployed on testnet. Works with any SEP-57 fund token, its identity verifier, a NAV feed with a SEP-40 `lastprice` and a desk with the same interface. |
| Fund share token, dOVN ([`mock-fund`](contracts/mock-fund)) | Simulated | A real OpenZeppelin RWA token (SEP-57), but no real fund behind it. Stands in for funds such as Spiko SAFO. |
| KYC registry ([`mock-kyc`](contracts/mock-kyc)) | Simulated | An allowlist the issuer sets. Its `self_verify` (any account adds itself) is a testnet-only shortcut, on in the long-lived deployment and off in the demo. |
| Compliance ([`mock-compliance`](contracts/mock-compliance)) | Simulated | OpenZeppelin compliance contract with no module. |
| NAV feed ([`nav-oracle`](contracts/nav-oracle)) | Simulated | NAV published by the simulated issuer, read through a SEP-40-style interface. The demo grows it at 4% a year. |
| Redemption desk ([`redemption-desk`](contracts/redemption-desk)) | Simulated | Settlement after a delay at the next NAV, with a gate of 10% of the fund supply per day, as in Spiko's prospectus. No business days or cut-off times. |
| Stablecoin, tUSD ([`test-usd`](contracts/test-usd)) | Simulated | A faucet token. The vault takes any SEP-41 token, such as USDC's Stellar Asset Contract. |
| T+1 settlement | Compressed | 60 seconds on testnet so the demo can show it; the Rust tests use one day. |
| Web app ([`apps/web`](apps/web)) | **Real**, on testnet | Instant exit, LP deposit and withdrawal, vault dashboard with recent activity read from contract events, permissionless keeper calls. Sign with a demo account (throwaway testnet key in the browser) or a wallet through Stellar Wallets Kit. Live at https://w0lfyo.github.io/spillway/ (GitHub Pages); locally `npm run dev -w @spillway/web`. |
| Tests and CI | **Real** | Unit, integration and property tests, fuzzing, lint and builds on every push: see [Build and test](#build-and-test). Threat model and known limits: [`docs/SECURITY.md`](docs/SECURITY.md). |
| Audit | None | OpenZeppelin Stellar Contracts are pinned to an unreleased commit (`a3725b8`, the first on `soroban-sdk` 30); OpenZeppelin's audits cover released versions. |

The long-lived deployment's NAV is published by a keeper key that holds the oracle's `publisher` role and nothing else (`npm run keeper`, scheduled every 30 minutes by [`.github/workflows/keeper.yml`](.github/workflows/keeper.yml)). Its exits need a NAV less than 26 hours old, so they stop if the keeper stops; `npm run demo` is not affected (it publishes its own NAV).

## Build and test

Requirements for the contracts: Rust (stable) with the `wasm32v1-none` target, and Stellar CLI 30.0.1. The TypeScript side needs Node.js 22.12 or later.

```sh
cd contracts
cargo fmt --all --check
cargo clippy --all-targets -- -D warnings
cargo test                                   # 108 tests, see below (about 2 minutes)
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
| Integration tests | [`contracts/integration-tests/tests`](contracts/integration-tests/tests) | The vault against the whole simulated environment: LP side (`vault_lp`), instant exits and every guard (`vault_exit`), keeper and LP queue (`vault_keeper`), the full scenario (`vault_scenario`), the fund's own lifecycle (`fund_lifecycle`) |
| Property tests | [`vault_props.rs`](contracts/integration-tests/tests/vault_props.rs) on [`model.rs`](contracts/integration-tests/src/model.rs) | Random sequences of deposits, exits, keeper calls, days, redemptions, queued withdrawals and claims (48 cases by default, `PROPTEST_CASES` to change). After every step: the LP share price never falls, LP claims never exceed the vault's assets, every payment matches its quote; a deposit-redeem round trip never returns more than it put in; everything winds down until only share dust worth nothing remains |
| Fuzzing | [`contracts/fuzz`](contracts/fuzz) | libFuzzer drives the same model with arbitrary inputs: `cargo +nightly fuzz run vault_ops` in `contracts/fuzz` (Linux or macOS, needs `cargo install cargo-fuzz`) |
| Web unit tests | [`apps/web/src/lib`](apps/web/src/lib) | Amount parsing and formatting, error messages, event descriptions |

[CI](.github/workflows/ci.yml) runs all of it on every push, plus a release Wasm build with the Stellar CLI and two minutes of fuzzing.

`npm run deploy` is idempotent: it reuses Wasm already on testnet and contracts already deployed with the same Wasm and arguments, and skips wiring steps already done.

## Repository layout

```
contracts/              Rust workspace (soroban-sdk 30)
  spillway-vault/       the product: LP vault, instant exit, keeper, LP queue
  mock-fund/            simulated fund share token (OpenZeppelin RWA token, dOVN)
  mock-kyc/             simulated KYC registry
  mock-compliance/      simulated compliance contract
  nav-oracle/           simulated issuer NAV feed (SEP-40-style reads)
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
