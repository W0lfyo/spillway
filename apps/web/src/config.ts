/** Network settings of the long-lived testnet deployment (`deployments/testnet.json`). The funds are in `funds.ts`. */
import deployment from "../../../deployments/testnet.json";

export const NETWORK = {
  name: deployment.network,
  passphrase: deployment.networkPassphrase,
  rpcUrl: deployment.rpcUrl,
  friendbotUrl: "https://friendbot.stellar.org",
  explorerUrl: "https://stellar.expert/explorer/testnet",
} as const;

export const REPO_URL = "https://github.com/W0lfyo/spillway";

/** Explorer links for transactions, contracts and accounts. */
export const explorer = {
  tx: (hash: string): string => `${NETWORK.explorerUrl}/tx/${hash}`,
  contract: (id: string): string => `${NETWORK.explorerUrl}/contract/${id}`,
  account: (address: string): string => `${NETWORK.explorerUrl}/account/${address}`,
};

/** Decimals of the stablecoins and of the NAV. Fund shares have their own (`Fund.shareDecimals`). */
export const TOKEN_DECIMALS = 7;
/** Decimals of the vaults' spLP shares (stablecoin decimals plus the vault's offset of 3). */
export const SPLP_DECIMALS = 10;
