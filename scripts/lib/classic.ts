/**
 * Deploys and wires a Spillway stack whose fund share and stablecoin are
 * classic Stellar assets, used through their Stellar Asset Contracts (SAC),
 * the way `contracts/integration-tests` (`ClassicEnv`) does it in Rust tests:
 *
 * - `dGOV` (Demo Government Fund, SIMULATED): a regulated fund share. Its
 *   issuer sets AUTH_REQUIRED, AUTH_REVOCABLE and AUTH_CLAWBACK_ENABLED, so
 *   only approved accounts hold it and any holder can be frozen.
 * - `ctUSD` (SIMULATED): a stablecoin accounts receive through a trustline.
 *
 * Each issuer account hands its SAC's admin role to a contract (the fund's
 * redemption desk, the stablecoin's faucet), then locks its own key.
 *
 * Like `lib/stack.ts`, every step first checks the on-chain state, so a
 * deployment can be run again or resumed. See
 * `docs/decisions/0009-classic-regulated-assets.md`.
 */
import {
  type Asset as ClassicAsset,
  Asset,
  AuthClawbackEnabledFlag,
  AuthRequiredFlag,
  AuthRevocableFlag,
  hash,
  Keypair,
  Operation,
  xdr,
} from "@stellar/stellar-sdk";
import {
  type AssembledTransaction,
  Client as ContractClient,
  type MethodOptions,
} from "@stellar/stellar-sdk/contract";
import { navOracle, redemptionDesk, sacFaucet, spillwayVault } from "@spillway/contracts";
import { type Actor, actorFromKeypair, friendbot } from "./accounts.ts";
import { classicArtifact, type ClassicWasmKey } from "./artifacts.ts";
import { NETWORK, server } from "./network.ts";
import {
  contractExists,
  deployContract,
  deployNavFeeds,
  type NavFeedIds,
  type StackConfig,
  wireNavFeeds,
} from "./stack.ts";
import { type ErrorNames, type Journal, send, sendClassic, sendOperation } from "./tx.ts";

export const FUND_CODE = "dGOV";
export const STABLECOIN_CODE = "ctUSD";

/** Contract IDs of a classic-asset stack: its two SACs and its Wasm contracts. */
export type ClassicIds = Record<ClassicWasmKey | "fund" | "usd", string>;

/** A deployed classic-asset stack. */
export interface ClassicStack {
  contracts: ClassicIds;
  /** The issuer accounts, locked once the stack is wired. */
  issuers: { fund: string; usd: string };
}

/** The vault, gate and schedule settings, and whether accounts may approve themselves as holders. */
export type ClassicConfig = Omit<StackConfig, "selfVerify"> & {
  /** Opens the desk's `self_authorize` (testnet only). */
  selfAuthorize: boolean;
};

/** The issuer flags of a regulated asset such as `dGOV`. */
const REGULATED_FLAGS = AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag;

/** The methods of a Stellar Asset Contract the scripts use. */
export interface StellarAssetContract {
  admin: (options?: MethodOptions) => Promise<AssembledTransaction<string>>;
  authorized: (args: { id: string }, options?: MethodOptions) => Promise<AssembledTransaction<boolean>>;
  balance: (args: { id: string }, options?: MethodOptions) => Promise<AssembledTransaction<bigint>>;
  /** `CODE:ISSUER`. */
  name: (options?: MethodOptions) => Promise<AssembledTransaction<string>>;
  set_admin: (args: { new_admin: string }, options?: MethodOptions) => Promise<AssembledTransaction<null>>;
  transfer: (
    args: { from: string; to: string; amount: bigint },
    options?: MethodOptions,
  ) => Promise<AssembledTransaction<null>>;
}

/** Names for the SAC errors a refusal can show (the built-in contract's spec lists none). */
export const SAC_ERRORS: ErrorNames = {
  10: { message: "BalanceError (not enough balance)" },
  11: { message: "BalanceDeauthorizedError (not authorized by the issuer)" },
  13: { message: "TrustlineMissingError (the account has no trustline)" },
};

