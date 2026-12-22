# Economics

What an exit costs the holder, and what a liquidity provider (LP) needs to earn. These are calculations from the vault's settings, not results: on testnet the fund and its yield are simulated. What holders really redeem on Stellar mainnet is measured in [DEMAND.md](DEMAND.md).

Settings used: exit fee 0.20%, fund yield 2.8% a year (what eurSAFO's official NAV gained from July to December 2026: 1.007297 on 1 July, 1.020167 on 21 December, on [Spiko's feed](https://docs.spiko.io/documentation/tokenization/nav)), redemption paid one business day later (T+1), about 250 business days a year.

## For the holder

Selling 100,000 of fund shares costs 200. That is what the shares earn in 26 days at 2.8% (0.20 / 2.8 × 365).

So an exit makes sense when the cash is needed **today**: a margin call, a payment before a weekend, an opportunity that will not wait. Someone who can wait one business day should redeem with the issuer, for free. So should an eurSAFO holder who needs up to €500,000 in a bank account: Spiko pays that [at once and free of charge](https://docs.spiko.io/documentation/account_management/deposits_withdrawals). What this leaves for a vault is measured in [DEMAND.md](DEMAND.md#what-the-issuers-free-service-leaves). The fee is worth more when the issuer's gate defers redemptions, which Spiko's prospectus allows above 25% of net assets for the SAFO funds and 10% for the T-bill funds ([prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf)).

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

The fee is flat. A fee that rises when cash is scarce, or with the days until the issuer pays (a weekend costs the vault three days, not one), would match the cost better. Idle cash could also earn a yield in a lending market. Neither is built.
