/**
 * Deploys and wires a full Spillway stack on testnet: the simulated fund
 * environment (KYC, compliance, fund token, two NAV feeds, test stablecoin,
 * redemption desk) and the Spillway vault, the way
 * `contracts/integration-tests` (`SpillwayEnv::new`) does it in Rust tests.
 *
 * Deployment is idempotent: each contract gets a salt derived from its Wasm
 * hash and constructor arguments, so its address is known in advance and a
 * contract that already exists is reused. Every wiring step first checks the
 * on-chain state.
 */
import { Address, hash, StrKey, xdr } from "@stellar/stellar-sdk";
import { Client as ContractClient } from "@stellar/stellar-sdk/contract";
import {
  mockCompliance,
  mockFund,
  mockKyc,
  navOracle,
  redemptionDesk,
  spillwayVault,
  testUsd,
} from "@spillway/contracts";
import type { Actor } from "./accounts.ts";
import { CONTRACTS, type ContractArtifact, type ContractKey, readWasm, WASM_ARTIFACTS } from "./artifacts.ts";
import { NETWORK, server } from "./network.ts";
import { type Journal, send, sendOperation, uploadWasmOperation } from "./tx.ts";

/** One whole unit (7 decimals) of fund shares, tUSD or NAV. */
export const ONE = 10_000_000n;

/** Contract IDs by key. */
export type ContractIds = Record<ContractKey, string>;
/** Wasm hashes (hex) by key. */
export type WasmHashes = Record<ContractKey, string>;

export interface StackConfig {
  /** Seconds between a desk redemption request and its settlement (T+1 is 86,400). */
  settlementDelay: bigint;
  /** Daily redemption gate, in basis points of the fund supply. */
  gateBps: number;
  /** The vault's risk parameters. */
  vaultParams: spillwayVault.VaultParams;
  /** Lets any account add itself to the simulated KYC allowlist (testnet only). */
  selfVerify: boolean;
}

/**
 * The vault's default risk parameters, the same as `default_params()` in
 * `contracts/integration-tests`: 0.20% fee, NAV at most 26 hours old, within
 * 0.5% of the previous one and within 0.10% of the reference feed, caps of
 * 50,000 / 100,000 / 250,000 tUSD.
 */
export const DEFAULT_VAULT_PARAMS: spillwayVault.VaultParams = {
  fee_bps: 20,
  max_nav_age: 26n * 3_600n,
  max_nav_jump_bps: 50,
  max_nav_divergence_bps: 10,
  max_exit_per_tx: 50_000n * ONE,
  max_exit_per_holder_per_day: 100_000n * ONE,
  max_exit_per_day: 250_000n * ONE,
};

/** The redemption desk's default gate: 10% of the fund supply per day. */
export const DEFAULT_GATE_BPS = 1_000;

/** Yearly yield of the simulated fund, accrued into its NAV (4%). */
export const DEFAULT_FUND_APY_BPS = 400;

const MANAGER_ROLE = "manager";
const PUBLISHER_ROLE = "publisher";

/** Typed clients for every contract of a stack, acting as `actor`. */
export function connect(ids: ContractIds, actor: Actor) {
  return {
    kyc: new mockKyc.Client(actor.clientOptions(ids.kyc)),
    compliance: new mockCompliance.Client(actor.clientOptions(ids.compliance)),
    fund: new mockFund.Client(actor.clientOptions(ids.fund)),
    oracle: new navOracle.Client(actor.clientOptions(ids.oracle)),
    reference: new navOracle.Client(actor.clientOptions(ids.reference)),
    usd: new testUsd.Client(actor.clientOptions(ids.usd)),
    desk: new redemptionDesk.Client(actor.clientOptions(ids.desk)),
    vault: new spillwayVault.Client(actor.clientOptions(ids.vault)),
  };
}

export type Contracts = ReturnType<typeof connect>;

/** The fund share as a SEP-40 asset, the key of its NAV in both feeds. */
export function fundAsset(ids: ContractIds): navOracle.Asset {
  return { tag: "Stellar", values: [ids.fund] };
}

/** The two NAV feeds of a stack: the fund's own, and the reference the vault checks it against. */
export const NAV_FEEDS = [
  { key: "oracle", name: "fund NAV feed" },
  { key: "reference", name: "reference NAV feed" },
] as const;

