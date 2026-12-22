import { describe, expect, it } from "vitest";
import { DEON, DOVN } from "../funds.ts";
import { cursorLedger } from "../stellar/activity.ts";
import { describeEvent } from "./activity.ts";

const HOLDER = "GASCIPQMDLKQG33LNC5V476NLENS3NBSPCXCM5CWYT2VN4UYGWUUALR5";

describe("describeEvent", () => {
  it("describes an instant exit with shares, payout and fee", () => {
    const line = describeEvent(DOVN, {
      name: "InstantExit",
      data: { holder: HOLDER, shares: 30_000_000_000n, nav: 10_006_552n, gross: 30_019_656_000n, fee: 60_039_312n, payout: 29_959_616_688n },
    });
    expect(line).toEqual({ label: "Instant exit", account: HOLDER, detail: "3,000.00 dOVN → 2,995.96 tUSD (fee 6.00 tUSD)" });
  });
  it("names the sub-account of a custodial exit", () => {
    const line = describeEvent(DOVN, {
      name: "InstantExit",
      data: { holder: HOLDER, muxed_id: 1042n, shares: 10_000_000_000n, nav: 10_000_000n, gross: 10_000_000_000n, fee: 20_000_000n, payout: 9_980_000_000n },
    });
    expect(line?.label).toBe("Instant exit for sub-account 1042");
    expect(line?.account).toBe(HOLDER);
  });
  it("describes LP deposits and keeper calls", () => {
    expect(describeEvent(DOVN, { name: "Deposit", data: { operator: HOLDER, from: HOLDER, receiver: HOLDER, assets: 50_000_000_000n, shares: 1n } })).toEqual({
      label: "LP deposit",
      account: HOLDER,
      detail: "5,000.00 tUSD",
    });
    expect(describeEvent(DOVN, { name: "RedemptionSettled", data: { id: 1n, shares: 9_993_464_274n, payout: 10_000_011_991n } })).toMatchObject({
      label: "Redemption collected (#1)",
      role: "anyone",
    });
  });
  it("uses the symbols and decimals of the fund on Spiko's bytecode, and says that anyone may call its simulated issuer", () => {
    expect(describeEvent(DEON, { name: "RedemptionSubmitted", data: { id: 4n, shares: 100_000_000n } })).toEqual({
      label: "Sent to the issuer (#4)",
      role: "anyone",
      detail: "1,000.00 dEON",
    });
    expect(describeEvent(DEON, { name: "RedemptionPaid", data: { id: 4n, shares: 100_000_000n, amount: 10_201_670_000n } })).toEqual({
      label: "Burned and paid by the simulated issuer (#4)",
      role: "anyone",
      detail: "1,000.00 dEON → 1,020.16 ctEUR",
    });
    expect(describeEvent(DEON, { name: "HolderJoined", data: { account: HOLDER, shares: 1n } })).toBeUndefined();
  });
  it("credits admin and guardian actions to their role", () => {
    expect(describeEvent(DOVN, { name: "ReferenceFeedUpdated", data: { feed: HOLDER } })).toMatchObject({ label: "Second NAV source set", role: "admin" });
    expect(describeEvent(DOVN, { name: "ReferenceFeedUpdated", data: { feed: null } })?.label).toBe("Second NAV source removed");
    expect(describeEvent(DOVN, { name: "Paused", data: {} })?.role).toBe("guardian");
  });
  it("skips token transfers", () => {
    expect(describeEvent(DOVN, { name: "Transfer", data: { from: HOLDER, to: HOLDER, amount: 1n } } as never)).toBeUndefined();
  });
});

describe("cursorLedger", () => {
  it("reads the ledger from an RPC cursor", () => {
    expect(cursorLedger("0027307105715224575-4294967295")).toBe(6_357_930);
  });
});
