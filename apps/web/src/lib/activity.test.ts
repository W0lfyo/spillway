import { describe, expect, it } from "vitest";
import { cursorLedger } from "../stellar/activity.ts";
import { describeEvent } from "./activity.ts";

const HOLDER = "GASCIPQMDLKQG33LNC5V476NLENS3NBSPCXCM5CWYT2VN4UYGWUUALR5";

describe("describeEvent", () => {
  it("describes an instant exit with shares, payout and fee", () => {
    const line = describeEvent({
      name: "InstantExit",
      data: { holder: HOLDER, shares: 30_000_000_000n, nav: 10_006_552n, gross: 30_019_656_000n, fee: 60_039_312n, payout: 29_959_616_688n },
    });
    expect(line).toEqual({ label: "Instant exit", account: HOLDER, detail: "3,000.00 dOVN → 2,995.96 tUSD (fee 6.00 tUSD)" });
  });
  it("names the sub-account of a custodial exit", () => {
    const line = describeEvent({
      name: "InstantExit",
      data: { holder: HOLDER, muxed_id: 1042n, shares: 10_000_000_000n, nav: 10_000_000n, gross: 10_000_000_000n, fee: 20_000_000n, payout: 9_980_000_000n },
    });
    expect(line?.label).toBe("Instant exit for sub-account 1042");
    expect(line?.account).toBe(HOLDER);
  });
  it("describes LP deposits and keeper calls", () => {
    expect(describeEvent({ name: "Deposit", data: { operator: HOLDER, from: HOLDER, receiver: HOLDER, assets: 50_000_000_000n, shares: 1n } })).toEqual({
      label: "LP deposit",
      account: HOLDER,
      detail: "5,000.00 tUSD",
    });
    expect(describeEvent({ name: "RedemptionSettled", data: { id: 1n, shares: 9_993_464_274n, payout: 10_000_011_991n } })).toMatchObject({
      label: "Redemption settled (#1)",
      role: "keeper",
    });
  });
  it("credits admin and guardian actions to their role", () => {
    expect(describeEvent({ name: "ReferenceFeedUpdated", data: { feed: HOLDER } })).toMatchObject({ label: "Second NAV source set", role: "admin" });
    expect(describeEvent({ name: "ReferenceFeedUpdated", data: { feed: null } })?.label).toBe("Second NAV source removed");
    expect(describeEvent({ name: "Paused", data: {} })?.role).toBe("guardian");
  });
  it("skips token transfers", () => {
    expect(describeEvent({ name: "Transfer", data: { from: HOLDER, to: HOLDER, amount: 1n } } as never)).toBeUndefined();
  });
});

describe("cursorLedger", () => {
  it("reads the ledger from an RPC cursor", () => {
    expect(cursorLedger("0027307105715224575-4294967295")).toBe(6_357_930);
  });
});
