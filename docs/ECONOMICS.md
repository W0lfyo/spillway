# Economics

What an exit costs the holder, and what a liquidity provider (LP) needs to earn. These are calculations from the vaults' settings, not results: on testnet the funds and their yield are simulated. What holders really redeem on Stellar mainnet is measured in [DEMAND.md](DEMAND.md).

Two vaults, two prices. A redemption is paid one business day later (T+1), and a year has about 250 business days.

| | Dollar vault (dSOFR, modelled on SAFO) | Euro vault (dEON, modelled on eurSAFO) |
|---|---|---|
| Exit fee | **0.05%** | **0.20%** |
| The fund's yield, a year, from its official NAV | 4.38%: 1.023415 on 7 October 2026, 1.033611 on 29 December ([Chainlink's feed](https://etherscan.io/address/0xC1E5FA6d48ba11cA163b03f2aBf843471eB7B2fB)) | 2.8%: 1.007297 on 1 July 2026, 1.020167 on 21 December ([Spiko's feed](https://docs.spiko.io/documentation/tokenization/nav)) |
| The fee, in days of that yield | about 4 | 26 |
| What the issuer offers for free | Nothing before the next business day | Up to €500,000 a day at once, into a bank account |

## For the holder

Selling 100,000 of fund shares costs 50 in the dollar vault, 200 in the euro one.

**A date to picture it.** A dollar holder who asks the issuer on Thursday 31 December 2026 after 3 pm in Paris has missed the day's [cut-off](https://docs.spiko.io/embedded/distributor_api_recipes/order_lifecycle/). Friday is a holiday, so the order counts for Monday 4 January, and the money comes on **Tuesday 5 January** at the earliest, five nights later. Paying a supplier $50,000 from the vault that Thursday evening costs $25, and the supplier has the money in seconds.

**For whoever has a credit line, an overdraft still costs less.** The company keeps its shares, which go on earning, and pays the difference between the two rates. Overdrafts cost French companies 5.07% a year on average ([Banque de France, July 2026](https://www.banque-france.fr/fr/statistiques/credit/financement-des-entreprises-2026-09)). On €1M for one night that is about €140, or €62 once the fund's yield is taken off. The vaults charge 500 and 2,000.

What others charge for a fast exit, as published or read in their code in December 2026:

| Service | Price, in basis points (0.01%) |
|---|---|
| Spiko's instant withdrawal, up to €500,000 a day, euros only | 0.78 and 1.54 (medians of two weeks, [measured on mainnet](DEMAND.md#where-an-instant-exit-is-offered-most-redemptions-use-it)) |
| Fission, for a Treasury fund, a high-yield fund, a credit fund | about 2, 34 and 570 ([estimates of September 2026](https://ncfacanada.org/fission-10m-tokenized-fund-liquidity/)) |
| Hashnote USYC | [3](https://usyc.docs.hashnote.com/llms-full.txt) |
| [Curb](https://github.com/0xdopewilly/curb) (Stellar testnet) | 4 to 34, rising with the use of its pool |
| **Spillway, dollar vault** | **5** (fixed: the vault has no admin) |
| OpenEden TBILL | [5](https://docs.openeden.com/tbill/faq) |
| Upshift RWA Clear | [5 to 500, set per asset](https://docs.upshift.finance/product-types/upshift-rwa-clear/pricing-and-fees) |
| [Afterhours](https://github.com/Dotman-Bei/afterhours), by Dotman-Bei (Stellar testnet) | 10 |
| **Spillway, euro vault** | **20** (a parameter, 0 to 200) |
| [Sluice](https://github.com/rebelchain/sluice) (Stellar testnet) | 50 to 800, by auction |

### When not to use Spillway

- You can wait until the next business day: redeem with the issuer, for free.
- You hold a euro fund and need up to €500,000 in a bank account: Spiko pays that [at once and free of charge](https://docs.spiko.io/documentation/account_management/deposits_withdrawals).
- You have an overdraft or a credit line in the same currency, and need the money for a few nights only.

What is left: funds in dollars, pounds and francs, large amounts, and holders who need a **stablecoin** on Stellar at a time when the issuer is closed. How much that is: [DEMAND.md](DEMAND.md#what-the-issuers-free-service-leaves). A fast exit is worth more when the issuer defers redemptions, which Spiko's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) allows above 25% of net assets for the SAFO funds and 10% for the T-bill funds.

## For the LP

An LP's money is either idle cash, which earns nothing, or fund shares on their way through the issuer's redemption, which earn the fee once and the fund's yield each day. One exit ties the cash up for one business day, so if a share *u* of the vault is in use on an average business day:

```
LP return per year ≈ u × 250 × fee  +  u × yield
```

An LP who may hold the fund could simply do that. So the vault has to earn at least the fund's yield:

| Exit fee | Dollar vault of $1M: use to break even | Exits per business day | Euro vault of €10M: use to break even | Exits per business day |
|---|---|---|---|---|
| 0.02% | 47% | $0.47M | 36% | €3.6M |
| **0.05%** | **26%** | **$0.26M** | 18% | €1.8M |
| 0.20% | 8% | $0.08M | **5.3%** | **€0.53M** |

**Is there that much?** SAFO holders redeemed about $1.9M in the week of 15 December and $4.3M in the next, $0.69M per business day over the two. **A dollar vault of $1M would need 38% of all of it**, one of $500,000 19%. That is a lot for a service nobody has asked for yet, and it is why the vault is small. eurSAFO holders redeemed €28.9M and €25.7M per business day, so €10M at 0.20% needs about 2% of it.

A new vault is empty most of the time and needs the higher fee; with regular volume, 0.02% to 0.05% would be both sustainable and close to the market.

### A real week, replayed

```sh
npm run replay      # offline, from two dated files, a second
```

It takes redemptions that took place on Stellar mainnet and plays them against vaults of several sizes. **It is a calculation, not something Spillway did.** It assumes that all these holders sell to the vault, whatever the fee, and that the issuer pays the next business day. Only the lines that say so count the caps of a vault.

**The dollar fund, 22 to 29 December 2026** ([data](data/spiko-week-2026-12-29.json)): every SAFO redemption, 66 orders worth $4.27M. 59 of them are within the live vault's cap of $100,000 per sale. The two figures are for issuer's money that arrives after, or before, the next day's sales.

| Vault | Volume bought | Orders paid in full | LPs earn at 0.05% | By holding the fund |
|---|---|---|---|---|
| $0.5M | 23% to 41% | 7 to 36 of 66 | $621 to $1,090 | $480 |
| **$1M** | **47% to 65%** | **23 to 55 of 66** | **$1,241 to $1,711** | **$960** |
| $2M | 82% to 88% | 51 to 64 of 66 | $2,173 to $2,332 | $1,920 |
| $5M | 100% | 66 of 66 | $2,646 | $4,800 |
| **The live vault: $1M, with its caps** | **37%** | **49 of 66** | **$970** | **$960** |

The caps of the live vault are $100,000 per sale and $500,000 a day, and nobody can change them any more. They keep one large order from emptying it: it pays more orders in full than the cautious case without caps, but buys less, and its LPs only earn about what the fund gives. We count one sale per order; a holder may make two in a day.

So $1M is about the right size for this fund today, with higher caps: a vault of $5M would earn less than the fund even if everybody came.

**The euro fund, 15 to 21 December 2026** ([data](data/spiko-large-orders-2026-12-22.json)): only what an account redeemed above €500,000 in a day counts, because the issuer pays less than that at once and for free. 19 orders from 17 accounts, €86.5M. Cautious case, money after the next day's sales:

| Vault | Volume bought | Orders paid in full | Worst day | LPs earn at 0.20% | at 0.05% | By holding the fund |
|---|---|---|---|---|---|---|
| €1M | €3.0M (3%) | 2 of 19 | 0% | €6,256 | €1,732 | €537 |
| €10M | €22.1M (26%) | 10 of 19 | 5% | €47,174 | €13,952 | €5,370 |
| €25M | €50.4M (58%) | 13 of 19 | 17% | €107,348 | €31,742 | €13,425 |
| €50M | €75.4M (87%) | 13 of 19 | 75% | €159,370 | €46,167 | €26,849 |

- **A vault runs dry.** At €10M it is short of cash on three days out of five. One order alone was €39.5M.
- **That week was unusual.** The next one had €23.0M above the limit, not €86.5M ([DEMAND.md](DEMAND.md#what-the-issuers-free-service-leaves)).
- **What the replay cannot say:** whether these holders would pay for speed, and at what time they asked. The chain shows the issuer's daily execution, not the order. These are also the two weeks around Christmas.

Exit fees are released to the LPs over the redemption delay ([decision 0010](decisions/0010-fee-release-redemption-size-weekends.md)), so they go to the LPs whose money carries the shares, not to one who arrives just before a large exit.

## What can go wrong for the LP

- **The fund loses value or the issuer does not pay.** LPs bear the loss. Neither fee pays for that risk; they are priced for money-market funds only.
- **The issuer adjusts the NAV on a day of heavy redemptions (swing pricing).** It can cost more than the fee: see [below](#swing-pricing-more-than-the-fee).
- **The gate.** When the issuer defers redemptions, the cash stays tied up longer: the shares still earn the fund's yield, but fewer exits are served. For the SAFO funds the prospectus limits this to 20 valuation days over 3 months.
- **Everyone exits at once.** Caps per exit, per holder and per day slow it down. Once the free cash is used, exits stop until redemptions are paid.
- **Nobody can react on the dollar vault.** Its admin role was given up, so its fee, its caps and its price feed stay as they are ([decision 0013](decisions/0013-proven-nav.md)).

## Swing pricing: more than the fee

Spiko's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) (1 September 2026, page 70) lets the management company lower the NAV of the SAFO fund, by up to **0.50%**, on a day when net redemptions pass a threshold. The reason is fair: those who leave pay the cost of selling the assets. The prospectus does not give the threshold, and we do not know whether an adjustment was ever made. No such rule is given for the T-bill funds.

The vault buys at the last NAV minus its fee, and is paid at the NAV of the day its redemption is executed. For 1,000,000 of shares bought the day before a full adjustment:

| | Dollar vault, 0.05% | Euro vault, 0.20% |
|---|---|---|
| Paid to the holder | 999,500 | 998,000 |
| One day of yield | about + 120 | about + 77 |
| Paid by the issuer, at NAV − 0.50% | about 995,119 | about 995,077 |
| **Loss for the LPs** | **about 4,381, or 0.44% of the shares bought** | **about 2,923, or 0.29%** |

- **For the whole vault** the loss applies to the part held in shares that day. At the break-even use, it is 0.11% of the dollar vault and 0.02% of the euro one.
- **It draws exits at the wrong moment.** A holder who expects the adjustment does better selling to the vault than redeeming at −0.50%. So exits would be highest just before the loss.
- **What limits it today:** the caps per day and per holder bound how many shares are bought before the NAV is known. A tight jump guard also helps: this fund's NAV normally moves about 0.01% a day, so a limit of 0.10% (the setting exists; it is 0.50% by default) would close exits as soon as an adjusted NAV is published. Neither recovers a loss on shares already bought.
- **What a real deployment needs:** the threshold from the issuer, and a fee, a reserve or an agreement that covers the adjustment. This is one more reason to start with the issuer.

## What is left out on purpose

The fee is flat. A fee per night until the issuer pays (a weekend is three nights, not one), plus a small fixed part, would match the cost better; [Octarine](https://github.com/mystic-finance/Stellar-RFQ) prices that way on Stellar testnet. Idle cash could also earn a yield in a lending market. Neither is built.
