/** Reading simulated results and sending signed contract calls. */
import { type AssembledTransaction, Err } from "@stellar/stellar-sdk/contract";
import { rpc } from "@stellar/stellar-sdk";
import { ContractError } from "../lib/errors.ts";

/**
 * The simulated result of `tx`. The SDK returns a known contract error as an
 * `Err` value instead of throwing: this turns it into a `ContractError`.
 */
export function valueOf<T>(tx: AssembledTransaction<T>): T {
  const result: unknown = tx.result;
  if (result instanceof Err) throw new ContractError((result as Err<{ message: string }>).unwrapErr().message);
  return result as T;
}

/** Simulates a read-only call and returns its value. */
export async function read<T>(call: Promise<AssembledTransaction<T>>): Promise<T> {
  return valueOf(await call);
}

export interface Sent<T> {
  hash: string;
  result: T;
}

/**
 * Checks the simulation, asks the signer to sign, sends the transaction and
 * waits until it lands. Throws a `ContractError` when the simulation is
 * refused, before any signature is requested.
 */
export async function signAndSend<T>(tx: AssembledTransaction<T>): Promise<Sent<T>> {
  valueOf(tx);
  let sent;
  try {
    sent = await tx.signAndSend();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1];
    const name = code === undefined ? undefined : tx.options.errorTypes?.[Number(code)]?.message;
    throw name ? new ContractError(name) : error;
  }
  const hash = sent.sendTransactionResponse?.hash;
  const status = sent.getTransactionResponse?.status;
  if (!hash || status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`The transaction did not succeed (${status ?? "not sent"}).`);
  }
  return { hash, result: sent.result };
}
