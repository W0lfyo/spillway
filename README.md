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

**Nobody has to trust our price.** The vault pays the fund's official price, proven from the signatures of Ethereum's validators by a contract on Stellar. No key of ours can publish one, and the vault has no admin any more.

<a href="https://w0lfyo.github.io/spillway/#/pay"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/button-try-dark.png"><img src="docs/readme/button-try-light.png" height="48" alt="Try it in your browser"></picture></a>&nbsp;&nbsp;<a href="#check-it-yourself"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/button-run-dark.png"><img src="docs/readme/button-run-light.png" height="48" alt="Run it with one command"></picture></a>

Or [try to cheat the vault](https://w0lfyo.github.io/spillway/#/cheat): four attacks, refused on the live contracts while you watch.

<a href="https://w0lfyo.github.io/spillway/#/pay">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/paid-dark.webp">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/paid-light.webp">
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/payment-dark.webp">
    <img src="docs/readme/payment-light.webp" width="100%" alt="The payment page: Pay 500.00 ctUSD to a supplier for an invoice. The gate stays shut while the network confirms, then opens, and the page turns green: Invoice paid.">
  </picture>
</a>

<sub>Real payments of 500 test dollars on Stellar's test network, filmed at real speed: [transaction in the light version](https://stellar.expert/explorer/testnet/tx/52b479a7fff70ca13c7a5bc1f88c87efacbde150dcef2313854e89fb21b2f71d), [in the dark one](https://stellar.expert/explorer/testnet/tx/6b882431178845ee224c0bfc0a0e92c973c9389b73e961661e3aa883aaca06cf).</sub>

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

The public vault buys at most 500,000 ctUSD of shares a day, from all visitors together. The demo has a vault of its own. There is also a [video](https://youtu.be/8JY78-kge-c) (2 min 49) of the first version, in euros and at a 0.20% fee.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/how-dark.webp">
  <img src="docs/readme/how-light.webp" width="100%" alt="The company gives fund shares to the vault, and the supplier gets cash now. The vault gives the shares to the fund's issuer and gets cash the next business day. Liquidity providers put cash in the vault and earn the fee and the yield.">
</picture>

1. **The company pays.** It signs once: a supplier, an amount, an invoice. The contract [`fund-pay`](contracts/fund-pay) sells the fewest shares that cover the amount and pays the supplier, or does nothing at all. The payment platform pays the network fee, so the company needs no XLM.
2. **The vault checks, then buys.** Only wallets approved by the issuer may own these shares, so the vault asks the fund itself about the seller. Then it checks the price, its age, its last move, and caps per sale, per holder and per day.
3. **The issuer pays the vault back.** The vault is one more approved holder, and redeems on the normal schedule, the next business day. Anyone can trigger it; the money can only go to the vault.
4. **Liquidity providers earn the difference:** the fee, and the fund's yield while the shares wait.

**Where the price comes from.** Chainlink writes SAFO's official price (its NAV, net asset value) on Ethereum, not on Stellar. Our contract [`proven-nav`](contracts/proven-nav) takes it from anyone who brings the proof: at least 342 of the 512 validators in office signed a block, and that block leads, hash by hash, to Chainlink's own storage. Change one digit and the hashes no longer match. This proves that Chainlink wrote the price, not that the price is right ([what it trusts, and when it ends](docs/decisions/0013-proven-nav.md)).

## Who it is for

**Payment platforms that place their clients' cash in these funds.** [Fipto](https://capitalpioneer.co.uk/news/fipto-and-spiko-bring-fund-yield-to-stablecoin-balances) does, with Spiko, and gets the money back "within one to two business days" (a public example, not a client of ours). A platform can add the payment with [one short file](examples/pay-invoice.ts), which `npm run judge` runs: [integration guide](docs/INTEGRATION.md).

**Dollar holders wait; euro holders often do not.** Spiko pays euro holders [at once and for free](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), up to €500,000 a day, into a bank account. In the two weeks we read on Stellar's main network, that was the case for 64% and 70% of the redemptions of eurSAFO, the largest fund, and for almost none of SAFO's, its dollar twin: 1 of about 150. From 24 to 27 December, the issuer executed no redemption at all ([method and data](docs/DEMAND.md)).

**Is $1M enough?** Played against every SAFO redemption of 22 to 29 December, a vault of $1M could have bought 47% to 65% of the $4.27M and earned more than the fund itself, if all these holders had come. To hold over time, it needs about 38% of them ([our calculation](docs/ECONOMICS.md#a-real-week-replayed), `npm run replay`).

**What speaks against us.** No issuer, holder or liquidity provider has committed to using Spillway. For a few nights, an overdraft costs less if you have one. None of the 2,128 accounts that redeemed last week can hold a stablecoin yet: a platform would have to open that for them. And RedStone writes that ["T+1 Treasury holders rarely pay for speed"](https://www.redstone.finance/blog/tokenized-does-not-mean-instantly-redeemable/). We wrote down [when not to use it](docs/ECONOMICS.md#when-not-to-use-spillway).

**Two outside opinions**, personal, given on 22 December 2026, when the only fee was 0.20%, and quoted with permission (our translation):

- **Cyprien Gibault**, blockchain and smart contract engineer, finds instant redemption "very interesting, notably for the corporate use cases Spiko targets". For a few hours or a weekend, 0.20% is "prohibitive"; with an urgent need of cash, "one is much less particular about fees".
- **Enzo Eynard**, who worked on tokenized funds during an internship: "There is a need, and it is what makes Spiko's success today." But issuers do it "in-house, for their own fund", and a launch in France would need licences.

## What is different

Buying shares early and redeeming them later is not new. Spiko itself has [`InstantRedemption`](https://www.openzeppelin.com/news/spiko-instantredemption-audit), a contract with the same mechanism, meant for Ethereum according to its audit. In this hackathon, [Afterhours](https://github.com/Dotman-Bei/afterhours) is the closest, and [Snipbond](https://github.com/SannyDermawan/Snipbond) pays exact amounts from bonds that trade on an open exchange. In the public documents and code we read, we did not find:

- **A fund's price proven from Ethereum, on Stellar.** Checking the signatures of Ethereum's validators there is not ours alone: [Şahit](https://github.com/rbeyzas/sahit) does it to release an escrow.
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
| The price contract accepts SAFO's price, 1.033611, signed by 488 of 512 validators | [`4a596e17…`](https://stellar.expert/explorer/testnet/tx/4a596e1739efbd2fe000a095aa6689be342675c435039c3f83b4018a45e14e1b) |
| The vault's admin role is given up | [`141a78bb…`](https://stellar.expert/explorer/testnet/tx/141a78bb5cd15ef49bf84126dd1cd604ad96b513a7f16ab54229c4e6de8985b4) |
| A company with 0 XLM pays a supplier **exactly 500 ctUSD** from its fund shares, with one signature | [`fab60844…`](https://stellar.expert/explorer/testnet/tx/fab608448288836bc39859d117666bd2ec4b0d38beeaa333139de9cb13751421) |
| One transaction sells 5,000 dSOFR, opens the holder's access to the stablecoin and pays 5,165.47 ctUSD into it | [`ffadaa69…`](https://stellar.expert/explorer/testnet/tx/ffadaa69b5535289c868aa7c876cdaf41441d25e8a7239537a1bcb36e897c288) |
| A sale is **refused**: the issuer no longer approves the holder | [`b9de15f6…`](https://stellar.expert/explorer/testnet/tx/b9de15f60907832e007634b6d2d15e0c0fde315b6ff7609fc4724bbd92baaa2f) |
| The vault redeems through the fund's own code: [sent](https://stellar.expert/explorer/testnet/tx/eb7c70ce4143e10ae971a8e6e68602df978df2ea91463ee9cf40a98ce74b03df), [burned](https://stellar.expert/explorer/testnet/tx/ea7d0b5c74133166aaf754ca3d6403d8bbef0f63588c5f2d6496605cbeeef617), [paid](https://stellar.expert/explorer/testnet/tx/bd2d3566ba1b7028d44d49a369c04722b1109ab1b423b25ea03714bb5cc5d994), collected | [`c425d9ae…`](https://stellar.expert/explorer/testnet/tx/c425d9aea42290a76db56c29bf9e1c09a9432484462b07e87182f4da7f69fee3) |

| Live contract | ID |
|---|---|
| Vault for dSOFR, used by the app | [`CAJTT7VHM6VNW42MZOPGT7CG4XY2KUJBMZDW7EHD7PSQV723I3WDVQ2X`](https://stellar.expert/explorer/testnet/contract/CAJTT7VHM6VNW42MZOPGT7CG4XY2KUJBMZDW7EHD7PSQV723I3WDVQ2X) |
| Its price, proven from Ethereum | [`CAULAJFCPWALF5M2XZTDJSGO53TCDCDSUOH66H6OCHH77KESUOHLCGXP`](https://stellar.expert/explorer/testnet/contract/CAULAJFCPWALF5M2XZTDJSGO53TCDCDSUOH66H6OCHH77KESUOHLCGXP) |
| Its supplier payments | [`CAEUWWWD3HW66JDIRBZOLTP76BJHFQR742YMOIWSSADMKE52JPEWU2NO`](https://stellar.expert/explorer/testnet/contract/CAEUWWWD3HW66JDIRBZOLTP76BJHFQR742YMOIWSSADMKE52JPEWU2NO) |
| Vaults for dEON, dOVN and dGOV | [Earlier builds](docs/DEPLOYMENTS.md#the-contracts-in-use-today), kept so that their history stays |

## Code, tests and security

The contracts are in Rust, on [OpenZeppelin's Stellar library](https://github.com/OpenZeppelin/stellar-contracts). The vault follows ERC-4626, the common standard for vaults, with a first-in, first-out queue for when its cash is away at the issuer.

```sh
(cd contracts && cargo test)    # 244 tests, needs Rust
npm test                        # scripts and web app
```

[CI](.github/workflows/ci.yml) runs them on every push, with fuzzing (random inputs), and rebuilds the contracts to compare them, byte for byte, with [`deployments/wasm`](deployments/wasm). Tests on random operations check that nobody can claim more than the vault owns, and that liquidity providers lose what the shares lose and nothing more, apart from the issuer's rounding. The price proof is tested on real blocks of Ethereum, and with each of its steps broken alone. More: [architecture](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md), [all commands](AGENTS.md).

## Limits, and what a real deployment needs

- **The issuer's agreement.** Spillway is not connected to any real fund. Spiko would have to approve the vault and its adapter as holders.
- **The price proof ends on 26 January 2027,** when Ethereum's next upgrade moves the fields it reads. Seven working days after its last price the dollar vault stops buying; liquidity providers can still leave.
- **Nobody can repair the dollar vault.** That shows it works without us, and is too rigid for real money: a real vault needs several signers and a delay. The dEON vault still has one admin key, ours.
- **Liquidity providers carry the fund's risk.** If the fund loses value or the issuer does not pay, they lose. A NAV lowered by up to 0.50% on a day of heavy redemptions [costs them more than the fee](docs/ECONOMICS.md#swing-pricing-more-than-the-fee).
- **The payer has to check the supplier's address.** The same invoice sent with another address counts as a new one, and [could be paid twice](docs/SECURITY.md#known-limits).
- **Also missing:** an audit, licences, and a real stablecoin such as USDC or EURC.

## Documentation and licence

[Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Integration](docs/INTEGRATION.md) · [Demand](docs/DEMAND.md) · [Economics](docs/ECONOMICS.md) · [Similar projects](docs/COMPARISON.md) · [Decisions](docs/decisions) · [Deployments](docs/DEPLOYMENTS.md) · [Run steps](AGENTS.md)

MIT, see [LICENSE](LICENSE).
