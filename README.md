# Spillway

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml)

**Instant exits for gated tokenized funds on Stellar.**

Only approved wallets may hold the shares of a tokenized money-market fund, so they cannot be sold on a market: the way out is the issuer's redemption, paid the next business day. Spillway is a vault the issuer approves as one more holder. It buys the shares at once, at the fund's NAV minus 0.20%, then redeems them with the issuer on the fund's normal schedule. The people who fund the vault earn the fee, plus the fund's yield while the shares wait.

> **Status: hackathon MVP on Stellar testnet** (Stellar Hacks: Full Orbit, December 2026). The vault is the product. No tokenized money-market fund exists on testnet, so the funds, their issuers and the stablecoins are **simulated**: see [What's real vs simulated](#whats-real-vs-simulated).

## How to run

**In the browser: one link, three clicks, no wallet.** Open [the exit page](https://w0lfyo.github.io/spillway/#/exit?fund=deon), then:

1. **Start with a demo account.** The page makes a throwaway testnet key and funds it.
2. **Get 10,000 dEON.** The simulated issuer approves you and gives you test fund shares.
3. **Sell to Spillway.** The form offers 1,000 of them. The vault pays you test euros in that same transaction, at the official NAV of eurSAFO, [the largest tokenized fund on Stellar](docs/DEMAND.md#who-these-holders-are), minus 0.20%.

dEON is a fund we simulate, with no assets, and we are not affiliated with Spiko, eurSAFO's issuer. Every step links to its transaction. To see the vault get its money back from the issuer, follow *Finish that redemption yourself*: one more click, three transactions, about a minute.

**In a terminal: one command.** It needs Node.js 22.12 or later; no wallet, no Rust, no secret, no environment variable to set ([`.env.example`](.env.example) lists the optional ones).

```sh
git clone https://github.com/W0lfyo/spillway.git && cd spillway
npm install
npm run demo    # about 5 minutes, 38 testnet transactions
```

The demo deploys a vault and a fund that runs **eurSAFO's own contract code**, then goes through the whole story: a deposit, an exit the vault refuses, an exit it pays, the redemption with the issuer, the liquidity provider's profit. It prints an explorer link per transaction. The one that fails does so on purpose: it is the refusal, on chain.

| Instant exit | Vault dashboard |
|---|---|
| [![Instant exit screen: amount to sell, estimated payout, eligibility and guard checks](docs/screenshots/exit.jpg)](https://w0lfyo.github.io/spillway/#/exit?fund=deon) | [![Vault dashboard: total assets, free liquidity, guard status, redemptions at the issuer](docs/screenshots/vault.jpg)](https://w0lfyo.github.io/spillway/#/vault?fund=deon) |

## Evidence by judging criterion

| Criterion | What you can check |
|---|---|
| **Working product** | The [live app](https://w0lfyo.github.io/spillway/#/exit?fund=deon): an exit in three clicks, no wallet. `npm run demo`: 38 testnet transactions, one of them refused on purpose. Hashes: [on-chain evidence](#on-chain-evidence). |
| **Innovation** | The vault buys from, and redeems with, a fund that runs [eurSAFO's own bytecode](#what-is-different). One contract for three kinds of fund share. What similar projects do: [the table](#what-is-different). |
| **Market fit** | `npm run demand` reads Stellar mainnet: €144.7M redeemed from eurSAFO in one week ([DEMAND.md](docs/DEMAND.md)). What an LP has to earn: [ECONOMICS.md](docs/ECONOMICS.md). What is missing: [an issuer](#what-a-real-deployment-needs). |
| **Code quality** | 184 Rust tests with property tests, and fuzzing, in [CI](.github/workflows/ci.yml) on every push. CI also rebuilds the contracts and fails if they are not, byte for byte, the ones in [`deployments/wasm`](deployments/wasm) that the live dEON vault runs. The [security model](docs/SECURITY.md) lists the known limits; the [decisions](docs/decisions) say why. |

## The problem

[RedStone's October 2026 research](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) finds that **83% of the RWA value on Stellar has no on-chain market**. The largest family, Spiko's SAFO funds (about $1.5B in October; [eurSAFO alone](docs/DEMAND.md#who-these-holders-are) was at $1.98B in December), pays out the next business day, and [may defer redemptions](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) above 25% of the fund.

**The need can be measured.** In the week of 15 to 21 December 2026, Spiko's funds had 2,626 redemptions by 1,885 accounts on Stellar mainnet, none on the weekend. eurSAFO alone: €144.7M. **€86.5M of it, 60%, was above the €500,000 a day that Spiko itself [pays at once, for free](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), into a bank account**: that part, and cash in stablecoins on Stellar, is where Spillway fits. A €10M vault would break even with 3.1% of it. `npm run demand` reads the last seven days again from mainnet; [`docs/DEMAND.md`](docs/DEMAND.md) says what it shows and what it does not.

- **Holders** who need cash today have no buyer.
- **Liquidity providers** cannot earn anything from that need.
- **Issuers** would like faster exits without opening their allowlist to a public market.

**The first customer is the issuer, or the custodian that runs the holders' accounts, not the holder alone.** We read the 1,885 accounts above on mainnet: none has a trustline, 96% hold no XLM, and another account pays the reserve of 97% of them. They could not follow the path our web app shows by themselves. Whoever runs these accounts would offer the exit in its own product and pay for the trustline and the fee; that part is not built.

**What someone from the field told us.** Enzo Eynard, who worked on tokenized funds during an internship, gave us his personal opinion in a call on 22 December 2026, quoted with his permission (our translation):

> "There is a need, and it is what makes Spiko's success today." (*« Il y a besoin et c'est ce qui fait le succès de Spiko aujourd'hui. »*)
>
> "They do not do it in an external format, they do it in-house, for their own fund." (*« Ils le font pas sur un format externe, ils le font en interne pour leur propre fonds. »*)

He also warned us that a launch in France would need licences, and that large funds are starting to build this themselves. Spiko does it with its own cash, so up to a limit; Spillway brings outside cash, for what is above the limit and for issuers that advance nothing. This is one opinion, not a commitment to use Spillway.

What the fee has to pay for, and how much exit volume an LP needs, is worked out in [`docs/ECONOMICS.md`](docs/ECONOMICS.md). No issuer, holder or LP has committed to using Spillway yet.

## How it works

```
              fund shares                          fund shares
  holder ────────────────────────►  Spillway  ───────────────────►  issuer's
         ◄────────────────────────    vault   ◄───────────────────  redemption desk
          stablecoin now: NAV − 0.20%  ▲  │     stablecoin at T+1, at the next NAV
                                       │  ▼
                                       LPs: deposit stablecoin, hold vault shares (spLP)
```

1. **Exit** (`instant_exit`). In one transaction the vault checks that the fund itself accepts the holder, that the NAV is fresh, has not jumped and agrees with a second feed, that the exit is within the caps and the free cash, and pays.
2. **Redemption** (`submit_redemptions`, `settle`). Anyone can send the vault's shares to the issuer's desk and collect the money. Nobody needs a special right, and the money can only go back to the vault.
3. **Liquidity** (`deposit`, `redeem`, `request_withdraw`, `claim`). An ERC-4626 vault (OpenZeppelin). When its cash is at the desk, LPs queue: the amount is fixed at the request and paid first in, first out.

A guardian can pause deposits and exits, never withdrawals. The vault has no function that lets its admin take funds. The admin sets the risk parameters, at once and without a delay: the fee, the NAV's age, its jump and the gap between the two feeds have fixed maximums, the exit caps have none. On the long-lived testnet deployment the same key also administers the simulated NAV feeds, so there it has to be trusted. More: [architecture](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md), [design decisions](docs/decisions).

## What is different

Paying a holder early and redeeming the shares later is not a new idea. Here is what Spillway does that we did not find in the public documents of the projects below, read on 22 December 2026:

- **It runs on eurSAFO's own contract code.** `npm run demo` deploys the exact bytecode of the fund's token, permission manager and redemption contract on testnet, and a vault that buys, redeems and gets paid through them, at eurSAFO's official NAV. These contracts follow no shared standard, so a small [adapter](contracts/spiko-adapter) translates ([decision 0011](docs/decisions/0011-spiko-adapter.md)).
- **Three kinds of fund share, one vault contract.** A token behind an adapter, a SEP-57 token with an identity verifier, or a classic asset whose issuer approves each trustline ([decision 0009](docs/decisions/0009-classic-regulated-assets.md)). The vault detects which from the fund's contract.
- **An exit into a stablecoin the holder has never held, with one signature.** The vault opens the missing trustline inside the exit ([CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md)). The account needs the 0.5 XLM of reserve this costs.
- **Exits for a custodian's client.** The holder can be a muxed address, for an account (`M…`) or, since Protocol 30, a contract (`W…`, [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)): the payment and the event carry the client's ID.

Two more choices matter, and others make them too: the fund's own on-chain rule decides who may sell, so there is no second allowlist to keep in step, and anyone can provide the liquidity or run the redemption.

| Similar project | What it does |
|---|---|
| [Curb](https://github.com/0xdopewilly/curb) (Stellar testnet, this hackathon) | The closest: a pool buys at NAV and anyone can run its redemptions. Built to liquidate loans backed by fund shares. |
| [ExitDesk](https://github.com/Des-works/exitdesk) (Stellar testnet, this hackathon) | A desk with its own allowlist buys at the lower of an oracle price and a DEX pool price. Its LPs leave with cash and shares. |
| [Sameday](https://github.com/JafetCHVDev/sameday) (Stellar testnet, this hackathon) | No vault: buyers the issuer approved quote a discount, and the shares go straight to them. |
| [Octarine](https://communityfund.stellar.org/submissions/recbRpXosPJ3lhhgr) ([code](https://github.com/mystic-finance/Stellar-RFQ), Stellar testnet) | Quotes and curated pools, at an oracle price minus a daily rate. The pool's manager books the redemption. |
| [Upshift](https://docs.upshift.finance/vault-architecture/stellar-vaults) | Runs yield vaults on Stellar. Its product for fund exits, [RWA Clear](https://docs.upshift.finance/product-types/upshift-rwa-clear), pays from an LP pool like Spillway; its documentation does not say that it runs on Stellar. |
| [Spiko's `InstantRedemption`](https://www.openzeppelin.com/news/spiko-instantredemption-audit) | The issuer's own cash buffer, meant for Ethereum only according to its audit (November 2026). |

Also in this field: [Strata](https://blog.bootnode.dev/posts/strata-rwa-vault-kit-stellar), a Stellar vault kit, and, on other networks, [Symbiotic Liquid Lane](https://symbiotic.fi/liquid-lane), [RedStone Settle](https://www.redstone.finance/settle), [Ondo Nexus](https://ondo.finance/nexus) and [Grove Basin](https://crypto.news/grove-launches-1-billion-liquidity-network-for-tokenized-treasury-funds/).

## On-chain evidence

Runs of 2026-12-22: the demo on eurSAFO's bytecode, the web app, and the same vault contract with the two other kinds of fund share. All contracts and transactions: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

| What it shows | Transaction |
|---|---|
| **Demo.** A holder sells 5,000 dEON and receives 5,090.63 ctEUR at NAV 1.020167 | [`9f99b701…`](https://stellar.expert/explorer/testnet/tx/9f99b701b119ed740f47fac6e502377d7e4b664af33a8c3565fced7010f6d402) |
| **Demo.** An exit is **refused**: the issuer revoked the holder's role (`NotEligible`, #2) | [`45e36bbb…`](https://stellar.expert/explorer/testnet/tx/45e36bbbbe3601fa58b0fa9f9ca3eb0170139aa47a1f7ab1552e83466d836816) |
| **Demo.** The vault's shares enter the fund's own `redeem`, are [burned](https://stellar.expert/explorer/testnet/tx/c1539700b5add9b482d2317d9e6b8ae50645a899e0409bd1d43cfc69a28c64bc) and [paid](https://stellar.expert/explorer/testnet/tx/787224cab92d8965eda0e4d484aea5223a01cd0dd743869102dd53061e795f89), and the money [reaches the vault](https://stellar.expert/explorer/testnet/tx/4592224dd6eee6b22400906043e15885025c096b46834340ab18f1dc5a373471) | [`47ee5f5c…`](https://stellar.expert/explorer/testnet/tx/47ee5f5ced2c41e985ac62a6856918280c4754a349f256b50a29e1d971ab9e82) |
| **Web app.** A visitor finishes a redemption alone: [sent](https://stellar.expert/explorer/testnet/tx/ec31a7ad7ff0d895f818841d1e3f76365d1c373dfa155fec09047e8d3c093c7c), [burned and paid](https://stellar.expert/explorer/testnet/tx/1ef9bfc44f02f89021018c5d2968d8733a62bbdb6d6a4b43ceab300452ad4326), collected | [`854b2e86…`](https://stellar.expert/explorer/testnet/tx/854b2e861a14e798a6fda448716b47faefe659d3e73917e9967191c88b4dd7e8) |
| **SEP-57 token.** Holder sells 5,000 dOVN and receives 4,990 tUSD | [`611e11d3…`](https://stellar.expert/explorer/testnet/tx/611e11d3e484a5d20d48dfc87c2b375d31cb47474a22fa3c42163733d79f064d) |
| **SEP-57 token.** Exit **refused**: the two NAV feeds are 0.5% apart (`NavDivergence`, #23) | [`b27e6cf9…`](https://stellar.expert/explorer/testnet/tx/b27e6cf93e8a1efc28afef7187c3052708413b30b6b5d26f5ade0a5b0e20d03c) |
| **SEP-57 token.** Exit paid to a custodian's client #1042 (muxed address) | [`71ae4f1a…`](https://stellar.expert/explorer/testnet/tx/71ae4f1a4e99e63d42c753b30be84a52cb4cf268a77656cc3f159f9ad08a4dc3) |
| **SEP-57 token.** The vault redeems with the issuer: 6,000.0006 tUSD for 6,000 dOVN | [`20871d5a…`](https://stellar.expert/explorer/testnet/tx/20871d5a48fa6474949f9bc2b7241e4d2ede4c6d64bb515d7d2735e3d0f5eed9) |
| **SEP-57 token.** LP deposited 20,000 tUSD and withdraws 20,012.0006 | [`bf62d193…`](https://stellar.expert/explorer/testnet/tx/bf62d1933cba0ce23b1d40a06e4e47c9f6a8cbca2e4421c64e14b775cff1c1a5) |
| **Classic asset.** One transaction takes 5,000 dGOV, **opens the ctUSD trustline** and pays 4,990 into it | [`304ba314…`](https://stellar.expert/explorer/testnet/tx/304ba3141f7012c0bbaa406c52f254c6a375e58fb50c7a2c88a9ffdf25be0bcd) |
| **Classic asset.** Exit **refused**: the issuer froze the holder (`NotEligible`, #2) | [`1525c19b…`](https://stellar.expert/explorer/testnet/tx/1525c19b4cd191e6a15a5b46621bcc37baf946a79d6969827eef78adb6aca0e5) |

**Long-lived contracts**, used by the web app and by a scheduled keeper:

| Contract | ID |
|---|---|
| `spillway-vault` for dEON (eurSAFO's bytecode and NAV; the web app opens on it) | [`CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM`](https://stellar.expert/explorer/testnet/contract/CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM) |
| `spillway-vault` for dOVN (SEP-57 token; second fund of the web app) | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) |
| `spillway-vault` for dGOV (classic asset; not in the web app) | [`CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU`](https://stellar.expert/explorer/testnet/contract/CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU) |

The dOVN vault has gone through full cycles with the simulated issuer, for example 3,700 dOVN redeemed for 3,702.83 tUSD ([`2ad86263…`](https://stellar.expert/explorer/testnet/tx/2ad86263a31674790a45bf24dcf5c516949c98460bcbcc87b74bee1b120c942a)).

**Which build runs where.** The demo, the tests and the dEON vault run the current code. The dOVN and dGOV vaults keep the builds they were deployed with ([`wasm/v1`](deployments/wasm/v1), [`wasm/v2`](deployments/wasm/v2)), so that their addresses and history stay. Those builds do not have the three improvements of [decision 0010](docs/decisions/0010-fee-release-redemption-size-weekends.md): exit fees released to LPs over time, protection of the redemption slots against dust, and a NAV age that ignores weekends.

## What's real vs simulated

| Part | Status | Notes |
|---|---|---|
| Vault ([`spillway-vault`](contracts/spillway-vault)) | **Real** | The product, on testnet. Not audited. |
| Web app ([`apps/web`](apps/web)), demo, keeper, tests, CI | **Real** | On testnet. The app covers the dEON and dOVN vaults, not dGOV. |
| dOVN fund share ([`mock-fund`](contracts/mock-fund)), KYC ([`mock-kyc`](contracts/mock-kyc)), compliance ([`mock-compliance`](contracts/mock-compliance)) | Simulated | A real OpenZeppelin RWA token with no fund behind it. On the long-lived deployment anyone can pass the KYC (`self_verify`, testnet only). |
| dGOV fund share | Simulated | A real classic asset with the three flags of a regulated issuer (approve, freeze, claw back), and no fund behind it. |
| Spiko adapter ([`spiko-adapter`](contracts/spiko-adapter)) | **Real** | Part of the product. We are not affiliated with Spiko, and it has not reviewed it. |
| dEON fund share | Real code, simulated fund | New testnet instances of the bytecode eurSAFO runs on mainnet. The fund has no assets, and we play the issuer (approvals, burns, payments): an ordinary account in the demo, the [`mock-operator`](contracts/mock-operator) contract on the long-lived deployment, where any visitor may call it. The NAV is eurSAFO's official one, copied from Spiko's and Chainlink's feeds. When a feed does not answer, the demo says so and uses the other one's NAV, or the one recorded on 2026-12-21. |
| NAV feeds (two [`nav-oracle`](contracts/nav-oracle) per fund) | Simulated | For dOVN and dGOV they grow at 4% a year. In the demo and the checks each feed has its own key; on the long-lived deployment one keeper key publishes both, so the check is real but the two sources are not independent. |
| Redemption desk ([`redemption-desk`](contracts/redemption-desk)) | Simulated | Pays at the next NAV, at most 10% of the fund per day. T+1 is shortened to 60 seconds; no business days or cut-off times. |
| Stablecoins tUSD ([`test-usd`](contracts/test-usd)), ctUSD and ctEUR ([`sac-faucet`](contracts/sac-faucet)) | Simulated | Faucet tokens. ctUSD and ctEUR are classic assets, as USDC and EURC are on Stellar. |

The keeper runs on GitHub Actions, which often starts scheduled jobs late or skips them. The three long-lived vaults therefore accept a NAV up to 7 days old instead of 26 hours ([decision 0008](docs/decisions/0008-live-nav-age.md)), and anyone can run the same redemption calls from the app's dashboard.

## What a real deployment needs

Spillway is not connected to any real fund. For the two largest families on Stellar:

- **Spiko's eurSAFO**: the code is ready and runs on its bytecode. What is missing is Spiko's decision to approve the vault and its adapter as holders. Being paid in a stablecoin is already foreseen: the fund's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) lets an investor choose USDC or EURC for its redemptions, an option the management company may suspend. The part we read does not say on which network. The same prospectus allows an adjusted NAV on days of heavy redemptions, up to 0.50% lower, which can cost LPs more than the 0.20% fee: [what that means](docs/ECONOMICS.md#swing-pricing-more-than-the-fee).
- **Franklin's BENJI** is a classic asset of the kind Spillway supports, but it is redeemed by KYC'd investors through Franklin's own channel, which a contract cannot use today.

So the first step is an **issuer** that accepts the vault as a holder and offers the exit to its clients, or a custodian that does so with the issuer's approval. Then: sponsored trustlines and fees for accounts without XLM, a second NAV source run by another party, USDC as the stablecoin, a multisig or timelocked admin, an audit.

## Build and test

Contracts need Rust (stable, target `wasm32v1-none`) and Stellar CLI 30.0.1; all commands are in [`AGENTS.md`](AGENTS.md). To rebuild the committed Wasm byte for byte, use `rustc` 1.100.0 on Windows, as CI does: on Linux three of the ten files differ.

```sh
(cd contracts && cargo test)    # 184 tests, about 3 minutes once built
npm test                        # keeper decisions, live vault addresses, web app logic and screens
npm run check:sep57             # the same vault with a SEP-57 fund token: about 4 minutes on testnet
npm run check:classic           # the same vault with a classic asset: about 4 minutes on testnet
```

- **Unit and integration tests**: every guard, error and role; the vault against the whole simulated environment, for the three kinds of fund.
- **Property tests and fuzzing** on one random model, in which the NAV stays or rises: after every operation, the LP share price has not fallen (beyond the desk's own rounding), LPs cannot claim more than the vault owns, and every payment equals its quote. A new LP never gains from a deposit and withdrawal around someone else's exit.
- **Tests with a falling NAV**, up to the 0.50% a real prospectus allows: LPs share the loss in proportion to their shares, a withdrawal queued before the fall keeps its amount, and a larger fall stops exits.
- **Browser test** (Playwright) against live testnet: a new visitor becomes a holder, sells to the vault and finishes the redemption. It depends on a public network, so it runs [on its own](.github/workflows/browser.yml), not on every push.
- **[CI](.github/workflows/ci.yml)** on every push: format, lints as errors, all tests, release build compared with the committed Wasm, two minutes of fuzzing, web tests and build.

## Repository

```
contracts/     Rust workspace: spillway-vault and spiko-adapter (the product), the simulated funds, tests, fuzzing
apps/web/      web app (Vite, React, Stellar Wallets Kit), published on GitHub Pages
packages/      TypeScript clients generated from the contracts
scripts/       demo, checks, keeper, deployment
deployments/   contract IDs (testnet.json) and the deployed Wasm
docs/          architecture, security model, economics, decisions, deployments
```

**Words used here.** *NAV*: the value of one fund share, published by the issuer each business day. *T+1*: paid one business day later. *dOVN*, *dGOV*, *dEON*: the three simulated funds. *tUSD*, *ctUSD*, *ctEUR*: their test stablecoins. *spLP*: a share of the vault. *Keeper*: anyone who calls the redemption functions. *Trustline*: the entry a Stellar account needs before it can receive a classic asset.

MIT, see [`LICENSE`](LICENSE). Built on [OpenZeppelin Stellar Contracts](https://github.com/OpenZeppelin/stellar-contracts) (pinned to an unreleased commit, the first on `soroban-sdk` 30: [decision 0001](docs/decisions/0001-openzeppelin-version.md)) and the Stellar [Rust](https://github.com/stellar/rs-soroban-sdk) and [JavaScript](https://github.com/stellar/js-stellar-sdk) SDKs.
