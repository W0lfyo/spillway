# Demand: what holders redeem on Stellar today, and how many are paid at once

Spillway sells one thing: cash now instead of the fund's normal redemption. So two questions come first. Do holders of tokenized funds redeem, and do they use an instant exit when somebody offers one? Both can be measured, because the shares of Spiko's funds, the largest family on Stellar, move in public on mainnet.

```sh
npm run demand      # reads Stellar mainnet, no key needed, about 35 seconds
```

A public RPC keeps seven days, so the command measures the last week, not the one below. The numbers here come from two runs on 22 December 2026: [redemptions](data/spiko-redemptions-2026-12-22.json) (ledgers 66,001,110 to 66,122,009) and [instant withdrawals](data/spiko-instant-2026-12-22.json) (ledgers 66,011,748 to 66,132,647).

## Holders redeem every business day

Every Spiko fund on Stellar sends its redemptions to one contract, [`CAVZK26E…`](https://stellar.expert/explorer/public/contract/CAVZK26ERVGKGXLQGEOKPAQGIZS2YKN4BSXOYDMUY365EV66ZNSFEDBS). From 15 to 21 December 2026 it executed **2,626 redemptions from 1,885 accounts, none on Saturday or Sunday**.

| Fund | Redemptions | Accounts | Shares redeemed | Part of the fund |
|---|---|---|---|---|
| eurSAFO | 2,174 | 1,558 | 141,828,643 | 7.9% |
| EUTBL | 305 | 236 | 15,846,978 | 7.4% |
| SAFO | 80 | 68 | 1,853,167 | 1.2% |
| USTBL | 26 | 22 | 2,293,490 | 6.8% |
| gbpSAFO | 25 | 22 | 778,455 | 2.7% |
| UKTBL | 13 | 12 | 701,216 | 10.0% |
| chfSAFO, eurSPKCC | 3 | 3 | 27,549 | 0.3% |

eurSAFO alone: **€144.7M** at its official NAV of 1.020167, about €28.9M per business day, from €11.3M on the 17th to €58.2M on the 21st. Half of its redemptions are under 4,000 shares; the ten largest are 58% of the volume.

## Where an instant exit is offered, most redemptions use it

Spiko pays eurSAFO holders ("Spiko Euro" in its [list of funds](https://docs.spiko.io/documentation/product_overview/smart_cash/funds/)) and EUTBL holders at once, [24/7, free of charge, up to €500,000 a day](https://docs.spiko.io/documentation/account_management/deposits_withdrawals), into a bank account. Somebody then waits for the fund's money instead of them, and this wait can be seen on chain.

**How we recognise it. This is our inference: Spiko does not document it.** A holder sends shares to an account, and that account later redeems the same amount, or up to 0.1% less. Example: on Saturday 19 December [shares worth €300,023.53 move](https://stellar.expert/explorer/public/tx/edb46c90f788eb5c7ba63c28d2d4a7af38f2d6d09a1f505e4bc4fc4333eb7224), and on Monday evening the account that received them [redeems exactly €300,000.00](https://stellar.expert/explorer/public/tx/164e944c484449cea758154500cbf1f3f14d4e1bf26cff3164fe6cdb82ceb143).

| Fund | Instant service | Redemptions paid at once before |
|---|---|---|
| eurSAFO | yes | **1,382 of 2,174 (64%)**, 21% of the volume |
| EUTBL | yes | **182 of 304 (60%)** |
| SAFO, USTBL, gbpSAFO, UKTBL, chfSAFO, eurSPKCC | no | 1 of 147 |

Two things fit this reading. The funds without the service show almost none. And [Spiko's own figures](https://chainwire.org/2026/11/05/safo-becomes-the-worlds-largest-tokenized-fund-seven-months-after-launch/) of November 2026 say the same: more than 10,000 instant withdrawals since launch, more than four in ten in the evening, at night or at the weekend.

For eurSAFO that week:

| | |
|---|---|
| Instant withdrawals started | 1,848, €42.2M; half are under €3,375 |
| Outside office hours in Paris (Monday to Friday, 9:00 to 18:00) | 45%, of which 262 at the weekend, when the fund is closed |
| How long somebody carried the wait | 14 hours (median), 58 hours for one in ten |
| What the service kept from the client | 0.78 basis points (median), 1.4 on average. **Spillway's fee is 20** |

So the need for speed is not a guess. The price is the open question: what these clients use is almost free.

## What the issuer's free service leaves

A vault that charges 0.20% cannot compete with that service. Three things are outside it:

- **Large amounts.** Adding up each account's redemptions per day, **€86.5M of the €144.7M, 60%, was above €500,000**, by 17 accounts. A vault of €10M could only pay a piece of the largest ones: the biggest single redemption was about €40M.
- **Other currencies.** The service is for euros only. Holders of the dollar, pound and franc funds have no instant exit at any size.
- **Cash on Stellar.** It pays into a bank account. For stablecoins, Spiko's documentation gives [one pair, SAFO to USDC, on Ethereum](https://docs.spiko.io/documentation/tokenization/transfers). A platform that works in stablecoins feels this: [Fipto](https://capitalpioneer.co.uk/news/fipto-and-spiko-bring-fund-yield-to-stablecoin-balances) places its clients' idle EURC, USDC and euros in Spiko's funds, and gets the money back "within one to two business days". It is a public example of such a platform, not a client of ours.

[ECONOMICS.md](ECONOMICS.md) works out that LPs break even when 5.3% of the vault is used per business day. For €10M that is €0.53M of exits a day: 1.8% of what eurSAFO holders redeemed that week, or 3.1% of the part above €500,000.

## Who these holders are

We read the accounts behind those redemptions on mainnet on 22 December 2026 (the command does it again):

- **1,022 of the 1,558 accounts that redeemed eurSAFO are the accounts in between** described above, not final holders. So "1,885 accounts" is not a number of clients.
- **None of the 1,885 has a trustline**, so none could receive USDC or EURC as it is.
- **1,818 (96%) hold no XLM at all**, and 1,820 (97%) have their minimum balance paid by another account.

Someone else sets these accounts up and pays for them. **That puts the issuer, or the platform or custodian that runs the accounts, first**: it approves the vault, offers the instant exit in its own product, and pays for the trustline and the fee, as it already pays for the rest of the account.

eurSAFO is the largest tokenized fund on Stellar: $1.98B, ahead of Franklin Templeton's BENJI at $1.23B, in RWA.xyz figures [quoted on 19 December 2026](https://coinstats.app/news/01465eace50f66b88ed94d1273e3ff1422eef36e49da6446d7554c10494ffe32_Stellars-tokenized-funds-grow-to-504B-as-monthly-transfers-rise-929/). Our own reading of its supply and NAV gives €1.84B.

## The issuer is building the same thing elsewhere

On 17 November 2026 OpenZeppelin published its [audit of Spiko's `InstantRedemption` contract](https://www.openzeppelin.com/news/spiko-instantredemption-audit): a stablecoin buffer that pays holders at the latest NAV at once, then redeems the shares through the normal process, the same mechanism as Spillway. According to the audit it is intended for Ethereum mainnet only, and the buffer is the issuer's. We know of no equivalent on Stellar, where most of Spiko's assets are ([$1.9B in December 2026](https://www.tokenpost.com/news/investing/44939)). So the largest issuer sees the need; it could also bring its own contract to Stellar.

## Entries could pay for most exits

On the four business days seen in full, the eurSAFO shares issued the same day cover **92% of the redemptions** (100%, 100%, 67% and 100%). Some of these entries may be moves from another chain. It suggests that a vault which also sold its shares to people entering the fund would carry much less. Spillway does not do that.

## What these numbers do not show

- **That holders would pay 0.20%.** They use a service that costs about 1 basis point. RedStone, which sells such services, writes that ["T+1 Treasury holders rarely pay for speed"](https://www.redstone.finance/blog/tokenized-does-not-mean-instantly-redeemable/).
- **That they want stablecoins.** The fund's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) lets investors choose to be paid in USDC or EURC, an option the management company may suspend; we do not know how many do. Without a trustline, the accounts above are most likely paid in a bank account, or on another network.
- **That every transfer counted as "started" is an instant withdrawal.** The command counts any transfer of shares from a holder to another account, redeemed later or not. On the evening of 22 December it also counted [one of €2,150,000](https://stellar.expert/explorer/public/tx/7d5a7d51a503fe5949dc27ebf9aa6d0a893507f32655bcc2e85123da5d5a8f9d), above the service's daily limit and not redeemed at that time. The 64% does not have this problem: it counts only the transfers followed by a redemption of the same amount.
- **How long the holders of large amounts waited.** They place orders off chain. For the SAFO funds, Spiko gives a [3 pm Paris cut-off](https://docs.spiko.io/embedded/distributor_api_recipes/order_lifecycle/) and [access the next business day](https://docs.spiko.io/documentation/product_overview/smart_cash/funds/).
- **A normal week.** This is one week, just before Christmas.

No issuer, holder or liquidity provider has committed to using Spillway yet.

What other projects offer for the same need: [COMPARISON.md](COMPARISON.md).
