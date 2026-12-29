import { fundPay, mockOperator, spillwayVault } from "@spillway/contracts";
import { type AssembledTransaction, Err } from "@stellar/stellar-sdk/contract";
import { describe, expect, it } from "vitest";
import { NETWORK } from "../config.ts";
import { DEON } from "../funds.ts";
import { ContractError, explainError } from "../lib/errors.ts";
import { againIfFailed, FailedOnChain, valueOf } from "./tx.ts";

/** What the SDK gives for a simulation refused by a contract. */
const refused = (message: string) => ({ result: new Err({ message }) }) as unknown as AssembledTransaction<bigint>;

function errorOf(tx: AssembledTransaction<bigint>): unknown {
  try {
    return valueOf(tx);
  } catch (error) {
    return error;
  }
}

describe("valueOf", () => {
  it("returns the simulated result", () => {
    expect(valueOf({ result: 7n } as unknown as AssembledTransaction<bigint>)).toBe(7n);
  });
  it("names the errors that the SDK reports by their documentation", () => {
    const options = { contractId: DEON.ids.vault, rpcUrl: NETWORK.rpcUrl, networkPassphrase: NETWORK.passphrase };
    for (const [client, errors] of [
      [new spillwayVault.Client(options), spillwayVault.VaultError],
      [new fundPay.Client(options), fundPay.PayError],
      [new mockOperator.Client(options), mockOperator.OperatorError],
    ] as const) {
      const names: Record<number, { message: string } | undefined> = errors;
      const known = client.spec.errorCases().filter(({ value }) => names[value]);
      expect(known.length).toBe(Object.keys(errors).length);
      for (const { doc, value } of known) expect(errorOf(refused(doc.toString()))).toEqual(new ContractError(names[value]?.message ?? ""));
    }
  });
  it("gives the visitor the app's sentence, not the contract's", () => {
    const error = errorOf(refused("The payer has already paid an invoice with this reference."));
    expect(explainError(error)).toMatch(/This invoice is already paid, so the contract refused\. Nothing was sold/);
  });
  it("still says that a contract refused when the error has no documentation", () => {
    expect(explainError(errorOf(refused("")))).toBe("The contract refused the call (not allowed).");
  });
});

describe("againIfFailed", () => {
  /** A send that ends with each of `outcomes` in turn, and counts its runs. */
  function sending(...outcomes: (string | Error)[]) {
    const runs = { count: 0 };
    const send = (): Promise<string> => {
      const outcome = outcomes[runs.count++] ?? new Error("too many runs");
      return typeof outcome === "string" ? Promise.resolve(outcome) : Promise.reject(outcome);
    };
    return { runs, send };
  }

  it("sends once when it works", async () => {
    const { runs, send } = sending("first");
    await expect(againIfFailed(send)).resolves.toBe("first");
    expect(runs.count).toBe(1);
  });
  it("simulates and sends again after a failure on chain, once", async () => {
    const twice = sending(new FailedOnChain(), "second");
    await expect(againIfFailed(twice.send)).resolves.toBe("second");
    const failing = sending(new FailedOnChain(), new FailedOnChain());
    await expect(againIfFailed(failing.send)).rejects.toBeInstanceOf(FailedOnChain);
    expect(failing.runs.count).toBe(2);
  });
  it("never sends again what may still land, or what a contract refused", async () => {
    for (const error of [new Error("timeout"), new ContractError("InvoiceAlreadyPaid")]) {
      const { runs, send } = sending(error);
      await expect(againIfFailed(send)).rejects.toBe(error);
      expect(runs.count).toBe(1);
    }
  });
});
