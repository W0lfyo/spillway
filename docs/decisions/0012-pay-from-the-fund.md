# 0012: Pay a supplier from fund shares

- **Status:** accepted (2026-12-22); point 4 changed on 2026-12-23

## Context

A company leaves the fund because it needs cash, often to pay somebody. With the vault alone that takes two steps: sell a round number of shares, then send the money. It also takes XLM for the network fees, which real holders do not keep: of the accounts that redeemed eurSAFO on mainnet in one week, 96% held none, and 97% had their minimum balance paid by another account ([DEMAND.md](../DEMAND.md)).

The need is described by others. The Stellar Development Foundation wants tokenized funds to be ["spent in a payment"](https://stellar.org/blog/foundation-news/stellar-2026-year-in-review), and [HSBC, Franklin Templeton, Tradeweb and Uber](https://www.about.us.hsbc.com/newsroom/press-releases/uber-completes-pilot-of-a-first-ever-on-chain-liquidity-and-settlement-solution-on-a-public-network) ran a pilot on another network where cash earns yield until it is paid out. No company has asked us for it.

**What we found elsewhere** (public code read on 22 December 2026, Swipe and Laci on 23 December, Snipbond on 29 December; projects found by keyword searches of the public repositories that mention this hackathon and by web searches; others may be missing):

| Project | How it pays from fund shares |
|---|---|
| [Tenor](https://github.com/Cyberking99/tenor), [afterhours](https://github.com/phoenix-2203/afterhours) (this hackathon) | A loan against the shares is paid to a merchant or another payee |
| [Ballast](https://github.com/DevTobis/ballast), [Octarine](https://github.com/mystic-finance/Stellar-RFQ) | A sale whose proceeds can go to another address. The caller gives a number of shares, not the amount to pay |
| [Swipe](https://github.com/Iwetan77/swipe) (this hackathon) | Not from fund shares: an invoice paid once, at its exact amount, in USDC the payer already has, by an account that can hold no XLM |
| [Snipbond](https://github.com/SannyDermawan/Snipbond) (this hackathon) | An exact payment by selling just enough tokenized bonds, on open exchanges: it needs a market for the token |
| [Laci](https://github.com/DivaManik/laci) (this hackathon) | Not from fund shares: an exact withdrawal to a supplier, topped up from a DeFindex vault that gives USDC back at once |

So this is a twist on known parts, not a new category. What we did not find together in those projects: an exact amount for the supplier, computed on chain from the guarded NAV; a sale, so no debt and no liquidation; an invoice that can be paid only once; a payer that holds no XLM; all of it on a real fund's bytecode.

## Decisions

1. **A separate contract, [`fund-pay`](../../contracts/fund-pay), in front of the live vault.** The vault does not change and does not know it: the sale is an ordinary `instant_exit` of the payer, so every rule of the fund and of the vault applies. The contract is bound to one vault for life. It has no admin and no upgrade, and never holds money.
2. **The caller gives the amount, the contract finds the shares.** The vault rounds twice (the value down, the fee up). Both roundings invert to a ceiling, so the smallest number of shares has a closed form and needs no search. The invoice amount is the sale's `min_out`: the vault itself refuses a sale that would not cover it. The change, worth less than one share unit plus rounding, stays with the payer.
3. **One signature covers everything.** The payer signs the whole call tree: `pay`, the exact number of shares sold and the exact transfer to the supplier. Proven with a real ed25519 key in [`pay_signature.rs`](../../contracts/integration-tests/tests/pay_signature.rs), where a signature that leaves a part out is refused.
4. **An invoice is paid once per payer, supplier address and number.** The contract keeps one record per payer and 32-byte reference, and does not know what the reference is made of. The app and the scripts share one formula, [`invoiceReference`](../../packages/contracts/src/invoice.ts): the SHA-256 of `supplier address:invoice number`. A record that the network archives still counts: it has to be restored before its key can be used again.
   - **Why the supplier is in it.** Until 23 December 2026 the reference was the SHA-256 of the number alone. Suppliers number their invoices on their own, so once a company had paid one supplier's "2026-001", another supplier's "2026-001" was refused as already paid. An outside audit found it on the public app, after [this payment](https://stellar.expert/explorer/testnet/tx/1422af2fdd0687184917950eeebb3502ceb1190fa86d86d906b3a65dc4a15a33). Since the change, the same company has paid two suppliers' "2026-001" on testnet: [the first](https://stellar.expert/explorer/testnet/tx/c3b84b9381c1cef97c7d9e89c56015734bd0ce1a9f575646907f0e7e14de15d6), [the second](https://stellar.expert/explorer/testnet/tx/7895be4b8daf345cb572e73cb9f901419c6929242b204c2a81903d86f7e09a6a). The contract did not have to change. Its comment still gives the number alone as an example of a reference: comments are part of the Wasm, and the live contract stays as it is.
   - **Why a colon.** A Stellar address contains only capital letters and digits, so the first colon always ends it, whatever the number contains. Two different invoices cannot give the same text.
   - **A sub-account (`M…`) counts with its ID.** The clients of one exchange or custodian share one account and differ only by this ID. With the account alone, two of them would block each other again. The price is that `G…` and an `M…` of the same account are two suppliers.
5. **Errors keep their meaning.** The vault's error codes come through unchanged (1 to 26 are its own), and the payment's own start at 101. A supplier without a trustline gets a named error before anything moves.
6. **The platform pays the network, without a contract.** It opens the client's account with 0 XLM and a trustline (sponsored reserves, 1.5 XLM locked per account), and wraps the transaction the client signed in a fee-bump. It cannot change what was signed.
7. **No time to live from inside.** The contract does not extend its own code's life, because the rent would fall on whichever payer came at that moment. Whoever runs the service does it (`npm run deploy` here).

## Consequences

- **The same invoice sent with another supplier address can be paid twice.** The contract then sees two invoices. It happens when a supplier changes its address, or gives `G…` once and `M…` once, and it is what a fraudster tries with a copied invoice. The reference made of the number alone refused that second payment, but it also refused honest suppliers. Whoever pays has to know its suppliers' addresses and look for a number it has already paid: a contract cannot tell an honest change of address from a false one.
- **Payments made before this change have the old reference.** The app would not recognise such an invoice, and the contract would accept it again. They are test payments only.
- **A new NAV cancels a signature.** The number of shares depends on the NAV, so a transaction signed before a new NAV and sent after it fails, and nothing moves. The payer signs again. On a fund with one NAV per business day this is rare.
- **The price is that of an exit:** 0.20%, or 20 on an invoice of 10,000. A payer who can wait one business day should redeem with the issuer, and one paid from a bank account does not need this. The app says so.
- **Paying third parties is regulated.** Identity checks on the supplier and the Travel Rule are the platform's duty. The contract checks only that the supplier can receive the stablecoin.
- **Everyone can read** who paid whom, how much, and the invoice's reference. The supplier's address is public, so a short or guessable number can be found again from it: a real service should add a secret.
- **The network fee depends on storage prices.** Each payment stores one record of about 0.3 KB. On 22 December 2026 testnet held more data than its target size, which multiplied its storage price: payments cost 11.7 to 29.2 XLM there. With the prices mainnet had on that day we calculate about 0.1 XLM; we have not run it on mainnet.
