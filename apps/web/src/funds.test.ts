import { describe, expect, it } from "vitest";
import { cashText, DEON, DOVN, FUNDS, sharesText, valueAtNav } from "./funds.ts";
import { href, parseHash } from "./state/route.ts";

describe("funds", () => {
  it("shows the fund on eurSAFO's code first", () => {
    expect(FUNDS[0]).toBe(DEON);
  });
  it("gives every fund contracts of its own", () => {
    const ids = FUNDS.flatMap((fund) => fund.contracts.map(({ id }) => id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const fund of FUNDS) expect(fund.contracts.map(({ id }) => id)).toContain(fund.ids.vault);
  });
  it("values and writes amounts in each fund's decimals", () => {
    expect(valueAtNav(DEON, 100_000n, 10_201_670n)).toBe(10_201_670n);
    expect(valueAtNav(DOVN, 10_000_000n, 10_007_646n)).toBe(10_007_646n);
    expect(sharesText(DEON, 1_000_000_000n)).toBe("10,000.00 dEON");
    expect(cashText(DEON, 10_201_670n, 6)).toBe("1.020167 ctEUR");
    expect(cashText(DOVN, undefined)).toBe("–");
  });
});

describe("the address", () => {
  it("keeps the screen and the fund", () => {
    for (const fund of FUNDS) expect(parseHash(href("vault", fund.key))).toEqual({ route: "vault", fund: fund.key });
    expect(parseHash(href("home", "dovn"))).toEqual({ route: "home", fund: "dovn" });
  });
  it("pays from dEON whatever the link says: the other fund has no payment contract", () => {
    for (const hash of ["#/pay", "#/pay?fund=dovn"]) expect(parseHash(hash)).toEqual({ route: "pay", fund: "deon" });
  });
  it("accepts links without a fund, and unknown ones", () => {
    expect(parseHash("#/exit")).toEqual({ route: "exit", fund: undefined });
    expect(parseHash("")).toEqual({ route: "home", fund: undefined });
    expect(parseHash("#/nowhere?fund=other")).toEqual({ route: "home", fund: undefined });
  });
});
