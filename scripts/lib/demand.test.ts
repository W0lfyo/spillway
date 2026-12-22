import assert from "node:assert/strict";
import { test } from "node:test";
import {
  breakEvenShare,
  businessDays,
  daysBetween,
  executedRedemptions,
  flowBy,
  flowOf,
  holderMeans,
  instantServiceUse,
  instantWithdrawals,
  keptBps,
  largeOrders,
  parisTime,
  quantile,
  type RedemptionEvent,
  sameDayEntries,
  type ShareMove,
} from "./demand.ts";
import { abiWords, parseLatestRound, scaleNav } from "./spiko.ts";

function event(stage: RedemptionEvent["stage"], holder: string, shares: bigint, salt: string, day = "18"): RedemptionEvent {
  return { stage, token: "FUND", holder, shares, salt, closedAt: `2026-12-${day}T18:00:00Z`, txHash: salt };
}

test("a redemption counts once, when the issuer executes it", () => {
  const executed = executedRedemptions([
    event("INIT", "A", 10n, "a1"),
    event("EXEC", "A", 10n, "a1"),
    event("INIT", "A", 10n, "a2"),
    event("CANCEL", "A", 10n, "a2"),
    event("INIT", "B", 7n, "b1"),
    event("EXEC", "C", 5n, "c1"),
    event("EXEC", "C", 5n, "c1"),
  ]);
  assert.deepEqual(executed.map((r) => r.salt), ["a1", "c1"]);
});

test("a flow counts wallets once and finds the median and the largest", () => {
  const flow = flowOf([event("EXEC", "A", 1n, "1"), event("EXEC", "A", 100n, "2"), event("EXEC", "B", 10n, "3")]);
  assert.deepEqual(flow, { redemptions: 3, wallets: 2, shares: 111n, medianShares: 10n, top10Shares: 111n });
  assert.deepEqual(flowOf([]), { redemptions: 0, wallets: 0, shares: 0n, medianShares: 0n, top10Shares: 0n });
  const eleven = Array.from({ length: 11 }, (_, i) => event("EXEC", `W${i}`, BigInt(i + 1), `s${i}`));
  assert.equal(flowOf(eleven).top10Shares, 65n);
});

test("flows are grouped by day", () => {
  const byDay = flowBy([event("EXEC", "A", 1n, "1"), event("EXEC", "B", 2n, "2", "21")], (r) => r.closedAt.slice(0, 10));
  assert.equal(byDay.get("2026-12-18")?.shares, 1n);
  assert.equal(byDay.get("2026-12-21")?.shares, 2n);
  assert.equal(byDay.get("2026-12-19"), undefined);
});

test("days without a redemption are listed, weekends and days seen in part marked", () => {
  assert.deepEqual(daysBetween("2026-12-18T10:00:00Z", "2026-12-21T01:00:00Z"), [
    { date: "2026-12-18", weekend: false, whole: false },
    { date: "2026-12-19", weekend: true, whole: true },
    { date: "2026-12-20", weekend: true, whole: true },
    { date: "2026-12-21", weekend: false, whole: false },
  ]);
  assert.deepEqual(daysBetween("2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z").map((day) => day.whole), [true, false]);
});

test("the daily average leaves out days seen in part, weekends and days without redemptions", () => {
  // A rolling week from Tuesday afternoon to Tuesday afternoon: the two Tuesdays are partial.
  const days = daysBetween("2026-12-15T14:00:00Z", "2026-12-22T14:00:00Z");
  const other = { ...event("EXEC", "D", 9n, "d", "17"), token: "OTHER" };
  const seen = [event("EXEC", "A", 100n, "a", "15"), event("EXEC", "B", 10n, "b", "16"), other, event("EXEC", "C", 30n, "c", "21")];
  const flows = businessDays([...seen, event("EXEC", "E", 100n, "e", "22")], days, "FUND");
  assert.deepEqual(flows.map(({ date, flow }) => [date, flow.shares]), [
    ["2026-12-16", 10n],
    ["2026-12-17", 0n],
    ["2026-12-21", 30n],
  ]);
});

const ADDRESSES = { redemption: "REDEMPTION", hub: "HUB" };

function move(from: string, to: string, shares: bigint, closedAt: string, kind: ShareMove["kind"] = "transfer"): ShareMove {
  return { kind, from, to, shares, closedAt, txHash: `${from}-${to}-${closedAt}` };
}

