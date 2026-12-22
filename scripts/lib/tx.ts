/**
 * Sends transactions and keeps a journal of every hash, so each script can
 * print an explorer link per transaction and a summary at the end.
 */
import { type Transaction, TransactionBuilder, type xdr, BASE_FEE, Operation, rpc } from "@stellar/stellar-sdk";
import { type AssembledTransaction, Err } from "@stellar/stellar-sdk/contract";
import type { Actor } from "./accounts.ts";
import { explorer, NETWORK, server } from "./network.ts";

/** Highest fee per classic operation, in stroops: above the minimum in case testnet is busy. */
const CLASSIC_FEE = "10000";

export interface TxRecord {
  label: string;
  hash: string;
  /** Ledger close time, in Unix seconds. */
  closedAt: number;
  /** Set when the network was expected to refuse the transaction, and did. */
  refused?: boolean;
}

/** Contract error names by code. */
export type ErrorNames = Readonly<Record<number, { message: string }>>;

/** Every transaction a script sent, in order. */
export class Journal {
  readonly records: TxRecord[] = [];

  constructor(private readonly log: (line: string) => void = console.log) {}

  add(label: string, hash: string, closedAt: number, refused = false): TxRecord {
    const record: TxRecord = refused ? { label, hash, closedAt, refused } : { label, hash, closedAt };
    this.records.push(record);
    this.log(`    ${refused ? "✖" : "✔"} ${label}`);
    this.log(`      ${explorer.tx(hash)}`);
    return record;
  }
}

export interface Sent<T> {
  result: T;
  record: TxRecord;
}

/**
 * Signs and sends a contract call simulated by a generated client, waits for
 * it to land, and records it. Returns the call's result.
 */
