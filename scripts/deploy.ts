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
 * Usage: npm run deploy
 */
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
  vaultParams: DEFAULT_VAULT_PARAMS,
  // Web app visitors onboard themselves on the simulated KYC allowlist.
  selfVerify: true,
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
