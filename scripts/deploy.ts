/**
 * Deploys the long-lived Spillway stacks on testnet and records them in
 * `deployments/testnet.json`:
 *
 * - the main one, which the web app uses, for the simulated SEP-57 fund
 *   `dOVN`. Its vault and desk keep the builds they were deployed with
 *   (`deployments/wasm/v1`);
 * - next to it, one for the simulated classic-asset fund `dGOV`, whose vault
 *   and desk are pinned too (`deployments/wasm/v2`). It shares the main
 *   stack's two NAV feeds;
 * - a third one for the simulated fund `dEON`, which runs the bytecode of
 *   Spiko's eurSAFO, priced at eurSAFO's official NAV. A contract plays the
 *   issuer's operator (`mock-operator`), and `fund-pay` pays suppliers out of
 *   its shares, through its vault. Pinned too (`deployments/wasm/v3`);
 * - the dollar one, for the simulated fund `dSOFR`: the same bytecode, at
 *   SAFO's official NAV, proven from Ethereum (`proven-nav`). Its vault has
 *   no admin. It runs the current builds.
 *
 * Idempotent: Wasm already on the network is not uploaded again, a contract
 * with the same Wasm and constructor arguments is reused, and wiring steps
 * already done are skipped. A new vault build therefore never replaces a live
 * vault: that takes a change of the pinned build.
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
 * Each vault's risk parameters are set to `LIVE_VAULT_PARAMS` when they
 * differ. Last, the contracts and their Wasm get at least 35 days to live
 * (`lib/ttl.ts`).
 *
 * Usage: npm run deploy
 */
import { errorText } from "@spillway/contracts/patience";
import type { spillwayVault } from "@spillway/contracts";
import { type Actor, actorFromKeypair } from "./lib/accounts.ts";
import { CLASSIC_CONTRACTS, CONTRACTS, DOLLAR_CONTRACTS, OPERATOR_CONTRACT, PAY_CONTRACT, SPIKO_CONTRACTS } from "./lib/artifacts.ts";
import { deployClassicStack, FUND_CODE, STABLECOIN_CODE } from "./lib/classic.ts";
import {
  type ClassicRecord,
  type DeploymentRecord,
  type DollarRecord,
  readDeployment,
  type SpikoRecord,
  writeDeployment,
} from "./lib/deployment.ts";
import { deployDollarStack, DOLLAR_FUND, renounceAdmin } from "./lib/dollar-stack.ts";
import { heading } from "./lib/format.ts";
import { DEPLOYER_KEY, KEEPER_KEY, loadAddress, loadKeypair } from "./lib/keys.ts";
import { explorer, keepFunded, NETWORK } from "./lib/network.ts";
import { deployPay } from "./lib/pay.ts";
import * as spiko from "./lib/spiko-stack.ts";
import {
  DEFAULT_FUND_APY_BPS,
  DEFAULT_GATE_BPS,
  DEFAULT_VAULT_PARAMS,
  deployStack,
  ensureVaultParams,
  ensureWasm,
  grantPublisher,
  ONE,
  type StackConfig,
} from "./lib/stack.ts";
import { codeKey, extendLife, instanceKey } from "./lib/ttl.ts";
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
 * defaults (also used by the tests and the demo), except that a NAV may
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

/** The first LP deposits of the euro and dollar vaults, so that visitors can exit. */
const FIRST_DEPOSIT = 250_000n * ONE;
const FIRST_DOLLAR_DEPOSIT = 1_000_000n * ONE;

