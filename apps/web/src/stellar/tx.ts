/** Reading simulated results and sending signed contract calls. */
import * as contracts from "@spillway/contracts";
import { type AssembledTransaction, Err } from "@stellar/stellar-sdk/contract";
import { rpc, StrKey } from "@stellar/stellar-sdk";
import { NETWORK } from "../config.ts";
import { ContractError } from "../lib/errors.ts";

/** The name of every documented contract error, by its documentation. */
let errorNames: Map<string, string> | undefined;

/**
 * The SDK reports a contract error by its documentation ("The payer has
 * already paid…"), which is written for developers. This finds the error's
 * name, for which the app has a sentence of its own.
 */
export function contractError(documentation: string): ContractError {
  // Only the interfaces are read: the address does not matter.
  const contractId = StrKey.encodeContract(new Uint8Array(32));
  errorNames ??= new Map(
    Object.values(contracts).flatMap(({ Client }) => {
      const { spec } = new Client({ contractId, rpcUrl: NETWORK.rpcUrl, networkPassphrase: NETWORK.passphrase });
      return spec.errorCases().map(({ doc, name }) => [doc.toString(), name.toString()] as const);
    }),
  );
  // Errors of the access control library have no documentation: nothing tells them apart.
  return new ContractError((documentation && errorNames.get(documentation)) || documentation || "not allowed");
}

/**
 * The simulated result of `tx`. The SDK returns a known contract error as an
 * `Err` value instead of throwing: this turns it into a `ContractError`.
 */
export function valueOf<T>(tx: AssembledTransaction<T>): T {
  const result: unknown = tx.result;
  if (result instanceof Err) throw contractError((result as Err<{ message: string }>).unwrapErr().message);
  return result as T;
}

/** Simulates a read-only call and returns its value. */
export async function read<T>(call: Promise<AssembledTransaction<T>>): Promise<T> {
  return valueOf(await call);
}

/** A transaction that the network included but did not execute: it changed nothing. */
export class FailedOnChain extends Error {
  constructor() {
    super("The transaction failed on the network and changed nothing. Try again.");
    this.name = "FailedOnChain";
  }
}

/**
 * Runs `buildAndSend`, and once more if its transaction failed on chain.
 *
 * A transaction reserves the resources its simulation used. When someone else
 * uses the same vault in between, its data can grow past them and the network
 * refuses the transaction. The second run simulates again: it goes through,
 * or tells which contract error is in the way. Only a failure that is final
 * is run again, never a transaction that may still land.
 */
export async function againIfFailed<T>(buildAndSend: () => Promise<T>): Promise<T> {
  try {
    return await buildAndSend();
  } catch (error) {
    if (!(error instanceof FailedOnChain)) throw error;
    return buildAndSend();
  }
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
    const documentation = code === undefined ? undefined : tx.options.errorTypes?.[Number(code)]?.message;
    throw documentation === undefined ? error : contractError(documentation);
  }
  const hash = sent.sendTransactionResponse?.hash;
  const status = sent.getTransactionResponse?.status;
  if (status === rpc.Api.GetTransactionStatus.FAILED) throw new FailedOnChain();
  if (!hash || status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`The transaction did not succeed (${status ?? "not sent"}).`);
  }
  return { hash, result: sent.result };
}