/** Whether a Wasm blob with this hash is on the network and not archived. */
async function wasmIsLive(wasmHash: string): Promise<boolean> {
  const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(wasmHash, "hex") }));
  const { entries, latestLedger } = await server.getLedgerEntries(key);
  const entry = entries[0];
  return entry !== undefined && (entry.liveUntilLedgerSeq ?? 0) >= latestLedger;
}

/** Whether a contract instance exists at `contractId`. */
export async function contractExists(contractId: string): Promise<boolean> {
  const key = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contractId).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
  const { entries } = await server.getLedgerEntries(key);
  return entries.length > 0;
}

/**
 * Makes sure every contract's Wasm is on the network, uploading the
 * committed `deployments/wasm` file when it is missing. Returns the hashes.
 */
export async function ensureWasm(journal: Journal, uploader: Actor, log = console.log): Promise<WasmHashes> {
  const byFile = new Map<string, string>();
  for (const artifact of WASM_ARTIFACTS) {
    const { bytes, hash: wasmHash } = readWasm(artifact);
    if (await wasmIsLive(wasmHash)) {
      log(`    = ${artifact.wasm} already on testnet (${wasmHash.slice(0, 12)}…)`);
    } else {
      await sendOperation(journal, `upload ${artifact.wasm}`, uploader, uploadWasmOperation(bytes));
    }
    byFile.set(artifact.wasm, wasmHash);
  }
  const hashes: Partial<WasmHashes> = {};
  for (const artifact of CONTRACTS) hashes[artifact.key] = byFile.get(artifact.wasm);
  return hashes as WasmHashes;
}

/** JSON with bigints as strings, for hashing constructor arguments. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
}

/** The address a contract gets when `deployer` creates it with `salt`. */
export function contractIdFor(deployer: string, salt: Uint8Array): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(NETWORK.passphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: new Address(deployer).toScAddress(), salt }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXdr()));
}

/** Deploys one contract unless the same one (same Wasm and arguments) exists. */
async function deployContract(
  journal: Journal,
  deployer: Actor,
  artifact: ContractArtifact,
  wasmHash: string,
  args: Record<string, unknown>,
  log: (line: string) => void,
): Promise<string> {
  const salt = hash(Buffer.from(`spillway:v1:${artifact.key}:${wasmHash}:${stableJson(args)}`));
  const id = contractIdFor(deployer.address, salt);
  if (await contractExists(id)) {
    log(`    = ${artifact.label} already deployed: ${id}`);
    return id;
  }
  const tx = await ContractClient.deploy(args, { ...deployer.options, wasmHash, salt });
  const { result } = await send(journal, `deploy ${artifact.label} → ${id}`, tx);
  if (result.options.contractId !== id) {
    throw new Error(`${artifact.label}: deployed at ${result.options.contractId}, expected ${id}`);
  }
  return id;
}

/**
 * Deploys the whole stack with `issuer` as the admin of every contract, fund
 * manager, NAV publisher and tUSD minter (the simulated issuer), then wires
 * it. Returns the contract IDs.
 */
export async function deployStack(
  journal: Journal,
  issuer: Actor,
  wasm: WasmHashes,
  config: StackConfig,
  log = console.log,
): Promise<ContractIds> {
  const artifact = (key: ContractKey): ContractArtifact => {
    const found = CONTRACTS.find((c) => c.key === key);
    if (!found) throw new Error(`unknown contract ${key}`);
    return found;
  };
  const deploy = (key: ContractKey, args: Record<string, unknown>) =>
    deployContract(journal, issuer, artifact(key), wasm[key], args, log);
  const admin = issuer.address;

  const kyc = await deploy("kyc", { admin });
  const compliance = await deploy("compliance", { admin, manager: admin });
  const fund = await deploy("fund", {
    name: "Demo Overnight Fund",
    symbol: "dOVN",
    admin,
    manager: admin,
    compliance,
    identity_verifier: kyc,
  });
  const oracle = await deploy("oracle", { admin, publisher: admin, base: { tag: "Other", values: ["USD"] } });
  // Same contract and arguments, another instance (the salt includes the key).
  const reference = await deploy("reference", { admin, publisher: admin, base: { tag: "Other", values: ["USD"] } });
  const usd = await deploy("usd", { admin });
  const desk = await deploy("desk", {
    admin,
    fund,
    stablecoin: usd,
    oracle,
    settlement_delay: config.settlementDelay,
    gate_bps: config.gateBps,
  });
  const vault = await deploy("vault", { admin, fund, asset: usd, oracle, desk, params: config.vaultParams });

  const ids: ContractIds = { kyc, compliance, fund, oracle, reference, usd, desk, vault };
  await wireStack(journal, issuer, ids, config, log);
  return ids;
}

