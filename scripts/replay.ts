/**
 * How much of a real week could a vault have paid? `npm run replay`, offline.
 *
 * Takes redemptions that took place on Stellar mainnet (`docs/data`) and plays
 * them against vaults of several sizes and fees:
 *
 *   - the dollar fund SAFO, 22 to 29 December 2026: every redemption, because
 *     the issuer pays no dollar holder at once;
 *   - the euro fund eurSAFO, 15 to 21 December 2026: only what is above the
 *     500,000 euros a day that the issuer pays at once and for free, because
 *     nobody would pay for the rest.
 *
 * This is a calculation, not something Spillway did: it assumes that every one
 * of these holders would have sold to the vault, at any fee. Limits and
 * reading: `docs/ECONOMICS.md`.
 *
 * Usage: npm run replay [-- <file written by npm run demand -- --json>]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { errorText } from "@spillway/contracts/patience";
import { REPO_ROOT } from "./lib/artifacts.ts";
import { say } from "./lib/demo.ts";
import { DOLLAR_VAULT_PARAMS } from "./lib/dollar-stack.ts";
import { heading } from "./lib/format.ts";
import { heldInFund, ordersByDay, type OrderDay, replay, type VaultTerms } from "./lib/replay.ts";
import { EURSAFO_YIELD, SAFO_YIELD } from "./lib/spiko.ts";
import { ONE } from "./lib/stack.ts";

const DATA = join(REPO_ROOT, "docs", "data");
const DOLLAR_WEEK = join(DATA, "spiko-week-2026-12-29.json");
const EURO_WEEK = join(DATA, "spiko-large-orders-2026-12-22.json");

interface Order {
  date: string;
  transactions: string[];
}

/** The parts of a `npm run demand -- --json` file this script reads. */
interface Week {
  eurSafoNav: { value: number };
  eurSafoLargeOrders: { limitEuros: number; orders: (Order & { above: string })[] };
  /** Absent from the file of the first week. */
  safoNav?: { value: number };
  safoOrders?: (Order & { shares: string })[];
}

/** One fund's week, and the vaults to play it against. */
interface Case {
  title: string;
  days: OrderDay[];
  currency: "$" | "€";
  fundYield: number;
  sizes: readonly number[];
  /** Exit fees. The first one is the live vault's. */
  fees: readonly number[];
  /** The vault that is live for this fund: its cash, and the caps nobody can change any more. */
  live?: { size: number; caps: NonNullable<VaultTerms["caps"]> };
}

const readWeek = (file: string) => JSON.parse(readFileSync(file, "utf8")) as Week;

function dollarCase({ safoNav, safoOrders }: Week): Case | undefined {
  if (!safoNav || !safoOrders || safoOrders.length === 0) return undefined;
  return {
    title: "every redemption of SAFO, the dollar fund",
    days: ordersByDay(safoOrders.map(({ date, shares }) => ({ date, shares: BigInt(shares) })), safoNav.value),
    currency: "$",
    fundYield: SAFO_YIELD,
    sizes: [0.25e6, 0.5e6, 1e6, 2e6, 5e6],
    fees: [DOLLAR_VAULT_PARAMS.fee_bps / 10_000, 0.002, 0.0002],
    live: {
      size: 1e6,
      caps: { perSale: Number(DOLLAR_VAULT_PARAMS.max_exit_per_tx / ONE), perDay: Number(DOLLAR_VAULT_PARAMS.max_exit_per_day / ONE) },
    },
  };
}

function euroCase({ eurSafoNav, eurSafoLargeOrders: { limitEuros, orders } }: Week): Case | undefined {
  if (orders.length === 0) return undefined;
  return {
    title: `what accounts redeemed of eurSAFO above €${limitEuros.toLocaleString("en-US")} a day`,
    days: ordersByDay(orders.map(({ date, above }) => ({ date, shares: BigInt(above) })), eurSafoNav.value),
    currency: "€",
    fundYield: EURSAFO_YIELD,
    sizes: [1e6, 5e6, 10e6, 25e6, 50e6],
    fees: [0.002, 0.0005, 0.0002],
  };
}

const percent = (part: number, digits = 0) => `${(100 * part).toFixed(digits)}%`;

function play({ title, days, currency, fundYield, sizes, fees, live }: Case): void {
  const million = (value: number) => `${currency}${(value / 1e6).toFixed(2)}M`;
  const money = (value: number) => `${currency}${Math.round(value).toLocaleString("en-US")}`;
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return;

  say(heading(`${first.date} to ${last.date}: ${title}`));
  for (const { date, orders } of days) {
    say(`  ${date}  ${String(orders.length).padStart(2)} orders  ${million(orders.reduce((a, b) => a + b, 0)).padStart(8)}   largest ${money(Math.max(...orders))}`);
  }
  if (live) {
    const all = days.flatMap(({ orders }) => orders);
    const { perSale, perDay } = live.caps;
    say(`  The live vault buys at most ${money(perSale)} per sale and ${money(perDay)} a day; ${all.filter((order) => order <= perSale).length} of these ${all.length} orders are within the first cap`);
  }
  for (const paidInTime of [false, true]) {
    say(`\n  The issuer's money arrives ${paidInTime ? "before" : "after"} the next business day's sales${paidInTime ? "" : " (cautious)"}`);
    say(
      `  ${"vault".padEnd(9)}${"bought".padStart(9)}        paid in full   ` +
        `${fees.map((fee) => `LPs, fee ${percent(fee, 2)}`.padStart(15)).join("")}   in the fund instead`,
    );
    const vaults = [...sizes.map((size) => ({ size, caps: undefined })), ...(live ? [live] : [])];
    for (const { size, caps } of vaults) {
      const results = fees.map((fee) => replay(days, { size, fee, fundYield, paidInTime, caps }));
      const [first] = results;
      if (!first) continue;
      say(
        `  ${million(size).padEnd(9)}${million(first.bought).padStart(9)} = ${percent(first.bought / first.asked).padStart(4)}  ${String(first.paidInFull).padStart(2)} of ${first.orders}       ` +
          `${results.map(({ earned }) => money(earned.fees + earned.fundYield).padStart(15)).join("")}   ${money(heldInFund(days, size, fundYield))}${caps ? "  (the live vault, with its caps)" : ""}`,
      );
    }
  }
}

function main(): void {
  const file = process.argv[2];
  const cases = file ? [dollarCase(readWeek(file)), euroCase(readWeek(file))] : [dollarCase(readWeek(DOLLAR_WEEK)), euroCase(readWeek(EURO_WEEK))];
  say("Real redemptions of Stellar mainnet, played against a vault. A calculation: nothing is sent.");
  for (const one of cases) if (one) play(one);

  say(heading("What this does not show"));
  say("  Whether these holders would have paid for speed: they redeemed with the issuer, for free.");
  say("  When they asked: the chain shows the issuer's daily execution, not the order.");
  say("  A normal week: these are the two around Christmas. Reading: docs/ECONOMICS.md");
}

try {
  main();
} catch (error) {
  console.error(`✖ ${errorText(error)}`);
  process.exitCode = 1;
}