async function main(): Promise<void> {
  const deployer: Actor = actorFromKeypair("deployer", loadKeypair(DEPLOYER_KEY));
  const keeper = loadAddress(KEEPER_KEY);
  const journal = new Journal();
  console.log(heading("Spillway: long-lived testnet deployment"));
  console.log(`  deployer (admin, simulated issuer): ${deployer.address}`);
  console.log(`  keeper (NAV publisher):             ${keeper ?? "none (no keeper key found)"}`);
  await keepFunded(deployer.address);

  console.log(heading("Wasm of the main stack (pinned builds)"));
  const wasm = await ensureWasm(journal, deployer, CONTRACTS, "pinned");

  console.log(heading("Main stack (dOVN): contracts and wiring"));
  const contracts = await deployStack(journal, deployer, wasm, CONFIG);
  if (keeper) await grantPublisher(journal, deployer, contracts, keeper);
  await ensureVaultParams(journal, deployer, contracts.vault, LIVE_VAULT_PARAMS);

  const previous = readDeployment();
  const previousSameAdmin = previous?.admin === deployer.address ? previous : undefined;
  const mainTransactions = journal.records.length;

  console.log(heading("Wasm of the classic-asset stack (pinned builds)"));
  const classicWasm = await ensureWasm(journal, deployer, CLASSIC_CONTRACTS, "pinned");

  console.log(heading(`Classic-asset stack (${FUND_CODE}, ${STABLECOIN_CODE}): contracts and wiring`));
  const classicStack = await deployClassicStack(
    journal,
    deployer,
    classicWasm,
    {
      settlementDelay: CONFIG.settlementDelay,
      gateBps: CONFIG.gateBps,
      vaultParams: CONFIG.vaultParams,
      selfAuthorize: true,
    },
    { oracle: contracts.oracle, reference: contracts.reference },
  );
  await ensureVaultParams(journal, deployer, classicStack.contracts.vault, LIVE_VAULT_PARAMS);

  const classicTransactions = journal.records.length;

  console.log(heading("Wasm of the euro stack (Spiko's bytecode, our pinned builds)"));
  await spiko.ensureSpikoBytecode(journal, deployer);
  const { operator: operatorWasm, pay: payWasm, ...spikoWasm } = await ensureWasm(
    journal,
    deployer,
    [...SPIKO_CONTRACTS, OPERATOR_CONTRACT, PAY_CONTRACT],
    "pinned",
  );

  const euro = spiko.EURO_FUND;
  console.log(heading(`Euro stack (${euro.code}, ${euro.stablecoin}): contracts and wiring`));
  const spikoIds = await spiko.deploySpikoStack(journal, deployer, spikoWasm, {
    settlementDelay: CONFIG.settlementDelay,
    maxShortfallBps: spiko.DEFAULT_SHORTFALL_BPS,
    vaultParams: CONFIG.vaultParams,
    navs: await spiko.readOfficialNavs(),
  });
  const operator = await spiko.deployOperator(journal, deployer, spikoIds, operatorWasm);
  if (keeper) await grantPublisher(journal, deployer, spikoIds, keeper);
  await ensureVaultParams(journal, deployer, spikoIds.vault, LIVE_VAULT_PARAMS);
  await spiko.seedLiquidity(journal, deployer, spikoIds, euro, FIRST_DEPOSIT);
  const pay = await deployPay(journal, deployer, spikoIds.vault, payWasm);
  const euroTransactions = journal.records.length;

  console.log(heading("Wasm of the dollar stack (Spiko's bytecode, our current builds)"));
  const dollarWasm = await ensureWasm(journal, deployer, DOLLAR_CONTRACTS);

  console.log(heading(`Dollar stack (${DOLLAR_FUND.code}, ${DOLLAR_FUND.stablecoin}): contracts and wiring`));
  const { ids: dollarIds } = await deployDollarStack(journal, deployer, dollarWasm, {
    settlementDelay: CONFIG.settlementDelay,
    maxShortfallBps: spiko.DEFAULT_SHORTFALL_BPS,
    quorum: 2,
  });
  await spiko.seedLiquidity(journal, deployer, dollarIds, DOLLAR_FUND, FIRST_DOLLAR_DEPOSIT);
  await renounceAdmin(journal, deployer, dollarIds);

  const sent = journal.records.map(({ label, hash }) => ({ label, hash }));
  const classic: ClassicRecord = {
    ...classicStack,
    wasm: classicWasm,
    transactions: [...(previousSameAdmin?.classic?.transactions ?? []), ...sent.slice(mainTransactions, classicTransactions)],
  };
  const { roles, fund, redemption } = spiko.SPIKO_BYTECODE;
  const spikoCode = { roles: roles.hash, fund: fund.hash, redemption: redemption.hash };
  const spikoRecord: SpikoRecord = {
    contracts: { ...spikoIds, operator, pay },
    wasm: { ...spikoCode, ...spikoWasm, operator: operatorWasm, pay: payWasm },
    transactions: [...(previousSameAdmin?.spiko?.transactions ?? []), ...sent.slice(classicTransactions, euroTransactions)],
  };
  const dollar: DollarRecord = {
    contracts: dollarIds,
    wasm: { ...spikoCode, ...dollarWasm },
    transactions: [...(previousSameAdmin?.dollar?.transactions ?? []), ...sent.slice(euroTransactions)],
  };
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
    transactions: [...(previousSameAdmin?.transactions ?? []), ...sent.slice(0, mainTransactions)],
    classic,
    spiko: spikoRecord,
    dollar,
  };
  const unchanged =
    journal.records.length === 0 &&
    previous !== undefined &&
    JSON.stringify(previous.contracts) === JSON.stringify(contracts) &&
    JSON.stringify(previous.classic) === JSON.stringify(classic) &&
    JSON.stringify(previous.spiko) === JSON.stringify(spikoRecord) &&
    JSON.stringify(previous.dollar) === JSON.stringify(dollar) &&
    previous.keeper === record.keeper &&
    previous.settings.fundApyBps === record.settings.fundApyBps;
  if (unchanged) {
    console.log("\nNothing to do: testnet already matches deployments/testnet.json.");
  } else {
    writeDeployment(record);
    console.log("\nWrote deployments/testnet.json");
  }

  console.log(heading("Time to live"));
  const stacks = [record, classic, spikoRecord, dollar];
  await extendLife(journal, deployer, [
    ...stacks.flatMap((stack) => Object.values(stack.contracts).map(instanceKey)),
    ...stacks.flatMap((stack) => Object.values(stack.wasm).map(codeKey)),
  ]);

  console.log(heading("Main stack (dOVN)"));
  for (const { key, label, simulated } of CONTRACTS) printContract(label, contracts[key], simulated);
  console.log(heading(`Classic-asset stack (${FUND_CODE}, ${STABLECOIN_CODE})`));
  printContract(`${FUND_CODE} (SAC)`, classic.contracts.fund, true);
  printContract(`${STABLECOIN_CODE} (SAC)`, classic.contracts.usd, true);
  for (const { key, label, simulated } of CLASSIC_CONTRACTS) printContract(label, classic.contracts[key], simulated);
  printFund(euro, spikoIds);
  for (const { key, label, simulated } of SPIKO_CONTRACTS) printContract(label, spikoIds[key], simulated);
  printContract(OPERATOR_CONTRACT.label, operator, true);
  printContract(PAY_CONTRACT.label, pay, false);
  printFund(DOLLAR_FUND, dollarIds);
  for (const { key, label, simulated } of DOLLAR_CONTRACTS) printContract(label, dollarIds[key], simulated);
}

/** A fund on Spiko's bytecode and its stablecoin. */
function printFund({ code, stablecoin }: spiko.DemoFund, ids: spiko.FundIds): void {
  console.log(heading(`${code} stack (${stablecoin})`));
  for (const [key, { label }] of Object.entries(spiko.SPIKO_BYTECODE)) {
    printContract(`Spiko's ${label}`, ids[key as spiko.SpikoBytecodeKey], true);
  }
  printContract(`${stablecoin} (SAC)`, ids.cash, true);
}

function printContract(label: string, id: string, simulated: boolean): void {
  console.log(`  ${label.padEnd(16)} ${explorer.contract(id)}${simulated ? " (simulated)" : ""}`);
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${errorText(error)}`);
  process.exitCode = 1;
});