test("an order is what an account redeems in a day, counted when it is clearly above the limit", () => {
  const moves = [
    move("B", "REDEMPTION", 500n, "2026-12-21T19:59:00Z"),
    move("A", "REDEMPTION", 60n, "2026-12-18T20:41:00Z"),
    move("A", "REDEMPTION", 70n, "2026-12-18T20:41:05Z"),
    // Under the limit alone, at the limit but for the rounding, and not a redemption.
    move("A", "REDEMPTION", 90n, "2026-12-21T19:59:00Z"),
    move("C", "REDEMPTION", 102n, "2026-12-21T19:59:00Z"),
    move("D", "E", 900n, "2026-12-21T19:59:00Z"),
  ];
  assert.deepEqual(largeOrders(moves, "REDEMPTION", 100n, 5n), [
    { account: "A", date: "2026-12-18", shares: 130n, above: 30n, transactions: ["A-REDEMPTION-2026-12-18T20:41:00Z", "A-REDEMPTION-2026-12-18T20:41:05Z"] },
    { account: "B", date: "2026-12-21", shares: 500n, above: 400n, transactions: ["B-REDEMPTION-2026-12-21T19:59:00Z"] },
  ]);
});

test("a withdrawal paid at once is a transfer to an account that later redeems the same amount, less at most 0.1%", () => {
  const moves = [
    // Saturday: the holder is paid. Monday: the account in between redeems, and sends the rest to the hub.
    move("HOLDER", "T1", 100_050n, "2026-12-19T10:58:00Z"),
    move("T1", "REDEMPTION", 100_000n, "2026-12-21T19:59:00Z"),
    move("T1", "HUB", 50n, "2026-12-21T19:59:00Z"),
    // Redeemed too little: something else.
    move("HOLDER", "T2", 100_000n, "2026-12-19T11:00:00Z"),
    move("T2", "REDEMPTION", 99_000n, "2026-12-21T19:59:00Z"),
    // Redeemed before it received anything.
    move("T3", "REDEMPTION", 500n, "2026-12-18T18:00:00Z"),
    move("HOLDER", "T3", 500n, "2026-12-19T11:00:00Z"),
    // An account that burns shares itself, and a transfer below the smallest amount.
    move("HOLDER", "BRIDGE", 700n, "2026-12-19T11:00:00Z"),
    move("BRIDGE", "", 700n, "2026-12-19T11:00:05Z", "burn"),
    move("HOLDER", "T4", 9n, "2026-12-19T11:00:00Z"),
  ];
  const { started, redeemed } = instantWithdrawals(moves, ADDRESSES, 10n);
  assert.deepEqual(started.map(({ to }) => to), ["T1", "T2", "T3"]);
  assert.deepEqual(redeemed, [
    { account: "T1", startedAt: "2026-12-19T10:58:00Z", redeemedAt: "2026-12-21T19:59:00Z", received: 100_050n, redeemed: 100_000n },
  ]);
});

test("each redemption is matched to one withdrawal only", () => {
  const moves = [
    move("A", "T", 100n, "2026-12-16T10:00:00Z"),
    move("B", "T", 100n, "2026-12-16T11:00:00Z"),
    move("T", "REDEMPTION", 100n, "2026-12-16T18:00:00Z"),
  ];
  assert.equal(instantWithdrawals(moves, ADDRESSES, 1n).redeemed.length, 1);
  assert.equal(instantWithdrawals([...moves, move("T", "REDEMPTION", 100n, "2026-12-16T18:00:01Z")], ADDRESSES, 1n).redeemed.length, 2);
});

test("a fund's instant withdrawals are summed up: how many, when, for how long and at what price", () => {
  const use = instantServiceUse(
    [
      move("A", "T1", 1_000_100n, "2026-12-19T11:00:00Z"),
      move("T1", "REDEMPTION", 1_000_000n, "2026-12-21T17:00:00Z"),
      move("B", "T2", 400n, "2026-12-21T09:00:00Z"),
      move("C", "REDEMPTION", 3_000_000n, "2026-12-21T17:00:00Z"),
    ],
    ADDRESSES,
    { smallest: 100n, smallestPriced: 1_000n },
  );
  assert.deepEqual(
    { ...use, keptBps: undefined },
    {
      redemptions: 2,
      paidAtOnce: 1,
      redeemedShares: 4_000_000n,
      paidAtOnceShares: 1_000_000n,
      accounts: 1,
      started: 2,
      startedShares: 1_000_500n,
      medianShares: 1_000_100,
      largestShares: 1_000_100,
      startedAt: { weekend: 1, "evening or night": 0, "office hours": 1 },
      keptBps: undefined,
      hoursCarried: { median: 54, p90: 54 },
    },
  );
  // 100 kept on 1,000,000: one basis point.
  assert.ok(Math.abs(use.keptBps.median - 1) < 1e-9 && Math.abs(use.keptBps.average - 1) < 1e-9);
});

