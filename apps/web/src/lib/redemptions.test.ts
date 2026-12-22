import { describe, expect, it } from "vitest";
import type { OpenRedemption } from "../stellar/reads.ts";
import { callsLeft, nextCall, redemptionStatus } from "./redemptions.ts";

const nav = (timestamp: number) => ({ price: 10_000_000n, timestamp });
/** A request at the SEP-57 fund's desk. */
const request: OpenRedemption = { id: 1n, shares: 10n, requestedAt: 1_000, readyAt: 1_060 };
/** The same behind an adapter, not paid yet. */
const unpaid: OpenRedemption = { ...request, paid: false };
const idle = { now: 2_000, nav: nav(1_900), openRedemptions: [], fundShares: 0n, gateRemaining: 5n };

describe("redemptionStatus", () => {
  it("follows the desk: maturity first, then a NAV published after the request", () => {
    expect(redemptionStatus(request, { now: 1_059, nav: nav(1_050) })).toBe("maturing");
    expect(redemptionStatus(request, { now: 1_060, nav: nav(1_000) })).toBe("waits-for-nav");
    expect(redemptionStatus(request, { now: 1_060, nav: undefined })).toBe("waits-for-nav");
    expect(redemptionStatus(request, { now: 1_060, nav: nav(1_001) })).toBe("ready");
  });
  it("follows the simulated issuer: due, then paid, whatever the NAV's age", () => {
    expect(redemptionStatus(unpaid, { now: 1_059, nav: nav(900) })).toBe("maturing");
    expect(redemptionStatus(unpaid, { now: 1_060, nav: nav(900) })).toBe("payable");
    expect(redemptionStatus({ ...unpaid, paid: true }, { now: 1_060, nav: nav(900) })).toBe("ready");
  });
  it("does not call a request ready before it could be read", () => {
    expect(redemptionStatus({ id: 1n, shares: 10n }, { now: 9_999, nav: nav(9_000) })).toBe("maturing");
  });
});

describe("nextCall", () => {
  it("collects money first, then sends shares, at the SEP-57 fund's desk", () => {
    expect(nextCall({ ...idle, openRedemptions: [request], fundShares: 3n })).toEqual({ do: "settle", id: 1n });
    expect(nextCall({ ...idle, fundShares: 3n })).toEqual({ do: "submit" });
  });
  it("takes a redemption behind an adapter from the vault back to the vault", () => {
    const start = { ...idle, now: 1_000 };
    expect(nextCall({ ...start, fundShares: 10n })).toEqual({ do: "submit" });
    expect(nextCall({ ...start, openRedemptions: [unpaid] })).toEqual({ do: "wait", until: 1_060 });
    expect(nextCall({ ...start, now: 1_060, openRedemptions: [unpaid] })).toEqual({ do: "pay", id: 1n });
    expect(nextCall({ ...start, now: 1_066, openRedemptions: [{ ...unpaid, paid: true }] })).toEqual({ do: "settle", id: 1n });
    expect(nextCall({ ...start, now: 1_072 })).toMatchObject({ do: "nothing" });
  });
  it("collects adapter redemptions oldest first", () => {
    const younger = { ...unpaid, id: 2n, paid: true };
    expect(nextCall({ ...idle, openRedemptions: [unpaid, younger] })).toEqual({ do: "pay", id: 1n });
  });
  it("finishes the open redemption before sending shares the vault refuses to send now", () => {
    const held = { ...idle, now: 1_010, fundShares: 3n, submitRefusal: "RedemptionTooSmall" };
    expect(nextCall({ ...held, openRedemptions: [unpaid] })).toEqual({ do: "wait", until: 1_060 });
    expect(nextCall(held)).toMatchObject({ do: "nothing", why: expect.stringMatching(/cannot send/) as string });
  });
  it("says why there is nothing to do", () => {
    const why = (v: Parameters<typeof nextCall>[0]) => (nextCall(v) as { why?: string }).why;
    expect(why(idle)).toMatch(/only cash/);
    expect(why({ ...idle, fundShares: 3n, gateRemaining: 0n })).toMatch(/gate is used up.*00:00 UTC/);
    expect(why({ ...idle, nav: nav(900), openRedemptions: [request] })).toMatch(/not payable yet/);
  });
});

describe("callsLeft", () => {
  it("counts every transaction up to the money back in the vault when the issuer pays on demand", () => {
    expect(callsLeft({ ...idle, fundShares: 3n }, true)).toBe(3);
    expect(callsLeft({ ...idle, openRedemptions: [unpaid] }, true)).toBe(2);
    expect(callsLeft({ ...idle, openRedemptions: [{ ...unpaid, paid: true }] }, true)).toBe(1);
    expect(callsLeft({ ...idle, openRedemptions: [unpaid], fundShares: 3n, submitRefusal: "RedemptionTooSmall" }, true)).toBe(5);
  });
  it("counts only what can be called now when the next NAV is needed", () => {
    expect(callsLeft({ ...idle, openRedemptions: [request], fundShares: 3n }, false)).toBe(2);
    expect(callsLeft({ ...idle, nav: nav(900), openRedemptions: [request] }, false)).toBe(0);
    expect(callsLeft({ ...idle, fundShares: 3n, gateRemaining: 0n }, false)).toBe(0);
  });
});
