# Architecture

Spillway has one main contract, the **vault**, three small ones around it (an adapter for Spiko's funds, a contract that pays suppliers, and a price feed that checks Ethereum's signatures), and a simulated fund environment around it, because no tokenized money-market fund exists on Stellar testnet. Everything off-chain (scripts, keeper, web app) uses TypeScript clients generated from the deployed Wasm. The contracts are built on the Stellar [Rust SDK](https://github.com/stellar/rs-soroban-sdk) and [OpenZeppelin Stellar Contracts](https://github.com/OpenZeppelin/stellar-contracts) ([pinned](decisions/0001-openzeppelin-version.md)), the rest on the [JavaScript SDK](https://github.com/stellar/js-stellar-sdk).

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
  L(["LP"]) -- "deposit / redeem / request_withdraw / claim / redeem_cash_only" --> V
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
| [`spillway-vault`](../contracts/spillway-vault) | The product. Prices LP shares on `cash + fund shares × NAV − queue debt − exit fees not released yet`, buys fund shares from eligible holders behind NAV guards (age, jump, divergence from a reference feed) and caps, pays custodians on a muxed address, redeems them at the desk, queues LP withdrawals when the cash is at the desk. Talks to the fund, verifier and desk through minimal interfaces (`interfaces.rs`): a fund with the same interfaces works, whether its share is a SEP-57 token or a classic asset ([below](#three-kinds-of-fund-share)); another one goes through an adapter. | yes |
| [`spiko-adapter`](../contracts/spiko-adapter) | Part of the product. Stands for the redemption desk of a fund that runs Spiko's contracts: reads the holder role in Spiko's permission manager, redeems through the token's `redeem`, recognises the issuer's payment by its amount and passes it to the vault ([decision 0011](decisions/0011-spiko-adapter.md)). Not affiliated with Spiko. | yes |
| [`fund-pay`](../contracts/fund-pay) | Part of the product. Pays a supplier an exact stablecoin amount out of the payer's fund shares, through one vault, with one signature ([below](#paying-a-supplier-from-fund-shares), [decision 0012](decisions/0012-pay-from-the-fund.md)). No admin, no upgrade, holds no money. | yes |
| [`proven-nav`](../contracts/proven-nav) | Part of the product. A SEP-40 price feed without a publisher: anyone brings a proof that Chainlink wrote the fund's NAV on Ethereum, and the contract checks it ([below](#a-price-proven-from-ethereum), [decision 0013](decisions/0013-proven-nav.md)). No admin, no upgrade. | yes |
| [`mock-fund`](../contracts/mock-fund) | Fund share token, an OpenZeppelin RWA token: every transfer checks the identity verifier and the compliance contract. | yes (simulated) |
| [`mock-kyc`](../contracts/mock-kyc) | Allowlist the issuer manages; testnet-only `self_verify`. | yes (simulated) |
| [`mock-compliance`](../contracts/mock-compliance) | OpenZeppelin compliance contract bound to the fund, no module. | yes (simulated) |
| [`nav-oracle`](../contracts/nav-oracle) | NAV history with timestamps, SEP-40 reads (`lastprice`, `prices`); `publish_accrued` grows it at a yearly rate. Deployed twice: the fund's own feed and the reference feed. | yes (simulated) |
| [`redemption-desk`](../contracts/redemption-desk) | The issuer's transfer agent: subscriptions at NAV, redemptions settled after a delay at a NAV published after the request (forward pricing), 10% daily gate. For a classic-asset fund it is also the asset contract's admin: it mints, burns, and approves or freezes holders. | yes (simulated) |
| [`test-usd`](../contracts/test-usd) | Faucet stablecoin with a `minter` role for the fund's cash. | yes (simulated) |
| [`sac-faucet`](../contracts/sac-faucet) | Admin and faucet of `ctUSD`, a classic test stablecoin: opens the account's trustline and mints. | yes (simulated) |
| [`mock-operator`](../contracts/mock-operator) | Plays the issuer's operator of the long-lived `dSOFR` and `dEON` funds: approves visitors and gives them test shares, burns and pays the adapter's redemptions. `npm run demo` uses an ordinary account instead. | yes (simulated) |
| [`sep40`](../contracts/sep40) | Shared SEP-40 types and client. | library |
| [`integration-tests`](../contracts/integration-tests) | Test fixture deploying everything as `deploy.ts` does, cross-contract scenarios, the random-operation model used by the property tests and the fuzzer. | never |
| [`fuzz`](../contracts/fuzz) | cargo-fuzz harness (its own workspace, nightly). | never |

## Three kinds of fund share

The vault reads the fund's kind from the fund itself (`Address::executable`, then `identity_verifier`; exposed as `fund_standard()`), so there is nothing to configure ([decision 0009](decisions/0009-classic-regulated-assets.md), [decision 0011](decisions/0011-spiko-adapter.md)).

| | SEP-57 token (`dOVN`) | Classic asset (`dGOV`) | Token behind an adapter (`dEON`, on Spiko's bytecode) |
|---|---|---|---|
| What the share is | A Wasm contract (OpenZeppelin RWA token) | A classic Stellar asset, called through its built-in Stellar Asset Contract (SAC) | A Wasm contract with its issuer's own interface |
| Who may hold it | Accounts its identity verifier accepts | Accounts whose trustline the issuer has authorized (`AUTH_REQUIRED`) | Accounts with the role `WLISTED` in the issuer's permission manager |
| The vault's eligibility check | `identity_verifier().verify_identity(holder)` | `authorized(holder)` on the SAC | `is_holder_approved(holder)` on the adapter |
| How the vault holds it | On the allowlist | Its contract balance is authorized by the issuer | It has the role, and so has the adapter |
| How it is redeemed | At the desk | At the desk | `redeem` on the token; the issuer burns the shares, then pays the adapter with a plain transfer |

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

A redemption through the adapter:

```mermaid
sequenceDiagram
  participant K as Keeper (anyone)
  participant V as Vault
  participant A as spiko-adapter
  participant T as Fund token (Spiko's bytecode)
  participant S as Redemption contract (Spiko's bytecode)
  participant I as Issuer's operator
  K->>V: submit_redemptions
  V->>A: request_redemption(shares)
  A->>T: transfer(vault → adapter), then redeem(shares, key)
  T->>S: on_redeem: shares held, event REDEEM / INIT
  I->>S: execute_redemptions: shares burned, event REDEEM / EXEC
  I->>A: plain stablecoin transfer, no reference
  K->>V: settle(id)
  V->>A: settle(id): paid if the amount matches shares × NAV, within 0.50%
  A-->>V: the payment
```

## Paying a supplier from fund shares

The company has no XLM: its payment platform opened its account and pays the network fee. The vault sees an ordinary exit.

```mermaid
sequenceDiagram
  participant C as Company (0 XLM)
  participant P as Payment platform
  participant Y as fund-pay
  participant V as Vault
  participant S as Supplier
  C->>P: signed pay(company, supplier, 500.00, max_shares, reference)
  P->>Y: the same transaction, in a fee-bump that pays the network fee
  Y->>V: quote_exit(1), params: NAV and fee
  Note over Y: fewest shares that cover 500.00, invoice not paid yet
  Y->>V: instant_exit(company, shares, min_out = 500.00)
  V-->>C: 500.00 and the rounding
  C-->>S: 500.00 exactly (covered by the company's signature)
```

All of it is one transaction: if a step fails, nothing happened. The reference is the SHA-256 of the supplier's address and the invoice number ([`invoice.ts`](../packages/contracts/src/invoice.ts)).

## A price proven from Ethereum

```mermaid
sequenceDiagram
  participant A as Anyone
  participant E as Public servers of Ethereum
  participant N as proven-nav
  participant V as Vault
  A->>E: latest finalized block, its signature, the proof of Chainlink's storage
  A->>N: update(block, price)
  Note over N: 342 of 512 validators signed<br/>→ finalized block → state root<br/>→ Chainlink's feed → price and time
  V->>N: lastprice (SEP-40, like any feed)
```

The proof is written by [`ethereum.ts`](../packages/contracts/src/ethereum.ts), in the browser or in Node, without a key. The contract follows the validators' committee by itself: each names the next one about every 27 hours (`advance`).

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
| [`scripts/deploy.ts`](../scripts/deploy.ts) | Idempotent long-lived deployment with deterministic salts; writes `deployments/testnet.json`. Four stacks: two on Spiko's bytecode, in dollars with the proven price (`dSOFR`) and in euros (`dEON`), the SEP-57 one (`dOVN`), and the classic-asset one (`dGOV`), which shares the NAV feeds of `dOVN`. A new build never replaces a live vault (checked by `stack.test.ts`): `dOVN`, `dGOV` and `dEON` keep the builds of `deployments/wasm/v1`, `wasm/v2` and `wasm/v3`. It also keeps the contracts out of the network's archive ([`ttl.ts`](../scripts/lib/ttl.ts)). |
| [`scripts/demo.ts`](../scripts/demo.ts) | `npm run demo`: deploys a fresh stack on Friendbot accounts, with a fund (`dSOFR`) on the bytecode SAFO runs on mainnet and at SAFO's official NAV, proven from Ethereum, and runs the whole scenario, printing every transaction. When Ethereum's public servers do not answer, it says so and runs on `dEON` instead, at eurSAFO's copied NAV ([`demo-stack.ts`](../scripts/lib/demo-stack.ts)). |
| [`scripts/judge.ts`](../scripts/judge.ts) | `npm run judge`: checks eight claims on the live dollar vault in about 20 seconds, with one real payment and four attacks. |
| [`scripts/check-sep57.ts`](../scripts/check-sep57.ts) | `npm run check:sep57`: the same vault contract with a SEP-57 fund token (`dOVN`), two disagreeing NAV feeds and a payment to a custodian's client. |
| [`scripts/check-classic.ts`](../scripts/check-classic.ts) | `npm run check:classic`: the same vault contract with a classic-asset fund (`dGOV`) and a classic stablecoin. |
| [`scripts/prove.ts`](../scripts/prove.ts) | `npm run prove`: a new account without any right brings SAFO's official NAV from Ethereum to the live dollar vault. |
| [`scripts/demand.ts`](../scripts/demand.ts) | `npm run demand`: adds up the redemptions of Spiko's funds on Stellar mainnet, and the withdrawals paid at once before them ([DEMAND.md](DEMAND.md)). |
| [`scripts/keeper.ts`](../scripts/keeper.ts) | For each of the four vaults: brings the NAV (proven from Ethereum for `dSOFR`; eurSAFO's official one, copied from its two public feeds, for `dEON`; simulated for `dOVN` and `dGOV`), submits the vault's shares, waits the one-minute settlement delay and settles, so one run completes a redemption. Its decisions are pure functions ([`keeper-plan.ts`](../scripts/lib/keeper-plan.ts), unit tested). Scheduled in GitHub Actions (GitHub may delay or skip runs, see decision 0008) with a key that only holds the `publisher` role of the NAV feeds. |
| [`apps/web`](../apps/web) | Static React app on GitHub Pages, for the `dSOFR`, `dEON` and `dOVN` vaults ([`funds.ts`](../apps/web/src/funds.ts) describes each one): reads through RPC simulations and `getEvents`, writes with a demo account or a wallet (Stellar Wallets Kit). On `dSOFR` and `dEON` a visitor can finish a redemption alone (send it, have the simulated issuer pay it, collect it) and pay a supplier from fund shares, as a demo company whose platform pays the network fees. The page `#/cheat` tries four attacks on `dSOFR`. A transaction that fails on chain because someone else used the vault in between is simulated and sent once more. |

## Decisions

[0001 OpenZeppelin version](decisions/0001-openzeppelin-version.md) · [0002 demo stablecoin](decisions/0002-demo-stablecoin.md) · [0003 simulated fund](decisions/0003-simulated-fund-environment.md) · [0004 vault accounting](decisions/0004-vault-accounting.md) · [0005 testnet deployment and demo](decisions/0005-testnet-deploy-and-demo.md) · [0006 web app and keeper](decisions/0006-web-app-and-keeper.md) · [0007 custodial payouts and a second NAV source](decisions/0007-custodial-payouts-and-second-nav-source.md) · [0008 NAV age limit of the live deployment](decisions/0008-live-nav-age.md) · [0009 classic regulated assets](decisions/0009-classic-regulated-assets.md) · [0010 fee release, redemption size, weekends](decisions/0010-fee-release-redemption-size-weekends.md) · [0011 adapter for Spiko's funds](decisions/0011-spiko-adapter.md) · [0012 pay from the fund](decisions/0012-pay-from-the-fund.md) · [0013 proven price, vault without an admin](decisions/0013-proven-nav.md). Security model and known limits: [SECURITY.md](SECURITY.md). Fee, LP return and break-even: [ECONOMICS.md](ECONOMICS.md). Similar projects: [COMPARISON.md](COMPARISON.md).
