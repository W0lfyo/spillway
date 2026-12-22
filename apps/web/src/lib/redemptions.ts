/** What anyone can do now for the vault's redemptions at the issuer's desk. */
import type { VaultState } from "../stellar/reads.ts";

export type RedemptionStatus = "ready" | "maturing" | "waits-for-nav";

type Redemption = VaultState["openRedemptions"][number];

/** Where a redemption stands: the desk pays it once mature and priced by a NAV published after it. */
export function redemptionStatus(r: Redemption, v: Pick<VaultState, "now" | "nav">): RedemptionStatus {
  if (r.readyAt === undefined || v.now < r.readyAt) return "maturing";
  if (r.requestedAt === undefined || v.nav === undefined || v.nav.timestamp <= r.requestedAt) return "waits-for-nav";
  return "ready";
}

export interface KeeperCalls {
  /** Redemptions the desk can pay now. */
  settle: Redemption[];
  /** Whether the vault can send fund shares to the desk now. */
  submit: boolean;
  /** Why there is nothing to do, when there is nothing to do. */
  idle?: string;
}

/** The keeper calls the vault accepts now, or the reason there are none. */
export function keeperCalls(v: Pick<VaultState, "now" | "nav" | "openRedemptions" | "fundShares" | "gateRemaining">): KeeperCalls {
  const settle = v.openRedemptions.filter((r) => redemptionStatus(r, v) === "ready");
  const held = v.fundShares ?? 0n;
  const submit = held > 0n && (v.gateRemaining ?? 0n) > 0n;
  if (settle.length > 0 || submit) return { settle, submit };
  if (held > 0n && v.gateRemaining === 0n) {
    return { settle, submit, idle: "The issuer's daily redemption gate is used up. It reopens at 00:00 UTC, and the shares earn the fund's yield meanwhile." };
  }
  if (v.openRedemptions.length > 0) {
    return { settle, submit, idle: "The open requests are not payable yet: each needs its settlement delay and a NAV published after it." };
  }
  return { settle, submit, idle: "Nothing to redeem: the vault holds only cash." };
}
