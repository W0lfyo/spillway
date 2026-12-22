# Demand: what holders redeem on Stellar today

Spillway sells one thing: cash now instead of the fund's normal redemption. So the first question is whether holders of tokenized funds redeem at all, and how much. This can be measured, because redemptions of Spiko's funds, the largest family on Stellar, are public events on mainnet.

```sh
npm run demand      # reads Stellar mainnet, no key needed, about 25 seconds
```

## One week, 15 to 21 December 2026

Every Spiko fund on Stellar sends its redemptions to one contract, [`CAVZK26E…`](https://stellar.expert/explorer/public/contract/CAVZK26ERVGKGXLQGEOKPAQGIZS2YKN4BSXOYDMUY365EV66ZNSFEDBS). It emits an event when a holder hands the shares over and another when the issuer burns them. We counted each executed redemption once ([data](data/spiko-redemptions-2026-12-22.json), ledgers 66,001,110 to 66,122,009):

- **2,626 redemptions by 1,885 different accounts.**
- **None on Saturday or Sunday**, 400 to 750 on each business day.
- **eurSAFO alone: €144.7M**, 7.9% of the fund, in 2,174 redemptions by 1,558 accounts. That is about €28.9M per business day, from €11.3M on the 17th to €58.2M on the 21st, at the fund's official NAV of 1.020167 ([Spiko's feed on Arbitrum One](https://docs.spiko.io/documentation/tokenization/nav)).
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

[ECONOMICS.md](ECONOMICS.md) works out that liquidity providers break even when 5.3% of the vault is used per business day. For a vault of €10M that is €0.53M of exits a day, **1.8% of what eurSAFO holders redeemed per day that week**. The vault does not need new behaviour, only a small part of redemptions that already happen.

The figure moves with the week. `npm run demand` reads the last seven days and averages only the business days it sees from start to end: run on 22 December at 14:04 UTC, it found four of them, €31.7M a day, so 1.7%.

## What the issuer's free service leaves

Spiko already pays eurSAFO holders ("Spiko Euro" in its [list of funds](https://docs.spiko.io/documentation/product_overview/smart_cash/funds/)) and EUTBL holders at once, 24/7 and free of charge, [up to €500,000 a day](https://docs.spiko.io/documentation/account_management/deposits_withdrawals). A vault that charges 0.20% cannot compete with that. Three things are outside it:

- **Large amounts.** Adding up each account's redemptions per day, **€86.5M of the €144.7M, 60%, was above €500,000**, by 27 accounts. A €10M vault would break even with 3.1% of that part. It could only pay a piece of the largest ones: the biggest single redemption was about €40M.
- **Other currencies.** The free service is for euros only, not for the dollar, pound and franc funds.
- **Cash on Stellar.** It pays into a bank account. For stablecoins, Spiko's documentation gives [one pair, SAFO to USDC, on Ethereum](https://docs.spiko.io/documentation/tokenization/transfers).

An account is not always one client, and we do not know how many of these holders wanted the money the same day.

## Who these holders are

We read the accounts behind those redemptions on mainnet on 22 December 2026 (the command does it again):

- **None of the 1,885 has a trustline**, so none could receive USDC or EURC as it is.
- **1,818 (96%) hold no XLM at all**, and 1,820 (97%) have their minimum balance paid by another account.

So these are accounts that someone else sets up and pays for, not people who use a Stellar wallet by themselves. The path our web app shows, where the holder signs, pays the network fee and has 0.5 XLM for a new trustline, is not one they could follow today. **That puts the issuer, or the custodian that runs the accounts, first**: it approves the vault, offers the instant exit in its own product, and pays for the trustline and the fee, as it already pays for the rest of the account. Stellar has sponsored reserves and fee-bump transactions for this; we have not built or tested that part.

eurSAFO is the largest tokenized fund on Stellar: $1.98B, ahead of Franklin Templeton's BENJI at $1.23B, in RWA.xyz figures [quoted on 19 December 2026](https://coinstats.app/news/01465eace50f66b88ed94d1273e3ff1422eef36e49da6446d7554c10494ffe32_Stellars-tokenized-funds-grow-to-504B-as-monthly-transfers-rise-929/). Our own reading of its supply and NAV gives €1.84B.

## The issuer is building the same thing elsewhere

On 17 November 2026 OpenZeppelin published its [audit of Spiko's `InstantRedemption` contract](https://www.openzeppelin.com/news/spiko-instantredemption-audit): a stablecoin buffer that pays holders at the latest NAV at once, then redeems the shares through the normal process, the same mechanism as Spillway. According to the audit it is intended for Ethereum mainnet only, and the buffer is the issuer's. Stellar, where most of Spiko's assets are ([$1.9B in December 2026](https://www.tokenpost.com/news/investing/44939)), has no equivalent that we know of. So the largest issuer sees the need; it could also bring its own contract to Stellar.

## What these numbers do not show

- **That holders would pay for speed.** They redeem; whether they would pay 0.20% to be paid at once is not known.
- **How long they waited.** Holders place orders off chain. The two events are minutes apart because both belong to the issuer's daily execution. For the SAFO funds, Spiko's documentation gives a [3 pm Paris cut-off](https://docs.spiko.io/embedded/distributor_api_recipes/order_lifecycle/) and [access the next business day](https://docs.spiko.io/documentation/product_overview/smart_cash/funds/).
- **That they want stablecoins.** The fund's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) lets investors choose to be paid in USDC or EURC; we do not know how many do. The accounts that redeemed have no trustline (above), so they are most likely paid in a bank account, or on another network.
- **A normal week.** This is one week, just before Christmas. A public RPC only keeps seven days, so running the command later measures another week.
- **That a holder has no alternative.** Spiko offers a [free instant bank withdrawal](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), up to €500,000 a day, for "Spiko Euro" (eurSAFO) and "Spiko T-Bills Euro" (EUTBL). These are euro bank transfers; what they leave out is [above](#what-the-issuers-free-service-leaves).

No issuer, holder or liquidity provider has committed to using Spillway yet.
