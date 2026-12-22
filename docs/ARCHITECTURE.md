# Architecture

Spillway has one product contract, the **vault**, and a simulated fund environment around it, because no tokenized money-market fund exists on Stellar testnet. Everything off-chain (scripts, keeper, web app) uses TypeScript clients generated from the deployed Wasm.

## Contracts

```mermaid
flowchart LR
  subgraph product["Product"]
    V["spillway-vault<br/>LP vault (ERC-4626), instant exit,<br/>keeper calls, LP withdrawal queue"]
  end
  subgraph sim["Simulated fund environment (testnet only)"]
    F["mock-fund<br/>dOVN, OpenZeppelin RWA token (SEP-57)"]
    K["mock-kyc<br/>identity verifier (allowlist)"]
    C["mock-compliance<br/>OpenZeppelin compliance"]
    O["nav-oracle<br/>issuer NAV, SEP-40 lastprice"]
    R["nav-oracle (second instance)<br/>reference NAV"]
    D["redemption-desk<br/>subscribe, T+1 redemption, 10% daily gate"]
    U["test-usd<br/>tUSD faucet stablecoin (SEP-41)"]
  end
  H(["Fund holder<br/>or custodian (muxed address)"]) -- "instant_exit: dOVN in, tUSD out" --> V
  L(["LP"]) -- "deposit / redeem / request_withdraw / claim" --> V
  KP(["Keeper, anyone"]) -- "submit_redemptions / settle" --> V
  V -- "identity_verifier, transfer" --> F
  V -- "verify_identity" --> K
  V -- "lastprice, prices, decimals" --> O
  V -- "lastprice (divergence check)" --> R
  V -- "request_redemption, settle, request, gate_remaining" --> D
  V -- "transfer, balance" --> U
  F --> K
  F --> C
  D -- "mint / burn dOVN" --> F
  D -- "pays tUSD at NAV" --> U
  D -- "NAV after the request" --> O
```

