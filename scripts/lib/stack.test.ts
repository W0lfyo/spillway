import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CLASSIC_CONTRACTS,
  CONTRACTS,
  type ContractArtifact,
  DOLLAR_CONTRACTS,
  OPERATOR_CONTRACT,
  PAY_CONTRACT,
  readWasm,
  SPIKO_CONTRACTS,
} from "./artifacts.ts";
import { requireDeployment } from "./deployment.ts";
import { DOLLAR_VAULT_PARAMS } from "./dollar-stack.ts";
import { provenNavConfig } from "./proven-nav.ts";
import { DEFAULT_SHORTFALL_BPS, type FundIds, type LiveIds } from "./spiko-stack.ts";
import { contractIdFor, DEFAULT_GATE_BPS, DEFAULT_VAULT_PARAMS, deploySalt } from "./stack.ts";

const deployment = requireDeployment();
const classic = deployment.classic;
assert.ok(classic, "deployments/testnet.json has no classic stack");
const spiko = deployment.spiko;
assert.ok(spiko, "deployments/testnet.json has no Spiko-type stack");
const dollar = deployment.dollar;
assert.ok(dollar, "deployments/testnet.json has no dollar stack");

const pinnedHash = (artifact: ContractArtifact): string => readWasm(artifact.pinnedWasm ?? artifact.wasm).hash;

test("the committed pinned builds are the ones the live contracts run", () => {
  for (const artifact of CONTRACTS) assert.equal(pinnedHash(artifact), deployment.wasm[artifact.key], artifact.label);
  for (const artifact of CLASSIC_CONTRACTS) assert.equal(pinnedHash(artifact), classic.wasm[artifact.key], artifact.label);
  for (const artifact of [...SPIKO_CONTRACTS, OPERATOR_CONTRACT, PAY_CONTRACT]) assert.equal(pinnedHash(artifact), spiko.wasm[artifact.key], artifact.label);
  // A failure here means a new build: pin the one the live dollar vault runs first (`deployments/wasm/v4`, see `artifacts.ts`).
  for (const artifact of DOLLAR_CONTRACTS) assert.equal(readWasm(artifact.wasm).hash, dollar.wasm[artifact.key], artifact.label);
});

/**
 * `npm run deploy` finds a live vault by recomputing its address from the
 * build and the constructor arguments. If one of them changed by mistake, it
 * would deploy a second vault instead: this test fails first.
 */
test("npm run deploy finds the two live vaults and desks again", () => {
  const { admin } = deployment;
  for (const { ids, wasm, stablecoin } of [
    { ids: deployment.contracts, wasm: deployment.wasm, stablecoin: deployment.contracts.usd },
    { ids: classic.contracts, wasm: classic.wasm, stablecoin: classic.contracts.usd },
  ]) {
    const desk = deploySalt("desk", wasm.desk, {
      admin,
      fund: ids.fund,
      stablecoin,
      oracle: ids.oracle,
      settlement_delay: 60n,
      gate_bps: DEFAULT_GATE_BPS,
    });
    assert.equal(contractIdFor(admin, desk), ids.desk);
    const vault = deploySalt("vault", wasm.vault, {
      admin,
      fund: ids.fund,
      asset: stablecoin,
      oracle: ids.oracle,
      desk: ids.desk,
      params: DEFAULT_VAULT_PARAMS,
    });
    assert.equal(contractIdFor(admin, vault), ids.vault);
  }
});

/** The vault of a fund on Spiko's bytecode, and the contracts around it. */
function findsAgain(
  ids: FundIds & LiveIds,
  wasm: Record<"adapter" | "vault" | "operator" | "pay", string>,
  params: typeof DEFAULT_VAULT_PARAMS,
): void {
  const { admin } = deployment;
  const adapter = deploySalt("adapter", wasm.adapter, {
    admin,
    settings: {
      fund: ids.fund,
      stablecoin: ids.cash,
      oracle: ids.oracle,
      permission_manager: ids.roles,
      settlement_delay: 60n,
      max_shortfall_bps: DEFAULT_SHORTFALL_BPS,
    },
  });
  assert.equal(contractIdFor(admin, adapter), ids.adapter);
  const vault = deploySalt("vault", wasm.vault, {
    admin,
    fund: ids.fund,
    asset: ids.cash,
    oracle: ids.oracle,
    desk: ids.adapter,
    params,
  });
  assert.equal(contractIdFor(admin, vault), ids.vault);
  const operator = deploySalt("operator", wasm.operator, {
    config: {
      fund: ids.fund,
      permission_manager: ids.roles,
      redemption: ids.redemption,
      adapter: ids.adapter,
      stablecoin: ids.cash,
      faucet: ids.faucet,
    },
  });
  assert.equal(contractIdFor(admin, operator), ids.operator);
  assert.equal(contractIdFor(admin, deploySalt("pay", wasm.pay, { vault: ids.vault })), ids.pay);
}

test("npm run deploy finds the live euro vault, its adapter, the operator and fund-pay again", () => {
  findsAgain(spiko.contracts, spiko.wasm, DEFAULT_VAULT_PARAMS);
});

test("npm run deploy finds the live dollar vault, its proven price and the contracts around it again", () => {
  const { contracts: ids, wasm } = dollar;
  findsAgain(ids, wasm, DOLLAR_VAULT_PARAMS);
  const oracle = deploySalt("oracle", wasm.oracle, { config: provenNavConfig(ids.fund) });
  assert.equal(contractIdFor(deployment.admin, oracle), ids.oracle);
});
