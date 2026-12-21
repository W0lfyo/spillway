import { MuxedAccount } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { canMux, muxedAddress, parseSubAccount } from "./muxed.ts";

const ACCOUNT = "GASCIPQMDLKQG33LNC5V476NLENS3NBSPCXCM5CWYT2VN4UYGWUUALR5";

describe("parseSubAccount", () => {
  it("reads an empty field as no sub-account", () => {
    expect(parseSubAccount("  ")).toBeNull();
  });
  it("accepts whole numbers up to 2^64 - 1", () => {
    expect(parseSubAccount("1042")).toBe(1042n);
    expect(parseSubAccount(" 0 ")).toBe(0n);
    expect(parseSubAccount("18446744073709551615")).toBe(2n ** 64n - 1n);
  });
  it("rejects anything else", () => {
    expect(parseSubAccount("18446744073709551616")).toBeUndefined();
    expect(parseSubAccount("-1")).toBeUndefined();
    expect(parseSubAccount("12.5")).toBeUndefined();
    expect(parseSubAccount("abc")).toBeUndefined();
  });
});

describe("muxedAddress", () => {
  it("encodes the account and the ID in an M address", () => {
    const address = muxedAddress(ACCOUNT, 1042n);
    expect(address.startsWith("M")).toBe(true);
    const decoded = MuxedAccount.fromAddress(address, "0");
    expect(decoded.baseAccount().accountId()).toBe(ACCOUNT);
    expect(decoded.id()).toBe("1042");
  });
  it("only muxes Stellar accounts", () => {
    expect(canMux(ACCOUNT)).toBe(true);
    expect(canMux("CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC")).toBe(false);
  });
});
