/** Checks the exit form before anything is sent, so the visitor learns why a sale is not possible yet. */
import { cashText, type Fund, sharesText } from "../funds.ts";

export interface ExitRequest {
  shares?: bigint;
  /** Fund shares the account holds, undefined while loading. */
  balance?: bigint;
  /** Whether the fund's issuer approved the account, undefined while loading. */
  approved?: boolean;
  /** The quote's value at NAV, before the fee. */
  gross?: bigint;
  /** Largest exit the vault takes from this holder now, at NAV. */
  capacity?: bigint;
}

/** Why the vault would refuse this exit, or undefined when it can be sent (or is still being quoted). */
export function exitProblem(fund: Fund, { shares, balance, approved, gross, capacity }: ExitRequest): string | undefined {
  if (approved === false) return "The fund's issuer has not approved this account as a holder, so the vault cannot buy its shares.";
  if (shares === undefined || shares <= 0n) return undefined;
  if (balance !== undefined && shares > balance) return `You hold only ${sharesText(fund, balance)}.`;
  if (gross !== undefined && capacity !== undefined && gross > capacity) {
    return `Above what the vault can take from you right now (${cashText(fund, capacity)}: daily caps and free liquidity).`;
  }
  return undefined;
}

/** The lowest payout accepted for a quoted `payout`, `slippageBps` below it, rounded down. */
export function minimumPayout(payout: bigint, slippageBps: bigint): bigint {
  return (payout * (10_000n - slippageBps)) / 10_000n;
}
