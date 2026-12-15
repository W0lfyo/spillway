/**
 * Deploys the long-lived Spillway stack on testnet (the one the web app
 * uses) and records it in `deployments/testnet.json`.
 *
 * Idempotent: Wasm already on the network is not uploaded again, a contract
 * with the same Wasm and constructor arguments is reused, and wiring steps
 * already done are skipped. Re-running it after a code change deploys only
 * what changed (and what depends on it).
 *
 * The deployer becomes the admin of every contract and plays the simulated
 * fund issuer (NAV publisher, tUSD minter). Its secret is read from
 * `SPILLWAY_DEPLOYER_SECRET`, or from the Stellar CLI identity named by
 * `SPILLWAY_DEPLOYER` (default `spillway-deployer`). It is never printed.
 *
 * Usage: npm run deploy
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { type Actor, actorFromKeypair, friendbot } from "./lib/accounts.ts";
import { CONTRACTS, type ContractKey, TESTNET_DEPLOYMENT } from "./lib/artifacts.ts";
import { heading } from "./lib/format.ts";
import { explorer, NETWORK, server } from "./lib/network.ts";
import { type ContractIds, DEFAULT_GATE_BPS, DEFAULT_VAULT_PARAMS, deployStack, ensureWasm, type StackConfig, type WasmHashes } from "./lib/stack.ts";
import { Journal } from "./lib/tx.ts";

/** Settings of the long-lived deployment. */
const CONFIG: StackConfig = {
  // Testnet compresses T+1 to one minute so a redemption can be followed live.
  settlementDelay: 60n,
  gateBps: DEFAULT_GATE_BPS,
  vaultParams: DEFAULT_VAULT_PARAMS,
  // Web app visitors onboard themselves on the simulated KYC allowlist.
  selfVerify: true,
};

/** The shape of `deployments/testnet.json`. */
export interface DeploymentRecord {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  updatedAt: string;
  /** Admin of every contract and simulated issuer. */
  admin: string;
  settings: {
    settlementDelaySeconds: number;
    gateBps: number;
    selfVerify: boolean;
    vaultParams: Record<string, string | number>;
  };
  wasm: WasmHashes;
  contracts: ContractIds;
  /** Transactions sent by `npm run deploy`, oldest first. */
  transactions: { label: string; hash: string }[];
}

function deployerSecret(): string {
  const fromEnv = process.env.SPILLWAY_DEPLOYER_SECRET;
  if (fromEnv) return fromEnv;
  const identity = process.env.SPILLWAY_DEPLOYER ?? "spillway-deployer";
  try {
    return execFileSync("stellar", ["keys", "secret", identity], { encoding: "utf8" }).trim();
  } catch {
    throw new Error(
      `No deployer key. Set SPILLWAY_DEPLOYER_SECRET in .env, or create the Stellar CLI identity ` +
        `"${identity}" (stellar keys generate ${identity} --network testnet --fund).`,
    );
  }
}

function readRecord(): DeploymentRecord | undefined {
  if (!existsSync(TESTNET_DEPLOYMENT)) return undefined;
  return JSON.parse(readFileSync(TESTNET_DEPLOYMENT, "utf8")) as DeploymentRecord;
}

async function main(): Promise<void> {
  const deployer: Actor = actorFromKeypair("deployer", Keypair.fromSecret(deployerSecret()));
  const journal = new Journal();
  console.log(heading("Spillway: long-lived testnet deployment"));
  console.log(`  deployer (admin, simulated issuer): ${deployer.address}`);
  await server.getAccount(deployer.address).catch(() => friendbot(deployer.address));

  console.log(heading("Wasm"));
  const wasm = await ensureWasm(journal, deployer);

  console.log(heading("Contracts and wiring"));
  const contracts = await deployStack(journal, deployer, wasm, CONFIG);

  const previous = readRecord();
  const record: DeploymentRecord = {
    network: NETWORK.name,
    networkPassphrase: NETWORK.passphrase,
    rpcUrl: NETWORK.rpcUrl,
    updatedAt: new Date().toISOString(),
    admin: deployer.address,
    settings: {
      settlementDelaySeconds: Number(CONFIG.settlementDelay),
      gateBps: CONFIG.gateBps,
      selfVerify: CONFIG.selfVerify,
      vaultParams: Object.fromEntries(
        Object.entries(CONFIG.vaultParams).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v]),
      ),
    },
    wasm,
    contracts,
    transactions: [
      ...(previous?.admin === deployer.address ? previous.transactions : []),
      ...journal.records.map(({ label, hash }) => ({ label, hash })),
    ],
  };
  const unchanged =
    journal.records.length === 0 && previous !== undefined && JSON.stringify(previous.contracts) === JSON.stringify(contracts);
  if (unchanged) {
    console.log("\nNothing to do: testnet already matches deployments/testnet.json.");
  } else {
    writeFileSync(TESTNET_DEPLOYMENT, `${JSON.stringify(record, null, 2)}\n`);
    console.log("\nWrote deployments/testnet.json");
  }

  console.log(heading("Contracts"));
  for (const artifact of CONTRACTS) {
    const key: ContractKey = artifact.key;
    const tag = artifact.simulated ? " (simulated)" : "";
    console.log(`  ${artifact.crate.padEnd(16)} ${explorer.contract(contracts[key])}${tag}`);
  }
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