/** A client for the Stellar Asset Contract at `contractId`, acting as `actor`. */
export function connectSac(contractId: string, actor: Actor): Promise<StellarAssetContract> {
  return ContractClient.from<StellarAssetContract>(actor.clientOptions(contractId));
}

/** The classic asset behind a Stellar Asset Contract. */
export async function assetOf(contract: StellarAssetContract): Promise<ClassicAsset> {
  const [code = "", issuer] = (await contract.name()).result.split(":");
  return new Asset(code, issuer);
}

/** Typed clients for every contract of a classic-asset stack, acting as `actor`. */
export async function connectClassic(ids: ClassicIds, actor: Actor) {
  const [fund, usd] = await Promise.all([connectSac(ids.fund, actor), connectSac(ids.usd, actor)]);
  return {
    fund,
    usd,
    faucet: new sacFaucet.Client(actor.clientOptions(ids.faucet)),
    oracle: new navOracle.Client(actor.clientOptions(ids.oracle)),
    reference: new navOracle.Client(actor.clientOptions(ids.reference)),
    desk: new redemptionDesk.Client(actor.clientOptions(ids.desk)),
    vault: new spillwayVault.Client(actor.clientOptions(ids.vault)),
  };
}

/** `account`'s trustline balance of `asset`, or undefined when it has no trustline. */
export async function trustlineBalance(account: string, asset: ClassicAsset): Promise<bigint | undefined> {
  const key = xdr.LedgerKey.trustline(
    new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(account).xdrAccountId(),
      asset: asset.toTrustLineXdrObject(),
    }),
  );
  const entry = (await server.getLedgerEntries(key)).entries[0]?.val;
  return entry?.type === "trustline" ? entry.value.balance : undefined;
}

/** A classic asset, its issuer and the ID of its SAC. */
export interface IssuedAsset {
  asset: ClassicAsset;
  issuer: Actor;
  sac: string;
}

/**
 * The issuer account of `code` for a stack administered by `admin`. Its key
 * is derived from the admin's, so an interrupted deployment can be resumed
 * without storing another secret. It is useless once the account is locked.
 */
function issuerFor(admin: Actor, code: string): Actor {
  const seed = hash(Buffer.concat([Buffer.from(`spillway:classic-issuer:v1:${code}:`), admin.keypair.rawSecretKey()]));
  return actorFromKeypair(`${code} issuer`, Keypair.fromRawEd25519Seed(seed));
}

/** The account's settings, or undefined when it does not exist. */
async function accountSettings(address: string): Promise<{ flags: number; masterWeight: number } | undefined> {
  const key = xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrAccountId() }),
  );
  const entry = (await server.getLedgerEntries(key)).entries[0]?.val;
  if (entry?.type !== "account") return undefined;
  const { flags, thresholds } = entry.value;
  return { flags, masterWeight: thresholds.toBytes()[0] ?? 0 };
}

/**
 * Creates the issuer account of `code`, sets its flags (before any trustline
 * exists, so they apply to every holder) and deploys the asset's SAC.
 */
export async function issueAsset(
  journal: Journal,
  admin: Actor,
  code: string,
  flags: number,
  log: (line: string) => void,
): Promise<IssuedAsset> {
  const issuer = issuerFor(admin, code);
  const asset = new Asset(code, issuer.address);
  const sac = asset.contractId(NETWORK.passphrase);

  let settings = await accountSettings(issuer.address);
  if (!settings) {
    await friendbot(issuer.address);
    settings = { flags: 0, masterWeight: 1 };
  }
  if ((settings.flags & flags) === flags) {
    if (flags !== 0) log(`    = ${code} issuer flags: already set`);
  } else {
    await sendClassic(
      journal,
      `${code} issuer sets AUTH_REQUIRED, AUTH_REVOCABLE and AUTH_CLAWBACK_ENABLED`,
      issuer,
      Operation.setOptions({ setFlags: flags }),
    );
  }

  if (await contractExists(sac)) log(`    = ${code} asset contract already deployed: ${sac}`);
  else
    await sendOperation(
      journal,
      `deploy the ${code} Stellar Asset Contract → ${sac}`,
      issuer,
      Operation.createStellarAssetContract({ asset }),
    );
  return { asset, issuer, sac };
}

