/** `fund-pay`: pays a supplier an exact amount out of fund shares, through one vault. */
import { createHash } from "node:crypto";
import type { Actor } from "./accounts.ts";
import { PAY_CONTRACT } from "./artifacts.ts";
import { deployContract } from "./stack.ts";
import type { Journal } from "./tx.ts";

/** Deploys `fund-pay` for `vault`, unless it is already there. It has no admin and nothing to wire. */
export const deployPay = (
  journal: Journal,
  deployer: Actor,
  vault: string,
  wasmHash: string,
  log = console.log,
): Promise<string> => deployContract(journal, deployer, PAY_CONTRACT, wasmHash, { vault }, log);

/** The reference of an invoice: the SHA-256 of its number. A short number can be guessed from it. */
export const invoiceReference = (number: string): Buffer => createHash("sha256").update(number).digest();
