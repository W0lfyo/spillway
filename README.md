<a href="https://w0lfyo.github.io/spillway/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.webp">
    <img src="docs/readme/banner-light.webp" width="100%" alt="Spillway. Grey liquid, your fund shares, stands behind a gate made of the two letters l, the vault, and flows out green: dollars, at once.">
  </picture>
</a>

# Pay an invoice from a tokenized fund. Even on a Sunday.

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml) [![Browser test](https://github.com/W0lfyo/spillway/actions/workflows/browser.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/browser.yml) [![Live checks](https://github.com/W0lfyo/spillway/actions/workflows/live.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/live.yml)

**The problem.** Companies keep spare dollars in money-market funds, whose shares are now tokens on Stellar. To spend that money they must ask the fund's issuer, and wait. Ask on Thursday 31 December 2026 after 3 pm in Paris, and the dollars come on **Tuesday 5 January** at the earliest.

**What Spillway changes.** A vault buys just enough of the company's shares, for a **0.05% fee**, and the supplier receives the exact amount in the same transaction, within seconds.

**Nobody has to take our word for the price.** The vault pays the fund's official price, proven from the signatures of Ethereum's validators by a contract on Stellar. No key of ours can publish one, and the vault has no admin any more.

<a href="https://w0lfyo.github.io/spillway/#/pay"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/button-try-dark.png"><img src="docs/readme/button-try-light.png" height="48" alt="Try it in your browser"></picture></a>&nbsp;&nbsp;<a href="#check-it-yourself"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/button-run-dark.png"><img src="docs/readme/button-run-light.png" height="48" alt="Run it with one command"></picture></a>

Or [try to cheat the vault](https://w0lfyo.github.io/spillway/#/cheat): four attacks, each refused by the live contracts or the network while you watch. Three are simulated on the live state, the last is really sent.

**[Watch the video](https://youtu.be/9A6RDKHTqWg)** (1 min 54, in English with captions): a false price refused, a payment in real time, and what is still simulated.

<a href="https://w0lfyo.github.io/spillway/#/pay">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/paid-dark.webp">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/paid-light.webp">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/payment-dark.webp">
    <img src="docs/readme/payment-light.webp" width="100%" alt="The payment page: Pay 500.00 ctUSD to a supplier for an invoice. The gate stays shut while the network confirms, then opens, and the page turns green: Invoice paid.">
  </picture>
</a>

<sub>Real payments of 500 test dollars on Stellar's test network, filmed at real speed: [transaction in the light version](https://stellar.expert/explorer/testnet/tx/e3250cdcacec83bd9cd3e69b19196b9308cc47306e399b4ccd91974f23aded29), [in the dark one](https://stellar.expert/explorer/testnet/tx/321198fb469917ddab6fbc50ad5d5c0cad6631b7d1f72325cb2d7bb3159b66ed).</sub>

> **This is a testnet demo**, built for the Stellar Hacks: Full Orbit hackathon in December 2026. The vault is real; the fund is our own copy, with no assets. It runs the contract code of SAFO, a fund issued by Spiko, but **we are not affiliated with Spiko**. Nothing here has been audited.

## Check it yourself

| | What you do | What it shows |
|---|---|---|
| **In your browser**, no wallet | [Create the demo company](https://w0lfyo.github.io/spillway/#/pay), then pay 500.00 ctUSD, our test dollar | One signature, no XLM, and the supplier has exactly 500 |
| **As a thief** | [Try four attacks](https://w0lfyo.github.io/spillway/#/cheat): lie about the price, sell without approval, pay one invoice twice, change the supplier after the signature | Who refuses each one, and why |
| **In 20 seconds**, in a terminal | `npm run judge` | Eight claims of this page, checked on the live contracts |
| **From nothing**, in 5 minutes | `npm run demo` | A new fund and a new vault, from the first deposit to the profit of those who funded it: 42 transactions, each with its explorer link |

```sh
git clone https://github.com/W0lfyo/spillway.git && cd spillway
npm install          # Node.js 22.12 or later; no wallet, no key, no Rust
npm run judge
npm run demo
```

The public vault buys at most 500,000 ctUSD of shares a day, from all visitors together. The demo has a vault of its own.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/how-dark.webp">
  <img src="docs/readme/how-light.webp" width="100%" alt="The company gives fund shares to the vault, and the supplier gets cash now. The vault gives the shares to the fund's issuer and gets cash the next business day. Liquidity providers put cash in the vault and earn the fee and the yield.">
</picture>

1. **The company pays.** It signs once: a supplier, an amount, an invoice. The contract [`fund-pay`](contracts/fund-pay) sells the fewest shares that cover the amount and pays the supplier, or does nothing at all. The payment platform pays the network fee, so the company needs no XLM.
2. **The vault checks, then buys.** Only wallets approved by the issuer may own these shares, so the vault asks the fund itself about the seller. Then it checks the price, its age, its last move, and caps per sale, per holder and per day.
3. **The issuer pays the vault back.** The vault is one more approved holder, and redeems on the normal schedule, the next business day. Anyone can trigger it; the money can only go to the vault.
4. **Liquidity providers earn the difference:** the fee, and the fund's yield while the shares wait.

**Where the price comes from.** Chainlink writes SAFO's official price (its NAV, net asset value) on Ethereum. On Stellar, where it opened in October, it publishes [ten prices](https://docs.chain.link/files/json/feeds-stellar-mainnet.json) and not this one (29 December). Our contract [`proven-nav`](contracts/proven-nav) takes it from anyone who brings the proof: at least 342 of the 512 validators in office signed a block, and that block leads, hash by hash, to Chainlink's own storage. Change one digit and the hashes no longer match. We gave the contract its first group of validators, which anyone can compare with an Ethereum node; each group then names the next. This proves that Chainlink wrote the price, not that the price is right ([what it trusts, and what stops it](docs/decisions/0013-proven-nav.md)).

## Who it is for

**Payment platforms that place their clients' cash in these funds.** [Fipto](https://capitalpioneer.co.uk/news/fipto-and-spiko-bring-fund-yield-to-stablecoin-balances) offers three of Spiko's funds to its business clients. One is in dollars: Spiko's T-Bills fund, not SAFO, the one our vault is built for. Each client owns its shares, and the money comes back "within one to two business days" (a public example, not a client of ours). A platform can add the payment with [one short file](examples/pay-invoice.ts), which `npm run judge` runs: [integration guide](docs/INTEGRATION.md).

**Dollar holders wait; euro holders often do not.** Spiko pays euro holders [at once and for free](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), up to €500,000 a day, into a bank account. In the two weeks we read on Stellar's main network, that was, by our reading of the transfers, the case for 64% and 70% of the redemptions of eurSAFO, the largest fund, and for almost none of SAFO's, its dollar twin: 1 of about 150. From 24 to 27 December, the issuer executed no redemption at all ([method and data](docs/DEMAND.md)).

**Is $1M enough?** Played against every SAFO redemption of 22 to 29 December, the live vault, with its caps, could have bought 37% of the $4.27M (49 orders of 66 in full) and earned $970, about what $1M earns in the fund itself ($960), if all these holders had come. Without caps, a vault of $1M could have bought 47% to 65%. To hold over time, it needs about 38% of them ([our calculation](docs/ECONOMICS.md#a-real-week-replayed), `npm run replay`).

**What speaks against us.** No issuer, holder or liquidity provider has committed to using Spillway. For a few nights, an overdraft costs less if you have one. None of the 2,128 accounts that redeemed last week can hold a stablecoin yet: a platform would have to open that for them. And RedStone writes that ["T+1 Treasury holders rarely pay for speed"](https://www.redstone.finance/blog/tokenized-does-not-mean-instantly-redeemable/). We wrote down [when not to use it](docs/ECONOMICS.md#when-not-to-use-spillway).

**Two outside opinions**, personal, given on 22 December 2026, when the only fee was 0.20%, and quoted with permission (our translation):

- **Cyprien Gibault**, blockchain and smart contract engineer, finds instant redemption "very interesting, notably for the corporate use cases Spiko targets". For a few hours or a weekend, 0.20% is "prohibitive"; with an urgent need of cash, "one is much less particular about fees".
- **Enzo Eynard**, who worked on tokenized funds during an internship: "There is a need, and it is what makes Spiko's success today." But issuers do it "in-house, for their own fund", and a launch in France would need licences.

## What is different

Buying shares early and redeeming them later is not new. Spiko itself has [`InstantRedemption`](https://www.openzeppelin.com/news/spiko-instantredemption-audit), a contract with the same mechanism, meant for Ethereum according to its audit. In this hackathon, [Afterhours](https://github.com/Dotman-Bei/afterhours) is the closest, and [Snipbond](https://github.com/SannyDermawan/Snipbond) pays exact amounts from bonds that trade on an open exchange. In the public documents and code we read, we did not find:

- **A fund's price proven from Ethereum, on Stellar.** The technique is not ours alone: [Şahit](https://github.com/rbeyzas/sahit) proves payments made on Ethereum to release an escrow, and its contract can prove other facts of Ethereum too.
- **A real fund's own contract code.** The vault buys, redeems and gets paid through the exact bytecode SAFO and eurSAFO run on the main network. `npm run judge` compares them.
- **An exact invoice paid from shares that have no market,** once per supplier and invoice number.
- **One vault contract for three kinds of fund share,** Stellar's standard for regulated assets (SEP-57) and its classic assets included.

It uses two recent additions to Stellar: [CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md), to pay in a stablecoin the holder never held, with one signature, and [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md), to name a custodian's client in the payment. All the projects we compared, and how we searched: [similar projects](docs/COMPARISON.md).

## What's real vs simulated

| Part | Status |
|---|---|
| [Vault](contracts/spillway-vault), [adapter to Spiko's contracts](contracts/spiko-adapter), [supplier payments](contracts/fund-pay), [price proof](contracts/proven-nav), web app, tests | **Real**, on testnet |
| Price of dSOFR | **Real:** SAFO's official price, proven from Ethereum's main network |
| dSOFR and dEON, the demo funds | Real code, simulated funds: copies of the bytecode SAFO and eurSAFO run, with no assets |
| Their issuer | Simulated by [our contract](contracts/mock-operator), which any visitor may call: it approves holders, creates shares and pays redemptions. The next business day is shortened to 60 seconds |
| Price of dEON | Real value, copied by one key of ours; the copy can be many hours old, and the app shows its age |
| ctUSD and the other stablecoins | Simulated: free test tokens |
| dOVN and dGOV, two other demo funds | Simulated by our contracts, price included, to test the other kinds of fund share |

## On-chain evidence

Testnet, 29 December 2026, from one run of `npm run demo`. Every contract and transaction: [DEPLOYMENTS.md](docs/DEPLOYMENTS.md).

| What it shows | Transaction |
|---|---|
| The price contract accepts SAFO's price, 1.033611, signed by 505 of 512 validators | [`71dbc45c…`](https://stellar.expert/explorer/testnet/tx/71dbc45cee4e15931e0513cf8a4d12a3562baf9f68972b3ce40f4ab4a6cf0ce4) |
| The vault's admin role is given up | [`8530a444…`](https://stellar.expert/explorer/testnet/tx/8530a444c4d28f1bdf258dcf82b200d7e79b903e643050e78f8435675c466c96) |
| A company with 0 XLM pays a supplier **exactly 500 ctUSD** from its fund shares, with one signature | [`47a1353b…`](https://stellar.expert/explorer/testnet/tx/47a1353b9a5f4edb406b1cdb4dda7646ee1729d2c780983edef7a2f410975f47) |
| One transaction sells 5,000 dSOFR, opens the holder's access to the stablecoin and pays 5,165.47 ctUSD into it | [`d2451e2c…`](https://stellar.expert/explorer/testnet/tx/d2451e2cb4f05b5015b619f368945c411868a8f30588a5c0bbbf5259586989ce) |
| A sale is **refused**: the issuer no longer approves the holder | [`89a7d057…`](https://stellar.expert/explorer/testnet/tx/89a7d0577ca973180c4e1175a7783cbd9b258ab257ebb94c6d55d7f9698442a5) |
| The vault redeems through the fund's own code: [sent](https://stellar.expert/explorer/testnet/tx/9996e1e532e45ad4d3f58bfa02048670c87f75a87e416d38944edc7674893686), [burned](https://stellar.expert/explorer/testnet/tx/83ebe72cfea41df9457d953771e80f8353a9f78735dbcbe9ab656e32593f4cb3), [paid](https://stellar.expert/explorer/testnet/tx/c778eba558c14d3f943817227ce47858ae6b79a96907743583c658c293d5d2b3), collected | [`710b85a4…`](https://stellar.expert/explorer/testnet/tx/710b85a419c14e86c23fd069a13754ee71802fd3d6a8e23dcd4ee87567562681) |

| Live contract | ID |
|---|---|
| Vault for dSOFR, used by the app | [`CD2DEVHRDHHJVRBXRT6R5DFZ6AOKSU4LNRR6ON6365546EUXGBPUPGFF`](https://stellar.expert/explorer/testnet/contract/CD2DEVHRDHHJVRBXRT6R5DFZ6AOKSU4LNRR6ON6365546EUXGBPUPGFF) |
| Its price, proven from Ethereum | [`CACH5TBH7VWDQZIK5WFVCTV4UHD5JZCPGMSWVTD4A5VZQPTDDDWMMGKD`](https://stellar.expert/explorer/testnet/contract/CACH5TBH7VWDQZIK5WFVCTV4UHD5JZCPGMSWVTD4A5VZQPTDDDWMMGKD) |
| Its supplier payments | [`CB2EJ2UZNIALT57BNIZ55YTOOAAYJCFJJXOQKJARTTC5MFC6HOOR5EZG`](https://stellar.expert/explorer/testnet/contract/CB2EJ2UZNIALT57BNIZ55YTOOAAYJCFJJXOQKJARTTC5MFC6HOOR5EZG) |
| Vaults for dEON, dOVN and dGOV | [Earlier builds](docs/DEPLOYMENTS.md#the-contracts-in-use-today), kept so that their history stays |

## Code, tests and security

The contracts are in Rust, on [OpenZeppelin's Stellar library](https://github.com/OpenZeppelin/stellar-contracts). The vault follows ERC-4626, the common standard for vaults, with a first-in, first-out queue for when its cash is away at the issuer.

```sh
(cd contracts && cargo test)    # 251 tests, needs Rust
npm test                        # scripts and web app
```

[CI](.github/workflows/ci.yml) runs them on every push, with fuzzing (random inputs), and rebuilds the contracts to compare them, byte for byte, with [`deployments/wasm`](deployments/wasm). Tests on random operations check that nobody can claim more than the vault owns, and that liquidity providers lose what the shares lose and nothing more, apart from the issuer's rounding. The price proof is tested on real blocks of Ethereum, from before and after its next upgrade, and with each of its steps broken alone. More: [architecture](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md), [all commands](AGENTS.md).

## Limits, and what a real deployment needs

- **The issuer's agreement.** Spillway is not connected to any real fund. Spiko would have to approve the vault and its adapter as holders.
- **The price proof stops at a later upgrade of Ethereum.** It is ready for the next one, on 26 January 2027: `npm run check:glamsterdam` tries it on Ethereum's test network, which already has it. The one after has no date yet. The dollar vault would then stop buying, seven working days after its last price; liquidity providers could still leave, [with the cash the vault holds](docs/SECURITY.md#known-limits).
- **Nobody can repair the dollar vault.** That shows it works without us, and is too rigid for real money: a real vault needs several signers and a delay. The dEON vault still has one admin key, ours.
- **Liquidity providers carry the fund's risk.** If the fund loses value or the issuer does not pay, they lose. A NAV lowered by up to 0.50% on a day of heavy redemptions [costs them more than the fee](docs/ECONOMICS.md#swing-pricing-more-than-the-fee).
- **The payer has to check the supplier's address.** The same invoice sent with another address counts as a new one, and [could be paid twice](docs/SECURITY.md#known-limits).
- **Also missing:** an audit, licences, and a real stablecoin such as USDC or EURC.

## Documentation and licence

[Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Integration](docs/INTEGRATION.md) · [Demand](docs/DEMAND.md) · [Economics](docs/ECONOMICS.md) · [Similar projects](docs/COMPARISON.md) · [Decisions](docs/decisions) · [Deployments](docs/DEPLOYMENTS.md) · [Run steps](AGENTS.md)

MIT, see [LICENSE](LICENSE).
