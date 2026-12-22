import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSIC_CONTRACTS, CONTRACTS, type ContractArtifact, readWasm } from "./artifacts.ts";
import { requireDeployment } from "./deployment.ts";
import { contractIdFor, DEFAULT_GATE_BPS, DEFAULT_VAULT_PARAMS, deploySalt } from "./stack.ts";

const deployment = requireDeployment();
const classic = deployment.classic;
assert.ok(classic, "deployments/testnet.json has no classic stack");

const pinnedHash = (artifact: ContractArtifact): string => readWasm(artifact.pinnedWasm ?? artifact.wasm).hash;

test("the committed pinned builds are the ones the live contracts run", () => {
  for (const artifact of CONTRACTS) assert.equal(pinnedHash(artifact), deployment.wasm[artifact.key], artifact.label);
  for (const artifact of CLASSIC_CONTRACTS) assert.equal(pinnedHash(artifact), classic.wasm[artifact.key], artifact.label);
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
