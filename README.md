# Spillway

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml)

**Instant exits for gated tokenized funds on Stellar.**

Only approved wallets may hold the shares of a tokenized money-market fund, so they cannot be sold on a market: the way out is the issuer's redemption, paid the next business day. Spillway is a vault the issuer approves as one more holder. It buys the shares at once, at the fund's NAV minus 0.20%, then redeems them with the issuer on the fund's normal schedule. A company can also pay a supplier straight from its shares, on a Sunday if needed. The people who fund the vault earn the fee, plus the fund's yield while the shares wait.

> **Status: hackathon MVP on Stellar testnet** (Stellar Hacks: Full Orbit, December 2026). The vault is the product. No tokenized money-market fund exists on testnet, so the fund, its issuer and the stablecoin are **simulated**: see [What's real vs simulated](#whats-real-vs-simulated).

## How to run

**In the browser: one link, three clicks, no wallet.** Open [the exit page](https://w0lfyo.github.io/spillway/#/exit?fund=deon), then:

1. **Start with a demo account.** The page makes a throwaway testnet key and funds it.
2. **Get 10,000 dEON.** The simulated issuer approves you and gives you test fund shares.
3. **Sell to Spillway.** The vault pays you test euros in that same transaction, at the official NAV of eurSAFO, [the largest tokenized fund on Stellar](docs/DEMAND.md#who-these-holders-are), minus 0.20%.

dEON is a fund we simulate, with no assets, and we are not affiliated with Spiko, eurSAFO's issuer. To see the vault get its money back from the issuer, follow *Finish that redemption yourself*. To pay an invoice from fund shares, open [Pay from the fund](https://w0lfyo.github.io/spillway/#/pay): two clicks, and the paying company holds no XLM.

**In a terminal: one command.** It needs Node.js 22.12 or later; no wallet, no Rust, no secret.

```sh
git clone https://github.com/W0lfyo/spillway.git && cd spillway
npm install
npm run demo    # about 5 minutes, 43 testnet transactions
```

The demo deploys a vault and a fund that runs **eurSAFO's own contract code**, then goes through the whole story: a deposit, an exit the vault refuses (on purpose, on chain), an exit it pays, a supplier paid from fund shares, the redemption with the issuer, the liquidity provider's profit. It prints an explorer link per transaction.

| Instant exit | Vault dashboard |
|---|---|
| [![Instant exit screen: amount to sell, estimated payout, eligibility and guard checks](docs/screenshots/exit.jpg)](https://w0lfyo.github.io/spillway/#/exit?fund=deon) | [![Vault dashboard: total assets, free liquidity, guard status, redemptions at the issuer](docs/screenshots/vault.jpg)](https://w0lfyo.github.io/spillway/#/vault?fund=deon) |

## Evidence by judging criterion

| Criterion | What you can check |
|---|---|
| **Working product** | The [live app](https://w0lfyo.github.io/spillway/#/exit?fund=deon), `npm run demo`, and the [transactions](#on-chain-evidence). |
| **Innovation** | The vault buys from, and redeems with, a fund that runs [eurSAFO's own bytecode](#what-is-different). What similar projects do: [the table](#what-is-different). |
| **Market fit** | `npm run demand` reads Stellar mainnet: 64% of eurSAFO's redemptions had already been paid at once by somebody ([DEMAND.md](docs/DEMAND.md)). What it costs, and when not to use us: [ECONOMICS.md](docs/ECONOMICS.md). |
| **Code quality** | 202 Rust tests with property tests, and fuzzing, in [CI](.github/workflows/ci.yml) on every push. CI also rebuilds the contracts and compares them, byte for byte, with [`deployments/wasm`](deployments/wasm). [Security model](docs/SECURITY.md), [decisions](docs/decisions). |

## Who it is for

**A platform or custodian that holds fund shares for companies, and must hand them cash when the issuer is closed.** Payment platforms already place their clients' idle cash in these funds: [Fipto](https://capitalpioneer.co.uk/news/fipto-and-spiko-bring-fund-yield-to-stablecoin-balances) does it with Spiko, and gets the money back "within one to two business days" (a public example, not a client of ours). The platform runs the accounts, so it can offer the exit in its own product.

**Holders do use instant exits where one is offered.** We measured it on Stellar mainnet, from 15 to 22 December 2026. The reading of the transfers is ours; Spiko does not document it:

- Spiko pays euro holders at once, for free, up to [€500,000 a day](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), into a bank account. **64% of eurSAFO's 2,174 redemptions had gone through that service**, 45% of the withdrawals started outside office hours. In the funds without it: 1 redemption of 147.
- **Spillway fits what that service leaves out:** amounts above the limit (**€86.5M of the €144.7M** redeemed that week), the funds in dollars, pounds and francs, and holders who want a stablecoin on Stellar instead of a bank transfer.

**What speaks against us.** That service costs its clients about 0.01%; we charge 0.20%, too much for someone who can wait one night or use an overdraft. RedStone writes that ["T+1 Treasury holders rarely pay for speed"](https://www.redstone.finance/blog/tokenized-does-not-mean-instantly-redeemable/). SWEEP, a fund on Stellar, redeems in PYUSD [at any hour while its own cash lasts](https://digitalmoneytimes.com/2026/12/06/sweep-stellar-pyusd-redemption-terms/). And no issuer, holder or LP has committed to using Spillway yet. [ECONOMICS.md](docs/ECONOMICS.md) compares prices and says when not to use it.

Enzo Eynard, who worked on tokenized funds during an internship, gave us his personal opinion in a call on 22 December 2026, quoted with his permission (our translation): "There is a need, and it is what makes Spiko's success today." He added that issuers do it "in-house, for their own fund", that large funds are starting to build it themselves, and that a launch in France would need licences.

The wider problem: [RedStone's October 2026 research](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) finds that 83% of the RWA value on Stellar has no on-chain market.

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
2. **Redemption** (`submit_redemptions`, `settle`). Anyone can send the vault's shares to the issuer's desk and collect the money, which can only go back to the vault.
3. **Liquidity** (`deposit`, `redeem`, `request_withdraw`, `claim`). An ERC-4626 vault (OpenZeppelin). When its cash is at the desk, LPs queue: the amount is fixed at the request and paid first in, first out.

4. **Payment** (`fund-pay`). A company names a supplier, an exact amount and an invoice. In one transaction, with one signature, the contract sells just enough shares to the vault and sends the supplier that amount. An invoice cannot be paid twice, and the company's platform can pay the network fee ([decision 0012](docs/decisions/0012-pay-from-the-fund.md)).

A guardian can pause deposits and exits, never withdrawals. The vault has no function that lets its admin take funds, and no upgrade function. The admin sets the risk parameters without a delay: the fee, the NAV's age, its jump and the gap between the two feeds have fixed maximums, the exit caps have none. On the long-lived deployment the same key also administers the simulated NAV feeds, so there it has to be trusted. More: [architecture](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md).

## What is different

Paying a holder early and redeeming the shares later is not a new idea. This is what Spillway does that we did not find in the public documents and code of the projects below, read on 22 December 2026:

- **It runs on eurSAFO's own contract code.** The demo deploys the exact bytecode of the fund's token, permission manager and redemption contract, and a vault that buys, redeems and gets paid through them, at eurSAFO's official NAV. These contracts follow no shared standard, so a small [adapter](contracts/spiko-adapter) translates ([decision 0011](docs/decisions/0011-spiko-adapter.md)).
- **Three kinds of fund share, one vault contract:** a token behind an adapter, a SEP-57 token, or a classic asset whose issuer approves each trustline ([decision 0009](docs/decisions/0009-classic-regulated-assets.md)). The vault detects which.
- **An exit into a stablecoin the holder has never held, with one signature.** The vault opens the missing trustline inside the exit ([CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md)).
- **An exact payment out of fund shares.** The caller gives the invoice amount, and the contract finds the shares at the guarded NAV. It is a twist on known parts: Tenor and afterhours answer the same need with a loan, and [Ballast](https://github.com/DevTobis/ballast) and Octarine can send a sale's proceeds to another address.
- **Exits for a custodian's client.** The holder can be a muxed address (`M…` or, since Protocol 30, `W…`, [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)): the payment and the event carry the client's ID.

| Similar project | What it does |
|---|---|
| [Curb](https://github.com/0xdopewilly/curb) (this hackathon) | The closest: a pool buys at NAV, for 0.04 to 0.34%, and anyone can run its redemptions. Built to liquidate loans backed by fund shares. |
| [ExitDesk](https://github.com/Des-works/exitdesk) (this hackathon) | A desk with its own allowlist buys at the lower of an oracle price and a DEX pool price. |
| [Sameday](https://github.com/JafetCHVDev/sameday) (this hackathon) | No vault: buyers the issuer approved quote a discount, and the shares go straight to them. |
| [Unqueue](https://github.com/useriousstuffs/unqueue) (this hackathon) | A receipt for shares waiting to be redeemed, which can be sold at a discount. |
| [afterhours](https://github.com/phoenix-2203/afterhours), [Tenor](https://github.com/Cyberking99/tenor) (this hackathon) | Cash when the fund is closed, by a loan against the shares instead of a sale. |
| [Octarine](https://communityfund.stellar.org/submissions/recbRpXosPJ3lhhgr) ([code](https://github.com/mystic-finance/Stellar-RFQ), testnet) | Quotes and curated pools, at an oracle price minus a daily rate. |
| [Spiko's `InstantRedemption`](https://www.openzeppelin.com/news/spiko-instantredemption-audit) | The issuer's own cash buffer, meant for Ethereum only according to its audit (November 2026). |

We searched the READMEs of 858 public repositories that mention this hackathon by keyword; others may be missing. Also in this field: [Strata](https://blog.bootnode.dev/posts/strata-rwa-vault-kit-stellar) and [Upshift](https://docs.upshift.finance/vault-architecture/stellar-vaults) on Stellar, [Symbiotic Liquid Lane](https://symbiotic.fi/liquid-lane), [RedStone Settle](https://www.redstone.finance/settle), [Ondo Nexus](https://ondo.finance/nexus) and [Grove Basin](https://crypto.news/grove-launches-1-billion-liquidity-network-for-tokenized-treasury-funds/) elsewhere.

## What a real deployment needs

Spillway is not connected to any real fund. For eurSAFO the code is ready; what is missing is Spiko's decision to approve the vault and its adapter as holders. Being paid in a stablecoin is foreseen: the fund's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) lets an investor choose USDC or EURC, an option the management company may suspend. It also allows an adjusted NAV on days of heavy redemptions, up to 0.50% lower, which can cost LPs more than the fee: [what that means](docs/ECONOMICS.md#swing-pricing-more-than-the-fee). Franklin's BENJI is a classic asset of the kind Spillway supports, but it is redeemed through Franklin's own channel, which a contract cannot use today.

After an issuer's agreement: a second NAV source run by another party, USDC or EURC as the stablecoin, a multisig or timelocked admin, licences, an audit.

## On-chain evidence

Runs of 2026-12-22, on testnet. All contracts and transactions: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

| What it shows | Transaction |
|---|---|
| **Demo.** A holder sells 5,000 dEON and receives 5,090.63 ctEUR at NAV 1.020167 | [`e0f430ea…`](https://stellar.expert/explorer/testnet/tx/e0f430ead8a22c98474080d54928aa7c96cfb1fdd37b0c9b5d5957c9fbc7d766) |
| **Demo.** A company with 0 XLM pays a supplier **exactly 500 ctEUR** out of its fund shares, with one signature; another account pays the network fee | [`74407e23…`](https://stellar.expert/explorer/testnet/tx/74407e234d7fd975ce02ddabcf1af372ea314a46ee0216bf398e02ca3349309f) |
| **Demo.** An exit is **refused**: the issuer revoked the holder's role (`NotEligible`, #2) | [`21007910…`](https://stellar.expert/explorer/testnet/tx/21007910d539766ad77bc33e69010868a64713c9b3aea28d407f7ebbf4832b8e) |
| **Demo.** The vault's shares enter the fund's own `redeem`, are [burned](https://stellar.expert/explorer/testnet/tx/7646f6aa798d61de4be3e9bd45f5af97a836fe1743fc2ccb59f30958fb0df2c6) and [paid](https://stellar.expert/explorer/testnet/tx/5632b2d7778ed30ee9ceee3b7710c7c7838fff162f3af19523a5ff790233779e), and the money [reaches the vault](https://stellar.expert/explorer/testnet/tx/4e9d339e3eaa37e89b4fbc6a2a02178fe8cf4a147f8e9d519ec5cb9cd4bf7363) | [`272d249f…`](https://stellar.expert/explorer/testnet/tx/272d249f17a5f222734e19377da13cfc8fd17a8b504af7dd377dfd63914fac46) |
| **Web app.** A visitor finishes a redemption alone: [sent](https://stellar.expert/explorer/testnet/tx/ec31a7ad7ff0d895f818841d1e3f76365d1c373dfa155fec09047e8d3c093c7c), [burned and paid](https://stellar.expert/explorer/testnet/tx/1ef9bfc44f02f89021018c5d2968d8733a62bbdb6d6a4b43ceab300452ad4326), collected | [`854b2e86…`](https://stellar.expert/explorer/testnet/tx/854b2e861a14e798a6fda448716b47faefe659d3e73917e9967191c88b4dd7e8) |
| **SEP-57 token** (dOVN, a second simulated fund). Holder sells 5,000 shares and receives 4,990 tUSD | [`611e11d3…`](https://stellar.expert/explorer/testnet/tx/611e11d3e484a5d20d48dfc87c2b375d31cb47474a22fa3c42163733d79f064d) |
| **SEP-57 token.** Exit **refused**: the two NAV feeds are 0.5% apart (`NavDivergence`, #23) | [`b27e6cf9…`](https://stellar.expert/explorer/testnet/tx/b27e6cf93e8a1efc28afef7187c3052708413b30b6b5d26f5ade0a5b0e20d03c) |
| **SEP-57 token.** Exit paid to a custodian's client #1042 (muxed address) | [`71ae4f1a…`](https://stellar.expert/explorer/testnet/tx/71ae4f1a4e99e63d42c753b30be84a52cb4cf268a77656cc3f159f9ad08a4dc3) |
| **SEP-57 token.** LP deposited 20,000 tUSD and withdraws 20,012.0006 | [`bf62d193…`](https://stellar.expert/explorer/testnet/tx/bf62d1933cba0ce23b1d40a06e4e47c9f6a8cbca2e4421c64e14b775cff1c1a5) |
| **Classic asset** (dGOV, a third one). One transaction takes 5,000 shares, **opens the ctUSD trustline** and pays 4,990 into it | [`304ba314…`](https://stellar.expert/explorer/testnet/tx/304ba3141f7012c0bbaa406c52f254c6a375e58fb50c7a2c88a9ffdf25be0bcd) |

**Long-lived contracts**, used by the web app and by a scheduled keeper:

| Contract | ID |
|---|---|
| `spillway-vault` for dEON (eurSAFO's bytecode and NAV; the web app opens on it) | [`CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM`](https://stellar.expert/explorer/testnet/contract/CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM) |
| `fund-pay` for dEON (pays suppliers through that vault) | [`CBYN24DLCFTBP7PE3CMM44ZM5ZLUJG7GGA3GJI7FGBKLDFC4MPE2PH7X`](https://stellar.expert/explorer/testnet/contract/CBYN24DLCFTBP7PE3CMM44ZM5ZLUJG7GGA3GJI7FGBKLDFC4MPE2PH7X) |
| `spillway-vault` for dOVN (SEP-57 token; second fund of the web app) | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) |
| `spillway-vault` for dGOV (classic asset; not in the web app) | [`CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU`](https://stellar.expert/explorer/testnet/contract/CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU) |

**Which build runs where.** The demo, the tests and the dEON vault run the current code. The dOVN and dGOV vaults keep the builds they were deployed with ([`wasm/v1`](deployments/wasm/v1), [`wasm/v2`](deployments/wasm/v2)), so that their addresses and history stay. Those builds lack the three improvements of [decision 0010](docs/decisions/0010-fee-release-redemption-size-weekends.md): exit fees released to LPs over time, protection of the redemption slots against dust, and a NAV age that ignores weekends.

## What's real vs simulated

| Part | Status | Notes |
|---|---|---|
| Vault ([`spillway-vault`](contracts/spillway-vault)), Spiko adapter ([`spiko-adapter`](contracts/spiko-adapter)), supplier payments ([`fund-pay`](contracts/fund-pay)) | **Real** | The product, on testnet. Not audited, and not reviewed by Spiko. |
| Web app, demo, keeper, tests, CI | **Real** | The app covers the dEON and dOVN vaults, not dGOV. |
| dEON fund share | Real code, simulated fund | New testnet instances of the bytecode eurSAFO runs on mainnet, with no assets. We play the issuer (approvals, burns, payments): an ordinary account in the demo, the [`mock-operator`](contracts/mock-operator) contract on the long-lived deployment, where any visitor may call it. |
| dEON's NAV | Real value, copied | eurSAFO's official NAV, from Spiko's and Chainlink's feeds on other networks. When a feed does not answer, the demo says so and uses the other one's NAV, or the one recorded on 2026-12-21. |
| dOVN and dGOV: shares, KYC, NAV (4% a year), [redemption desk](contracts/redemption-desk) | Simulated | A real OpenZeppelin RWA token and a real classic asset, with no fund behind them. On the long-lived deployment anyone can pass the KYC. |
| Second NAV source | Simulated | In the demo each feed has its own key. On the long-lived deployment one keeper key publishes both, so the check is real but the two sources are not independent. |
| T+1 | Shortened | To 60 seconds, with no business days or cut-off times. |
| Stablecoins tUSD, ctUSD, ctEUR | Simulated | Faucet tokens. ctUSD and ctEUR are classic assets, as USDC and EURC are on Stellar. |

The keeper runs on GitHub Actions, which often skips scheduled jobs. The long-lived vaults therefore accept a NAV up to 7 days old instead of 26 hours ([decision 0008](docs/decisions/0008-live-nav-age.md)).

## Build and test

Contracts need Rust (target `wasm32v1-none`) and Stellar CLI 30.0.1; all commands are in [`AGENTS.md`](AGENTS.md). **To rebuild the committed Wasm byte for byte, use `rustc` 1.100.0 on Windows**, as CI does: on Linux some files differ.

```sh
(cd contracts && cargo test)    # 202 tests, about 3 minutes once built
npm test                        # keeper decisions, live vault addresses, web app logic and screens
npm run check:sep57             # the same vault with a SEP-57 fund token: about 4 minutes on testnet
npm run check:classic           # the same vault with a classic asset: about 4 minutes on testnet
```

- **Unit and integration tests**: every guard, error and role; the vault against the whole simulated environment, for the three kinds of fund, and with a NAV that falls by up to the 0.50% a real prospectus allows.
- **Property tests and fuzzing** on one random model, with a NAV that rises and falls: after every operation, the LPs have lost exactly the fall of the shares held and nothing else (beyond the desk's own rounding), they cannot claim more than the vault owns, and every payment equals its quote.
- **Browser test** (Playwright) against live testnet: a new visitor becomes a holder, sells to the vault and finishes the redemption; a company without XLM pays an invoice, once. It runs [on its own](.github/workflows/browser.yml), not on every push.

## Repository

```
contracts/     Rust workspace: spillway-vault, spiko-adapter and fund-pay (the product), the simulated funds, tests, fuzzing
apps/web/      web app (Vite, React, Stellar Wallets Kit), published on GitHub Pages
packages/      TypeScript clients generated from the contracts
scripts/       demo, checks, keeper, deployment
deployments/   contract IDs (testnet.json) and the deployed Wasm
docs/          architecture, security model, economics, decisions, deployments
```

**Words used here.** *NAV*: the value of one fund share, published by the issuer each business day. *T+1*: paid one business day later. *spLP*: a share of the vault. *Keeper*: anyone who calls the redemption functions. *Trustline*: the entry a Stellar account needs before it can receive a classic asset.

MIT, see [`LICENSE`](LICENSE). Built on [OpenZeppelin Stellar Contracts](https://github.com/OpenZeppelin/stellar-contracts) ([pinned](docs/decisions/0001-openzeppelin-version.md)) and the Stellar [Rust](https://github.com/stellar/rs-soroban-sdk) and [JavaScript](https://github.com/stellar/js-stellar-sdk) SDKs.
