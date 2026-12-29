import assert from "node:assert/strict";
import { test } from "node:test";
import { heldInFund, nextBusinessDay, type OrderDay, ordersByDay, replay, type VaultTerms } from "./replay.ts";

const TERMS: VaultTerms = { size: 998, fee: 0.002, fundYield: 0, paidInTime: false };
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} instead of ${expected}`);

test("the issuer pays on the next business day", () => {
  assert.equal(nextBusinessDay("2026-12-17"), "2026-12-18");
  assert.equal(nextBusinessDay("2026-12-18"), "2026-12-21");
  assert.equal(nextBusinessDay("2026-12-31"), "2027-01-01");
});

test("orders in shares become amounts, day by day, in the order they came", () => {
  const orders = [
    { date: "2026-12-22", shares: 200_000n },
    { date: "2026-12-23", shares: 100_000n },
    { date: "2026-12-22", shares: 50_000n },
  ];
  assert.deepEqual(ordersByDay(orders, 1.5), [
    { date: "2026-12-22", orders: [3, 0.75] },
    { date: "2026-12-23", orders: [1.5] },
  ]);
  assert.deepEqual(ordersByDay([], 1.5), []);
});

test("a vault pays the orders in turn until its cash is gone, the last one in part", () => {
  // 998 of cash buys shares worth 1,000 at a fee of 0.2%.
  const result = replay([{ date: "2026-12-16", orders: [600, 700, 100] }], TERMS);
  assert.equal(result.paidInFull, 1);
  assert.equal(result.orders, 3);
  near(result.bought, 1_000);
  near(result.worstDay.part, 1_000 / 1_400);
  assert.equal(result.shortDays, 1);
  near(result.earned.fees, 2);
});

test("a vault with caps buys no more than them, of one order and in one day", () => {
  const day = (date: string): OrderDay => ({ date, orders: [300, 100, 200, 50] });
  const capped = replay([day("2026-12-16"), day("2026-12-17")], { ...TERMS, size: 10_000, caps: { perSale: 150, perDay: 350 } });
  // Each day: 150 of the 300, all of the 100, then the 100 left under the day's cap.
  near(capped.bought, 700);
  assert.equal(capped.paidInFull, 2);
  assert.equal(capped.shortDays, 2);
});

test("money that comes back too late for the next day's sales misses them", () => {
  const days: OrderDay[] = ["2026-12-16", "2026-12-17", "2026-12-18"].map((date) => ({ date, orders: [900] }));
  const late = replay(days, TERMS);
  assert.equal(late.paidInFull, 2);
  // On the 17th only the 100 left from the 16th can be used.
  assert.equal(late.worstDay.date, "2026-12-17");
  assert.ok(late.worstDay.part < 0.12);
  const inTime = replay(days, { ...TERMS, paidInTime: true });
  assert.equal(inTime.paidInFull, 3);
  assert.equal(inTime.shortDays, 0);
});

test("the vault earns the fund's yield on the shares it waits for, three nights over a weekend", () => {
  const result = replay([{ date: "2026-12-18", orders: [365] }], { ...TERMS, fundYield: 0.01 });
  near(result.earned.fundYield, 0.03);
  near(result.earned.fees, 0.73);
});

test("whatever the week, the vault never spends more than it has and never earns more than fees and yield on what it bought", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  for (let run = 0; run < 200; run++) {
    const days = ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"].map((date) => ({
      date,
      orders: Array.from({ length: Math.floor(random() * 6) }, () => random() * 5_000),
    }));
    const terms = { size: random() * 10_000, fee: random() * 0.02, fundYield: random() * 0.05, paidInTime: random() < 0.5 };
    const { bought, asked, earned, paidInFull, orders } = replay(days, terms);
    assert.ok(bought <= asked + 1e-6 && paidInFull <= orders);
    // Five days at most, each with at most all the cash the vault ever had.
    const most = terms.size + earned.fees + earned.fundYield;
    assert.ok(bought * (1 - terms.fee) <= 5 * most + 1e-6);
    near(earned.fees, bought * terms.fee);
    assert.ok(earned.fundYield <= (bought * terms.fundYield * 3) / 365 + 1e-6);
  }
});

test("holding the fund instead is counted over the same nights", () => {
  near(heldInFund([{ date: "2026-12-15", orders: [] }, { date: "2026-12-21", orders: [] }], 365, 0.01), 0.07);
  assert.equal(heldInFund([], 365, 0.01), 0);
});
