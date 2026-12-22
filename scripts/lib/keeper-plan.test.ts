import assert from "node:assert/strict";
import { test } from "node:test";
import { adapterStep, isNewNav, orDoneByOthers, redemptionStep, submissionStep, waitForMaturity } from "./keeper-plan.ts";

const request = { requested_at: 1_000n, ready_at: 1_060n, settled: false };

test("a redemption waits for its settlement time", () => {
  assert.deepEqual(redemptionStep(request, 2_000, 1_059), { do: "wait", readyAt: 1_060 });
  assert.deepEqual(redemptionStep(request, 1_030, 1_060), { do: "settle" });
});

test("a mature redemption needs a NAV published after the request", () => {
  assert.deepEqual(redemptionStep(request, undefined, 1_100), { do: "publish-nav" });
  // Same ledger as the request: the desk refuses it too.
  assert.deepEqual(redemptionStep(request, 1_000, 1_100), { do: "publish-nav" });
  assert.deepEqual(redemptionStep(request, 1_001, 1_100), { do: "settle" });
});

test("a request someone else settled at the desk is collected at once", () => {
  assert.deepEqual(redemptionStep({ ...request, settled: true }, undefined, 0), { do: "settle" });
});

test("a redemption behind an adapter is paid once due, then collected", () => {
  assert.deepEqual(adapterStep(request, false, 1_059), { do: "wait", readyAt: 1_060 });
  assert.deepEqual(adapterStep(request, false, 1_060), { do: "pay" });
  assert.deepEqual(adapterStep(request, true, 1_060), { do: "settle" });
});

test("only a NAV published since the last copy is copied", () => {
  assert.equal(isNewNav(1_000, undefined), true);
  assert.equal(isNewNav(1_001, 1_000), true);
  assert.equal(isNewNav(1_000, 1_000), false);
  assert.equal(isNewNav(999, 1_000), false);
});

test("shares go to the desk up to its daily gate", () => {
  assert.deepEqual(submissionStep(0n, 500n), { do: "nothing-held" });
  assert.deepEqual(submissionStep(300n, 0n), { do: "gate-used" });
  assert.deepEqual(submissionStep(300n, 500n), { do: "submit", shares: 300n });
  assert.deepEqual(submissionStep(900n, 500n), { do: "submit", shares: 500n });
});

test("a run waits only for redemptions that mature soon", () => {
  assert.equal(waitForMaturity([], 1_000, 120), undefined);
  assert.equal(waitForMaturity([1_060, 1_045], 1_000, 120), 1_060);
  // Already mature, only a NAV is missing: nothing to wait for.
  assert.equal(waitForMaturity([900], 1_000, 120), 900);
  // A real T+1 is left to a later run, and does not delay the others.
  assert.equal(waitForMaturity([1_060, 87_400], 1_000, 120), 1_060);
  assert.equal(waitForMaturity([87_400], 1_000, 120), undefined);
});

test("a call someone else made first is not a failure, any other failed call is", async () => {
  const fails = (): Promise<number> => Promise.reject(new Error("transaction did not succeed"));
  const yes = () => Promise.resolve(true);
  const no = () => Promise.resolve(false);
  assert.equal(await orDoneByOthers(() => Promise.resolve(7), no), 7);
  assert.equal(await orDoneByOthers(fails, yes), undefined);
  await assert.rejects(orDoneByOthers(fails, no), /did not succeed/);
});