/** Makes `newAdmin` the admin of the asset's SAC, then locks the issuer account for good. */
export async function handOver(
  journal: Journal,
  { asset, issuer, sac }: IssuedAsset,
  newAdmin: { name: string; id: string },
  log: (line: string) => void,
): Promise<void> {
  const code = asset.getCode();
  const contract = await connectSac(sac, issuer);
  const current = (await contract.admin()).result;
  if (current === newAdmin.id) log(`    = ${code} administered by the ${newAdmin.name}: already done`);
  else if (current !== issuer.address)
    throw new Error(
      `${code} is already administered by ${current} and its issuer is locked: a new ${newAdmin.name} needs a new ` +
        "asset (change the version in `issuerFor`, scripts/lib/classic.ts)",
    );
  else
    await send(journal, `${code} issuer makes the ${newAdmin.name} the asset's admin`, await contract.set_admin({ new_admin: newAdmin.id }));

  if ((await accountSettings(issuer.address))?.masterWeight === 0) log(`    = ${code} issuer locked: already done`);
  else await sendClassic(journal, `${code} issuer locks its account (master key weight 0)`, issuer, Operation.setOptions({ masterWeight: 0 }));
}

/**
 * Deploys a classic-asset stack with `admin` as the admin of every contract
 * and the first NAV publisher, then wires it. Pass `feeds` to reuse the NAV
 * feeds of another stack (`admin` must be allowed to publish on them).
 */
export async function deployClassicStack(
  journal: Journal,
  admin: Actor,
  wasm: Record<ClassicWasmKey, string>,
  config: ClassicConfig,
  feeds?: NavFeedIds,
  log = console.log,
): Promise<ClassicStack> {
  const deploy = (key: ClassicWasmKey, args: Record<string, unknown>) =>
    deployContract(journal, admin, classicArtifact(key), wasm[key], args, log);

  const fund = await issueAsset(journal, admin, FUND_CODE, REGULATED_FLAGS, log);
  const usd = await issueAsset(journal, admin, STABLECOIN_CODE, 0, log);

  const { oracle, reference } = feeds ?? (await deployNavFeeds(journal, admin, wasm, log, config.administrator));
  const faucet = await deploy("faucet", { admin: admin.address, asset: usd.sac });
  const desk = await deploy("desk", {
    admin: admin.address,
    fund: fund.sac,
    stablecoin: usd.sac,
    oracle,
    settlement_delay: config.settlementDelay,
    gate_bps: config.gateBps,
  });
  const vault = await deploy("vault", {
    admin: admin.address,
    fund: fund.sac,
    asset: usd.sac,
    oracle,
    desk,
    params: config.vaultParams,
  });
  const ids: ClassicIds = { fund: fund.sac, usd: usd.sac, faucet, oracle, reference, desk, vault };

  await handOver(journal, fund, { name: "redemption desk", id: desk }, log);
  await handOver(journal, usd, { name: "faucet", id: faucet }, log);

  const c = await connectClassic(ids, admin);
  for (const [name, account] of [
    ["desk", desk],
    ["vault", vault],
  ] as const) {
    if ((await c.fund.authorized({ id: account })).result) log(`    = ${name} approved as a ${FUND_CODE} holder: already done`);
    else
      await send(
        journal,
        `desk.set_holder_authorized(${name})`,
        await c.desk.set_holder_authorized({ account, authorized: true }),
      );
  }
  await wireNavFeeds(journal, admin, ids, log, config.administrator);
  if (config.selfAuthorize) {
    if ((await c.desk.self_authorize_enabled()).result) log("    = self_authorize enabled: already done");
    else
      await send(journal, "desk.set_self_authorize_enabled(true)", await c.desk.set_self_authorize_enabled({ enabled: true }));
  }
  return { contracts: ids, issuers: { fund: fund.issuer.address, usd: usd.issuer.address } };
}
