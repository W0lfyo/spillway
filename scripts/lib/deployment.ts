/**
 * `deployments/testnet.json`: the long-lived deployment the web app and the
 * keeper use, written by `npm run deploy`.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { TESTNET_DEPLOYMENT } from "./artifacts.ts";
import type { ClassicWasmKey, DollarWasmKey, SpikoWasmKey } from "./artifacts.ts";
import type { ClassicStack } from "./classic.ts";
import type { FundIds, LiveIds, SpikoBytecodeKey, SpikoIds } from "./spiko-stack.ts";
import type { ContractIds, WasmHashes } from "./stack.ts";

/** Transactions sent by `npm run deploy`, oldest first. */
type DeploymentTransactions = { label: string; hash: string }[];

/** The classic-asset stack (`lib/classic.ts`), deployed next to the main one with the same admin and settings. */
export interface ClassicRecord extends ClassicStack {
  wasm: Record<ClassicWasmKey, string>;
  transactions: DeploymentTransactions;
}

/** The euro fund (`lib/spiko-stack.ts`): it runs Spiko's bytecode, a contract plays its operator, another one pays suppliers from the fund. */
export interface SpikoRecord {
  contracts: SpikoIds & LiveIds;
  wasm: Record<SpikoWasmKey | SpikoBytecodeKey | "operator" | "pay", string>;
  transactions: DeploymentTransactions;
}

/** The dollar fund (`lib/dollar-stack.ts`): the same with a proven NAV and nobody in charge. */
export interface DollarRecord {
  contracts: FundIds & LiveIds;
  wasm: Record<DollarWasmKey | SpikoBytecodeKey, string>;
  transactions: DeploymentTransactions;
}

/** The shape of `deployments/testnet.json`. */
export interface DeploymentRecord {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  updatedAt: string;
  /** Admin of every contract and simulated issuer. */
  admin: string;
  /** Account with the oracle's `publisher` role, used by `npm run keeper`. */
  keeper?: string;
  settings: {
    settlementDelaySeconds: number;
    gateBps: number;
    selfVerify: boolean;
    /** Yearly yield the keeper accrues into the simulated NAV, in basis points. */
    fundApyBps?: number;
    vaultParams: Record<string, string | number>;
  };
  wasm: WasmHashes;
  contracts: ContractIds;
  transactions: DeploymentTransactions;
  classic?: ClassicRecord;
  spiko?: SpikoRecord;
  dollar?: DollarRecord;
}

export function readDeployment(): DeploymentRecord | undefined {
  if (!existsSync(TESTNET_DEPLOYMENT)) return undefined;
  return JSON.parse(readFileSync(TESTNET_DEPLOYMENT, "utf8")) as DeploymentRecord;
}

/** Like `readDeployment`, but throws when there is no deployment yet. */
export function requireDeployment(): DeploymentRecord {
  const record = readDeployment();
  if (!record) throw new Error("No deployments/testnet.json: run `npm run deploy` first.");
  return record;
}

export function writeDeployment(record: DeploymentRecord): void {
  writeFileSync(TESTNET_DEPLOYMENT, `${JSON.stringify(record, null, 2)}\n`);
}
