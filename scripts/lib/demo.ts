/** Console and timing helpers shared by the demo and the two checks. */
import { heading } from "./format.ts";
import { explorer, ledgerTime, sleep } from "./network.ts";
import type { Journal } from "./tx.ts";

/** Prints a line of the demo's narration. */
export const say = (line = ""): void => console.log(line);

/** Waits until a ledger closes after the latest one. */
export async function nextLedger(): Promise<void> {
  const now = await ledgerTime();
  while ((await ledgerTime()) <= now) await sleep(1_000);
}

/** Waits until the ledger clock reaches `timestamp` (Unix seconds). */
export async function waitUntil(timestamp: number): Promise<void> {
  let now = await ledgerTime();
  while (now < timestamp) {
    say(`    ${timestamp - now}s left`);
    await sleep(Math.min(15, timestamp - now + 1) * 1_000);
    now = await ledgerTime();
  }
}

/**
 * Ends a run: the number of transactions, a link per contract and, with
 * `--markdown`, the transactions as a Markdown table.
 */
export function summary(
  contracts: readonly { label: string; id: string; simulated: boolean }[],
  journal: Journal,
  started: number,
): void {
  say(heading("Done"));
  const refused = journal.records.filter((record) => record.refused).length;
  say(
    `${journal.records.length} transactions in ${Math.round((Date.now() - started) / 1_000)}s, ` +
      `${refused} of them refused by the vault on purpose. Contracts of this run:`,
  );
  for (const { label, id, simulated } of contracts) {
    say(`  ${label.padEnd(16)} ${explorer.contract(id)}${simulated ? "  (simulated)" : ""}`);
  }
  if (process.argv.includes("--markdown")) {
    say("\n| Step | Transaction |\n|---|---|");
    for (const { label, hash } of journal.records) {
      say(`| ${label} | [\`${hash.slice(0, 8)}…\`](${explorer.tx(hash)}) |`);
    }
  }
}
