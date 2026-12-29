# AGENTS.md

Run steps and conventions for this repository.

## Requirements

- Demo and scripts: Node.js 22.12 or later, npm.
- Contracts: Rust stable with the `wasm32v1-none` target, Stellar CLI 30.0.1.
- Network: Stellar testnet (public RPC `https://soroban-testnet.stellar.org`, Friendbot).

## Demo (no secret needed)

```sh
npm install
npm run demo                 # about 5 minutes, 42 testnet transactions (1 refused on purpose)
npm run demo -- --markdown   # same, plus a Markdown table of the transactions
npm run demo -- --euro       # the euro fund instead, at a copied price: 43 transactions
```

The demo creates Friendbot-funded throwaway accounts and deploys its own contracts from Wasm hashes already on testnet (it uploads a missing file first, one more transaction each). The fund runs the bytecode of Spiko's SAFO: token, redemption contract, permission manager. Steps: compare the bytecode hashes with mainnet, prove SAFO's NAV from Ethereum (public servers, no key) and bring it to a new `proven-nav` contract, a false price refused in simulation, the admin roles of the vault and its adapter given up, holder approval, a transfer refused by the token, LP deposit, the holder's role revoked and its exit refused by the network (`NotEligible`, a failed transaction), an instant exit, a payment of exactly 500 ctUSD to a supplier out of a second holder's shares (`fund-pay`; the holder has 0 XLM, another account pays the network fee), a second payment of the same invoice refused in simulation, the same invoice number for another supplier accepted in simulation, `submit_redemptions` (calls the token's `redeem`), `execute_redemptions` and a plain stablecoin payment by the issuer's account, `settle`, LP `redeem`. Exit code 0 means every step succeeded.

If Ethereum's public servers give no proof within 45 seconds, the demo says so and runs on a copy of eurSAFO instead, at its NAV copied from Arbitrum One and Ethereum (`--euro` asks for it). There, if a NAV source does not answer, the demo prints which one and uses the other's NAV on both feeds; if neither answers, the NAV recorded on 2026-12-21. Requests to the Stellar RPC are retried (`packages/contracts/src/patience.ts`).

## Checks on the live contracts (no secret needed)

```sh
npm run judge     # about 20 seconds, 3 testnet transactions, exit code 0 when all eight hold
```

On the live dollar vault: the fund's bytecode is the one SAFO runs on mainnet; the live contracts are the builds in `deployments/wasm`; the vault and its adapter have no admin; the price feed accepts SAFO's official price with its proof from Ethereum and refuses a false price (`NotInState`, simulated); a new company with 0 XLM pays 500 ctUSD to a supplier with the code of `examples/pay-invoice.ts`; the same invoice is refused the second time (`InvoiceAlreadyPaid`, simulated); a payment whose supplier is changed after the signature is refused by the network (`txBadAuth`, sent); an account without approval cannot sell (`NotEligible`, simulated). A claim that cannot be checked, because a public server does not answer, counts as failed. [`live.yml`](.github/workflows/live.yml) runs it every day and when the code it uses changes. The integration example is explained in `docs/INTEGRATION.md`.

## Checks of the two other kinds of fund share (no secret needed)

```sh
npm run check:sep57     # SEP-57 fund token, about 4 minutes, 29 testnet transactions (1 refused on purpose)
npm run check:classic   # classic-asset fund, about 4 minutes, 33 testnet transactions (1 refused on purpose)
```

`npm run check:sep57` (fund `dOVN`): holder KYC and subscription, LP deposit, an exit the network refuses while the two NAV feeds disagree (`NavDivergence`, a failed transaction), a holder instant exit, an instant exit paid to a muxed address with a sub-account ID, `submit_redemptions`, a 60-second settlement delay, `publish_accrued`, `settle`, LP `redeem`.

`npm run check:classic` (fund `dGOV`, stablecoin `ctUSD`): issuer flags, asset contracts, issuer accounts locked, holder approval, subscription, a transfer refused by the asset before the second holder is approved, then accepted, LP deposit, an instant exit that opens that holder's stablecoin trustline (CAP-73), the holder frozen and its exit refused by the network (`NotEligible`, a failed transaction), `submit_redemptions`, `settle`, LP `redeem`.

## Demand measurement (mainnet, read-only, no key)

```sh
npm run demand                    # about 35 seconds
npm run demand -- --json out.json # also writes the figures
```

Reads the redemptions and transfers of Spiko's funds that a public mainnet RPC still has (7 days), adds them up, finds the withdrawals that had been paid at once before (when, at what price), and reads the XLM balance, sponsorship and trustlines of the accounts that redeemed. The two recorded weeks and their limits are in `docs/DEMAND.md`.

## The price proven from Ethereum (no secret needed)

```sh
npm run prove     # about 20 seconds
```

A new Friendbot account brings SAFO's official NAV, read on Ethereum through public servers, to the `proven-nav` contract of the live dollar vault, which checks the validators' signature and the proof. When the feed already has the latest price, it says so and sends nothing. How it works and what it does not prove: `docs/decisions/0013-proven-nav.md`.

```sh
npm run check:glamsterdam   # about 40 seconds, 2 testnet transactions
```

Ethereum mainnet gets the Glamsterdam upgrade on 26 January 2027; its test network Sepolia has had it since October 2026. This run deploys the same `proven-nav` Wasm with the settings of a Chainlink feed on Sepolia, brings it a price from there, then checks that a false one is refused (`NotInState`, simulated).

## Replay of two real weeks (offline, no key)

```sh
npm run replay    # about a second
```

Plays the 66 SAFO orders of 22 to 29 December 2026 (`docs/data/spiko-week-2026-12-29.json`) and the 19 large eurSAFO orders of 15 to 21 December (`docs/data/spiko-large-orders-2026-12-22.json`) against vaults of several sizes and fees, and prints what each would have bought and earned. A calculation, no contract involved: assumptions and results in `docs/ECONOMICS.md`.

## Contracts

```sh
cd contracts
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

Build the release Wasm with `npm run build:contracts` (runs `stellar contract build --out-dir deployments/wasm`); a plain `cargo build` to Wasm is refused by `soroban-sdk` 30. The committed files were built on Windows with rustc 1.100.0; CI builds them again the same way and fails if one byte differs. On Linux `mock_fund`, `redemption_desk` and `spillway_vault` come out different (`fund_pay` was not compared there).

## TypeScript

```sh
npm run bindings    # regenerate packages/contracts/src from deployments/wasm
npm run typecheck   # tsc --noEmit, strict
npm run lint        # ESLint, type-aware
npm test            # script tests (node:test), then web app tests (Vitest)
```

`packages/contracts/src` is generated by `stellar-js generate` (from `@stellar/stellar-sdk`); do not edit it by hand, except `fees.ts` (transactions whose fee is too high for one account), `invoice.ts` (the reference of an invoice, shared by the app and the scripts), `ethereum.ts` (the proof of a price), `patience.ts` (retries when the public RPC is busy) and `tampering.ts` (the attacks that the app and `npm run judge` try), which are written by hand and kept by `npm run bindings`.

## Long-lived testnet deployment

```sh
npm run deploy
```

Needs a deployer key: `SPILLWAY_DEPLOYER_SECRET` in `.env`, or a Stellar CLI identity named by `SPILLWAY_DEPLOYER` (default `spillway-deployer`). It is idempotent and writes `deployments/testnet.json`: the main stack (dOVN), the classic-asset stack (dGOV, `classic` section), the euro stack on Spiko's bytecode (dEON, `spiko` section) and the dollar one (dSOFR, `dollar` section), whose price is proven from Ethereum and whose vault has no admin. The first three keep the pinned builds of `deployments/wasm/v1`, `v2` and `v3`; the dollar stack, the demo and the checks run the current builds of `deployments/wasm`. It also restores or extends contract entries that have less than 35 days to live (`scripts/lib/ttl.ts`), unless that costs more than 400 XLM at that moment: it then says so and leaves it for the next run.

## Web app

```sh
npm install
npm run dev -w @spillway/web        # http://localhost:5173
npm run test -w @spillway/web       # vitest
npm run build -w @spillway/web      # typecheck + production build in apps/web/dist

npx playwright install --only-shell chromium   # once, for the browser tests
npm run test:e2e -w @spillway/web              # browser tests on testnet, about 5 minutes, no key needed
```

The browser tests build the app and drive it with throwaway demo accounts against the live contracts. `SPILLWAY_URL=https://w0lfyo.github.io/spillway/` makes them drive the published site instead.

Vite + React + TypeScript in `apps/web`. It covers the dSOFR, dEON and dOVN vaults, and `fund-pay` for the first two (`src/funds.ts`; the fund is part of the address, `#/exit?fund=deon`). The page `#/cheat` tries four attacks on the dSOFR vault. It reads contract IDs from `deployments/testnet.json` at build time and talks to Stellar testnet from the browser. Visitors sign with a demo account (a throwaway testnet key kept in localStorage, funded by Friendbot) or with a wallet through Stellar Wallets Kit. [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publishes it on GitHub Pages.

## Keeper

```sh
npm run keeper                   # for the four vaults: bring the NAVs, submit, wait a minute, settle
npm run keeper -- --force-nav    # publish the simulated NAVs whatever their age
```

The NAV of dSOFR is SAFO's, proven from Ethereum; it needs no right. The NAVs of dOVN and dGOV are simulated and published when older than 20 minutes. The NAV of dEON is eurSAFO's official one, copied from Arbitrum One and Ethereum (public RPCs) when there is a new one; its redemptions are paid by the `mock-operator` contract, which the keeper calls first.

Keeps the long-lived deployment usable: the vault refuses exits once either NAV feed (the fund's own and the reference feed) is older than `max_nav_age` (7 days on the long-lived deployment, 26 hours in the tests, the demo and the checks). Needs a key with the `publisher` role of both feeds: `SPILLWAY_KEEPER_SECRET`, or a Stellar CLI identity named by `SPILLWAY_KEEPER` (default `spillway-keeper`). `npm run deploy` grants the role to that key when it finds one. [`.github/workflows/keeper.yml`](.github/workflows/keeper.yml) schedules it every 10 minutes (GitHub delays or skips many scheduled runs) with the `SPILLWAY_KEEPER_SECRET` repository secret, and skips the run when the secret is not set.

## Layout

- `contracts/`: Cargo workspace. `spillway-vault`, `spiko-adapter`, `fund-pay` and `proven-nav` are the product; `mock-*`, `nav-oracle`, `redemption-desk`, `test-usd` and `sac-faucet` simulate the fund issuer's side; `integration-tests` holds the shared fixture (`FundEnv`, `SpillwayEnv`, `ClassicEnv`, `SpikoEnv`, `ProvenEnv`) and cross-contract tests.
- `apps/web/`: the web app.
- `packages/contracts/`: TypeScript clients (`@spillway/contracts`).
- `examples/`: `pay-invoice.ts`, the integration example.
- `scripts/`: `demo.ts`, `judge.ts`, `check-sep57.ts`, `check-classic.ts`, `prove.ts`, `demand.ts`, `replay.ts`, `deploy.ts`, `keeper.ts`, `bindings.ts`; shared code in `scripts/lib/`.
- `deployments/`: `testnet.json` and the deployed Wasm.
- `docs/`: architecture, integration guide, security, demand, economics, similar projects, decision records, `DEPLOYMENTS.md` (contract IDs and transaction hashes), pictures of the README (`docs/readme/`, `docs/screenshots/`).

## Conventions

- Code, comments, docs and commit messages are in English.
- Conventional commit messages (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `ci:`).
- No secrets in git: `.env` is ignored; `.env.example` lists the variables.
- Contract IDs and transaction hashes in the docs come from runs of these scripts and are recorded in `docs/DEPLOYMENTS.md`.
