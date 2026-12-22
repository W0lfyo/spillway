# Economics

What an exit costs the holder, and what a liquidity provider (LP) needs to earn. These are calculations from the vault's settings, not results: on testnet the fund and its yield are simulated. What holders really redeem on Stellar mainnet is measured in [DEMAND.md](DEMAND.md).

Settings used: exit fee 0.20%, fund yield 2.8% a year (what eurSAFO's official NAV gained from July to December 2026: 1.007297 on 1 July, 1.020167 on 21 December, on [Spiko's feed](https://docs.spiko.io/documentation/tokenization/nav)), redemption paid one business day later (T+1), about 250 business days a year.

## For the holder

Selling 100,000 of fund shares costs 200. That is what the shares earn in 26 days at 2.8% (0.20 / 2.8 × 365).

**For one night, 0.20% is expensive.** Overdrafts cost French companies 5.07% a year on average ([Banque de France, July 2026](https://www.banque-france.fr/fr/statistiques/credit/financement-des-entreprises-2026-09)). On €1M, one night of overdraft at that rate is about €140; selling to Spillway is €2,000. A company that has a credit line should use it.

What others charge for a fast exit, as published or read in their code in December 2026:

| Service | Price, in basis points (0.01%) |
|---|---|
| Spiko's instant withdrawal, up to €500,000 a day, euros only | 0.78 (median, [measured on mainnet](DEMAND.md#where-an-instant-exit-is-offered-most-redemptions-use-it)) |
| Fission, for a Treasury fund, a high-yield fund, a credit fund | about 2, 34 and 570 ([estimates of September 2026](https://ncfacanada.org/fission-10m-tokenized-fund-liquidity/)) |
| Hashnote USYC | [3](https://usyc.docs.hashnote.com/llms-full.txt) |
| [Curb](https://github.com/0xdopewilly/curb) (Stellar testnet) | 4 to 34, rising with the use of its pool |
| OpenEden TBILL | [5](https://docs.openeden.com/tbill/faq) |
| Upshift RWA Clear | [5 to 500, set per asset](https://docs.upshift.finance/product-types/upshift-rwa-clear/pricing-and-fees) |
| [Afterhours](https://github.com/Dotman-Bei/afterhours), by Dotman-Bei (Stellar testnet) | 10 |
| **Spillway** | **20** (a parameter, 0 to 200) |
| [Sluice](https://github.com/rebelchain/sluice) (Stellar testnet) | 50 to 800, by auction |

So at 0.20% Spillway is at the high end for a money-market fund. The fee is a parameter, and a busy vault can live on much less: see [below](#a-lower-fee-needs-a-busier-vault).

### When not to use Spillway

- You can wait one business day: redeem with the issuer, for free.
- You hold a euro fund and need up to €500,000 in a bank account: Spiko pays that [at once and free of charge](https://docs.spiko.io/documentation/account_management/deposits_withdrawals).
- You have an overdraft or a credit line, and need the money for a few nights only: up to about two weeks, it costs less.

What is left: large amounts, funds in dollars, pounds and francs, and holders who need a **stablecoin** on Stellar at a time when the issuer is closed. How much that is: [DEMAND.md](DEMAND.md#what-the-issuers-free-service-leaves). The fee is worth more when the issuer defers redemptions, which Spiko's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) allows above 25% of net assets for the SAFO funds and 10% for the T-bill funds.

## For the LP

An LP's money is either idle cash, which earns nothing, or fund shares on their way through the issuer's redemption, which earn the fee once and the fund's yield each day. One exit ties the cash up for one business day, so if a share *u* of the vault is in use on an average business day:

```
LP return per year ≈ u × 250 × 0.20%  +  u × 2.8%
```

| Vault in use on average (u) | From fees | From the fund's yield | LP return |
|---|---|---|---|
| **5.3%** | **2.7%** | **0.1%** | **2.8%: the same as holding the fund** |
| 10% | 5.0% | 0.3% | 5.3% |
| 25% | 12.5% | 0.7% | 13.2% |

Below about 5% of use, an LP would do better by holding the fund directly, if the LP is eligible for it. Each unit of cash must serve about **13 exits a year** to break even. A vault of €10M therefore needs about €133M of exits a year, €0.53M per business day. In the week of 15 to 21 December 2026, eurSAFO holders redeemed about €28.9M per business day, so the vault would need 1.8% of it, or 3.1% of the part above €500,000 per account and per day; the figure moves with the week ([DEMAND.md](DEMAND.md)). Whether those holders would pay 0.20% to be paid at once is not known: it is the first thing to check with an issuer.

### A lower fee needs a busier vault

The same formula, solved for the use at which an LP earns as much as by holding the fund:

| Exit fee | Vault in use to break even | Exits per business day for a vault of €10M |
|---|---|---|
| 0.01% | 53% | €5.3M |
| 0.02% | 36% | €3.6M |
| 0.04% | 22% | €2.2M |
| 0.05% | 18% | €1.8M |
| **0.20%** | **5.3%** | **€0.53M** |

eurSAFO holders redeemed €28.9M per business day in the week measured, so a vault of €10M at 0.05% would need 6% of it. The rate starts high because a new vault is empty most of the time; with regular volume, a fee of 0.02% to 0.05% would be both sustainable and close to the market.

### A real week, replayed

```sh
npm run replay      # offline, from a dated file, a second
```

It takes the large eurSAFO redemptions of 15 to 21 December 2026 ([data](data/spiko-large-orders-2026-12-22.json), one transaction hash or more per order) and plays them against vaults of several sizes. Only what an account redeemed above €500,000 in a day counts, because the issuer pays less than that at once and for free: 19 orders from 17 accounts, €86.5M. **It is a calculation, not something Spillway did.** It assumes that all these holders sell to the vault, whatever the fee, that the caps allow it, and that the issuer pays the next business day, too late for that day's sales.

| Vault | Volume bought | Orders paid in full | Worst day | LPs earn at 0.20% | at 0.05% | at 0.02% | By holding the fund |
|---|---|---|---|---|---|---|---|
| €1M | €3.0M (3%) | 2 of 19 | 0% | €6,256 | €1,732 | €831 | €537 |
| €10M | €22.1M (26%) | 10 of 19 | 5% | €47,174 | €13,952 | €7,325 | €5,370 |
| €25M | €50.4M (58%) | 13 of 19 | 17% | €107,348 | €31,742 | €16,648 | €13,425 |
| €50M | €75.4M (87%) | 13 of 19 | 75% | €159,370 | €46,167 | €23,567 | €26,849 |

- **A vault runs dry.** At €10M it is short of cash on three days out of five. One order alone was €39.5M: no vault below that size can pay it whole. If the issuer's money comes back before the next day's sales, €10M buys 44% of the volume instead of 26%.
- **LPs need a small part of this flow.** The €10M vault earns as much as the fund with €2.5M of sales in the week at 0.20%, 3% of these orders. That agrees with the break-even above.
- **A large vault at a low fee does worse than the fund:** at 0.02%, €50M earns less even if everybody comes.
- **What it cannot say:** whether these holders would pay for speed, and at what time they asked. The chain shows the issuer's daily execution, not the order. It is also one week, just before Christmas.

Exit fees are released to the LPs over the redemption delay ([decision 0010](decisions/0010-fee-release-redemption-size-weekends.md)), so they go to the LPs whose money carries the shares, not to one who arrives just before a large exit.

## What can go wrong for the LP

- **The fund loses value or the issuer does not pay.** LPs bear the loss. A fee of 0.20% does not pay for that risk; it is priced for money-market funds only.
- **The issuer adjusts the NAV on a day of heavy redemptions (swing pricing).** It can cost more than the fee: see [below](#swing-pricing-more-than-the-fee).
- **The gate.** When the issuer defers redemptions, the cash stays tied up longer: the shares still earn the fund's yield, but fewer exits are served. For the SAFO funds the prospectus limits this to 20 valuation days over 3 months.
- **Everyone exits at once.** Caps per exit, per holder and per day slow it down. Once the free cash is used, exits stop until redemptions are paid.

## Swing pricing: more than the fee

Spiko's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) (1 September 2026, page 70) lets the management company lower the NAV of the SAFO fund, by up to **0.50%**, on a day when net redemptions pass a threshold. The reason is fair: those who leave pay the cost of selling the assets. The prospectus does not give the threshold, and we do not know whether an adjustment was ever made. No such rule is given for the T-bill funds.

The vault buys at the last NAV minus 0.20%, and is paid at the NAV of the day its redemption is executed. For 1,000,000 of shares bought the day before a full adjustment:

| | |
|---|---|
| Paid to the holder | 998,000 |
| One day of yield at 2.8% | about + 77 |
| Paid by the issuer, at NAV − 0.50% | about 995,077 |
| **Loss for the LPs** | **about 2,923, or 0.29% of the shares bought** |

- **For the whole vault** the loss is 0.29% of the part held in shares that day: 0.02% of the vault at the break-even use of 5.3%, 0.07% at 25%, 0.29% if all of it is in shares. An adjustment of up to 0.21% is covered by the fee and the day's yield.
- **It draws exits at the wrong moment.** A holder who expects the adjustment does better selling to the vault at −0.20% than redeeming at −0.50%. So exits would be highest just before the loss.
- **What limits it today:** the caps per day and per holder bound how many shares are bought before the NAV is known. A tight jump guard also helps: this fund's NAV normally moves about 0.01% a day, so a limit of 0.10% (the setting exists; it is 0.50% by default) would close exits as soon as an adjusted NAV is published. Neither recovers a loss on shares already bought.
- **What a real deployment needs:** the threshold from the issuer, and a fee, a reserve or an agreement that covers the adjustment. This is one more reason to start with the issuer.

## What is left out on purpose

The fee is flat. A fee per night until the issuer pays (a weekend is three nights, not one), plus a small fixed part, would match the cost better; [Octarine](https://github.com/mystic-finance/Stellar-RFQ) prices that way on Stellar testnet. Idle cash could also earn a yield in a lending market. Neither is built.
