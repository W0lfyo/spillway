/**
 * Keeps the long-lived contracts out of the archive.
 *
 * Every contract and Wasm entry on Stellar has a time to live. Past it, the
 * entry is archived: nothing is lost, and the next transaction that uses it
 * restores it, for a higher fee. Our contracts extend their own when they are
 * called, but the ones that do not (and Spiko's, and the asset contracts) get
 * 7 days on testnet. Anyone may restore or extend an entry: it only pays
 * rent, and changes neither the code nor the state.
 */
import { Address, Operation, SorobanDataBuilder, xdr } from "@stellar/stellar-sdk";
import type { Actor } from "./accounts.ts";
import { server } from "./network.ts";
import { type Journal, sendFootprint } from "./tx.ts";

/** Ledgers close about every 5 seconds. */
const LEDGERS_PER_DAY = 17_280;
/** Entries with less than this left are extended… */
const MIN_DAYS = 35;
/** …to this. */
const TARGET_DAYS = 45;
/** Entries per transaction. */
const BATCH = 4;
/**
 * The most a transaction may cost, in stroops: 400 XLM. Four Wasm files for a
 * few weeks cost less, unless the network stores more than its target size:
 * rent is then hundreds of times higher (testnet, 2026-12-22), and it is
 * better to extend another day.
 */
const MAX_RENT = 4_000_000_000n;

/** The entry holding a contract's instance (its code reference, settings and admin). */
export function instanceKey(contractId: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contractId).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
}

/** The entry holding a Wasm blob. */
export function codeKey(wasmHash: string): xdr.LedgerKey {
  return xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(wasmHash, "hex") }));
}

/** What an entry needs, given the last ledger it lives until (undefined or past: it is archived). */
export function lifeStep(liveUntil: number | undefined, latest: number): "restore" | "extend" | "none" {
  if (liveUntil === undefined || liveUntil < latest) return "restore";
  return liveUntil - latest < MIN_DAYS * LEDGERS_PER_DAY ? "extend" : "none";
}

/**
 * Restores the archived entries among `keys`, then extends those that expire
 * soon. What is too expensive now is left for the next run, and said.
 */
export async function extendLife(
  journal: Journal,
  payer: Actor,
  keys: readonly xdr.LedgerKey[],
  log = console.log,
): Promise<void> {
  const unique = [...new Map(keys.map((key) => [key.toXdr("base64"), key])).values()];
  const archived: xdr.LedgerKey[] = [];
  const short: xdr.LedgerKey[] = [];
  const { entries, latestLedger } = await server.getLedgerEntries(...unique);
  for (const { key, liveUntilLedgerSeq } of entries) {
    const step = lifeStep(liveUntilLedgerSeq, latestLedger);
    if (step === "restore") archived.push(key);
    // A restored entry only gets the network's minimum: it needs an extension too.
    if (step !== "none") short.push(key);
  }
  if (short.length === 0) {
    log(`    = ${entries.length} contract and Wasm entries live for at least ${MIN_DAYS} days`);
    return;
  }
  const run = async (label: string, operation: xdr.Operation, data: xdr.SorobanTransactionData): Promise<void> => {
    const sent = await sendFootprint(journal, label, payer, operation, data, MAX_RENT);
    if (typeof sent === "bigint") {
      log(`    ! not now: "${label}" would cost ${sent / 10_000_000n} XLM. Run \`npm run deploy\` again when rent is back to normal.`);
    }
  };
  for (const batch of batches(archived)) {
    const data = new SorobanDataBuilder().setReadWrite(batch).build();
    await run(`restore ${batch.length} archived entries`, Operation.restoreFootprint({}), data);
  }
  for (const batch of batches(short)) {
    const data = new SorobanDataBuilder().setReadOnly(batch).build();
    const operation = Operation.extendFootprintTtl({ extendTo: TARGET_DAYS * LEDGERS_PER_DAY });
    await run(`extend ${batch.length} entries to ${TARGET_DAYS} days`, operation, data);
  }
}

function batches<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += BATCH) result.push(items.slice(i, i + BATCH));
  return result;
}
