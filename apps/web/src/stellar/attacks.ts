/**
 * The attacks of the "Try to cheat" page, made for real against the live
 * contracts of the dollar fund. The first three are simulated by testnet's
 * RPC: it runs the contracts' own code on the live state, for no fee. The
 * last one is a transaction sent to the network, which refuses it.
 */
import type { provenNav } from "@spillway/contracts";
import { hex, type ProvenPrice, provePrice, toHex } from "@spillway/contracts/ethereum";
import { signatureRefusal, withOtherAccount } from "@spillway/contracts/tampering";
import { Keypair } from "@stellar/stellar-sdk";
import type { SpikoFund } from "../funds.ts";
import { ContractError } from "../lib/errors.ts";
import { reader, server } from "./clients.ts";
import { type Company, type Invoice, named, payClient, payment, quotePayment } from "./company.ts";
import { PAID_INVOICE } from "./paidInvoice.ts";
import { sponsored } from "./sponsor.ts";
import { read } from "./tx.ts";

/** What happened to an attack: the name of the refusal, or undefined if it went through. */
export type Outcome = string | undefined;

/**
 * The refusal of a contract call: `guard`, or any of the contract's errors when
 * none is given. Any other failure, such as a network one, says nothing about
 * the attack: it is thrown.
 */
async function outcomeOf(call: Promise<unknown>, guard?: string): Promise<Outcome> {
  try {
    await call;
    return undefined;
  } catch (error) {
    if (error instanceof ContractError && error.code === (guard ?? error.code)) return error.code;
    throw error;
  }
}

/** The clients of a fund with a proven price. */
function feedOf(fund: SpikoFund): provenNav.Client {
  const { proven } = reader(fund);
  if (!proven) throw new Error(`The price of ${fund.share} is not a proven one.`);
  return proven;
}

/** The fund's official price and its proof, which this browser reads from public Ethereum servers. */
export async function fetchProof(fund: SpikoFund): Promise<ProvenPrice> {
  const { feed } = await read(feedOf(fund).config());
  return provePrice(`0x${toHex(feed)}`);
}

/** What the contract says of a price and its proof, without keeping them. */
export function checkProof(fund: SpikoFund, { block, proof }: Pick<ProvenPrice, "block" | "proof">): Promise<Outcome> {
  return outcomeOf(read(feedOf(fund).check({ block, proof })));
}

/** An account the issuer never approved sells `shares` it does not have. */
export function sellWithoutApproval(fund: SpikoFund, shares: bigint): Promise<Outcome> {
  const holder = Keypair.random().publicKey();
  return outcomeOf(read(reader(fund).vault.instant_exit({ holder, shares, min_out: 0n })), "NotEligible");
}

/** The same company pays the same invoice a second time. */
export function payTwice(fund: SpikoFund): Promise<Outcome> {
  const { payer, to, amount, shares, reference } = PAID_INVOICE;
  return outcomeOf(named(read(payClient(fund).pay({ payer, to, amount, max_shares: shares, reference: hex(reference) }))), "InvoiceAlreadyPaid");
}

/**
 * The company signs a payment to its supplier. The payment platform, which
 * sends it, puts another account in the supplier's place, and submits it.
 */
export async function stealPayment(fund: SpikoFund, { company, platform, supplier }: Company, amount: bigint): Promise<Outcome> {
  const { shares } = await quotePayment(fund, amount);
  const invoice: Invoice = { to: supplier.publicKey(), amount, maxShares: shares, number: `stolen-${Date.now()}` };
  const tx = await payment(fund, company, invoice);
  await tx.sign();
  if (!tx.signed) throw new Error("The transaction was not signed.");
  const thief = Keypair.random().publicKey();
  return signatureRefusal(await server.sendTransaction(sponsored(withOtherAccount(tx.signed, invoice.to, thief), platform)));
}
