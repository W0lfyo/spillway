/**
 * Where the contract artifacts live and how they are named.
 *
 * `deployments/wasm/*.wasm` are the release builds of `contracts/` (made by
 * `npm run build:contracts`). They are committed so the demo can upload them
 * again if testnet no longer has them, without a Rust toolchain.
 *
 * The long-lived vaults keep the builds they were deployed with, pinned in
 * `deployments/wasm/v1/` (dOVN stack, commit `7f2505e`), `v2/` (dGOV stack,
 * commit `d79e936`) and `v3/` (dEON stack, commit `0a7b219`). A contract's
 * address depends on its Wasm hash, so `npm run deploy` uses these instead of
 * replacing the live contracts. The demos deploy the current builds, and so
 * does the dollar stack (dSOFR): before a new build, pin its files the same
 * way (`stack.test.ts` fails otherwise).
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

export interface ContractArtifact<Key extends string = string> {
  key: Key;
  /** Name shown in logs: the crate name, or the role of a second instance. */
  label: string;
  /** Crate name, as in `contracts/<crate>`. */
  crate: string;
  /** Wasm file name in `deployments/wasm`. */
  wasm: string;
  /** The older build this contract runs in the long-lived deployment, when it differs from `wasm`. */
  pinnedWasm?: string | undefined;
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
export const CONTRACTS: readonly ContractArtifact<ContractKey>[] = [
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
    pinnedWasm: "v1/redemption_desk.wasm",
    module: "redemption-desk",
    namespace: "redemptionDesk",
    simulated: true,
  },
  {
    key: "vault",
    label: "spillway-vault",
    crate: "spillway-vault",
    wasm: "spillway_vault.wasm",
    pinnedWasm: "v1/spillway_vault.wasm",
    module: "spillway-vault",
    namespace: "spillwayVault",
    simulated: false,
  },
];

/** The entry of `CONTRACTS` for `key`. */
export function contractArtifact<Key extends ContractKey>(key: Key): ContractArtifact<Key> {
  const found = CONTRACTS.find((artifact): artifact is ContractArtifact<Key> => artifact.key === key);
  if (!found) throw new Error(`unknown contract ${key}`);
  return found;
}

/** The Wasm contracts of a classic-asset stack (`lib/classic.ts`). */
export type ClassicWasmKey = "oracle" | "reference" | "faucet" | "desk" | "vault";

/**
 * The Wasm contracts of a classic-asset stack, in deployment order. Its fund
 * share and stablecoin are classic assets: their contracts are built into
 * Stellar and have no Wasm.
 */
export const CLASSIC_CONTRACTS: readonly ContractArtifact<ClassicWasmKey>[] = [
  contractArtifact("oracle"),
  contractArtifact("reference"),
  {
    key: "faucet",
    label: "sac-faucet",
    crate: "sac-faucet",
    wasm: "sac_faucet.wasm",
    module: "sac-faucet",
    namespace: "sacFaucet",
    simulated: true,
  },
  { ...contractArtifact("desk"), pinnedWasm: "v2/redemption_desk.wasm" },
  { ...contractArtifact("vault"), pinnedWasm: "v2/spillway_vault.wasm" },
];

/** The entry of `CLASSIC_CONTRACTS` for `key`. */
export function classicArtifact<Key extends ClassicWasmKey>(key: Key): ContractArtifact<Key> {
  const found = CLASSIC_CONTRACTS.find((artifact): artifact is ContractArtifact<Key> => artifact.key === key);
  if (!found) throw new Error(`unknown contract ${key}`);
  return found;
}

/** Our Wasm contracts in a Spiko-type stack (`lib/spiko-stack.ts`). */
export type SpikoWasmKey = "oracle" | "reference" | "faucet" | "adapter" | "vault";

/**
 * Our Wasm contracts in a Spiko-type stack, in deployment order. The fund's
 * own contracts run Spiko's bytecode, deployed from its hash. The pinned
 * builds are those of the long-lived dEON stack.
 */
export const SPIKO_CONTRACTS: readonly ContractArtifact<SpikoWasmKey>[] = [
  contractArtifact("oracle"),
  contractArtifact("reference"),
  classicArtifact("faucet"),
  {
    key: "adapter",
    label: "spiko-adapter",
    crate: "spiko-adapter",
    wasm: "spiko_adapter.wasm",
    pinnedWasm: "v3/spiko_adapter.wasm",
    module: "spiko-adapter",
    namespace: "spikoAdapter",
    simulated: false,
  },
  { ...contractArtifact("vault"), pinnedWasm: "v3/spillway_vault.wasm" },
];

/**
 * The simulated operator of the long-lived Spiko-type fund: approves
 * visitors and pays redemptions, so that nobody needs the issuer's key.
 */
export const OPERATOR_CONTRACT: ContractArtifact<"operator"> = {
  key: "operator",
  label: "mock-operator",
  crate: "mock-operator",
  wasm: "mock_operator.wasm",
  pinnedWasm: "v3/mock_operator.wasm",
  module: "mock-operator",
  namespace: "mockOperator",
  simulated: true,
};

/**
 * Pays a supplier out of fund shares, through one vault. It is not part of
 * the vault's stack: the vault does not know it, and anyone could deploy one.
 */
export const PAY_CONTRACT: ContractArtifact<"pay"> = {
  key: "pay",
  label: "fund-pay",
  crate: "fund-pay",
  wasm: "fund_pay.wasm",
  pinnedWasm: "v3/fund_pay.wasm",
  module: "fund-pay",
  namespace: "fundPay",
  simulated: false,
};

/** The feed of a fund's official NAV, proven from Ethereum. Nobody runs it. */
export const PROVEN_NAV_CONTRACT: ContractArtifact<"oracle"> = {
  key: "oracle",
  label: "proven-nav",
  crate: "proven-nav",
  wasm: "proven_nav.wasm",
  module: "proven-nav",
  namespace: "provenNav",
  simulated: false,
};

/** Our Wasm contracts next to the dollar fund (`lib/dollar-stack.ts`), which runs the current builds. */
export type DollarWasmKey = Exclude<SpikoWasmKey, "reference"> | "operator" | "pay";

export const DOLLAR_CONTRACTS: readonly ContractArtifact<DollarWasmKey>[] = [
  PROVEN_NAV_CONTRACT,
  ...SPIKO_CONTRACTS.filter((c): c is ContractArtifact<"faucet" | "adapter" | "vault"> => c.key !== "oracle" && c.key !== "reference"),
  OPERATOR_CONTRACT,
  PAY_CONTRACT,
];

/** One entry per current Wasm file (the first contract using it). */
export const WASM_ARTIFACTS: readonly ContractArtifact[] = [
  ...CONTRACTS,
  ...CLASSIC_CONTRACTS,
  ...SPIKO_CONTRACTS,
  OPERATOR_CONTRACT,
  PAY_CONTRACT,
  PROVEN_NAV_CONTRACT,
].filter((artifact, index, all) => all.findIndex((other) => other.wasm === artifact.wasm) === index);

/** Reads a committed Wasm file and returns its bytes and SHA-256 hash (hex). */
export function readWasm(file: string): { bytes: Buffer; hash: string } {
  const bytes = readFileSync(join(WASM_DIR, file));
  return { bytes, hash: createHash("sha256").update(bytes).digest("hex") };
}
