# Economics

What an exit costs the holder, and what a liquidity provider (LP) needs to earn. These are calculations from the vault's settings, not results: on testnet the fund and its yield are simulated, and nobody has measured the demand for exits.

Settings used: exit fee 0.20%, fund yield 4% a year, redemption paid one business day later (T+1), about 250 business days a year.

## For the holder

Selling 100,000 of fund shares costs 200. That is what the shares earn in 18 days at 4% (0.20 / 4 × 365).

So an exit makes sense when the cash is needed **today**: a margin call, a payment before a weekend, an opportunity that will not wait. Someone who can wait one business day should redeem with the issuer, for free. The fee is worth more when the issuer's gate defers redemptions (10% of the fund per day for Spiko's SAFO funds, [RedStone, October 2026](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/)).

## For the LP

An LP's money is either idle cash, which earns nothing, or fund shares on their way through the issuer's redemption, which earn the fee once and the fund's yield each day. One exit ties the cash up for one business day, so if a share *u* of the vault is in use on an average business day:

```
LP return per year ≈ u × 250 × 0.20%  +  u × 4%
```

| Vault in use on average (u) | From fees | From the fund's yield | LP return |
|---|---|---|---|
| 5% | 2.5% | 0.2% | 2.7% |
| **7.4%** | **3.7%** | **0.3%** | **4.0%: the same as holding the fund** |
| 10% | 5.0% | 0.4% | 5.4% |
| 25% | 12.5% | 1.0% | 13.5% |

Below about 7% of use, an LP would do better by holding the fund directly, if the LP is eligible for it. Each unit of cash must serve about **19 exits a year** to break even. A vault of $10M therefore needs about $185M of exits a year, close to 12% of the SAFO family's $1.5B. We do not know whether that demand exists: it is the first thing to check with an issuer.

Exit fees are released to the LPs over the redemption delay ([decision 0010](decisions/0010-fee-release-redemption-size-weekends.md)), so they go to the LPs whose money carries the shares, not to one who arrives just before a large exit.

## What can go wrong for the LP

- **The fund loses value or the issuer does not pay.** LPs bear the loss. A fee of 0.20% does not pay for that risk; it is priced for money-market funds only.
- **The gate.** When the issuer defers redemptions, the cash stays tied up longer: the shares still earn the fund's yield, but fewer exits are served.
- **Everyone exits at once.** Caps per exit, per holder and per day slow it down. Once the free cash is used, exits stop until redemptions are paid.

## What is left out on purpose

The fee is flat. A fee that rises when cash is scarce, or with the days until the issuer pays (a weekend costs the vault three days, not one), would match the cost better. Idle cash could also earn a yield in a lending market. Neither is built.
