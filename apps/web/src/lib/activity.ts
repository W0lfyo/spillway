/** Plain-language lines for the vault's contract events, for the activity table. */
import type { spillwayVault } from "@spillway/contracts";
import { formatAmount } from "./format.ts";

export interface ActivityLine {
  /** What happened, for example "Instant exit". */
  label: string;
  /** The account that acted, when the event names one. */
  account?: string;
  /** Who acted when the event names no account: the admin, the guardian, or a keeper (anyone). */
  role?: "admin" | "guardian" | "keeper";
  /** Amounts, for example "3,000.00 dOVN → 2,995.99 tUSD". */
  detail: string;
}

const tusd = (value?: bigint): string => (value === undefined ? "–" : `${formatAmount(value)} tUSD`);
const dovn = (value?: bigint): string => (value === undefined ? "–" : `${formatAmount(value)} dOVN`);

/**
 * The activity line of a vault event, or undefined for events the table
 * does not show (token transfers and approvals, role changes).
 */
export function describeEvent(event: spillwayVault.ContractEvent): ActivityLine | undefined {
  switch (event.name) {
    case "Deposit":
      return { label: "LP deposit", account: event.data.receiver, detail: tusd(event.data.assets) };
    case "Withdraw":
      return { label: "LP withdrawal", account: event.data.owner, detail: tusd(event.data.assets) };
    case "WithdrawRequested":
      return { label: `LP withdrawal queued (#${event.data.id})`, account: event.data.owner, detail: tusd(event.data.assets) };
    case "WithdrawClaimed":
      return { label: `Queued withdrawal paid (#${event.data.id})`, account: event.data.receiver, detail: tusd(event.data.assets) };
    case "InstantExit": {
      const subAccount = event.data.muxed_id;
      return {
        label: subAccount === undefined || subAccount === null ? "Instant exit" : `Instant exit for sub-account ${subAccount.toString()}`,
        account: event.data.holder,
        detail: `${dovn(event.data.shares)} → ${tusd(event.data.payout)} (fee ${tusd(event.data.fee)})`,
      };
    }
    case "RedemptionSubmitted":
      return { label: `Sent to the issuer's desk (#${event.data.id})`, role: "keeper", detail: dovn(event.data.shares) };
    case "RedemptionSettled":
      return {
        label: `Redemption settled (#${event.data.id})`,
        role: "keeper",
        detail: `${dovn(event.data.shares)} → ${tusd(event.data.payout)}`,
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
