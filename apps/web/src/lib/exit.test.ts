import { describe, expect, it } from "vitest";
import { exitProblem, minimumPayout } from "./exit.ts";

const ONE = 10_000_000n;
const valid = { shares: 100n * ONE, balance: 500n * ONE, verified: true, gross: 100n * ONE, capacity: 1_000n * ONE };

describe("exitProblem", () => {
  it("accepts a sale within the balance and the caps", () => {
    expect(exitProblem(valid)).toBeUndefined();
    expect(exitProblem({ ...valid, shares: valid.balance, gross: valid.capacity })).toBeUndefined();
  });
  it("names the first reason the vault would refuse", () => {
    expect(exitProblem({ ...valid, verified: false })).toMatch(/KYC/);
    expect(exitProblem({ ...valid, shares: valid.balance + 1n })).toBe("You hold only 500.00 dOVN.");
    expect(exitProblem({ ...valid, gross: valid.capacity + 1n })).toMatch(/1,000\.00 tUSD/);
  });
  it("stays silent while the amount is empty or data is loading", () => {
    expect(exitProblem({ balance: 0n, verified: true })).toBeUndefined();
    expect(exitProblem({ shares: ONE })).toBeUndefined();
  });
});

describe("minimumPayout", () => {
  it("rounds down", () => {
    expect(minimumPayout(1_000n, 50n)).toBe(995n);
    expect(minimumPayout(199n, 50n)).toBe(198n);
    expect(minimumPayout(0n, 50n)).toBe(0n);
  });
});
