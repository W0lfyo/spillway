# Spillway

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml)

**Pay an invoice straight from a tokenized fund on Stellar. Even on a Sunday.**

**Who it is for:** payment platforms that keep companies' cash in a tokenized money-market fund, a fund of very short-term debt whose shares are tokens. When such a company must pay a supplier today, its cash is locked. Only wallets approved by the fund's issuer may hold the shares, so there is no market to sell them on, and the issuer pays the next business day (T+1). [83% of the value of tokenized real-world assets on Stellar](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) has no on-chain market.

**What it does:** the company signs once, and its supplier receives the exact amount in a stablecoin. Behind the payment is a vault, a contract the issuer approves as one more holder. It buys just enough shares at once, at the fund's official price per share (its NAV, net asset value) minus 0.20%, then redeems them with the issuer on the normal schedule. The liquidity providers (LPs) who fund the vault earn the fee, plus the fund's yield while the shares wait.

> **Status: hackathon MVP on testnet, Stellar's test network** (Stellar Hacks: Full Orbit, December 2026). **The fund is a simulated copy, with no assets.** It runs the contract code of eurSAFO, [the largest tokenized fund on Stellar](docs/DEMAND.md#who-these-holders-are), but **we are not affiliated with Spiko**, which issues eurSAFO. We also simulate the issuer and the stablecoin: see [What's real vs simulated](#whats-real-vs-simulated).

## How to run

**In the browser: one link, two clicks, no wallet.** Open [Pay from the fund](https://w0lfyo.github.io/spillway/#/pay), then:

1. **Create the demo company.** The page makes throwaway testnet accounts: a company with 10,000 dEON (shares of our copy of the fund) and no XLM (the coin that pays Stellar's fees), its payment platform, and a supplier.
2. **Pay 500.00 ctEUR** (our test euro). One transaction sells just enough shares to the vault, and the supplier receives exactly 500.

The vault also buys shares for cash: [three clicks](https://w0lfyo.github.io/spillway/#/exit?fund=deon) sell 1,000 dEON. Then follow *Finish that redemption yourself* to see the vault get its money back from the issuer. The price is our last copy of eurSAFO's official NAV.

The public vault buys at most 250,000 ctEUR a day from all visitors together. If the cap is used up, the app says so until 00:00 UTC; `npm run demo` deploys its own vault.

**In a terminal: one command.** It needs Node.js 22.12 or later; no wallet, no Rust, no secret.

```sh
git clone https://github.com/W0lfyo/spillway.git && cd spillway
npm install
npm run demo    # about 5 minutes, 43 testnet transactions
```

It deploys a vault and a fund on **eurSAFO's own contract code**, then plays the whole story, with an explorer link per transaction: a supplier paid, an exit refused on purpose, the redemption with the issuer, the LP's profit.

| Pay from the fund | Instant exit | Vault dashboard |
|---|---|---|
| [![Payment screen: an invoice of exactly 500 ctEUR paid out of fund shares, by a company with 0 XLM](docs/screenshots/pay.jpg)](https://w0lfyo.github.io/spillway/#/pay) | [![Instant exit screen: amount to sell, estimated payout, eligibility and guard checks](docs/screenshots/exit.jpg)](https://w0lfyo.github.io/spillway/#/exit?fund=deon) | [![Vault dashboard: total assets, free liquidity, guard status, redemptions at the issuer](docs/screenshots/vault.jpg)](https://w0lfyo.github.io/spillway/#/vault?fund=deon) |

## Why not the issuer's own service, or a similar project?

Spiko already pays euro holders at once, for free, up to €500,000 a day and into a bank account. Spillway is for larger amounts, funds in dollars, pounds and francs, and holders who want a stablecoin.

The closest project is [Afterhours](https://github.com/Dotman-Bei/afterhours), by Dotman-Bei: a vault funded by LPs and authorized by the issuer, for 0.10%, on a mock fund. Spillway adds the real bytecode of eurSAFO and the payment of an invoice at its exact amount ([comparison](#what-is-different)).

## Evidence by judging criterion

| Criterion | What you can check |
|---|---|
| **Working product** | The [live app](https://w0lfyo.github.io/spillway/#/pay), `npm run demo`, and the [transactions](#on-chain-evidence). |
| **Innovation** | [What we did not find elsewhere](#what-is-different), and what similar projects do. |
| **Market fit** | `npm run demand` reads Stellar mainnet: 64% of eurSAFO's redemptions had already been paid at once by somebody ([DEMAND.md](docs/DEMAND.md)). `npm run replay` plays that week's large orders against vaults of several sizes ([ECONOMICS.md](docs/ECONOMICS.md#a-real-week-replayed)). |
| **Code quality** | 207 Rust tests with property tests, and fuzzing, in [CI](.github/workflows/ci.yml) on every push. CI also rebuilds the contracts and compares them, byte for byte, with [`deployments/wasm`](deployments/wasm). [Security model](docs/SECURITY.md), [decisions](docs/decisions). |

## Is there a need?

**Payment platforms already place their clients' idle cash in these funds.** [Fipto](https://capitalpioneer.co.uk/news/fipto-and-spiko-bring-fund-yield-to-stablecoin-balances) does it with Spiko, and gets the money back "within one to two business days" (a public example, not a client of ours).

**Holders do use instant exits where one is offered.** We measured it on Stellar mainnet, from 15 to 22 December 2026. The reading of the transfers is ours; Spiko does not document it.

- **64% of eurSAFO's 2,174 redemptions had gone through [Spiko's instant service](https://docs.spiko.io/documentation/account_management/deposits_withdrawals).** In the funds without it: 1 redemption of 147.
- **€86.5M of the €144.7M** redeemed that week was above that service's limit.
- **Size matters.** Had all those holders come, a €10M vault could have bought 26% of the €86.5M, and a €50M vault 87% (our calculation).

**What speaks against us.** That service costs its clients about 0.01%, and Afterhours charges 0.10%; we charge 0.20%, too much for someone who can wait one night. RedStone writes that ["T+1 Treasury holders rarely pay for speed"](https://www.redstone.finance/blog/tokenized-does-not-mean-instantly-redeemable/). SWEEP, a fund on Stellar, redeems in PYUSD [at any hour while its own cash lasts](https://digitalmoneytimes.com/2026/12/06/sweep-stellar-pyusd-redemption-terms/). And no issuer, holder or LP has committed to using Spillway yet. [ECONOMICS.md](docs/ECONOMICS.md#when-not-to-use-spillway) says when not to use it.

**Two outside opinions**, personal, given on 22 December 2026 and quoted with permission (our translation). Neither is a commitment.

- **Cyprien Gibault**, blockchain and smart contract engineer, wrote that instant redemption is "very interesting, notably for the corporate use cases Spiko targets". On the price he separates two cases: for a placement of a few hours or a weekend, 0.20% is "prohibitive"; for a holder with an urgent need of cash, "one is much less particular about fees". He also named a risk we have added to the [security model](docs/SECURITY.md#known-limits): a hacked fund that mints shares backed by nothing.
- **Enzo Eynard**, who worked on tokenized funds during an internship, told us in a call: "There is a need, and it is what makes Spiko's success today." He added that issuers do it "in-house, for their own fund", that large funds are starting to build it themselves, and that a launch in France would need licences.

## How it works

```
              fund shares                          fund shares
  holder ────────────────────────►  Spillway  ───────────────────►  issuer's
         ◄────────────────────────    vault   ◄───────────────────  redemption desk
          stablecoin now: NAV − 0.20%  ▲  │     stablecoin at T+1, at the next NAV
                                       │  ▼
                                       LPs: deposit stablecoin, hold shares of the vault
```

1. **Payment** (`fund-pay`). A company names a supplier, an exact amount and an invoice. With one signature, the contract sells just enough shares to the vault and sends the supplier that amount. An invoice cannot be paid twice, and the company's platform can pay the network fee ([decision 0012](docs/decisions/0012-pay-from-the-fund.md)).
2. **Exit** (`instant_exit`). In one transaction the vault checks that the fund itself accepts the holder, that the NAV is fresh, has not jumped and agrees with a second feed, that the exit is within the caps and the free cash, and pays.
3. **Redemption** (`submit_redemptions`, `settle`). Anyone can send the vault's shares to the issuer's desk and collect the money, which can only go back to the vault.
4. **Liquidity** (`deposit`, `redeem`, `request_withdraw`, `claim`). A standard ERC-4626 vault (OpenZeppelin): LPs hold its shares, spLP. When its cash is at the desk, LPs queue: the amount is fixed at the request and paid first in, first out.

A guardian can pause deposits and exits, never withdrawals. The admin cannot take funds or upgrade the vault, but sets the risk parameters without a delay, and on the long-lived deployment the same key administers the simulated NAV feeds: there it has to be trusted. More: [architecture](docs/ARCHITECTURE.md), [security model and known limits](docs/SECURITY.md).

## What is different

Buying shares early and redeeming them later is not new. Here is what we did not find in the public documents and code of the projects below, read on 22 December 2026:

- **It runs on eurSAFO's own contract code.** The vault buys, redeems and gets paid through the exact bytecode of the fund's token, permission manager and redemption contract. They follow no shared standard, so a small [adapter](contracts/spiko-adapter) translates ([decision 0011](docs/decisions/0011-spiko-adapter.md)).
- **Three kinds of fund share, one vault contract:** a token behind an adapter, a token of Stellar's standard for regulated assets (SEP-57), or a classic asset whose issuer approves each trustline ([decision 0009](docs/decisions/0009-classic-regulated-assets.md)).
- **An exit into a stablecoin the holder has never held, with one signature.** The vault opens the missing trustline (an account's opt-in to an asset) inside the exit ([CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md)).
- **An exact payment out of fund shares.** It is a twist on known parts: Tenor and phoenix-2203's afterhours answer the same need with a loan, and [Ballast](https://github.com/DevTobis/ballast) and Octarine can send a sale's proceeds to another address.
- **Exits for a custodian's client.** The holder can be a muxed address (`M…` or, since Protocol 30, `W…`, [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)): the payment and the event carry the client's ID.

| Similar project | What it does |
|---|---|
| [Afterhours](https://github.com/Dotman-Bei/afterhours), by Dotman-Bei (this hackathon) | The closest: LPs fund a desk the issuer authorizes. It buys at a guarded NAV minus 0.10% and refills through the issuer's redemption. Also run once with Circle's test USDC. |
| [Sluice](https://github.com/rebelchain/sluice) (this hackathon) | An exit by auction: the discount grows from 0.5% to 8% until a buyer takes the shares. |
| [Curb](https://github.com/0xdopewilly/curb) (this hackathon) | A pool buys at NAV, for 0.04 to 0.34%, and anyone can run its redemptions. Built to liquidate loans backed by fund shares. |
| [ExitDesk](https://github.com/Des-works/exitdesk) (this hackathon) | A desk with its own allowlist buys at the lower of an oracle price and a DEX pool price. |
| [Sameday](https://github.com/JafetCHVDev/sameday) (this hackathon) | No vault: buyers the issuer approved quote a discount, and the shares go straight to them. |
| [Unqueue](https://github.com/useriousstuffs/unqueue) (this hackathon) | A receipt for shares waiting to be redeemed, which can be sold at a discount. |
| [afterhours](https://github.com/phoenix-2203/afterhours), by phoenix-2203, and [Tenor](https://github.com/Cyberking99/tenor) (this hackathon) | A loan against the shares instead of a sale. |
| [Octarine](https://communityfund.stellar.org/submissions/recbRpXosPJ3lhhgr) ([code](https://github.com/mystic-finance/Stellar-RFQ), testnet) | Quotes and curated pools, at an oracle price minus a daily rate. |
| [Spiko's `InstantRedemption`](https://www.openzeppelin.com/news/spiko-instantredemption-audit) | The issuer's own cash buffer, meant for Ethereum only according to its audit (November 2026). |

We found these by keyword searches of the public repositories that mention this hackathon, and by web searches; others may be missing. Also in this field: [Strata](https://blog.bootnode.dev/posts/strata-rwa-vault-kit-stellar) and [Upshift](https://docs.upshift.finance/vault-architecture/stellar-vaults) on Stellar, [Symbiotic Liquid Lane](https://symbiotic.fi/liquid-lane), [RedStone Settle](https://www.redstone.finance/settle), [Ondo Nexus](https://ondo.finance/nexus) and [Grove Basin](https://crypto.news/grove-launches-1-billion-liquidity-network-for-tokenized-treasury-funds/) elsewhere.

## What a real deployment needs

Spillway is not connected to any real fund. For eurSAFO, the missing step is Spiko's decision to approve the vault and its adapter as holders. The fund's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) lets an investor choose to be paid in USDC or EURC, an option the management company may suspend. It also allows a NAV lowered by up to 0.50% on days of heavy redemptions, which [can cost LPs more than the fee](docs/ECONOMICS.md#swing-pricing-more-than-the-fee).

After an issuer's agreement: a second NAV source run by another party, USDC or EURC as the stablecoin, a multisig or timelocked admin, licences, an audit.

## On-chain evidence

Runs of 2026-12-22, on testnet; the "Demo" lines come from one run of `npm run demo`. All contracts and transactions: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

| What it shows | Transaction |
|---|---|
| **Demo.** A company with 0 XLM pays a supplier **exactly 500 ctEUR** out of its fund shares, with one signature; another account pays the network fee | [`8899e299…`](https://stellar.expert/explorer/testnet/tx/8899e29943517a894d6cd89726755ef5035dc7d3c92401af594d2d4ce9747053) |
| **Demo.** A holder sells 5,000 dEON and receives 5,091.02 ctEUR at NAV 1.020245 | [`b9962bcc…`](https://stellar.expert/explorer/testnet/tx/b9962bccac4c33f5d9ab903cca75ac314f89a71b3ac864843462eba12c7b5794) |
| **Demo.** An exit is **refused**: the issuer revoked the holder's role (`NotEligible`, #2) | [`01e14cd3…`](https://stellar.expert/explorer/testnet/tx/01e14cd33f4498735bd50738d6bb2f189ccee17c8e493e051e6e3e971dc0c580) |
| **Demo.** The vault's shares enter the fund's own `redeem`, are [burned](https://stellar.expert/explorer/testnet/tx/a5058fd2063e4e4e7b8d367bfd1d29fd7819cba8faf1c8c61d834e220f89d162) and [paid](https://stellar.expert/explorer/testnet/tx/b7aa448bd7356f71bcda08727d93819a8277396c1fd28e3568cb612420e79ba8), and the money [reaches the vault](https://stellar.expert/explorer/testnet/tx/dd0007cc39df73309578372fee44c253c414f24b0cf7ad1e264fa2c436e147b9) | [`f4563a3e…`](https://stellar.expert/explorer/testnet/tx/f4563a3e4c164adb30ead31e45a31bcc31bab6a682f5351f5fc1d2a385933084) |
| **Web app.** A visitor finishes a redemption alone: [sent](https://stellar.expert/explorer/testnet/tx/7dedb9acf8580c06d694f95d3b13167b33247f77d7ef64800dc205c9f1f7bcda), [burned and paid](https://stellar.expert/explorer/testnet/tx/21664c3ca6dd4c3c650cde4282e0bffc166b94626354aecd14c2ebe0ce875728), collected | [`e94d61db…`](https://stellar.expert/explorer/testnet/tx/e94d61dbce97eb2c153a57fd4d24249ed2413c37d7c5e00d7e8260a0d32e5fd2) |
| **SEP-57 token** (dOVN, a second simulated fund). Exit **refused**: the two NAV feeds are 0.5% apart (`NavDivergence`, #23) | [`b27e6cf9…`](https://stellar.expert/explorer/testnet/tx/b27e6cf93e8a1efc28afef7187c3052708413b30b6b5d26f5ade0a5b0e20d03c) |
| **SEP-57 token.** Exit paid to a custodian's client #1042 (muxed address) | [`71ae4f1a…`](https://stellar.expert/explorer/testnet/tx/71ae4f1a4e99e63d42c753b30be84a52cb4cf268a77656cc3f159f9ad08a4dc3) |
| **Classic asset** (dGOV, a third one). One transaction takes 5,000 shares, **opens the ctUSD trustline** and pays 4,990 into it | [`304ba314…`](https://stellar.expert/explorer/testnet/tx/304ba3141f7012c0bbaa406c52f254c6a375e58fb50c7a2c88a9ffdf25be0bcd) |

**Long-lived contracts**, used by the web app and by the keeper, a scheduled script that runs the redemptions:

| Contract | ID |
|---|---|
| `spillway-vault` for dEON (eurSAFO's bytecode and NAV; the web app opens on it) | [`CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ`](https://stellar.expert/explorer/testnet/contract/CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ) |
| `fund-pay` for dEON (pays suppliers through that vault) | [`CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR`](https://stellar.expert/explorer/testnet/contract/CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR) |
| `spillway-vault` for dOVN (SEP-57 token; second fund of the web app) | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) |
| `spillway-vault` for dGOV (classic asset; not in the web app) | [`CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU`](https://stellar.expert/explorer/testnet/contract/CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU) |

**Which build runs where.** The demo, the tests and the dEON vault run the current code. The dOVN and dGOV vaults keep the builds they were deployed with ([`wasm/v1`](deployments/wasm/v1), [`wasm/v2`](deployments/wasm/v2)), without the three improvements of [decision 0010](docs/decisions/0010-fee-release-redemption-size-weekends.md).

## What's real vs simulated

| Part | Status | Notes |
|---|---|---|
| Vault ([`spillway-vault`](contracts/spillway-vault)), Spiko adapter ([`spiko-adapter`](contracts/spiko-adapter)), supplier payments ([`fund-pay`](contracts/fund-pay)) | **Real** | The product, on testnet. Not audited, and not reviewed by Spiko. |
| Web app, demo, keeper, tests, CI | **Real** | The app covers the dEON and dOVN vaults, not dGOV. |
| dEON fund share | Real code, simulated fund | New testnet instances of the bytecode eurSAFO runs on mainnet, with no assets. We play the issuer: an account in the demo, the [`mock-operator`](contracts/mock-operator) contract, which any visitor may call, on the long-lived deployment. |
| dEON's NAV | Real value, copied | eurSAFO's official NAV, from Spiko's and Chainlink's feeds on other networks. The demo reads it during its run; if neither feed answers, it says so and uses the NAV of 2026-12-21. The web app shows the keeper's last copy, with its age. |
| dOVN and dGOV: shares, KYC, NAV (4% a year), [redemption desk](contracts/redemption-desk) | Simulated | A real OpenZeppelin RWA token and a real classic asset, with no fund behind them. On the long-lived deployment anyone can pass the KYC. |
| Second NAV source | Simulated | One keeper key publishes both feeds of the long-lived deployment, so they are not independent there. |
| T+1 | Shortened | To 60 seconds, with no business days or cut-off times. |
| Stablecoins tUSD, ctUSD, ctEUR | Simulated | Faucet tokens. ctUSD and ctEUR are classic assets, as USDC and EURC are on Stellar. |

The keeper runs on GitHub Actions, which skips most scheduled jobs: a few runs a day are normal. So a new official NAV can take many hours to reach the web app, and exits there are priced at the older one, usually a little lower. For the same reason the long-lived vaults accept a NAV up to 7 days old instead of 26 hours ([decision 0008](docs/decisions/0008-live-nav-age.md)).

## Build and test

Contracts need Rust (target `wasm32v1-none`) and Stellar CLI 30.0.1; all commands are in [`AGENTS.md`](AGENTS.md). To rebuild the committed Wasm byte for byte, use `rustc` 1.100.0 on Windows, as CI does: on Linux some files differ.

```sh
(cd contracts && cargo test)    # 207 unit, integration and property tests: about 3 minutes once built
npm test                        # keeper decisions, live vault addresses, web app logic and screens
npm run check:sep57             # the same vault with a SEP-57 fund token: about 4 minutes on testnet
npm run check:classic           # the same vault with a classic asset: about 4 minutes on testnet
```

- **Property tests and fuzzing** on one random model, with a NAV that rises and falls: after every operation, the LPs have lost exactly the fall of the shares held and nothing else (beyond the desk's own rounding), they cannot claim more than the vault owns, and every payment equals its quote.
- **Browser test** (Playwright) against live testnet: a visitor sells and finishes the redemption; a company without XLM pays an invoice, once. It runs [on its own](.github/workflows/browser.yml), not on every push.

**Folders.** `contracts/`: the Rust workspace, with the product, the simulated funds, tests and fuzzing. `apps/web/`: the web app. `packages/`: TypeScript clients. `scripts/`: demo, checks, measurements, keeper, deployment. `deployments/`: contract IDs and the deployed Wasm. `docs/`: architecture, security, economics, decisions, transactions.

MIT, see [`LICENSE`](LICENSE). Built on [OpenZeppelin Stellar Contracts](https://github.com/OpenZeppelin/stellar-contracts) ([pinned](docs/decisions/0001-openzeppelin-version.md)) and the Stellar [Rust](https://github.com/stellar/rs-soroban-sdk) and [JavaScript](https://github.com/stellar/js-stellar-sdk) SDKs.