export async function send<T>(journal: Journal, label: string, tx: AssembledTransaction<T>): Promise<Sent<T>> {
  const sent = await tx.signAndSend().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${label}: ${describeContractError(message, tx) ?? message.split("\n")[0] ?? message}`);
  });
  const response = sent.getTransactionResponse;
  const hash = sent.sendTransactionResponse?.hash;
  if (!hash || response?.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`${label}: transaction did not succeed (${response?.status ?? "not sent"})`);
  }
  const record = journal.add(label, hash, response.createdAt);
  return { result: sent.result, record };
}

/**
 * Names the contract error in an error message, for example
 * `Error(Contract, #304) IdentityVerificationFailed`, using the error table
 * of the client that built `tx` unless `names` is given. Returns undefined
 * when there is none.
 */
export function describeContractError(
  message: string,
  tx: AssembledTransaction<unknown>,
  names: ErrorNames = tx.options.errorTypes ?? {},
): string | undefined {
  const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1];
  if (code === undefined) return undefined;
  const name = names[Number(code)]?.message;
  return name ? `Error(Contract, #${code}): ${oneLine(name)}` : `Error(Contract, #${code})`;
}

/** An error description from a Rust doc comment, on one line. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Simulates a call that must be refused and returns the contract error it
 * was refused with, named with `names` when the client has no error table.
 * Throws if the simulation succeeds.
 */
export async function expectRefusal(
  build: () => Promise<AssembledTransaction<unknown>>,
  names?: ErrorNames,
): Promise<string> {
  let tx: AssembledTransaction<unknown> | undefined;
  try {
    tx = await build();
    const result = tx.result;
    // The SDK returns known contract errors as an `Err` value instead of throwing.
    if (result instanceof Err) {
      const name = (result as Err<{ message: string }>).unwrapErr().message;
      const code = Object.entries(tx.options.errorTypes ?? {}).find(([, e]) => e.message === name)?.[0];
      return code ? `Error(Contract, #${code}): ${oneLine(name)}` : oneLine(name);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return (tx && describeContractError(message, tx, names)) ?? message.split("\n")[0] ?? message;
  }
  throw new Error("expected the call to be refused, but its simulation succeeded");
}

/**
 * Sends a call signed while it was still valid (`await tx.sign()`), which
 * the vault must now refuse with contract error `code`: a failed transaction
 * anyone can open in the explorer, not only a simulation. Returns the error,
 * and throws if the transaction succeeds or fails for another reason.
 */
export async function sendRefused(
  journal: Journal,
  label: string,
  tx: AssembledTransaction<unknown>,
  code: number,
): Promise<string> {
  const sent = await tx.send();
  const response = sent.getTransactionResponse;
  const hash = sent.sendTransactionResponse?.hash;
  if (!hash || response?.status !== rpc.Api.GetTransactionStatus.FAILED) {
    throw new Error(`${label}: expected the network to refuse it (${response?.status ?? "not sent"})`);
  }
  // The refusal's reason is in the diagnostic events: `error` topics with the contract's code.
  const codes = (response.diagnosticEventsXdr ?? []).flatMap((event) => contractErrorCodes(event));
  if (!codes.includes(code)) {
    throw new Error(`${label}: refused with ${codes.length > 0 ? `#${codes.join(", #")}` : "no contract error"}, expected #${code}`);
  }
  journal.add(label, hash, response.createdAt, true);
  return describeContractError(`Error(Contract, #${code})`, tx) ?? `#${code}`;
}

/** The contract error codes in a diagnostic event's topics. */
function contractErrorCodes(event: xdr.DiagnosticEvent): number[] {
  return event.event.body.value.topics.flatMap((topic) =>
    topic.type === "scvError" && topic.value.type === "sceContract" ? [topic.value.value] : [],
  );
}

/**
 * Builds, simulates, signs and sends a transaction with one operation that
 * is not a contract call through a client (for example a Wasm upload).
 */
export async function sendOperation(
  journal: Journal,
  label: string,
  source: Actor,
  operation: xdr.Operation,
): Promise<TxRecord> {
  const account = await server.getAccount(source.address);
  const built = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK.passphrase })
    .addOperation(operation)
    .setTimeout(60)
    .build();
  return submit(journal, label, source, await server.prepareTransaction(built));
}

/** Sends an operation on the ledger entries listed in `footprint` (restoring or extending them). */
export async function sendFootprint(
  journal: Journal,
  label: string,
  source: Actor,
  operation: xdr.Operation,
  footprint: xdr.SorobanTransactionData,
): Promise<TxRecord> {
  const account = await server.getAccount(source.address);
  const built = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK.passphrase })
    .addOperation(operation)
    .setSorobanData(footprint)
    .setTimeout(60)
    .build();
  return submit(journal, label, source, await server.prepareTransaction(built));
}

/**
 * Sends a transaction made of classic operations (account settings, for
 * example), which need no simulation.
 */
export async function sendClassic(
  journal: Journal,
  label: string,
  source: Actor,
  ...operations: xdr.Operation[]
): Promise<TxRecord> {
  const account = await server.getAccount(source.address);
  const builder = new TransactionBuilder(account, { fee: CLASSIC_FEE, networkPassphrase: NETWORK.passphrase });
  for (const operation of operations) builder.addOperation(operation);
  return submit(journal, label, source, builder.setTimeout(60).build());
}

/** Signs a transaction, sends it, waits for it to land and records it. */
async function submit(journal: Journal, label: string, source: Actor, tx: Transaction): Promise<TxRecord> {
  tx.sign(source.keypair);
  const submitted = await server.sendTransaction(tx);
  if (submitted.status === "ERROR") {
    throw new Error(`${label}: rejected by the network (${submitted.errorResult?.toXdr("base64") ?? "no detail"})`);
  }
  const final = await server.pollTransaction(submitted.hash, { attempts: 30 });
  if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`${label}: transaction did not succeed (${final.status})`);
  }
  return journal.add(label, submitted.hash, final.createdAt);
}

/** An operation that uploads a Wasm blob. */
export function uploadWasmOperation(wasm: Buffer): xdr.Operation {
  return Operation.uploadContractWasm({ wasm });
}
