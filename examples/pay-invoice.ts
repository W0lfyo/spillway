/**
 * Pay a supplier out of a client's fund shares: all a payment platform has to
 * write. The guide is docs/INTEGRATION.md, and `npm run judge` runs this file.
 */
import { fundPay } from "@spillway/contracts";
import { invoiceReference } from "@spillway/contracts/invoice";
import { type Keypair, rpc, TransactionBuilder } from "@stellar/stellar-sdk";

export interface Order {
  /** The client, whose fund shares are sold. It needs no XLM. */
  payer: string;
  supplier: string;
  /** What the supplier receives, in units of 0.0000001 of the stablecoin. */
  amount: bigint;
  invoiceNumber: string;
}

/** Pays `order` and returns the hash of the transaction. `pay` signs for the client; `platform` pays the network fee. */
export async function payInvoice(pay: fundPay.Client, server: rpc.Server, platform: Keypair, order: Order): Promise<string> {
  const { payer, supplier: to, amount, invoiceNumber } = order;
  // 1. How many shares does it take, at the vault's price now?
  const { shares } = (await pay.quote_pay({ amount })).result;
  // 2. The client signs once: the sale, the amount and the supplier together. Never more than the quoted shares.
  const payment = await pay.pay({ payer, to, amount, max_shares: shares, reference: invoiceReference(to, invoiceNumber) });
  await payment.sign();
  if (!payment.signed) throw new Error("The client did not sign.");
  // 3. The platform wraps the signed transaction, pays its fee and sends it.
  const wrapped = TransactionBuilder.buildFeeBumpTransaction(platform, "10000", payment.signed, payment.signed.networkPassphrase);
  wrapped.sign(platform);
  const { hash, status } = await server.sendTransaction(wrapped);
  if (status !== "PENDING") throw new Error(`The network did not take the payment: ${status}`);
  const final = await server.pollTransaction(hash, { attempts: 30 });
  if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`The payment failed: ${final.status}`);
  return hash;
}