/** The wiring steps of `SpillwayEnv::new`, each skipped when already done. */
async function wireStack(
  journal: Journal,
  issuer: Actor,
  ids: ContractIds,
  config: StackConfig,
  log: (line: string) => void,
): Promise<void> {
  const c = connect(ids, issuer);
  const skip = (what: string) => log(`    = ${what}: already done`);

  if ((await c.compliance.linked_tokens()).result.includes(ids.fund)) skip("compliance bound to the fund");
  else await send(journal, "compliance.bind_token(fund)", await c.compliance.bind_token({ token: ids.fund, operator: issuer.address }));

  for (const [name, account] of [
    ["desk", ids.desk],
    ["vault", ids.vault],
  ] as const) {
    if ((await c.kyc.is_verified({ account })).result) skip(`${name} on the KYC allowlist`);
    else await send(journal, `kyc.set_verified(${name})`, await c.kyc.set_verified({ account, verified: true }));
  }

  if ((await c.fund.has_role({ account: ids.desk, role: MANAGER_ROLE })).result !== null) skip("desk is fund manager");
  else
    await send(
      journal,
      "fund.grant_role(desk, manager)",
      await c.fund.grant_role({ account: ids.desk, role: MANAGER_ROLE, caller: issuer.address }),
    );

  const asset = fundAsset(ids);
  let nav = (await c.oracle.lastprice({ asset })).result;
  if (nav) skip("first NAV published");
  else {
    await send(journal, "oracle.publish(NAV 1.0000000)", await c.oracle.publish({ asset, price: ONE, publisher: issuer.address }));
    nav = { price: ONE, timestamp: 0n };
  }

  // The reference feed starts from the fund feed's current NAV; from then on
  // each feed accrues on its own.
  if ((await c.reference.lastprice({ asset })).result) skip("first reference NAV published");
  else
    await send(
      journal,
      `reference.publish(NAV ${(Number(nav.price) / Number(ONE)).toFixed(7)})`,
      await c.reference.publish({ asset, price: nav.price, publisher: issuer.address }),
    );

  if ((await c.vault.reference_feed()).result === ids.reference) skip("vault checks the reference feed");
  else await send(journal, "vault.set_reference_feed(reference)", await c.vault.set_reference_feed({ feed: ids.reference }));

  if (config.selfVerify) {
    if ((await c.kyc.self_verify_enabled()).result) skip("self_verify enabled");
    else await send(journal, "kyc.set_self_verify_enabled(true)", await c.kyc.set_self_verify_enabled({ enabled: true }));
  }
}

/**
 * Gives `keeper` the `publisher` role of both NAV feeds, so it can keep the
 * simulated NAVs fresh without holding the admin key. Skipped when done.
 */
export async function grantPublisher(
  journal: Journal,
  issuer: Actor,
  ids: ContractIds,
  keeper: string,
  log = console.log,
): Promise<void> {
  const c = connect(ids, issuer);
  for (const { key, name } of NAV_FEEDS) {
    const feed = c[key];
    if ((await feed.has_role({ account: keeper, role: PUBLISHER_ROLE })).result !== null) {
      log(`    = keeper publishes the ${name}: already done`);
      continue;
    }
    await send(
      journal,
      `${key}.grant_role(keeper, publisher)`,
      await feed.grant_role({ account: keeper, role: PUBLISHER_ROLE, caller: issuer.address }),
    );
  }
}

/**
 * Sets the vault's risk parameters to `params` (`set_params`, admin only),
 * unless the vault already has them. The constructor parameters are part of
 * the vault's address salt, so a deployment that needs other values keeps
 * the constructor ones and changes them here.
 */
export async function ensureVaultParams(
  journal: Journal,
  issuer: Actor,
  ids: ContractIds,
  params: spillwayVault.VaultParams,
  log = console.log,
): Promise<void> {
  const c = connect(ids, issuer);
  const current = (await c.vault.params()).result;
  const keys = Object.keys(params) as (keyof spillwayVault.VaultParams)[];
  if (keys.every((key) => String(current[key]) === String(params[key]))) {
    log("    = vault risk parameters: already set");
    return;
  }
  const changed = keys.filter((key) => String(current[key]) !== String(params[key]));
  await send(
    journal,
    `vault.set_params(${changed.map((key) => `${key} ${String(params[key])}`).join(", ")})`,
    await c.vault.set_params({ params }),
  );
}
