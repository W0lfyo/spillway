/**
 * Where the contract artifacts live and how they are named.
 *
 * `deployments/wasm/*.wasm` are the release builds of `contracts/` (made by
 * `npm run build:contracts`). They are committed so the demo can upload them
 * again if testnet no longer has them, without a Rust toolchain.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const WASM_DIR = join(REPO_ROOT, "deployments", "wasm");
export const TESTNET_DEPLOYMENT = join(REPO_ROOT, "deployments", "testnet.json");

/** The keys used for contracts in scripts and in `deployments/testnet.json`. */
export type ContractKey = "kyc" | "compliance" | "fund" | "oracle" | "usd" | "desk" | "vault";

export interface ContractArtifact {
  key: ContractKey;
  /** Crate name, as in `contracts/<crate>`. */
  crate: string;
  /** Wasm file name in `deployments/wasm`. */
  wasm: string;
  /** Generated client module in `packages/contracts/src`. */
  module: string;
  /** Namespace the client is exported under by `@spillway/contracts`. */
  namespace: string;
  /** Whether the contract stands in for a real issuer's infrastructure. */
  simulated: boolean;
}

/** Every deployable contract, in deployment order. */
export const CONTRACTS: readonly ContractArtifact[] = [
  { key: "kyc", crate: "mock-kyc", wasm: "mock_kyc.wasm", module: "mock-kyc", namespace: "mockKyc", simulated: true },
  {
    key: "compliance",
    crate: "mock-compliance",
    wasm: "mock_compliance.wasm",
    module: "mock-compliance",
    namespace: "mockCompliance",
    simulated: true,
  },
  { key: "fund", crate: "mock-fund", wasm: "mock_fund.wasm", module: "mock-fund", namespace: "mockFund", simulated: true },
  {
    key: "oracle",
    crate: "nav-oracle",
    wasm: "nav_oracle.wasm",
    module: "nav-oracle",
    namespace: "navOracle",
    simulated: true,
  },
  { key: "usd", crate: "test-usd", wasm: "test_usd.wasm", module: "test-usd", namespace: "testUsd", simulated: true },
  {
    key: "desk",
    crate: "redemption-desk",
    wasm: "redemption_desk.wasm",
    module: "redemption-desk",
    namespace: "redemptionDesk",
    simulated: true,
  },
  {
    key: "vault",
    crate: "spillway-vault",
    wasm: "spillway_vault.wasm",
    module: "spillway-vault",
    namespace: "spillwayVault",
    simulated: false,
  },
];

/** Reads a committed Wasm file and returns its bytes and SHA-256 hash (hex). */
export function readWasm(artifact: ContractArtifact): { bytes: Buffer; hash: string } {
  const bytes = readFileSync(join(WASM_DIR, artifact.wasm));
  return { bytes, hash: createHash("sha256").update(bytes).digest("hex") };
}
