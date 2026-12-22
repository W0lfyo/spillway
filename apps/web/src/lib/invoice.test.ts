import { describe, expect, it } from "vitest";
import { DEON } from "../funds.ts";
import { demoInvoiceNumber, isPayable, paymentProblem } from "./invoice.ts";
import { muxedAddress } from "./muxed.ts";

const ONE = 10_000_000n;
/** 500 ctEUR at NAV 1.020167: 491.09804 dEON, worth 501.0020141 before the fee. */
const quote = { shares: 49_109_804n, amount: 500n * ONE, fee: 10_020_041n, change: 100n };
const ready = { quote, balance: 10_000n * 100_000n, capacity: 50_000n * ONE };

describe("paymentProblem", () => {
  it("accepts a payment the company and the vault can cover, and one still being quoted", () => {
    expect(paymentProblem(DEON, ready)).toBeUndefined();
    expect(paymentProblem(DEON, { ...ready, quote: undefined })).toBeUndefined();
  });
  it("explains when the company holds too few shares", () => {
    expect(paymentProblem(DEON, { ...ready, balance: quote.shares - 1n })).toBe("You hold only 491.09 dEON.");
    expect(paymentProblem(DEON, { ...ready, balance: quote.shares })).toBeUndefined();
  });
  it("compares the vault's capacity with the sale before the fee, not with the invoice", () => {
    const gross = quote.amount + quote.fee + quote.change;
    expect(paymentProblem(DEON, { ...ready, capacity: gross })).toBeUndefined();
    expect(paymentProblem(DEON, { ...ready, capacity: gross - 1n })).toMatch(/Above what the vault can take/);
    expect(paymentProblem(DEON, { ...ready, capacity: 0n })).toMatch(/cannot buy more from you right now/);
  });
});

describe("isPayable", () => {
  const account = "GASCIPQMDLKQG33LNC5V476NLENS3NBSPCXCM5CWYT2VN4UYGWUUALR5";
  it("accepts accounts, sub-accounts and contracts", () => {
    for (const address of [account, muxedAddress(account, 7n), DEON.ids.vault]) expect(isPayable(address)).toBe(true);
  });
  it("refuses anything else, a secret key and a typo included", () => {
    for (const address of ["", "supplier", account.slice(0, -1), account.replace("GASC", "GASD"), `S${account.slice(1)}`]) {
      expect(isPayable(address)).toBe(false);
    }
  });
});

describe("demoInvoiceNumber", () => {
  it("is dated, to the second", () => {
    expect(demoInvoiceNumber(new Date("2026-12-22T14:31:05Z"))).toBe("INV-20261222-143105");
  });
});
