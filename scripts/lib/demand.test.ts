import assert from "node:assert/strict";
import { test } from "node:test";
import { aboveDailyLimit, breakEvenShare, businessDays, daysBetween, executedRedemptions, flowBy, flowOf, holderMeans, type RedemptionEvent } from "./demand.ts";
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

test("the volume above a daily limit is counted per account and per day", () => {
  const redemptions = [
    event("EXEC", "A", 60n, "1", "17"),
    event("EXEC", "A", 70n, "2", "17"),
    event("EXEC", "A", 90n, "3", "18"),
    event("EXEC", "B", 100n, "4", "18"),
    event("EXEC", "C", 150n, "5", "18"),
  ];
  assert.deepEqual(aboveDailyLimit(redemptions, 100n), { accounts: 2, shares: 280n, above: 80n });
  assert.deepEqual(aboveDailyLimit([], 100n), { accounts: 0, shares: 0n, above: 0n });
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
