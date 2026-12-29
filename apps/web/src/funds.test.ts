import { describe, expect, it } from "vitest";
import { cashText, DEON, DOVN, DSOFR, FUNDS, sharesText, valueAtNav } from "./funds.ts";
import { href, parseHash } from "./state/route.ts";

describe("funds", () => {
  it("shows the fund with a proven price first", () => {
    expect(FUNDS[0]).toBe(DSOFR);
    expect(FUNDS.map((fund) => fund.kind === "spiko" && fund.nav)).toEqual(["proven", "copied", false]);
  });
  it("gives every fund contracts of its own, but for the two contracts Spiko's funds share", () => {
    const ids = FUNDS.flatMap((fund) => fund.contracts.map(({ id }) => id));
    const shared = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    const names = shared.map((id) => DSOFR.contracts.find((contract) => contract.id === id)?.name);
    expect(names.sort()).toEqual(["Permission manager, Spiko's bytecode", "Redemption contract, Spiko's bytecode"]);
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
  it("pays from a fund that has a payment contract, whatever the link says", () => {
    for (const fund of ["dsofr", "deon"] as const) expect(parseHash(href("pay", fund))).toEqual({ route: "pay", fund });
    expect(parseHash("#/pay?fund=dovn")).toEqual({ route: "pay", fund: "dsofr" });
  });
  it("opens the attacks on the fund with a proven price only", () => {
    for (const hash of ["#/cheat?fund=dsofr", "#/cheat?fund=deon", "#/cheat?fund=dovn"]) {
      expect(parseHash(hash)).toEqual({ route: "cheat", fund: "dsofr" });
    }
  });
  it("accepts links without a fund, and unknown ones", () => {
    expect(parseHash("#/exit")).toEqual({ route: "exit", fund: undefined });
    expect(parseHash("")).toEqual({ route: "home", fund: undefined });
    expect(parseHash("#/nowhere?fund=other")).toEqual({ route: "home", fund: undefined });
  });
});
