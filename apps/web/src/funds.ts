/**
 * The two funds of the app. Each has its own Spillway vault, contracts and
 * symbols, read at build time from `deployments/testnet.json` (written by
 * `npm run deploy`). Everything the screens need to know about a fund is
 * here; the contract calls that differ are in `stellar/clients.ts`.
 */
import deployment from "../../../deployments/testnet.json";
import { formatAmount } from "./lib/format.ts";

/** A fund's name in the address (`?fund=deon`) and in this browser's memory. */
export type FundKey = "deon" | "dovn";

/** What a contract is: Spillway itself, another issuer's code run by our simulated fund, or a simulation of ours. */
export type ContractKind = "product" | "real-code" | "simulated";

export interface FundContract {
  name: string;
  id: string;
  kind: ContractKind;
}

/** The contracts every fund has. `cash` is the stablecoin, `desk` what the vault redeems through. */
interface CommonIds {
  vault: string;
  fund: string;
  cash: string;
  oracle: string;
  reference: string;
  desk: string;
}

interface FundBase {
  /** Symbol of the fund share. */
  share: string;
  shareDecimals: number;
  /** Symbol of the stablecoin the vault pays in. */
  cash: string;
  /** Title and text of the fund's button in the fund switch. */
  title: string;
  summary: string;
  /** Seconds between a redemption and its payment (T+1, compressed on testnet). */
  settlementDelay: number;
  /** Whether the vault leaves weekends out of the NAV's age (decision 0010; the dOVN vault runs an older build). */
  navAgeSkipsWeekends: boolean;
  /** Whether the fund's vault runs an earlier build of Spillway than the one in the repository. */
  olderBuild: boolean;
  /** For the list on the Vault page. */
  contracts: readonly FundContract[];
}

/** A fund on Spiko's bytecode: the vault redeems through our adapter, a contract plays the issuer's operator. */
export interface SpikoFund extends FundBase {
  key: "deon";
  kind: "spiko";
  ids: CommonIds & { operator: string; faucet: string; pay: string };
}

/** A fund on the SEP-57 token standard, with a KYC registry and a redemption desk. */
export interface Sep57Fund extends FundBase {
  key: "dovn";
  kind: "sep57";
  ids: CommonIds & { kyc: string };
  /** Yearly yield the keeper accrues into the simulated NAV, in basis points. */
  apyBps: number;
}

export type Fund = SpikoFund | Sep57Fund;

const { settlementDelaySeconds, fundApyBps } = deployment.settings;
const spiko = deployment.spiko.contracts;
const sep57 = deployment.contracts;

export const DEON: SpikoFund = {
  key: "deon",
  kind: "spiko",
  share: "dEON",
  shareDecimals: 5,
  cash: "ctEUR",
  title: "dEON, euro fund",
  summary: "Runs eurSAFO's contract code, at its official NAV",
  settlementDelay: settlementDelaySeconds,
  navAgeSkipsWeekends: true,
  olderBuild: false,
  ids: {
    vault: spiko.vault,
    fund: spiko.fund,
    cash: spiko.cash,
    oracle: spiko.oracle,
    reference: spiko.reference,
    desk: spiko.adapter,
    operator: spiko.operator,
    faucet: spiko.faucet,
    pay: spiko.pay,
  },
  contracts: [
    { name: "Spillway vault", id: spiko.vault, kind: "product" },
    { name: "Adapter between the vault and Spiko's contracts", id: spiko.adapter, kind: "product" },
    { name: "Pay from the fund: sells shares and pays a supplier", id: spiko.pay, kind: "product" },
    { name: "Fund share token (dEON), eurSAFO's bytecode", id: spiko.fund, kind: "real-code" },
    { name: "Redemption contract, Spiko's bytecode", id: spiko.redemption, kind: "real-code" },
    { name: "Permission manager, Spiko's bytecode", id: spiko.roles, kind: "real-code" },
    { name: "Issuer: approves holders, burns and pays redemptions", id: spiko.operator, kind: "simulated" },
    { name: "NAV feed, copied from Spiko's on Arbitrum One", id: spiko.oracle, kind: "simulated" },
    { name: "Second NAV feed, copied from Chainlink's on Ethereum", id: spiko.reference, kind: "simulated" },
    { name: "ctEUR stablecoin", id: spiko.cash, kind: "simulated" },
  ],
};

export const DOVN: Sep57Fund = {
  key: "dovn",
  kind: "sep57",
  share: "dOVN",
  shareDecimals: 7,
  cash: "tUSD",
  title: "dOVN, dollar fund",
  summary: "Standard SEP-57 fund token, simulated NAV",
  settlementDelay: settlementDelaySeconds,
  navAgeSkipsWeekends: false,
  olderBuild: true,
  apyBps: fundApyBps,
  ids: {
    vault: sep57.vault,
    fund: sep57.fund,
    cash: sep57.usd,
    oracle: sep57.oracle,
    reference: sep57.reference,
    desk: sep57.desk,
    kyc: sep57.kyc,
  },
  contracts: [
    { name: "Spillway vault", id: sep57.vault, kind: "product" },
    { name: "Fund share token (dOVN)", id: sep57.fund, kind: "simulated" },
    { name: "KYC registry", id: sep57.kyc, kind: "simulated" },
    { name: "Compliance", id: sep57.compliance, kind: "simulated" },
    { name: "NAV oracle (the fund's own feed)", id: sep57.oracle, kind: "simulated" },
    { name: "Second NAV feed (reference)", id: sep57.reference, kind: "simulated" },
    { name: "Redemption desk", id: sep57.desk, kind: "simulated" },
    { name: "tUSD stablecoin", id: sep57.usd, kind: "simulated" },
  ],
};

/** In the order of the fund switch; the first one is the default. */
export const FUNDS: readonly Fund[] = [DEON, DOVN];

export const fundByKey = (key: string | null | undefined): Fund | undefined => FUNDS.find((fund) => fund.key === key);

/** An amount of fund shares with its symbol, for example `"1,000.00 dEON"`. */
export function sharesText(fund: Fund, value: bigint | undefined, maxFraction = 2): string {
  return value === undefined ? "–" : `${formatAmount(value, fund.shareDecimals, maxFraction)} ${fund.share}`;
}

/** An amount of stablecoin with its symbol, for example `"998.00 ctEUR"`. */
export function cashText(fund: Fund, value: bigint | undefined, maxFraction = 2): string {
  return value === undefined ? "–" : `${formatAmount(value, undefined, maxFraction)} ${fund.cash}`;
}

/** The value of `shares` at `price`, in stablecoin units: the NAV and the stablecoin have the same decimals. */
export function valueAtNav(fund: Fund, shares: bigint, price: bigint): bigint {
  return (shares * price) / 10n ** BigInt(fund.shareDecimals);
}
