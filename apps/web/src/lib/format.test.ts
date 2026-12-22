import { describe, expect, it } from "vitest";
import { formatAmount, formatBps, formatDuration, gapBps, parseAmount, ratioBps, shortAddress, toInputValue } from "./format.ts";

describe("formatAmount", () => {
  it("rounds down to two decimals with separators", () => {
    expect(formatAmount(123_456_789_0123n)).toBe("123,456.78");
    expect(formatAmount(9_999_999n)).toBe("0.99");
    expect(formatAmount(0n)).toBe("0.00");
  });
  it("supports other decimals and precision", () => {
    expect(formatAmount(10_006_540n, 7, 7)).toBe("1.0006540");
    expect(formatAmount(12_345_000_000_000n, 10, 4)).toBe("1,234.5000");
    expect(formatAmount(5n, 0)).toBe("5");
  });
  it("shows negative values", () => {
    expect(formatAmount(-15_000_000n)).toBe("−1.50");
  });
});

describe("parseAmount", () => {
  it("parses whole and fractional amounts", () => {
    expect(parseAmount("1")).toBe(10_000_000n);
    expect(parseAmount("1,000.5")).toBe(10_005_000_000n);
    expect(parseAmount(".25")).toBe(2_500_000n);
    expect(parseAmount("0.0000001")).toBe(1n);
    expect(parseAmount(" 42. ")).toBe(420_000_000n);
  });
  it("refuses invalid input", () => {
    for (const bad of ["", ".", "abc", "1.2.3", "-1", "1e5", "0.00000001"]) {
      expect(parseAmount(bad)).toBeUndefined();
    }
  });
  it("round-trips with toInputValue", () => {
    for (const value of [0n, 1n, 10_000_000n, 123_456_789_012n]) {
      expect(parseAmount(toInputValue(value))).toBe(value);
    }
  });
});

describe("helpers", () => {
  it("shortens addresses", () => {
    expect(shortAddress("GA5MG5XV2PP34WTQBSR7LL2PIUU4AXTLO2WWE5TIFSAUJQ3623YTWNMN")).toBe("GA5M…WNMN");
  });
  it("formats basis points and ratios", () => {
    expect(formatBps(20)).toBe("0.20%");
    expect(ratioBps(1n, 4n)).toBe(2_500);
    expect(ratioBps(1n, 0n)).toBe(0);
    expect(formatBps(gapBps(10_007_646n, 10_007_241n), 3)).toBe("0.004%");
    expect(gapBps(9_990n, 10_000n)).toBe(10);
    // One part in a million above 10 basis points is above the limit.
    expect(gapBps(10_010_001n, 10_000_000n)).toBeGreaterThan(10);
    expect(gapBps(1n, 0n)).toBe(0);
  });
  it("formats durations", () => {
    expect(formatDuration(45)).toBe("45 s");
    expect(formatDuration(600)).toBe("10 min");
    expect(formatDuration(3 * 3_600 + 1_800)).toBe("3.5 h");
    expect(formatDuration(3 * 86_400)).toBe("3.0 days");
  });
});
