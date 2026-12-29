<a href="https://w0lfyo.github.io/spillway/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.webp">
    <img src="docs/readme/banner-light.webp" width="100%" alt="Spillway. Grey liquid, your fund shares, stands behind a gate made of the two letters l, the vault, and flows out green: euros, at once.">
  </picture>
</a>

# Pay an invoice from a tokenized fund. Even on a Sunday.

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml) [![Browser test](https://github.com/W0lfyo/spillway/actions/workflows/browser.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/browser.yml)

Companies keep spare cash in money-market funds, where it earns interest. On Stellar, a payment network, shares of such funds are now tokens. To spend that money, a company has to get it back from the fund's issuer first.

**With eurSAFO, the largest of these funds, that is often instant already.** Its issuer, Spiko, [pays within minutes](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), free of charge, 24/7, up to €500,000 a day, into a bank account. In the week we measured, 64% of eurSAFO's redemptions had been paid that way, but only 21% of the money ([our reading](docs/DEMAND.md)).

**Spillway is for the rest:** amounts above that limit, funds without such a service, and suppliers to pay in a stablecoin. There, the money usually comes the next business day. Spillway is a vault that buys just enough of the company's shares now, for a 0.20% fee, and sends the supplier the exact amount, all in one transaction. It is made for the payment platforms that keep companies' cash in these funds.

<a href="https://w0lfyo.github.io/spillway/#/pay"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/button-try-dark.png"><img src="docs/readme/button-try-light.png" height="48" alt="Try it in your browser"></picture></a>&nbsp;&nbsp;<a href="#how-to-run"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/button-run-dark.png"><img src="docs/readme/button-run-light.png" height="48" alt="Run it with one command"></picture></a>

It runs on Stellar's test network, with test money: two clicks, no wallet. [Watch the demo video](https://youtu.be/8JY78-kge-c) (2 min 49, with captions, no voice).

<a href="https://w0lfyo.github.io/spillway/#/pay">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/paid-dark.webp">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/paid-light.webp">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/payment-dark.webp">
    <img src="docs/readme/payment-light.webp" width="100%" alt="The payment page: Pay 500.00 ctEUR to a supplier for an invoice. The gate stays shut while the network confirms, then opens, and the page turns green: Invoice paid.">
  </picture>
</a>

<sub>Real payments of 500 test euros on Stellar's test network, filmed at real speed: [transaction in the light version](https://stellar.expert/explorer/testnet/tx/376dcc511393ca2827e5b547b2d4c39695199bd6a381d4ac4bf159d97c111a7a), [in the dark one](https://stellar.expert/explorer/testnet/tx/2ec475944b42bece06e4289bf937bc170e24d7fded62caa4e5d5fc67b7788150).</sub>

> **This is a testnet demo**, built for the Stellar Hacks: Full Orbit hackathon in December 2026. The vault is real; the fund is our own copy, with no assets. It runs the contract code of eurSAFO, a fund issued by Spiko, but **we are not affiliated with Spiko**. Nothing here has been audited.

## How to run

**In your browser: two clicks, no wallet.** Open [the payment page](https://w0lfyo.github.io/spillway/#/pay).

1. **Create the demo company.** The page opens throwaway test accounts: a company that owns 10,000 shares of our demo fund, its payment platform, and a supplier.
2. **Pay 500.00 ctEUR**, our test euro. The company signs once, and the supplier receives exactly 500.

Then try to pay the same invoice again: it is refused. The [Sell page](https://w0lfyo.github.io/spillway/#/exit?fund=deon) sells shares for cash, and lets you play what comes next, when the issuer pays the vault back.

**In a terminal: one command.** It needs Node.js 22.12 or later; no wallet, no key, no Rust.

```sh
git clone https://github.com/W0lfyo/spillway.git && cd spillway
npm install
npm run demo    # about 5 minutes, 43 testnet transactions
```

It deploys its own vault and fund, then plays the whole story with an explorer link for each transaction: a supplier paid, a sale refused on purpose, the issuer paying the vault back, the profit of those who funded it.

The public vault buys at most 250,000 ctEUR of shares a day, from all visitors together. If that is used up, the app says so until 00:00 UTC; the command does not depend on it.

| Sell shares for cash | See everything the vault holds |
|---|---|
| [![The Sell page after a sale: 1,000 dEON sold for 1,018.20 ctEUR, and a button to finish the redemption](docs/screenshots/exit.jpg)](https://w0lfyo.github.io/spillway/#/exit?fund=deon) | [![The Vault page: the cash, the fund shares it holds, and the last redemption the issuer paid](docs/screenshots/vault.jpg)](https://w0lfyo.github.io/spillway/#/vault?fund=deon) |

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/how-dark.webp">
  <img src="docs/readme/how-light.webp" width="100%" alt="The company gives fund shares to the vault, and the supplier gets cash now. The vault gives the shares to the fund's issuer and gets cash the next business day. Liquidity providers put cash in the vault and earn the fee and the yield.">
</picture>

1. **The company pays.** It names a supplier, an amount and an invoice, and signs once. A small contract, `fund-pay`, finds the fewest shares that cover the amount, sells them to the vault and pays the supplier. The same invoice number is paid only once per supplier address. The company needs no XLM, the coin that pays Stellar's fees: its platform pays them.
2. **The vault checks, then buys.** Only wallets approved by the fund's issuer may own its shares, so the vault asks the fund itself whether the seller is approved. It also checks the fund's official price per share (its NAV, net asset value): recent, no sudden jump, confirmed by a second source. Each sale, holder and day has a cap.
3. **The issuer pays the vault back.** The vault is one more approved holder. It redeems the shares on the normal schedule, the next business day (T+1). Anyone can trigger this step, and the money can only go to the vault.
4. **Liquidity providers (LPs) earn the difference.** Their stablecoins, tokens worth one euro or one dollar, fund the vault. They receive the 0.20% fee, plus the fund's yield while the shares wait.

## Evidence for each judging criterion

| Criterion | What you can check |
|---|---|
| **Working product** | The [live app](https://w0lfyo.github.io/spillway/), `npm run demo`, and the [transactions](#on-chain-evidence) |
| **Innovation** | [What we did not find in similar projects](#what-is-different) |
| **Market fit** | `npm run demand` reads Stellar's main network, and `npm run replay` plays a real week of large orders against vaults of several sizes |
| **Code quality** | 207 Rust tests and fuzzing (random inputs) in [CI](.github/workflows/ci.yml) on every push, which also rebuilds the contracts and compares them, byte for byte, with [`deployments/wasm`](deployments/wasm) |

## Who it is for

**Payment platforms that place their clients' cash in these funds.** [Fipto](https://capitalpioneer.co.uk/news/fipto-and-spiko-bring-fund-yield-to-stablecoin-balances) does it with Spiko, and gets the money back "within one to two business days" (a public example, not a client of ours). Selling the shares to someone else is rarely possible: [83% of the value of tokenized real-world assets on Stellar](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) has no on-chain market.

**Holders do use an instant exit where there is one.** We measured it on Stellar's main network from 15 to 22 December 2026. The reading of the transfers is ours; Spiko does not document it ([method](docs/DEMAND.md)).

- **64% of eurSAFO's 2,174 redemptions** had already been paid at once by Spiko's own [instant service](https://docs.spiko.io/documentation/account_management/deposits_withdrawals). In the funds without it: 1 of 147.
- **€86.5M of the €144.7M** redeemed that week was above that service's limit of €500,000 a day.
- **A vault of €10M could have bought 26% of those €86.5M**, and one of €50M 87%, if all these holders had come ([our calculation](docs/ECONOMICS.md#a-real-week-replayed)).

**What speaks against us.** Spiko offers its service free of charge; we measured a cost of about 0.01%. Our 0.20% is too much for someone who can wait one night, and RedStone writes that ["T+1 Treasury holders rarely pay for speed"](https://www.redstone.finance/blog/tokenized-does-not-mean-instantly-redeemable/). No issuer, holder or LP has committed to using Spillway. We also wrote down [when not to use it](docs/ECONOMICS.md#when-not-to-use-spillway).

**Two outside opinions**, personal, given on 22 December 2026 and quoted with permission (our translation). Neither is a commitment.

- **Cyprien Gibault**, blockchain and smart contract engineer, finds instant redemption "very interesting, notably for the corporate use cases Spiko targets". For a placement of a few hours or a weekend, 0.20% is "prohibitive"; with an urgent need of cash, "one is much less particular about fees". The same message named a risk that is now in our [security model](docs/SECURITY.md#known-limits): a hacked fund that mints shares backed by nothing.
- **Enzo Eynard**, who worked on tokenized funds during an internship, told us in a call: "There is a need, and it is what makes Spiko's success today." And also: issuers do it "in-house, for their own fund", large funds are starting to build it themselves, and a launch in France would need licences.

## What is different

Buying shares early and redeeming them later is not new. In the public documents and code of the projects we read, we did not find:

- **A real fund's own contract code.** Our vault buys, redeems and gets paid through the exact bytecode (compiled code) of eurSAFO, [the largest tokenized fund on Stellar](docs/DEMAND.md#who-these-holders-are).
- **An invoice paid at its exact amount from fund shares that have no market.** Snipbond, below, pays an exact amount too, from tokens that trade on an open exchange. For restricted shares, others lend against them, or buy a number of shares you choose.
- **One vault contract for three kinds of fund share,** including Stellar's standard for regulated assets (SEP-57) and its classic assets.
- **A payout in a stablecoin the holder never held,** with one signature: the vault opens the account's access to it during the sale.

| Compared with | The difference |
|---|---|
| [Afterhours](https://github.com/Dotman-Bei/afterhours), the closest | Also a vault funded by LPs and authorized by the issuer, and cheaper: 0.10%. On a mock fund, without invoice payment. |
| [Curb](https://github.com/0xdopewilly/curb) | A pool that buys at NAV minus 0.04 to 0.34%, built first to liquidate loans backed by fund shares. |
| [ClearExit](https://github.com/AndriyAmaro/clearexit) | Also a vault funded by LPs, with a fee that adjusts itself and protection when an issuer takes tokens back. Approved buyers refill its cash; ours redeems with the issuer. No invoice payment. |
| [Snipbond](https://github.com/SannyDermawan/Snipbond) | Pays anyone an exact amount by selling just enough tokenized bonds on open exchanges, also to other networks. It needs a market for the token; Spillway is for shares that have none. |
| Spiko's instant service | Offered free of charge, up to €500,000 a day, into a bank account, for euro holders. Spillway is for larger amounts, funds in other currencies, and payments in stablecoins. |

More projects, and how we searched: [similar projects](docs/COMPARISON.md).

## What's real vs simulated

| Part | Status |
|---|---|
| [Vault](contracts/spillway-vault), [adapter to Spiko's contracts](contracts/spiko-adapter), [supplier payments](contracts/fund-pay), web app, tests | **Real**, on testnet |
| dEON, the demo fund | Real code, simulated fund: new copies of the bytecode eurSAFO runs, with no assets |
| Its price | Real value, copied: eurSAFO's official NAV. On the public app the copy can be many hours old; the page shows its age |
| Its issuer | Simulated by [our contract](contracts/mock-operator), which any visitor may call. The next business day is shortened to 60 seconds |
| Second price source | On the public app, one key of ours publishes both prices, so they are not independent there |
| ctEUR and the other stablecoins | Simulated: free test tokens |
| dOVN and dGOV, two other demo funds | Simulated by our contracts, price included, to test the other kinds of fund share |

## On-chain evidence

Testnet, 22 December 2026. The first four lines come from one run of `npm run demo`. Every contract and transaction: [DEPLOYMENTS.md](docs/DEPLOYMENTS.md).

| What it shows | Transaction |
|---|---|
| A company with 0 XLM pays a supplier **exactly 500 ctEUR** from its fund shares, with one signature | [`8899e299…`](https://stellar.expert/explorer/testnet/tx/8899e29943517a894d6cd89726755ef5035dc7d3c92401af594d2d4ce9747053) |
| A holder sells 5,000 dEON for 5,091.02 ctEUR, at NAV 1.020245 | [`b9962bcc…`](https://stellar.expert/explorer/testnet/tx/b9962bccac4c33f5d9ab903cca75ac314f89a71b3ac864843462eba12c7b5794) |
| A sale is **refused**: the issuer no longer approves the holder | [`01e14cd3…`](https://stellar.expert/explorer/testnet/tx/01e14cd33f4498735bd50738d6bb2f189ccee17c8e493e051e6e3e971dc0c580) |
| The vault redeems through the fund's own code: [sent](https://stellar.expert/explorer/testnet/tx/f4563a3e4c164adb30ead31e45a31bcc31bab6a682f5351f5fc1d2a385933084), [burned](https://stellar.expert/explorer/testnet/tx/a5058fd2063e4e4e7b8d367bfd1d29fd7819cba8faf1c8c61d834e220f89d162), [paid](https://stellar.expert/explorer/testnet/tx/b7aa448bd7356f71bcda08727d93819a8277396c1fd28e3568cb612420e79ba8), collected | [`dd0007cc…`](https://stellar.expert/explorer/testnet/tx/dd0007cc39df73309578372fee44c253c414f24b0cf7ad1e264fa2c436e147b9) |
| A sale is **refused** on dOVN: its two price sources are 0.5% apart | [`b27e6cf9…`](https://stellar.expert/explorer/testnet/tx/b27e6cf93e8a1efc28afef7187c3052708413b30b6b5d26f5ade0a5b0e20d03c) |
| One transaction on dGOV sells the shares, opens the holder's access to the stablecoin (a trustline) and pays into it | [`304ba314…`](https://stellar.expert/explorer/testnet/tx/304ba3141f7012c0bbaa406c52f254c6a375e58fb50c7a2c88a9ffdf25be0bcd) |

| Live contract | ID |
|---|---|
| Vault for dEON, used by the app | [`CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ`](https://stellar.expert/explorer/testnet/contract/CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ) |
| Supplier payments for dEON | [`CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR`](https://stellar.expert/explorer/testnet/contract/CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR) |
| Vault for dOVN, also in the app | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) |
| Vault for dGOV, not in the app | [`CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU`](https://stellar.expert/explorer/testnet/contract/CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU) |

The dOVN and dGOV vaults run [earlier builds](docs/SECURITY.md#known-limits), kept so that their history stays.

## Architecture, security and tests

The contracts are in Rust, on [OpenZeppelin's Stellar library](https://github.com/OpenZeppelin/stellar-contracts). The vault follows ERC-4626, the common standard for vaults: LPs hold shares of it. When its cash is away at the issuer, they queue, first in, first out. A guardian can pause deposits and sales, never withdrawals. The admin cannot take funds or upgrade the vault. More: [architecture](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md).

```sh
(cd contracts && cargo test)    # 207 tests, needs Rust
npm test                        # scripts and web app
```

Tests on random operations check that LPs lose what the shares lose and nothing more, apart from the issuer's rounding, that nobody can claim more than the vault owns, and that each payment equals its quote. A [browser test](.github/workflows/browser.yml) plays a visitor on the live contracts. All commands: [AGENTS.md](AGENTS.md).

## Limits, and what a real deployment needs

- **The issuer's agreement.** Spillway is not connected to any real fund. For eurSAFO, Spiko would have to approve the vault and its adapter as holders.
- **The payer has to check the supplier's address.** The same invoice sent with another address counts as a new one, and [could be paid twice](docs/SECURITY.md#known-limits).
- **LPs carry the fund's risk.** If the fund loses value or the issuer does not pay, they lose. Spiko's prospectus also allows a NAV lowered by up to 0.50% on days of heavy redemptions, which [can cost LPs more than the fee](docs/ECONOMICS.md#swing-pricing-more-than-the-fee).
- **The admin has to be trusted today.** One key of ours sets the risk limits without delay and controls the simulated prices. A real deployment needs several signers or a delay, and a second price source run by someone else.
- **Also missing:** an audit, licences, and a real stablecoin such as USDC or EURC.

## Documentation and licence

[Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Demand](docs/DEMAND.md) · [Economics](docs/ECONOMICS.md) · [Similar projects](docs/COMPARISON.md) · [Decisions](docs/decisions) · [Deployments](docs/DEPLOYMENTS.md) · [Run steps](AGENTS.md)

MIT, see [LICENSE](LICENSE).
