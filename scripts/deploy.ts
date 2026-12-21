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
 * fund issuer (tUSD minter, first NAV). Its secret is read from
 * `SPILLWAY_DEPLOYER_SECRET`, or from the Stellar CLI identity named by
 * `SPILLWAY_DEPLOYER` (default `spillway-deployer`). It is never printed.
 *
 * When a keeper key is available (`SPILLWAY_KEEPER_SECRET`, or the CLI
 * identity named by `SPILLWAY_KEEPER`, default `spillway-keeper`), the keeper
 * gets the `publisher` role of both NAV feeds and nothing else, so `npm run keeper`
 * can keep the NAVs fresh from CI without the admin key.
 *
 * Last, the vault's risk parameters are set to `LIVE_VAULT_PARAMS` when
 * they differ.
 *
 * Usage: npm run deploy
 */
import type { spillwayVault } from "@spillway/contracts";
import { type Actor, actorFromKeypair, friendbot } from "./lib/accounts.ts";
import { CONTRACTS, type ContractKey } from "./lib/artifacts.ts";
import { type DeploymentRecord, readDeployment, writeDeployment } from "./lib/deployment.ts";
import { heading } from "./lib/format.ts";
import { DEPLOYER_KEY, KEEPER_KEY, loadAddress, loadKeypair } from "./lib/keys.ts";
import { explorer, NETWORK, server } from "./lib/network.ts";
import {
  DEFAULT_FUND_APY_BPS,
  DEFAULT_GATE_BPS,
  DEFAULT_VAULT_PARAMS,
  deployStack,
  ensureVaultParams,
  ensureWasm,
  grantPublisher,
  type StackConfig,
} from "./lib/stack.ts";
import { Journal } from "./lib/tx.ts";

/** Settings of the long-lived deployment. */
const CONFIG: StackConfig = {
  // Testnet compresses T+1 to one minute so a redemption can be followed live.
  settlementDelay: 60n,
  gateBps: DEFAULT_GATE_BPS,
  // Constructor parameters: part of the vault's address salt, keep them as
  // they are. The live values are `LIVE_VAULT_PARAMS`.
  vaultParams: DEFAULT_VAULT_PARAMS,
  // Web app visitors onboard themselves on the simulated KYC allowlist.
  selfVerify: true,
};

/**
 * Risk parameters of the long-lived deployment, set after deployment: the
 * defaults (also used by the tests and `npm run demo`), except that a NAV may
 * be up to 7 days old (the contract's upper bound) instead of 26 hours.
 *
 * The deployment's two simulated NAVs are published by a scheduled GitHub
 * Actions job, which GitHub may delay or skip for hours, and the web app must
 * keep working while it does. At the simulated fund's 4% a year, a NAV 7 days
 * old is about 0.08% below the accrued value: the holder sees it in the
 * quote, and the vault still redeems at the desk's later NAV, so LPs do not
 * lose by it.
 */
const LIVE_VAULT_PARAMS: spillwayVault.VaultParams = {
  ...DEFAULT_VAULT_PARAMS,
  max_nav_age: 7n * 24n * 3_600n,
};

async function main(): Promise<void> {
  const deployer: Actor = actorFromKeypair("deployer", loadKeypair(DEPLOYER_KEY));
  const keeper = loadAddress(KEEPER_KEY);
  const journal = new Journal();
  console.log(heading("Spillway: long-lived testnet deployment"));
  console.log(`  deployer (admin, simulated issuer): ${deployer.address}`);
  console.log(`  keeper (NAV publisher):             ${keeper ?? "none (no keeper key found)"}`);
  await server.getAccount(deployer.address).catch(() => friendbot(deployer.address));

  console.log(heading("Wasm"));
  const wasm = await ensureWasm(journal, deployer);

  console.log(heading("Contracts and wiring"));
  const contracts = await deployStack(journal, deployer, wasm, CONFIG);
  if (keeper) await grantPublisher(journal, deployer, contracts, keeper);
  await ensureVaultParams(journal, deployer, contracts, LIVE_VAULT_PARAMS);

  const previous = readDeployment();
  const record: DeploymentRecord = {
    network: NETWORK.name,
    networkPassphrase: NETWORK.passphrase,
    rpcUrl: NETWORK.rpcUrl,
    updatedAt: new Date().toISOString(),
    admin: deployer.address,
    keeper: keeper ?? previous?.keeper,
    settings: {
      settlementDelaySeconds: Number(CONFIG.settlementDelay),
      gateBps: CONFIG.gateBps,
      selfVerify: CONFIG.selfVerify,
      fundApyBps: DEFAULT_FUND_APY_BPS,
      vaultParams: Object.fromEntries(
        Object.entries(LIVE_VAULT_PARAMS).map(([k, v]) => [k, typeof v === "bigint" ? v.toString() : v]),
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
    journal.records.length === 0 &&
    previous !== undefined &&
    JSON.stringify(previous.contracts) === JSON.stringify(contracts) &&
    previous.keeper === record.keeper &&
    previous.settings.fundApyBps === record.settings.fundApyBps;
  if (unchanged) {
    console.log("\nNothing to do: testnet already matches deployments/testnet.json.");
  } else {
    writeDeployment(record);
    console.log("\nWrote deployments/testnet.json");
  }

  console.log(heading("Contracts"));
  for (const artifact of CONTRACTS) {
    const key: ContractKey = artifact.key;
    const tag = artifact.simulated ? " (simulated)" : "";
    console.log(`  ${artifact.label.padEnd(16)} ${explorer.contract(contracts[key])}${tag}`);
  }
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
