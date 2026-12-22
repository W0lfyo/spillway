/** Plain-language lines for the vault's and the simulated issuer's events, for the activity table. */
import type { mockOperator, spillwayVault } from "@spillway/contracts";
import { cashText, type Fund, sharesText } from "../funds.ts";

export interface ActivityLine {
  /** What happened, for example "Instant exit". */
  label: string;
  /** The account that acted, when the event names one. */
  account?: string;
  /** Who acted when the event names no account: the admin, the guardian, the simulated issuer, or a keeper (anyone). */
  role?: "admin" | "guardian" | "issuer" | "keeper";
  /** Amounts, for example "3,000.00 dOVN → 2,995.99 tUSD". */
  detail: string;
}

/**
 * The activity line of an event of `fund`'s vault or simulated issuer, or
 * undefined for events the table does not show (token transfers and
 * approvals, role changes, new holders).
 */
export function describeEvent(fund: Fund, event: spillwayVault.ContractEvent | mockOperator.ContractEvent): ActivityLine | undefined {
  const cash = (value?: bigint): string => cashText(fund, value);
  const shares = (value?: bigint): string => sharesText(fund, value);
  switch (event.name) {
    case "Deposit":
      return { label: "LP deposit", account: event.data.receiver, detail: cash(event.data.assets) };
    case "Withdraw":
      return { label: "LP withdrawal", account: event.data.owner, detail: cash(event.data.assets) };
    case "WithdrawRequested":
      return { label: `LP withdrawal queued (#${event.data.id})`, account: event.data.owner, detail: cash(event.data.assets) };
    case "WithdrawClaimed":
      return { label: `Queued withdrawal paid (#${event.data.id})`, account: event.data.receiver, detail: cash(event.data.assets) };
    case "InstantExit": {
      const subAccount = event.data.muxed_id;
      return {
        label: subAccount === undefined || subAccount === null ? "Instant exit" : `Instant exit for sub-account ${subAccount.toString()}`,
        account: event.data.holder,
        detail: `${shares(event.data.shares)} → ${cash(event.data.payout)} (fee ${cash(event.data.fee)})`,
      };
    }
    case "RedemptionSubmitted":
      return { label: `Sent to the issuer (#${event.data.id})`, role: "keeper", detail: shares(event.data.shares) };
    case "RedemptionPaid":
      return {
        label: `Burned and paid by the simulated issuer (#${event.data.id})`,
        role: "issuer",
        detail: `${shares(event.data.shares)} → ${cash(event.data.amount)}`,
      };
    case "RedemptionSettled":
      return {
        label: `Redemption collected (#${event.data.id})`,
        role: "keeper",
        detail: `${shares(event.data.shares)} → ${cash(event.data.payout)}`,
      };
    case "ParamsUpdated":
      return { label: "Risk parameters changed", role: "admin", detail: "–" };
    case "ReferenceFeedUpdated":
      return { label: event.data.feed ? "Second NAV source set" : "Second NAV source removed", role: "admin", detail: "–" };
    case "Paused":
      return { label: "Exits paused", role: "guardian", detail: "–" };
    case "Unpaused":
      return { label: "Exits resumed", role: "guardian", detail: "–" };
    default:
      return undefined;
  }
}
