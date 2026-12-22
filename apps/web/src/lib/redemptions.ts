/** What anyone can do now for the vault's redemptions at the issuer. */
import type { OpenRedemption, VaultState } from "../stellar/reads.ts";

/**
 * Where an open redemption stands:
 * - `maturing`: the issuer's delay is running;
 * - `payable`: due, and the simulated issuer can burn the shares and pay (dEON);
 * - `waits-for-nav`: due, but the desk prices it at a NAV published after it (dOVN);
 * - `ready`: the vault can collect the money.
 */
export type RedemptionStatus = "maturing" | "payable" | "waits-for-nav" | "ready";

export function redemptionStatus(r: OpenRedemption, v: Pick<VaultState, "now" | "nav">): RedemptionStatus {
  if (r.paid === true) return "ready";
  if (r.readyAt === undefined || v.now < r.readyAt) return "maturing";
  if (r.paid === false) return "payable";
  if (r.requestedAt === undefined || v.nav === undefined || v.nav.timestamp <= r.requestedAt) return "waits-for-nav";
  return "ready";
}

/** The next call that moves the vault's redemptions forward, or why there is none now. */
export type NextCall =
  | { do: "submit" }
  | { do: "pay"; id: bigint }
  | { do: "settle"; id: bigint }
  /** Nothing to call before ledger time `until`. */
  | { do: "wait"; until: number }
  | { do: "nothing"; why: string };

type Redeeming = Pick<VaultState, "now" | "nav" | "openRedemptions" | "fundShares" | "gateRemaining" | "submitRefusal">;

/**
 * Money first (the oldest redemption the vault can collect, then the ones
 * the issuer can pay), then the shares not sent yet, then the wait.
 */
export function nextCall(v: Redeeming): NextCall {
  const [oldest] = v.openRedemptions;
  // A fund behind an adapter settles oldest first: its payments name no request.
  const ready = v.openRedemptions.find((r) => redemptionStatus(r, v) === "ready" && (r.paid === undefined || r === oldest));
  if (ready) return { do: "settle", id: ready.id };
  const payable = v.openRedemptions.find((r) => redemptionStatus(r, v) === "payable");
  if (payable) return { do: "pay", id: payable.id };

  const held = v.fundShares ?? 0n;
  if (held > 0n && v.submitRefusal === undefined && (v.gateRemaining ?? 0n) > 0n) return { do: "submit" };

  const due = v.openRedemptions.filter((r) => r.readyAt !== undefined && r.readyAt > v.now).map((r) => r.readyAt ?? 0);
  if (due.length > 0) return { do: "wait", until: Math.min(...due) };
  if (v.openRedemptions.length > 0) {
    return { do: "nothing", why: "The open requests are not payable yet: each needs its settlement delay and a NAV published after it." };
  }
  if (held > 0n && v.gateRemaining === 0n) {
    return {
      do: "nothing",
      why: "The issuer's daily redemption gate is used up. It reopens at 00:00 UTC, and the shares earn the fund's yield meanwhile.",
    };
  }
  if (held > 0n) return { do: "nothing", why: "The vault cannot send its shares right now." };
  return { do: "nothing", why: "Nothing to redeem: the vault holds only cash." };
}

/** How many transactions finish every redemption the app can finish by itself, without waiting for a NAV. */
export function callsLeft(v: Redeeming, issuerPays: boolean): number {
  const open = v.openRedemptions.reduce((sum, r) => {
    const status = redemptionStatus(r, v);
    if (status === "ready") return sum + 1;
    return sum + (issuerPays ? 2 : 0);
  }, 0);
  const canSend = (v.fundShares ?? 0n) > 0n && (v.gateRemaining ?? 0n) > 0n && (v.submitRefusal === undefined || issuerPays);
  return open + (canSend ? (issuerPays ? 3 : 1) : 0);
}
