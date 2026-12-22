import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSIC_CONTRACTS, CONTRACTS, type ContractArtifact, OPERATOR_CONTRACT, PAY_CONTRACT, readWasm, SPIKO_CONTRACTS } from "./artifacts.ts";
import { requireDeployment } from "./deployment.ts";
import { DEFAULT_SHORTFALL_BPS } from "./spiko-stack.ts";
import { contractIdFor, DEFAULT_GATE_BPS, DEFAULT_VAULT_PARAMS, deploySalt } from "./stack.ts";

const deployment = requireDeployment();
const classic = deployment.classic;
assert.ok(classic, "deployments/testnet.json has no classic stack");
const spiko = deployment.spiko;
assert.ok(spiko, "deployments/testnet.json has no Spiko-type stack");

const pinnedHash = (artifact: ContractArtifact): string => readWasm(artifact.pinnedWasm ?? artifact.wasm).hash;

test("the committed pinned builds are the ones the live contracts run", () => {
  for (const artifact of CONTRACTS) assert.equal(pinnedHash(artifact), deployment.wasm[artifact.key], artifact.label);
  for (const artifact of CLASSIC_CONTRACTS) assert.equal(pinnedHash(artifact), classic.wasm[artifact.key], artifact.label);
  // A failure here means a new build: pin the live one first (`deployments/wasm/v3`, see `artifacts.ts`).
  for (const artifact of [...SPIKO_CONTRACTS, OPERATOR_CONTRACT, PAY_CONTRACT]) assert.equal(pinnedHash(artifact), spiko.wasm[artifact.key], artifact.label);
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

test("npm run deploy finds the live Spiko-type vault, its adapter, the operator and fund-pay again", () => {
  const { admin } = deployment;
  const { contracts: ids, wasm } = spiko;
  const adapter = deploySalt("adapter", wasm.adapter, {
    admin,
    settings: {
      fund: ids.fund,
      stablecoin: ids.eur,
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
    asset: ids.eur,
    oracle: ids.oracle,
    desk: ids.adapter,
    params: DEFAULT_VAULT_PARAMS,
  });
  assert.equal(contractIdFor(admin, vault), ids.vault);
  const operator = deploySalt("operator", wasm.operator, {
    config: {
      fund: ids.fund,
      permission_manager: ids.roles,
      redemption: ids.redemption,
      adapter: ids.adapter,
      stablecoin: ids.eur,
      faucet: ids.faucet,
    },
  });
  assert.equal(contractIdFor(admin, operator), ids.operator);
  assert.equal(contractIdFor(admin, deploySalt("pay", wasm.pay, { vault: ids.vault })), ids.pay);
});
