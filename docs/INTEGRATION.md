# Paying from fund shares, in your own product

For a payment platform or a treasury tool whose clients hold shares of a tokenized fund. Your client owes a supplier 500 dollars and holds only fund shares. One transaction, signed once, sells just enough shares to a Spillway vault and pays the supplier the exact amount.

The whole integration is [`examples/pay-invoice.ts`](../examples/pay-invoice.ts): about 20 lines of code. `npm run judge` runs that file on testnet and checks that the supplier got the exact amount.

## Try it without writing code

The price of a payment of 500 dollars, read from the live contract with the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) (nothing is sent, and any existing testnet account can be the source):

```sh
stellar contract invoke --network testnet --send no \
  --source-account GAZJFSIJGNY5TA3YITQ3QNUUYPPV26H5UO7NDMANTL3IU4RRGEX4OP2R \
  --id CAEUWWWD3HW66JDIRBZOLTP76BJHFQR742YMOIWSSADMKE52JPEWU2NO \
  -- quote_pay --amount 5000000000
```

The answer gives the shares to sell (5 decimals), the fee and the price used (7 decimals).

## The three calls

| Call of `fund-pay` | Who signs | What it does |
|---|---|---|
| `quote_pay(amount)` | nobody, it is a read | The fewest shares that pay for `amount` now, the fee, and the age of the price |
| `pay(payer, to, amount, max_shares, reference)` | your client | Sells the shares and pays the supplier. Both happen, or neither |
| `payment(payer, reference)` | nobody, it is a read | The record of a payment: amount, shares, supplier, time. Use it to reconcile |

- **Your client needs no XLM.** You wrap its signed transaction in a fee-bump and pay the network fee. You cannot change what it signed: the network refuses it (`txBadAuth`).
- **`max_shares`** is the most your client agrees to sell. Pass the quoted number: if the price falls in between, the payment is refused (`TooManyShares`) and you ask for a new quote.
- **`reference`** is 32 bytes of your choice, and one payer can use it only once. `invoiceReference(supplier, number)` hashes the supplier's address with the invoice number, so a retry never pays twice.
- **`to`** can be a muxed address (`M…`): an exchange or a custodian then sees which client the money is for.

## Before the first payment

| Who | Needs |
|---|---|
| Your client | the issuer's approval as a holder of the fund, which it already has if it holds shares |
| The supplier | an account that can hold the stablecoin (a trustline). No approval from the fund |
| The vault | enough stablecoin: `exit_capacity(holder)` of the vault gives the most it buys from your client now |

## When it is refused

Nothing is sold and nothing is sent. The codes from 101 are `fund-pay`'s, those below are the vault's.

| Error | What to do |
|---|---|
| `InvoiceAlreadyPaid` (103) | It is paid. Read the record with `payment` |
| `TooManyShares` (104) | The price moved. Ask for a new quote |
| `SupplierCannotReceive` (105) | The supplier must add a trustline for the stablecoin |
| `NotEligible` (2) | The issuer has not approved this holder, or no longer does |
| `NavStale` (4) | The vault has no recent price, so it buys nothing. Redeem with the issuer |
| `InsufficientLiquidity` (10) | The vault does not hold enough stablecoin. Pay less, or redeem with the issuer |

The other codes are in the error tables of the clients (`fundPay.PayError`, `spillwayVault.VaultError`), each with a sentence. A vault can run out of stablecoin, so keep the usual redemption as your second path.

## Another fund

`fund-pay` is bound to one vault, and a vault to one fund. A fund on Spiko's contracts, a SEP-57 token and a classic asset with `AUTH_REQUIRED` all work: see [how the pieces fit](ARCHITECTURE.md). Everything here runs on testnet, with a simulated fund; the contracts have had no external audit ([security model](SECURITY.md)).
