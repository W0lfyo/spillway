# Demand: what holders redeem on Stellar today

Spillway sells one thing: cash now instead of the fund's normal redemption. So the first question is whether holders of tokenized funds redeem at all, and how much. This can be measured, because redemptions of Spiko's funds, the largest family on Stellar, are public events on mainnet.

```sh
npm run demand      # reads Stellar mainnet, no key needed, about 15 seconds
```

## One week, 15 to 21 December 2026

Every Spiko fund on Stellar sends its redemptions to one contract, [`CAVZK26E…`](https://stellar.expert/explorer/public/contract/CAVZK26ERVGKGXLQGEOKPAQGIZS2YKN4BSXOYDMUY365EV66ZNSFEDBS). It emits an event when a holder hands the shares over and another when the issuer burns them. We counted each executed redemption once ([data](data/spiko-redemptions-2026-12-22.json), ledgers 66,001,110 to 66,122,009):

- **2,626 redemptions by 1,885 different accounts.**
- **None on Saturday or Sunday**, 400 to 750 on each business day.
- **eurSAFO alone: €144.7M**, 7.9% of the fund, in 2,174 redemptions by 1,558 accounts. That is about €28.9M per business day, at the fund's official NAV of 1.020167 ([Spiko's feed on Arbitrum One](https://docs.spiko.io/documentation/tokenization/nav)).
- Half of eurSAFO's redemptions are under 4,000 shares; the ten largest are 58% of the volume.

| Fund | Redemptions | Accounts | Shares redeemed | Part of the fund |
|---|---|---|---|---|
| eurSAFO | 2,174 | 1,558 | 141,828,643 | 7.9% |
| EUTBL | 305 | 236 | 15,846,978 | 7.4% |
| SAFO | 80 | 68 | 1,853,167 | 1.2% |
| USTBL | 26 | 22 | 2,293,490 | 6.8% |
| gbpSAFO | 25 | 22 | 778,455 | 2.7% |
| UKTBL | 13 | 12 | 701,216 | 10.0% |
| chfSAFO, eurSPKCC | 3 | 3 | 27,549 | 0.3% |

## What it means for a vault

[ECONOMICS.md](ECONOMICS.md) works out that liquidity providers break even when 7.4% of the vault is used per business day. For a vault of €10M that is €0.74M of exits a day, **2.6% of what eurSAFO holders redeemed per day that week**. The vault does not need new behaviour, only a small part of redemptions that already happen.

## The issuer is building the same thing elsewhere

On 17 November 2026 OpenZeppelin published its [audit of Spiko's `InstantRedemption` contract](https://www.openzeppelin.com/news/spiko-instantredemption-audit): a stablecoin buffer that pays holders at the latest NAV at once, then redeems the shares through the normal process, the same mechanism as Spillway. According to the audit it is intended for Ethereum mainnet only, and the buffer is the issuer's. Stellar, where most of Spiko's assets are ([$1.9B in December 2026](https://www.tokenpost.com/news/investing/44939)), has no equivalent that we know of. So the largest issuer sees the need; it could also bring its own contract to Stellar.

## What these numbers do not show

- **That holders would pay for speed.** They redeem; whether they would pay 0.20% to be paid at once is not known.
- **How long they waited.** Holders place orders off chain. The two events are minutes apart because both belong to the issuer's daily execution. For the SAFO funds, Spiko's documentation gives a [3 pm Paris cut-off](https://docs.spiko.io/embedded/distributor_api_recipes/order_lifecycle/) and [access the next business day](https://docs.spiko.io/documentation/product_overview/smart_cash/funds/).
- **That they want stablecoins.** The fund's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) lets investors choose to be paid in USDC or EURC; we do not know how many do. The three holder accounts we looked at hold no XLM and no trustline: another account pays their network fees, and they are most likely paid in a bank account.
- **A normal week.** This is one week, just before Christmas. A public RPC only keeps seven days, so running the command later measures another week.
- **That a holder has no alternative.** Spiko offers a [free instant bank withdrawal](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), up to €500,000 a day, for "Spiko Euro" and "Spiko T-Bills Euro" (EUTBL). The page does not name the SAFO funds.

No issuer, holder or liquidity provider has committed to using Spillway yet.
