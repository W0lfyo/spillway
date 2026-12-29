/**
 * How much of a real week could a vault have paid? `npm run replay`, offline.
 *
 * Takes the large redemptions of eurSAFO, the largest tokenized fund on
 * Stellar, from 15 to 21 December 2026 (`docs/data`), and plays them against
 * vaults of several sizes and fees. Only what is above the 500,000 euros a
 * day that the issuer pays at once and for free counts: nobody would pay for
 * the rest. This is a calculation, not something Spillway did: it assumes that
 * every one of these holders would have sold to the vault, at any fee.
 * Limits and reading: `docs/ECONOMICS.md`.
 *
 * Usage: npm run replay [-- <file written by npm run demand -- --json>]
 */
import { errorText } from "@spillway/contracts/patience";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "./lib/artifacts.ts";
import { say } from "./lib/demo.ts";
import { heading } from "./lib/format.ts";
import { heldInFund, type OrderDay, replay } from "./lib/replay.ts";
import { EURSAFO_YIELD } from "./lib/spiko.ts";

const WEEK = join(REPO_ROOT, "docs", "data", "spiko-large-orders-2026-12-22.json");
const SHARE_UNITS = 100_000;
/** Vault sizes, in euros. */
const SIZES = [1e6, 5e6, 10e6, 25e6, 50e6];
/** Exit fees: Spillway's, and two that the market charges (`docs/ECONOMICS.md`). */
const FEES = [0.002, 0.0005, 0.0002];

/** The part of a `npm run demand -- --json` file this script reads. */
interface Week {
  eurSafoNav: { value: number };
  eurSafoLargeOrders: { limitEuros: number; orders: { date: string; above: string; transactions: string[] }[] };
}

const million = (euros: number, digits = 1) => `€${(euros / 1e6).toFixed(digits)}M`;
const euros = (value: number) => `€${Math.round(value).toLocaleString("en-US")}`;
const percent = (part: number, digits = 0) => `${(100 * part).toFixed(digits)}%`;

/** The orders of each day, in euros, in the order the chain has them. */
function readDays(file: string): { days: OrderDay[]; limit: number } {
  const { eurSafoNav, eurSafoLargeOrders } = JSON.parse(readFileSync(file, "utf8")) as Week;
  const days = new Map<string, number[]>();
  for (const { date, above } of eurSafoLargeOrders.orders) {
    days.set(date, [...(days.get(date) ?? []), (Number(above) / SHARE_UNITS) * eurSafoNav.value]);
  }
  return { days: [...days].map(([date, orders]) => ({ date, orders })), limit: eurSafoLargeOrders.limitEuros };
}

function main(): void {
  const { days, limit } = readDays(process.argv[2] ?? WEEK);
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) throw new Error("no large order in this file");

  say(heading("A real week of large redemptions, played against a vault (calculation, nothing is sent)"));
  say(`  eurSAFO on Stellar mainnet, ${first.date} to ${last.date}: what accounts redeemed above ${euros(limit)} a day`);
  for (const { date, orders } of days) {
    say(`  ${date}  ${String(orders.length).padStart(2)} orders  ${million(orders.reduce((a, b) => a + b, 0)).padStart(7)}   largest ${million(Math.max(...orders))}`);
  }

  for (const paidInTime of [false, true]) {
    say(
      heading(
        paidInTime
          ? "If the issuer's money arrives before the next business day's sales"
          : "If the issuer's money arrives after the next business day's sales (cautious)",
      ),
    );
    say("  vault    volume bought       paid in full   worst day            days short of cash");
    for (const size of SIZES) {
      const result = replay(days, { size, fee: FEES[0] ?? 0, fundYield: EURSAFO_YIELD, paidInTime });
      say(
        `  ${million(size, 0).padEnd(6)} ${million(result.bought).padStart(7)} = ${percent(result.bought / result.asked).padStart(4)}   ` +
          `${String(result.paidInFull).padStart(2)} of ${result.orders} orders   ${percent(result.worstDay.part).padStart(4)} on ${result.worstDay.date}   ${result.emptyDays} of ${days.length}`,
      );
    }
    say("");
    say(`  What the LPs earn that week  ${FEES.map((fee) => `fee ${percent(fee, 2)}`.padStart(12)).join("")}   by holding the fund instead`);
    for (const size of SIZES) {
      const earned = FEES.map((fee) => {
        const { fees, fundYield } = replay(days, { size, fee, fundYield: EURSAFO_YIELD, paidInTime }).earned;
        return fees + fundYield;
      });
      say(`  ${million(size, 0).padEnd(27)}  ${earned.map((value) => euros(value).padStart(12)).join("")}   ${euros(heldInFund(days, size, EURSAFO_YIELD))}`);
    }
  }

  say(heading("What this does not show"));
  say("  Whether these holders would have paid for speed: they redeemed with the issuer, for free.");
  say("  When they asked: the chain shows the issuer's daily execution, not the order.");
  say("  A normal week: it is one week, just before Christmas. More: docs/ECONOMICS.md");
}

try {
  main();
} catch (error) {
  console.error(`\n✖ ${errorText(error)}`);
  process.exitCode = 1;
}
