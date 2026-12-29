/**
 * What a thief would send: real proofs and signed payments with one thing
 * changed. The web app's "Cheat" page and `npm run judge` try them against
 * the live contracts, to show that they are refused. Written by hand.
 */
import { type rpc, StrKey, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { hex, type ProvenPrice } from "./ethereum.ts";

/** The place of `part` in `data`, from `from`, or -1. */
function indexOf(data: Uint8Array, part: Uint8Array, from = 0): number {
  for (let at = from; at + part.length <= data.length; at++) {
    if (part.every((byte, i) => data[at + i] === byte)) return at;
  }
  return -1;
}

/** Chainlink's feed stores a price in 24 bytes (`int192`). */
const priceBytes = (answer: bigint): Uint8Array => hex(answer.toString(16).padStart(48, "0"));

/** The same proof with another price written in it, everything else untouched. */
export function withPrice(price: ProvenPrice, answer: bigint): Pick<ProvenPrice, "block" | "proof"> {
  const { nodes } = price.proof;
  const at = indexOf(nodes, priceBytes(price.answer));
  if (at < 0) throw new Error("The price is not where it should be in the proof.");
  const changed = Uint8Array.from(nodes);
  changed.set(priceBytes(answer), at);
  return { block: price.block, proof: { ...price.proof, nodes: changed } };
}

/** `tx` with every mention of the account `from` replaced by `to`, and the signatures it had. */
export function withOtherAccount(tx: Transaction, from: string, to: string): Transaction {
  const [before, after] = [from, to].map((address) => StrKey.decodeEd25519PublicKey(address)) as [Uint8Array, Uint8Array];
  const bytes = Uint8Array.from(tx.toEnvelope().toXdr());
  for (let at = indexOf(bytes, before); at >= 0; at = indexOf(bytes, before, at + 1)) bytes.set(after, at);
  const changed = TransactionBuilder.fromXdr(btoa(String.fromCharCode(...bytes)), tx.networkPassphrase);
  if (!(changed instanceof Transaction)) throw new Error("Not a plain transaction any more.");
  return changed;
}

/** The network's refusal of a transaction whose signatures are for another one. */
export const BAD_SIGNATURE = "txBadAuth";

/**
 * What the network said of the signatures of a transaction just sent:
 * `BAD_SIGNATURE`, or undefined when it took it. A refusal for another reason,
 * such as a fee, says nothing about them: it is thrown.
 */
export function signatureRefusal({ status, errorResult }: rpc.Api.SendTransactionResponse): typeof BAD_SIGNATURE | undefined {
  if (status === "PENDING" || status === "DUPLICATE") return undefined;
  const refusal = errorResult?.result;
  const reason = refusal?.type === "txFeeBumpInnerFailed" ? refusal.value.result.result.type : refusal?.type;
  if (reason === BAD_SIGNATURE) return BAD_SIGNATURE;
  throw new Error(`The network stopped this transaction before it looked at the signature (${reason ?? status}). Try again in a moment.`);
}
