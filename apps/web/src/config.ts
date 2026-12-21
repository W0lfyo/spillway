/**
 * Network settings and contract IDs of the long-lived testnet deployment,
 * read at build time from `deployments/testnet.json` (written by
 * `npm run deploy`).
 */
import deployment from "../../../deployments/testnet.json";

export type ContractKey = "kyc" | "compliance" | "fund" | "oracle" | "reference" | "usd" | "desk" | "vault";

export const NETWORK = {
  name: deployment.network,
  passphrase: deployment.networkPassphrase,
  rpcUrl: deployment.rpcUrl,
  friendbotUrl: "https://friendbot.stellar.org",
  explorerUrl: "https://stellar.expert/explorer/testnet",
} as const;

export const CONTRACTS: Record<ContractKey, string> = deployment.contracts;

/** The settlement delay of the simulated desk (T+1 is compressed on testnet). */
export const SETTLEMENT_DELAY_SECONDS = deployment.settings.settlementDelaySeconds;

/** Yearly yield of the simulated fund, accrued into its NAV by the keeper. */
export const FUND_APY_BPS = deployment.settings.fundApyBps;

export const REPO_URL = "https://github.com/W0lfyo/spillway";

/** Explorer links for transactions, contracts and accounts. */
export const explorer = {
  tx: (hash: string): string => `${NETWORK.explorerUrl}/tx/${hash}`,
  contract: (id: string): string => `${NETWORK.explorerUrl}/contract/${id}`,
  account: (address: string): string => `${NETWORK.explorerUrl}/account/${address}`,
};

/** Decimals of tUSD, dOVN and the NAV. */
export const TOKEN_DECIMALS = 7;
/** Decimals of the vault's spLP shares (token decimals plus the vault's offset of 3). */
export const SPLP_DECIMALS = 10;