test("the price leaves tiny withdrawals out of the median, and is 0 without any", () => {
  const paid = (received: bigint, redeemed: bigint) => ({ account: "T", startedAt: "", redeemedAt: "", received, redeemed });
  assert.equal(keptBps([paid(10n, 9n), paid(20_000n, 20_000n)], 100n).median, 0);
  assert.deepEqual(keptBps([], 0n), { median: 0, average: 0, p90: 0 });
  assert.equal(quantile([3, 1, 2], 0.5), 2);
  assert.equal(quantile([3, 1, 2], 1), 3);
});

test("office hours are those of Paris, in winter and in summer", () => {
  assert.equal(parisTime("2026-12-19T10:58:00Z"), "weekend");
  assert.equal(parisTime("2026-12-20T23:30:00Z"), "evening or night"); // Monday 0:30
  assert.equal(parisTime("2026-12-21T07:59:00Z"), "evening or night"); // 8:59
  assert.equal(parisTime("2026-12-21T08:00:00Z"), "office hours"); // 9:00
  assert.equal(parisTime("2026-12-21T17:00:00Z"), "evening or night"); // 18:00
  assert.equal(parisTime("2026-07-01T15:59:00Z"), "office hours"); // 17:59
  assert.equal(parisTime("2026-07-01T16:00:00Z"), "evening or night"); // 18:00
});

test("same-day entries cover at most a day's redemptions, on whole business days", () => {
  const days = daysBetween("2026-12-17T00:00:00Z", "2026-12-21T12:00:00Z");
  const moves = [
    move("", "A", 30n, "2026-12-17T10:00:00Z", "mint"),
    move("B", "REDEMPTION", 100n, "2026-12-17T18:00:00Z"),
    move("", "A", 500n, "2026-12-18T10:00:00Z", "mint"),
    move("B", "REDEMPTION", 200n, "2026-12-18T18:00:00Z"),
    move("B", "REDEMPTION", 900n, "2026-12-21T11:00:00Z"), // a day seen in part
  ];
  assert.deepEqual(sameDayEntries(moves, days, "REDEMPTION"), [
    { date: "2026-12-17", entered: 30n, redeemed: 100n, covered: 30n },
    { date: "2026-12-18", entered: 500n, redeemed: 200n, covered: 200n },
  ]);
});

test("accounts without XLM, sponsored or without a trustline are counted", () => {
  const accounts = [
    { xlm: 0n, sponsored: true, entries: 0 },
    { xlm: 5n, sponsored: true, entries: 1 },
    { xlm: 20_000_000n, sponsored: false, entries: 0 },
  ];
  assert.deepEqual(holderMeans(accounts), { accounts: 3, withoutXlm: 1, sponsored: 2, withoutTrustline: 2 });
});

test("the break-even share follows docs/ECONOMICS.md", () => {
  // 0.20% fee and 2.8% yield: 5.3% of the vault in use, 530,303 a day for a vault of 10 million.
  const share = breakEvenShare(10_000_000, 28_900_000, { fee: 0.002, fundYield: 0.028 });
  assert.ok(Math.abs(share - 0.01835) < 0.0001, String(share));
});

const word = (value: bigint) => value.toString(16).padStart(64, "0");

test("a NAV is read from latestRoundData", () => {
  const nav = parseLatestRound(`0x${[1n, 1_020_167n, 5n, 1_797_875_375n, 1n].map(word).join("")}`, 6);
  assert.deepEqual(nav, { price: 1_020_167n, decimals: 6, updatedAt: 1_797_875_375 });
  assert.equal(scaleNav(nav, 7), 10_201_670n);
  assert.equal(scaleNav(nav, 2), 102n);
});

test("an answer without a valid price is refused", () => {
  assert.throws(() => abiWords("0x"));
  assert.throws(() => parseLatestRound(`0x${word(1n)}`, 6), /missing words/);
  assert.throws(() => parseLatestRound(`0x${[1n, 0n, 0n, 0n, 1n].map(word).join("")}`, 6), /no valid price/);
  // A negative int256.
  assert.throws(() => parseLatestRound(`0x${[1n, (1n << 256n) - 5n, 0n, 9n, 1n].map(word).join("")}`, 6), /no valid price/);
});
