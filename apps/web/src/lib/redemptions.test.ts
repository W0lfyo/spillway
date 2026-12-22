import { describe, expect, it } from "vitest";
import { keeperCalls, redemptionStatus } from "./redemptions.ts";

const nav = (timestamp: number) => ({ price: 10_000_000n, timestamp });
const request = { id: 1n, shares: 10n, requestedAt: 1_000, readyAt: 1_060 };

describe("redemptionStatus", () => {
  it("follows the desk: maturity first, then a NAV published after the request", () => {
    expect(redemptionStatus(request, { now: 1_059, nav: nav(1_050) })).toBe("maturing");
    expect(redemptionStatus(request, { now: 1_060, nav: nav(1_000) })).toBe("waits-for-nav");
    expect(redemptionStatus(request, { now: 1_060, nav: undefined })).toBe("waits-for-nav");
    expect(redemptionStatus(request, { now: 1_060, nav: nav(1_001) })).toBe("ready");
  });
  it("does not call a request ready before it could be read", () => {
    expect(redemptionStatus({ id: 1n, shares: 10n }, { now: 9_999, nav: nav(9_000) })).toBe("maturing");
  });
});

describe("keeperCalls", () => {
  const idle = { now: 2_000, nav: nav(1_900), openRedemptions: [], fundShares: 0n, gateRemaining: 5n };
  it("offers the calls the vault accepts", () => {
    expect(keeperCalls({ ...idle, openRedemptions: [request], fundShares: 3n })).toEqual({ settle: [request], submit: true });
    expect(keeperCalls({ ...idle, fundShares: 3n })).toEqual({ settle: [], submit: true });
  });
  it("says why there is nothing to do", () => {
    expect(keeperCalls(idle).idle).toMatch(/only cash/);
    expect(keeperCalls({ ...idle, fundShares: 3n, gateRemaining: 0n }).idle).toMatch(/gate is used up.*00:00 UTC/);
    expect(keeperCalls({ ...idle, nav: nav(900), openRedemptions: [request] }).idle).toMatch(/not payable yet/);
  });
});
