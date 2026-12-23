/**
 * What `fund-pay` knows an invoice by. The app and the scripts share this one
 * formula, so that both give an invoice the same reference. Written by hand.
 */
import { hash } from "@stellar/stellar-sdk";

/**
 * The reference of an invoice: the SHA-256 of `supplier:number`.
 *
 * The contract keeps one record per payer and reference. Suppliers number
 * their invoices on their own, so two of them can both send a "2026-001": the
 * supplier's address keeps them apart. An address never contains a colon, so
 * the first one always ends it, whatever the number contains.
 *
 * `supplier` is the address the payment goes to. A sub-account (`M…`) counts
 * with its ID, not as the account behind it: the clients of one exchange or
 * custodian share that account, and they are different suppliers.
 *
 * It hides little: the supplier is public, and a short number can be guessed.
 */
export const invoiceReference = (supplier: string, number: string): Uint8Array =>
  hash(new TextEncoder().encode(`${supplier.trim()}:${number.trim()}`));
