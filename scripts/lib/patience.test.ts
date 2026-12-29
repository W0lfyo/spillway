import assert from "node:assert/strict";
import { test } from "node:test";
import { errorText, withRetries } from "@spillway/contracts/patience";

type Answer = Parameters<typeof withRetries>[0] extends (...args: never[]) => Promise<{ data: infer D }> ? D : never;

/** A server that gives these answers in turn, the last one for ever, and counts the requests. */
function serverAnswering(...answers: (Answer | Error)[]) {
  const calls = { count: 0 };
  const post = withRetries(() => {
    const answer = answers[Math.min(calls.count++, answers.length - 1)];
    return answer instanceof Error || !answer ? Promise.reject(answer ?? new Error("no answer")) : Promise.resolve({ data: structuredClone(answer) });
  }, { attempts: 5, waitMs: 0 });
  return { calls, ask: async (method: string) => (await post("https://rpc.test", { method })).data };
}

const OK: Answer = { result: { status: "PENDING" } };
const INTERNAL: Answer = { error: { code: -32603, message: "internal error" } };

test("a lost connection or an internal error is asked again", async () => {
  const { calls, ask } = serverAnswering(new Error("fetch failed"), INTERNAL, OK);
  assert.deepEqual(await ask("simulateTransaction"), OK);
  assert.equal(calls.count, 3);
});

test("a request the server calls wrong is not repeated", async () => {
  const wrong: Answer = { error: { code: -32602, message: "invalid parameters" } };
  const { calls, ask } = serverAnswering(wrong, OK);
  assert.deepEqual(await ask("getEvents"), wrong);
  assert.equal(calls.count, 1);
});

test("a transaction whose first answer was lost counts as sent", async () => {
  const { ask } = serverAnswering(new Error("socket closed"), { result: { status: "DUPLICATE" } });
  assert.deepEqual(await ask("sendTransaction"), OK);
});

test("a transaction that ran before it was sent again counts as sent", async () => {
  const usedSequence: Answer = { result: { status: "ERROR", hash: "abc" } };
  const lost = new Error("socket closed");
  for (const status of ["SUCCESS", "FAILED"]) {
    const { ask } = serverAnswering(lost, usedSequence, { result: { status } });
    assert.equal((await ask("sendTransaction")).result?.status, "PENDING");
  }
  const { ask } = serverAnswering(lost, usedSequence, { result: { status: "NOT_FOUND" } });
  assert.equal((await ask("sendTransaction")).result?.status, "ERROR");
});

test("a refusal at the first try is reported at once", async () => {
  const { calls, ask } = serverAnswering({ result: { status: "ERROR", hash: "abc" } });
  assert.equal((await ask("sendTransaction")).result?.status, "ERROR");
  assert.equal(calls.count, 1);
});

test("a duplicate at the first try is reported as it is", async () => {
  const duplicate: Answer = { result: { status: "DUPLICATE" } };
  assert.deepEqual(await serverAnswering(duplicate).ask("sendTransaction"), duplicate);
});

test("a full queue is tried again, and a server that stays down ends with a clear error", async () => {
  assert.deepEqual(await serverAnswering({ result: { status: "TRY_AGAIN_LATER" } }, OK).ask("sendTransaction"), OK);
  const down = serverAnswering(new Error("fetch failed"));
  await assert.rejects(down.ask("getLatestLedger"), /RPC server did not answer: fetch failed/);
  assert.equal(down.calls.count, 5);
});

test("a server that gets too many requests is asked again", async () => {
  const busy = serverAnswering(new Error("Request failed with status code 429"), new Error("Request failed with status code 429"), OK);
  assert.deepEqual(await busy.ask("simulateTransaction"), OK);
  assert.equal(busy.calls.count, 3);
});

test("errors of every shape are readable", () => {
  assert.equal(errorText(new Error("boom")), "boom");
  assert.equal(errorText({ code: -32603, message: "internal error" }), "internal error (-32603)");
  assert.equal(errorText({ status: 503 }), '{"status":503}');
  assert.equal(errorText("text"), "text");
});
