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
export type ContractKey = "kyc" | "compliance" | "fund" | "oracle" | "reference" | "usd" | "desk" | "vault";

export interface ContractArtifact {
  key: ContractKey;
  /** Name shown in logs: the crate name, or the role of a second instance. */
  label: string;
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

/**
 * Every deployable contract, in deployment order. `reference` is a second
 * instance of `nav-oracle`: an independent feed of the same NAV, which the
 * vault checks the fund's own feed against.
 */
export const CONTRACTS: readonly ContractArtifact[] = [
  { key: "kyc", label: "mock-kyc", crate: "mock-kyc", wasm: "mock_kyc.wasm", module: "mock-kyc", namespace: "mockKyc", simulated: true },
  {
    key: "compliance",
    label: "mock-compliance",
    crate: "mock-compliance",
    wasm: "mock_compliance.wasm",
    module: "mock-compliance",
    namespace: "mockCompliance",
    simulated: true,
  },
  { key: "fund", label: "mock-fund", crate: "mock-fund", wasm: "mock_fund.wasm", module: "mock-fund", namespace: "mockFund", simulated: true },
  {
    key: "oracle",
    label: "nav-oracle",
    crate: "nav-oracle",
    wasm: "nav_oracle.wasm",
    module: "nav-oracle",
    namespace: "navOracle",
    simulated: true,
  },
  {
    key: "reference",
    label: "nav-reference",
    crate: "nav-oracle",
    wasm: "nav_oracle.wasm",
    module: "nav-oracle",
    namespace: "navOracle",
    simulated: true,
  },
  { key: "usd", label: "test-usd", crate: "test-usd", wasm: "test_usd.wasm", module: "test-usd", namespace: "testUsd", simulated: true },
  {
    key: "desk",
    label: "redemption-desk",
    crate: "redemption-desk",
    wasm: "redemption_desk.wasm",
    module: "redemption-desk",
    namespace: "redemptionDesk",
    simulated: true,
  },
  {
    key: "vault",
    label: "spillway-vault",
    crate: "spillway-vault",
    wasm: "spillway_vault.wasm",
    module: "spillway-vault",
    namespace: "spillwayVault",
    simulated: false,
  },
];

/** `CONTRACTS` with one entry per Wasm file (the first contract using it). */
export const WASM_ARTIFACTS: readonly ContractArtifact[] = CONTRACTS.filter(
  (artifact, index) => CONTRACTS.findIndex((other) => other.wasm === artifact.wasm) === index,
);

/** Reads a committed Wasm file and returns its bytes and SHA-256 hash (hex). */
export function readWasm(artifact: ContractArtifact): { bytes: Buffer; hash: string } {
  const bytes = readFileSync(join(WASM_DIR, artifact.wasm));
  return { bytes, hash: createHash("sha256").update(bytes).digest("hex") };
}
