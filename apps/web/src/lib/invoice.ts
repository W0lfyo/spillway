/** Checks the payment form before anything is sent. */
import { StrKey } from "@stellar/stellar-sdk";
import type { Fund } from "../funds.ts";
import { exitProblem } from "./exit.ts";

export interface PaymentRequest {
  /** The live quote: shares to sell, exact amount, vault fee and change. */
  quote?: { shares: bigint; amount: bigint; fee: bigint; change: bigint };
  /** Fund shares the company holds, undefined while loading. */
  balance?: bigint;
  /** Largest sale the vault accepts from the company now, at NAV. */
  capacity?: bigint;
}

/** Why the vault would refuse the sale behind this payment, or undefined when it can be sent (or is still being quoted). */
export function paymentProblem(fund: Fund, { quote, balance, capacity }: PaymentRequest): string | undefined {
  if (!quote) return undefined;
  const gross = quote.amount + quote.fee + quote.change;
  return exitProblem(fund, { shares: quote.shares, balance, gross, capacity });
}

/** Whether a payment can go to `address`: an account (`G…`), a contract (`C…`) or a sub-account (`M…`). */
export function isPayable(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address) || StrKey.isValidMed25519PublicKey(address);
}

/** An invoice number for the demo, for example `INV-20261222-143105`: a new one every second, because each is paid once. */
export function demoInvoiceNumber(now: Date): string {
  const digits = now.toISOString().replace(/\D/g, "");
  return `INV-${digits.slice(0, 8)}-${digits.slice(8, 14)}`;
}
