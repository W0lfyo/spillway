import { describe, expect, it } from "vitest";
import { dayInWords, issuerPaysOn } from "./calendar.ts";

const paidOn = (now: string): string => dayInWords(issuerPaysOn(new Date(now)));

describe("when the issuer would pay", () => {
  it("is the next business day for an order before 3 pm in Paris", () => {
    expect(paidOn("2026-12-29T13:59:00Z")).toBe("Wednesday 30 December");
  });
  it("is one day later after the cut-off", () => {
    expect(paidOn("2026-12-29T14:00:00Z")).toBe("Thursday 31 December");
  });
  it("skips the weekend, and New Year's Day", () => {
    expect(paidOn("2026-12-31T10:00:00Z")).toBe("Monday 4 January");
    expect(paidOn("2026-12-31T14:30:00Z")).toBe("Tuesday 5 January");
    for (const day of ["2027-01-01", "2027-01-02", "2027-01-03"]) expect(paidOn(`${day}T09:00:00Z`)).toBe("Tuesday 5 January");
  });
  it("follows the clock of Paris, in summer too", () => {
    expect(paidOn("2027-07-06T12:59:00Z")).toBe("Wednesday 7 July");
    expect(paidOn("2027-07-06T13:00:00Z")).toBe("Thursday 8 July");
    // Already Saturday in Paris.
    expect(paidOn("2027-07-09T22:30:00Z")).toBe("Tuesday 13 July");
  });
});
