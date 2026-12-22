import assert from "node:assert/strict";
import { test } from "node:test";
import { lifeStep } from "./ttl.ts";

const DAY = 17_280;
const latest = 6_000_000;

test("an entry past its last ledger, or without one, is restored", () => {
  assert.equal(lifeStep(undefined, latest), "restore");
  assert.equal(lifeStep(latest - 1, latest), "restore");
});

test("an entry that expires soon is extended, the others are left alone", () => {
  assert.equal(lifeStep(latest, latest), "extend");
  assert.equal(lifeStep(latest + 35 * DAY - 1, latest), "extend");
  assert.equal(lifeStep(latest + 35 * DAY, latest), "none");
});
