/**
 * Testnet connection settings and explorer links. Every value can be
 * overridden with an environment variable (see `.env.example`).
 */
import "./env.ts";
import { PricedServer } from "@spillway/contracts/fees";
import { Networks } from "@stellar/stellar-sdk";
import { PATIENCE, withPatience } from "@spillway/contracts/patience";

export const NETWORK = {
  name: "testnet",
  rpcUrl: process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org",
  passphrase: process.env.STELLAR_NETWORK_PASSPHRASE ?? Networks.TESTNET,
  friendbotUrl: process.env.STELLAR_FRIENDBOT_URL ?? "https://friendbot.stellar.org",
  explorerUrl: process.env.STELLAR_EXPLORER_URL ?? "https://stellar.expert/explorer/testnet",
} as const;

export const server = withPatience(
  new PricedServer(NETWORK.rpcUrl, {
    ...PATIENCE,
    networkPassphrase: NETWORK.passphrase,
    fund: friendbot,
    onPaid: (xlm) => console.log(`    ! storage on testnet is expensive now: ${xlm} XLM, paid by a throwaway account`),
  }),
);

/**
 * Funds `address` with testnet XLM from Friendbot, retrying on errors. An
 * account that exists gets 10,000 XLM more when it holds less than that.
 */
export async function friendbot(address: string, attempts = 4): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${NETWORK.friendbotUrl}?addr=${encodeURIComponent(address)}`);
      if (response.ok) return;
      const body = await response.text();
      if (body.includes("createAccountAlreadyExist") || body.includes("already funded")) return;
      throw new Error(`Friendbot answered ${response.status}: ${body.slice(0, 200)}`);
    } catch (error) {
      if (attempt >= attempts) throw error;
      await sleep(1_500 * attempt);
    }
  }
}

/** Creates or refills the long-lived account `address` when it holds less than 2,000 XLM. */
export async function keepFunded(address: string): Promise<void> {
  const balance = await server.getAccountEntry(address).then((account) => account.balance, () => 0n);
  if (balance < 20_000_000_000n) await friendbot(address);
}

/** Explorer links for transactions, contracts and accounts. */
export const explorer = {
  tx: (hash: string): string => `${NETWORK.explorerUrl}/tx/${hash}`,
  contract: (id: string): string => `${NETWORK.explorerUrl}/contract/${id}`,
  account: (address: string): string => `${NETWORK.explorerUrl}/account/${address}`,
};

/** The close time of the latest ledger, in Unix seconds. */
export async function ledgerTime(): Promise<number> {
  const latest = await server.getLatestLedger();
  return Number(latest.closeTime);
}

/** `promise`, or an error when it takes longer than `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  const late = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`no answer after ${ms / 1_000} s`)), ms).unref();
  });
  return Promise.race([promise, late]);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
