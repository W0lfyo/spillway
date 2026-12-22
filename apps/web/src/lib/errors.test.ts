import { fundPay, mockOperator, spillwayVault } from "@spillway/contracts";
import { describe, expect, it } from "vitest";
import { ContractError, explainError } from "./errors.ts";

describe("explainError", () => {
  it("explains named contract errors", () => {
    expect(explainError(new ContractError("NotEligible"))).toMatch(/not approved this account/);
    expect(explainError(new ContractError("SomethingNew"))).toBe("The contract refused the call (SomethingNew).");
  });
  it("has a sentence for every error of the vault", () => {
    const names = Object.values(spillwayVault.VaultError).map(({ message }) => message);
    expect(names.length).toBeGreaterThan(20);
    for (const name of names) expect(explainError(new ContractError(name)), name).not.toContain("refused the call");
  });
  it("has a sentence for every error of the payment contract", () => {
    for (const { message } of Object.values(fundPay.PayError)) {
      if (message !== "InvalidConfig") expect(explainError(new ContractError(message)), message).not.toContain("refused the call");
    }
  });
  it("has a sentence for every error a visitor can get from the simulated issuer", () => {
    for (const { message } of Object.values(mockOperator.OperatorError)) {
      if (message !== "NotConfigured") expect(explainError(new ContractError(message)), message).not.toContain("refused the call");
    }
  });
  it("recognises raw contract error codes", () => {
    expect(explainError(new Error("HostError: Error(Contract, #304)\nmore"))).toBe("The contract refused the call (error #304).");
  });
  it("recognises wallet rejections, including non-Error objects", () => {
    expect(explainError({ code: -4, message: "The user rejected this request." })).toBe("You rejected the request in your wallet.");
  });
  it("explains network failures and falls back to the first line", () => {
    expect(explainError(new TypeError("Failed to fetch"))).toMatch(/Cannot reach Stellar testnet/);
    expect(explainError(new Error("first line\nsecond"))).toBe("first line");
  });
});
