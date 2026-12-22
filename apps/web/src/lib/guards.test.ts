import { describe, expect, it } from "vitest";
import { DEON, DOVN } from "../funds.ts";
import type { VaultState } from "../stellar/reads.ts";
import { guardReadings, weekdaySeconds } from "./guards.ts";

const HOUR = 3_600;
const at = (iso: string): number => Date.parse(iso) / 1_000;
const params = { max_nav_age: 26n * 3_600n, max_nav_jump_bps: 50, max_nav_divergence_bps: 10 } as VaultState["params"];

describe("weekdaySeconds", () => {
  it("leaves Saturday and Sunday (UTC) out, as the vault does", () => {
    // Friday 18:00 to Monday 10:00: 6 h on Friday and 10 h on Monday.
    expect(weekdaySeconds(at("2026-12-18T18:00:00Z"), at("2026-12-21T10:00:00Z"))).toBe(16 * HOUR);
    expect(weekdaySeconds(at("2026-12-22T01:00:00Z"), at("2026-12-22T05:00:00Z"))).toBe(4 * HOUR);
    expect(weekdaySeconds(at("2026-12-19T01:00:00Z"), at("2026-12-20T05:00:00Z"))).toBe(0);
  });
});

describe("guardReadings", () => {
  const nav = { price: 10_201_670n, timestamp: at("2026-12-18T18:00:00Z") };
  const monday: VaultState = { now: at("2026-12-21T10:00:00Z"), params, nav, referenceNav: nav, openRedemptions: [] };
  it("counts weekends only for the vault that counts them", () => {
    expect(guardReadings(DEON, monday).navAge).toMatchObject({ value: 64 * HOUR, ok: true });
    expect(guardReadings(DOVN, monday).navAge).toMatchObject({ value: 64 * HOUR, ok: false });
  });
  it("compares the two NAVs with the vault's limit", () => {
    expect(guardReadings(DEON, monday).navGap).toMatchObject({ value: 0, ok: true });
    const apart = { ...monday, referenceNav: { ...nav, price: 10_250_000n } };
    expect(guardReadings(DEON, apart).navGap.ok).toBe(false);
  });
  it("judges nothing before the values are read", () => {
    expect(guardReadings(DEON, undefined).navAge.ok).toBeUndefined();
    expect(guardReadings(DEON, { ...monday, previousNav: undefined }).navMove).toEqual({ limit: 50 });
  });
});
