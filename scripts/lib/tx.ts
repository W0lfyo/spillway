/**
 * Sends transactions and keeps a journal of every hash, so each script can
 * print an explorer link per transaction and a summary at the end.
 */
import { type FeeBumpTransaction, Transaction, TransactionBuilder, xdr, BASE_FEE, Operation, rpc } from "@stellar/stellar-sdk";
import { type AssembledTransaction, Err } from "@stellar/stellar-sdk/contract";
import type { Actor } from "./accounts.ts";
import { errorText } from "./errors.ts";
import { explorer, NETWORK, server } from "./network.ts";

/** Highest inclusion fee per operation, in stroops: above the minimum in case testnet is busy. */
export const CLASSIC_FEE = "10000";
/** The largest fee a transaction can carry itself, in stroops. */
const MAX_TRANSACTION_FEE = 2n ** 32n - 1n;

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
    const message = errorText(error);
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
    const message = errorText(error);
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
  const { built, simulation } = await simulate(source, operation);
  return submit(journal, label, priced(source, built, simulation));
}

/**
 * Sends an operation on the ledger entries listed in `footprint` (restoring
 * or extending them), unless it costs more than `maxFee` stroops now: it is
 * then not sent, and the result is its price.
 */
export async function sendFootprint(
  journal: Journal,
  label: string,
  source: Actor,
  operation: xdr.Operation,
  footprint: xdr.SorobanTransactionData,
  maxFee: bigint,
): Promise<TxRecord | bigint> {
  const { built, simulation } = await simulate(source, operation, footprint);
  const fee = BigInt(simulation.minResourceFee);
  return fee > maxFee ? fee : submit(journal, label, priced(source, built, simulation));
}

/** A transaction with one operation, and what the network says it takes. */
async function simulate(source: Actor, operation: xdr.Operation, footprint?: xdr.SorobanTransactionData) {
  const account = await server.getAccount(source.address);
  const builder = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: NETWORK.passphrase })
    .addOperation(operation)
    .setTimeout(60);
  if (footprint) builder.setSorobanData(footprint);
  const built = builder.build();
  const simulation = await server.simulateTransaction(built);
  if (!rpc.Api.isSimulationSuccess(simulation)) throw new Error(simulation.error);
  return { built, simulation };
}

/**
 * The signed transaction with the resources and the fee of its simulation.
 *
 * A transaction's own fee field ends at 2^32 - 1 stroops, about 429 XLM. The
 * rent of a Wasm file can be above that when the network stores more than its
 * target size (testnet, 2026-12-22). A fee-bump transaction has no such
 * limit: the source then wraps its own transaction in one.
 */
export function priced(
  source: Actor,
  built: Transaction,
  simulation: rpc.Api.SimulateTransactionSuccessResponse,
): Transaction | FeeBumpTransaction {
  const resourceFee = BigInt(simulation.minResourceFee);
  if (resourceFee + BigInt(built.fee) <= MAX_TRANSACTION_FEE) {
    return signed(source, rpc.assembleTransaction(built, simulation).build());
  }
  const envelope = built.toEnvelope();
  if (envelope.type !== "envelopeTypeTx") throw new Error("expected a current transaction envelope");
  const { sourceAccount, fee, seqNum, cond, memo, operations } = envelope.value.tx;
  const { ext, resources } = simulation.transactionData.build();
  const data = xdr.TransactionExt.sorobanData(new xdr.SorobanTransactionData({ ext, resources, resourceFee }));
  const tx = new xdr.Transaction({ sourceAccount, fee, seqNum, cond, memo, operations, ext: data });
  const inner = new Transaction(
    xdr.TransactionEnvelope.envelopeTypeTx(new xdr.TransactionV1Envelope({ tx, signatures: [] })),
    NETWORK.passphrase,
  );
  const bump = TransactionBuilder.buildFeeBumpTransaction(source.keypair, CLASSIC_FEE, signed(source, inner), NETWORK.passphrase);
  bump.sign(source.keypair);
  return bump;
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
  return submit(journal, label, signed(source, builder.setTimeout(60).build()));
}

function signed(source: Actor, tx: Transaction): Transaction {
  tx.sign(source.keypair);
  return tx;
}

/** Sends a signed transaction, waits for it to land and records it. */
export async function submit(journal: Journal, label: string, tx: Transaction | FeeBumpTransaction): Promise<TxRecord> {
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