| Crate | Role | Deployed |
|---|---|---|
| [`spillway-vault`](../contracts/spillway-vault) | The product. Prices LP shares on `cash + fund shares × NAV − queue debt − exit fees not released yet`, buys fund shares from eligible holders behind NAV guards (age, jump, divergence from a reference feed) and caps, pays custodians on a muxed address, redeems them at the desk, queues LP withdrawals when the cash is at the desk. Talks to the fund, verifier and desk through minimal interfaces (`interfaces.rs`): a fund with the same interfaces works, whether its share is a SEP-57 token or a classic asset ([below](#two-kinds-of-fund-share)); another one needs an adapter. | yes |
| [`mock-fund`](../contracts/mock-fund) | Fund share token, an OpenZeppelin RWA token: every transfer checks the identity verifier and the compliance contract. | yes (simulated) |
| [`mock-kyc`](../contracts/mock-kyc) | Allowlist the issuer manages; testnet-only `self_verify`. | yes (simulated) |
| [`mock-compliance`](../contracts/mock-compliance) | OpenZeppelin compliance contract bound to the fund, no module. | yes (simulated) |
| [`nav-oracle`](../contracts/nav-oracle) | NAV history with timestamps, SEP-40 reads (`lastprice`, `prices`); `publish_accrued` grows it at a yearly rate. Deployed twice: the fund's own feed and the reference feed. | yes (simulated) |
| [`redemption-desk`](../contracts/redemption-desk) | The issuer's transfer agent: subscriptions at NAV, redemptions settled after a delay at a NAV published after the request (forward pricing), 10% daily gate. For a classic-asset fund it is also the asset contract's admin: it mints, burns, and approves or freezes holders. | yes (simulated) |
| [`test-usd`](../contracts/test-usd) | Faucet stablecoin with a `minter` role for the fund's cash. | yes (simulated) |
| [`sac-faucet`](../contracts/sac-faucet) | Admin and faucet of `ctUSD`, a classic test stablecoin: opens the account's trustline and mints. | yes (simulated) |
| [`sep40`](../contracts/sep40) | Shared SEP-40 types and client. | library |
| [`integration-tests`](../contracts/integration-tests) | Test fixture deploying everything as `deploy.ts` does, cross-contract scenarios, the random-operation model used by the property tests and the fuzzer. | never |
| [`fuzz`](../contracts/fuzz) | cargo-fuzz harness (its own workspace, nightly). | never |

## Two kinds of fund share

The vault reads the fund's kind from its address (`Address::executable`, exposed as `fund_standard()`), so there is nothing to configure ([decision 0009](decisions/0009-classic-regulated-assets.md)).

| | SEP-57 token (`dOVN`) | Classic asset (`dGOV`) |
|---|---|---|
| What the share is | A Wasm contract (OpenZeppelin RWA token) | A classic Stellar asset, called through its built-in Stellar Asset Contract (SAC) |
| Who may hold it | Accounts its identity verifier accepts | Accounts whose trustline the issuer has authorized (`AUTH_REQUIRED`) |
| The vault's eligibility check | `identity_verifier().verify_identity(holder)` | `authorized(holder)` on the SAC |
| How the vault holds it | On the allowlist | Its contract balance is authorized by the issuer |

```mermaid
sequenceDiagram
  participant H as Holder (no ctUSD trustline)
  participant V as Vault
  participant F as dGOV asset contract
  participant U as ctUSD asset contract
  H->>V: instant_exit (one signature)
  V->>F: authorized(holder)
  Note over V: NAV guards, caps, free cash
  V->>F: transfer(holder → vault, shares)
  V->>U: trust(holder), creates the trustline (CAP-73)
  V->>U: transfer(vault → holder, payout)
```

The same call does nothing when the trustline exists or the holder is a contract. A stablecoin that is a contract token (`tUSD`) needs no trustline.

## The life of an exit

```mermaid
sequenceDiagram
  participant H as Holder
  participant V as Vault
  participant D as Desk (issuer)
  participant O as NAV oracle
  participant R as Reference feed
  participant L as LP
  L->>V: deposit tUSD, receive spLP
  H->>V: instant_exit(holder or muxed holder, shares, min_out)
  V->>O: lastprice (fresh, small jump)
  V->>R: lastprice (fresh, within 0.10%)
  V->>V: KYC via the fund's verifier, caps, free cash
  V-->>H: tUSD = shares × NAV − fee (same transaction, to the sub-account if muxed)
  Note over V: LPs own the shares at NAV, the fee is released to them over the settlement delay
  V->>D: submit_redemptions (keeper, within the daily gate)
  O->>O: next NAV published (T+1)
  V->>D: settle(id) (keeper)
  D-->>V: tUSD at the new NAV (fund yield)
  L->>V: redeem spLP for tUSD, or request_withdraw then claim
```

## Off-chain parts

| Part | What it does |
|---|---|
| [`packages/contracts`](../packages/contracts) | TypeScript clients generated by `stellar-js generate` from `deployments/wasm` (`npm run bindings`). Shared by the scripts and the web app. |
| [`scripts/deploy.ts`](../scripts/deploy.ts) | Idempotent long-lived deployment with deterministic salts; writes `deployments/testnet.json`. Two stacks: `dOVN` (the web app's) and, next to it, the classic-asset one (`dGOV`), which shares the two NAV feeds. Their vaults and desks keep the builds of `deployments/wasm/v1` and `wasm/v2`, so a new build never replaces them (checked by `stack.test.ts`). |
| [`scripts/demo.ts`](../scripts/demo.ts) | `npm run demo`: deploys a fresh stack on Friendbot accounts and runs the whole scenario, printing every transaction. |
| [`scripts/demo-classic.ts`](../scripts/demo-classic.ts) | `npm run demo:classic`: the same for a classic-asset fund and a classic stablecoin. |
| [`scripts/keeper.ts`](../scripts/keeper.ts) | For each of the two vaults: publishes the simulated NAVs, submits the vault's shares, waits the one-minute settlement delay and settles, so one run completes a redemption. Its decisions are pure functions ([`keeper-plan.ts`](../scripts/lib/keeper-plan.ts), unit tested). Scheduled in GitHub Actions (GitHub may delay or skip runs, see decision 0008) with a key that only holds the `publisher` role of the two NAV feeds. |
| [`apps/web`](../apps/web) | Static React app on GitHub Pages: reads through RPC simulations and `getEvents`, writes with a demo account or a wallet (Stellar Wallets Kit). |

## Decisions

[0001 OpenZeppelin version](decisions/0001-openzeppelin-version.md) · [0002 demo stablecoin](decisions/0002-demo-stablecoin.md) · [0003 simulated fund](decisions/0003-simulated-fund-environment.md) · [0004 vault accounting](decisions/0004-vault-accounting.md) · [0005 testnet deployment and demo](decisions/0005-testnet-deploy-and-demo.md) · [0006 web app and keeper](decisions/0006-web-app-and-keeper.md) · [0007 custodial payouts and a second NAV source](decisions/0007-custodial-payouts-and-second-nav-source.md) · [0008 NAV age limit of the live deployment](decisions/0008-live-nav-age.md) · [0009 classic regulated assets](decisions/0009-classic-regulated-assets.md) · [0010 fee release, redemption size, weekends](decisions/0010-fee-release-redemption-size-weekends.md). Security model and known limits: [SECURITY.md](SECURITY.md). Fee, LP return and break-even: [ECONOMICS.md](ECONOMICS.md).
