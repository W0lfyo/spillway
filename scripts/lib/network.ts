/**
 * Testnet connection settings and explorer links. Every value can be
 * overridden with an environment variable (see `.env.example`).
 */
import "./env.ts";
import { Networks } from "@stellar/stellar-sdk";
import { patientServer } from "./rpc.ts";

export const NETWORK = {
  name: "testnet",
  rpcUrl: process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org",
  passphrase: process.env.STELLAR_NETWORK_PASSPHRASE ?? Networks.TESTNET,
  friendbotUrl: process.env.STELLAR_FRIENDBOT_URL ?? "https://friendbot.stellar.org",
  explorerUrl: process.env.STELLAR_EXPLORER_URL ?? "https://stellar.expert/explorer/testnet",
} as const;

export const server = patientServer(NETWORK.rpcUrl);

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
