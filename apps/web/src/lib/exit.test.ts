import { describe, expect, it } from "vitest";
import { DEON, DOVN } from "../funds.ts";
import { exitProblem, minimumPayout, suggestedSale } from "./exit.ts";

const ONE = 10_000_000n;
const valid = { shares: 100n * ONE, balance: 500n * ONE, approved: true, gross: 100n * ONE, capacity: 1_000n * ONE };

describe("exitProblem", () => {
  it("accepts a sale within the balance and the caps", () => {
    expect(exitProblem(DOVN, valid)).toBeUndefined();
    expect(exitProblem(DOVN, { ...valid, shares: valid.balance, gross: valid.capacity })).toBeUndefined();
  });
  it("names the first reason the vault would refuse", () => {
    expect(exitProblem(DOVN, { ...valid, approved: false })).toMatch(/not approved this account/);
    expect(exitProblem(DOVN, { ...valid, shares: valid.balance + 1n })).toBe("You hold only 500.00 dOVN.");
    expect(exitProblem(DOVN, { ...valid, gross: valid.capacity + 1n })).toMatch(/1,000\.00 tUSD/);
  });
  it("says when the vault can take nothing more today", () => {
    expect(exitProblem(DOVN, { ...valid, capacity: 0n })).toMatch(/used up\. Caps start again at 00:00 UTC/);
  });
  it("counts in the fund's own decimals", () => {
    expect(exitProblem(DEON, { shares: 2n, balance: 100_000n, approved: true })).toBeUndefined();
    expect(exitProblem(DEON, { shares: 100_001n, balance: 100_000n, approved: true })).toBe("You hold only 1.00 dEON.");
  });
  it("stays silent while the amount is empty or data is loading", () => {
    expect(exitProblem(DOVN, { balance: 0n, approved: true })).toBeUndefined();
    expect(exitProblem(DOVN, { shares: ONE })).toBeUndefined();
  });
});

describe("suggestedSale", () => {
  it("offers 1,000 shares, or all of a smaller holding", () => {
    expect(suggestedSale(DEON, 10_000n * 100_000n)).toBe(1_000n * 100_000n);
    expect(suggestedSale(DOVN, 9_993_464_274n)).toBe(9_993_464_274n);
    expect(suggestedSale(DOVN, 99_934_642_740n)).toBe(1_000n * ONE);
  });
});

describe("minimumPayout", () => {
  it("rounds down", () => {
    expect(minimumPayout(1_000n, 50n)).toBe(995n);
    expect(minimumPayout(199n, 50n)).toBe(198n);
    expect(minimumPayout(0n, 50n)).toBe(0n);
  });
});
