# Similar projects

Buying fund shares early and redeeming them later is not new. This page lists the projects we found that do it or answer the same need, what Spillway takes from the common idea, and what we did not find elsewhere.

**How we looked.** Keyword searches of the public repositories that mention this hackathon, and web searches, on 22 December 2026. On 23 December we read again the README of every project of this hackathon in the table, and Octarine's, and added Swipe and Laci after reading their README and the contract function that pays. On 29 December we searched again and added ClearExit, Snipbond, Ekman and Sameshare: we read their README, and for the first two the contract functions that pay. The same day we added Şahit, which answers another need but proves facts of Ethereum on Stellar as we do, and Apstar after reading its README. On 30 December we added Overdose and Navline, after reading their README, and read Şahit's again. Others may be missing, and these projects keep changing.

## What each one does

| Project | What it does |
|---|---|
| [Afterhours](https://github.com/Dotman-Bei/afterhours), by Dotman-Bei (this hackathon) | The closest: LPs fund a desk the issuer authorizes. It buys at a guarded NAV minus 0.10% and refills through the issuer's redemption. On a mock fund; also run once with Circle's test USDC. |
| [Sluice](https://github.com/rebelchain/sluice) (this hackathon) | An exit by auction: the discount grows from 0.5% to 8% until a buyer takes the shares. |
| [Curb](https://github.com/0xdopewilly/curb) (this hackathon) | A pool buys at NAV minus 0.04 to 0.34%, more when the pool is busier, and anyone can run its redemptions. Built first to liquidate loans backed by fund shares. |
| [ClearExit](https://github.com/AndriyAmaro/clearexit) (this hackathon) | LPs fund a vault that buys at a guarded price minus a fee that adjusts itself. Any buyer the issuer approved can take the shares and bring the cash back, for a part of the fee. LPs can still leave when the issuer freezes or takes back tokens. It also pays muxed addresses. |
| [ExitDesk](https://github.com/Des-works/exitdesk) (this hackathon) | A desk with its own allowlist buys at the lower of an oracle price and a DEX pool price. |
| [Sameday](https://github.com/JafetCHVDev/sameday) (this hackathon) | No vault: buyers the issuer approved quote a discount, and the shares go straight to them. |
| [Unqueue](https://github.com/useriousstuffs/unqueue) (this hackathon) | A receipt for shares waiting to be redeemed, which can be sold at a discount. |
| [afterhours](https://github.com/phoenix-2203/afterhours), by phoenix-2203, [Tenor](https://github.com/Cyberking99/tenor) and [Apstar](https://github.com/Marvy247/Apstar) (this hackathon) | A loan against the shares instead of a sale: the company keeps its shares and pays interest. |
| [Overdose](https://github.com/EternalZaeron/overdose) (this hackathon) | Also a loan, on Blend. When a loan goes bad, a liquidator the issuer approved sells the shares back to a desk, at NAV minus a fee. Its NAV feed bounds what any key can publish. |
| [Navline](https://github.com/galaxygaming9999-hub/navline) (this hackathon) | Also loans, on Blend's code: one pool for each asset, T-bill funds and stocks included. Its price feed stays usable while the market is closed, and counts the asset for less the longer it stays shut. |
| [Ballast](https://github.com/DevTobis/ballast) | Loans, an exit desk and intraday credit for anchors and fintechs, with fund shares as collateral. |
| [Octarine](https://communityfund.stellar.org/submissions/recbRpXosPJ3lhhgr) ([code](https://github.com/mystic-finance/Stellar-RFQ), testnet) | Quotes and curated pools, at an oracle price minus a daily rate. |
| [Swipe](https://github.com/Iwetan77/swipe) (this hackathon) | A business account for getting paid and paying out in USDC. Its registry contract takes each invoice once, at the exact amount, from a customer who can hold 0 XLM. |
| [Snipbond](https://github.com/SannyDermawan/Snipbond) (this hackathon) | A payment app: it sells just enough tokenized bonds on open exchanges and sends the exact amount in USDC, on Stellar or to six other networks, with one approval. |
| [Ekman](https://github.com/jadonamite/ekman) (this hackathon) | A company's treasury: it plans the fund's redemptions ahead, so that the cash is back before each scheduled payout. On a mock fund. |
| [Sameshare](https://github.com/Driedsandwich/sameshare) (this hackathon) | Redemption windows for the fund itself: when cash is short, every holder gets the same share of what they asked for. |
| [Laci](https://github.com/DivaManik/laci) (this hackathon) | A shop's treasury. Idle USDC goes into a DeFindex vault, which lends it on Blend. A withdrawal, to a supplier for example, takes what is missing back from the vault in the same call. |
| [Şahit](https://github.com/rbeyzas/sahit) (this hackathon) | Not an exit: an escrow on Stellar that opens when a payment on Ethereum is proven, by a contract that checks the validators' signatures. Any contract can use it to prove a log, a transaction or a storage slot, and it is ready for Ethereum's next upgrade. |
| [Spiko's instant withdrawal](https://docs.spiko.io/documentation/account_management/deposits_withdrawals) | The issuer's own service: euro holders are paid at once, for free, up to €500,000 a day, into a bank account. What holders do with it is measured in [DEMAND.md](DEMAND.md). |
| [Spiko's `InstantRedemption`](https://www.openzeppelin.com/news/spiko-instantredemption-audit) | The issuer's own cash buffer, the same mechanism as Spillway: it pays at once, then redeems the shares. Meant for Ethereum only according to its audit (November 2026). |
| SWEEP, a fund on Stellar | Redeems in PYUSD [at any hour while its own cash lasts](https://digitalmoneytimes.com/2026/12/06/sweep-stellar-pyusd-redemption-terms/). |

Also in this field: [Strata](https://blog.bootnode.dev/posts/strata-rwa-vault-kit-stellar) and [Upshift](https://docs.upshift.finance/vault-architecture/stellar-vaults) on Stellar; [Symbiotic Liquid Lane](https://symbiotic.fi/liquid-lane), [RedStone Settle](https://www.redstone.finance/settle), [Ondo Nexus](https://ondo.finance/nexus) and [Grove Basin](https://crypto.news/grove-launches-1-billion-liquidity-network-for-tokenized-treasury-funds/) elsewhere.

**Swipe and Laci do a part of what our payment does, with other money.** Swipe pays an invoice once, at its exact amount, from dollars the customer already has. Laci pays a supplier from cash that was earning a yield, and its vault gives USDC back at once, as long as the lending pool has some free. Spillway starts from shares of a regulated fund: only approved wallets may own them, and the issuer pays them back later. So it needs what those two do not: a buyer the issuer approved, checks on the seller and on the price, and LPs who wait for the issuer. Swipe also keys an invoice by the business and its number, as we do since 23 December ([decision 0012](decisions/0012-pay-from-the-fund.md)).

**Snipbond is the closest to our payment.** It also sells just enough and delivers the exact amount. The difference is who buys: Snipbond needs offers on an open exchange, and shares that only approved wallets may hold have none. There, Spillway's vault is the buyer, and it gets its money back from the issuer. Snipbond does more on other points: several bonds in one payment, and suppliers on other networks.

What each one charges is compared in [ECONOMICS.md](ECONOMICS.md#for-the-holder). At 0.05% for dollars, Spillway is among the cheaper ones; at 0.20% for euros, it is not.

## What we did not find in them

This is about their public documents and code, on the days above.

- **A fund's price proven from Ethereum.** The dollar vault reads SAFO's official NAV from a contract that checks the signatures of Ethereum's validators and a proof of Chainlink's storage ([decision 0013](decisions/0013-proven-nav.md)). Two parts of it are known: light clients of Ethereum are an old idea, and [Şahit](https://github.com/rbeyzas/sahit) (this hackathon) already checks these signatures on Stellar, and offers other contracts proofs of any storage slot. We found no fund priced this way, there or elsewhere. Chainlink also publishes prices on Stellar itself since October 2026: [ten prices](https://docs.chain.link/files/json/feeds-stellar-mainnet.json) on 29 December, none of a Spiko fund. If it adds this one, reading it there is simpler.
- **The real contract code of a fund.** The vault buys, redeems and gets paid through the exact bytecode of SAFO's and eurSAFO's token, permission manager and redemption contract. They follow no shared standard, so a small [adapter](../contracts/spiko-adapter) translates ([decision 0011](decisions/0011-spiko-adapter.md)).
- **Three kinds of fund share, one vault contract:** a token behind an adapter, a token of Stellar's standard for regulated assets (SEP-57), or a classic asset whose issuer approves each trustline ([decision 0009](decisions/0009-classic-regulated-assets.md)).
- **An exit into a stablecoin the holder has never held, with one signature.** The vault opens the missing trustline (an account's opt-in to an asset) inside the exit ([CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md)).
- **An exact payment out of fund shares that have no market, by selling them.** It is a twist on known parts: Snipbond does it with tokens that trade on an open exchange, Tenor and phoenix-2203's afterhours answer the same need with a loan, Ballast and Octarine can send a sale's proceeds to another address, and Swipe and Laci pay an exact amount without fund shares ([decision 0012](decisions/0012-pay-from-the-fund.md)).

One point left this list on 29 December, because ClearExit does it too: **exits for a custodian's client.** With us, the holder can be a muxed address (`M…` or, since Protocol 30, `W…`, [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)): the payment and the event carry the client's ID ([decision 0007](decisions/0007-custodial-payouts-and-second-nav-source.md)).
