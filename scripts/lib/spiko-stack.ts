/**
 * Deploys and wires a Spillway vault for a fund that runs Spiko's own
 * contracts, the way `contracts/integration-tests` (`SpikoEnv`) does it in
 * Rust tests:
 *
 * - The fund's token, redemption contract and permission manager are new
 *   instances of the bytecode eurSAFO runs on Stellar mainnet, created from
 *   its hash. Nothing is copied into this repository. The fund is ours
 *   (`dEON` in euros, `dSOFR` in dollars, SIMULATED): it is not eurSAFO nor
 *   SAFO, and has no assets.
 * - `issuer` plays Spiko's part with its own key: it approves holders,
 *   issues shares, executes redemptions and pays them. In the long-lived
 *   deployment a contract does it (`mock-operator`), so that the web app's
 *   visitors need nobody's key.
 * - `ctEUR` and `ctUSD` (SIMULATED) are classic stablecoins, as EURC and
 *   USDC are on Stellar.
 *
 * What differs between the two funds is where the NAV comes from. This file
 * has the euro one: copies of the official NAV, published by us. The dollar
 * one is in `dollar-stack.ts`: the official NAV, proven from Ethereum.
 *
 * Not affiliated with Spiko. See `docs/decisions/0011-spiko-adapter.md`.
 */
import { createHash } from "node:crypto";
import { errorText } from "@spillway/contracts/patience";
import { type rpc, xdr } from "@stellar/stellar-sdk";
import { type AssembledTransaction, Client as ContractClient, type MethodOptions } from "@stellar/stellar-sdk/contract";
import { mockOperator, navOracle, sacFaucet, spikoAdapter, spillwayVault } from "@spillway/contracts";
import type { Actor } from "./accounts.ts";
import { OPERATOR_CONTRACT, SPIKO_CONTRACTS, type SpikoWasmKey } from "./artifacts.ts";
import { connectSac, handOver, issueAsset } from "./classic.ts";
import { EURSAFO, EURSAFO_NAV, mainnet, MAINNET_RPC_URL, type PublishedNav, readPublishedNav, scaleNav, SPIKO_REDEMPTION } from "./spiko.ts";
import { deployContract, deployNavFeeds, fundAsset, type NavFeedIds, ONE, type StackConfig, wasmIsLive } from "./stack.ts";
import { type Journal, send, sendOperation, uploadWasmOperation } from "./tx.ts";

/** A simulated fund on Spiko's bytecode, and the test stablecoin it is redeemed in. */
export interface DemoFund {
  code: string;
  name: string;
  stablecoin: string;
}

export const EURO_FUND: DemoFund = { code: "dEON", name: "Demo Euro Overnight Fund", stablecoin: "ctEUR" };
/** Decimals of the fund share, as on every Spiko fund. */
export const SHARE_DECIMALS = 5;
/** One whole fund share. */
export const SHARE = 10n ** BigInt(SHARE_DECIMALS);
/** Decimals of the NAV feeds. */
export const NAV_DECIMALS = 7;

/** The roles of Spiko's permission manager. */
export const ROLE = {
  holder: "WLISTED",
  approver: "WLISTER",
  minter: "MINTER",
  burner: "BURNER",
  executor: "REXECUTOR",
} as const;

export type SpikoBytecodeKey = "roles" | "fund" | "redemption";

/** The bytecode of Spiko's contracts, by its hash, and the mainnet contract that runs it. */
export const SPIKO_BYTECODE: Record<SpikoBytecodeKey, { label: string; hash: string; mainnet: string }> = {
  roles: {
    label: "permission manager",
    hash: "f4de70f678124ba1f17642e07b7a06355deb468e0df573b8897269258fb0ff1a",
    mainnet: "CBGHLRSX5D5YMBPNK4ZGMUTJUHFIT7YGXGJURM5LFNZ7B6WNSXLGS26M",
  },
  fund: {
    label: "fund token",
    hash: "83bf0a7fbe1502271f2e14d2a5a46c9cde1aa213be97616bd7c6b102b342692f",
    mainnet: EURSAFO,
  },
  redemption: {
    label: "redemption",
    hash: "ebad9a30db7f22f11743c9857b86ba1784600f71fb4dae5236f5139d3e465e59",
    mainnet: SPIKO_REDEMPTION,
  },
};

/** Our contracts next to a fund on Spiko's bytecode, whatever its NAV feed is. */
type OurKey = Exclude<SpikoWasmKey, "reference">;
/** Contract IDs of a fund on Spiko's bytecode and its vault. `cash` is the stablecoin's asset contract. */
export type FundIds = Record<OurKey | SpikoBytecodeKey | "cash", string>;
/** The same with a second NAV feed, which the vault checks the first one against. */
export type SpikoIds = FundIds & NavFeedIds;
/** What the long-lived funds add: a contract that plays the issuer's operator, and one that pays suppliers from the fund. */
export interface LiveIds {
  operator: string;
  pay: string;
}

type Call<Args, Result> = (args: Args, options?: MethodOptions) => Promise<AssembledTransaction<Result>>;

/** The functions of Spiko's permission manager the scripts use. */
export interface PermissionManager {
  has_role: Call<{ account: string; role: string }, number | null | undefined>;
  grant_role: Call<{ caller: string; account: string; role: string }, null>;
  revoke_role: Call<{ caller: string; account: string; role: string }, null>;
  grant_role_batch: Call<{ caller: string; users: string[]; role: string }, null>;
}

/** The functions of a Spiko fund token the scripts use. */
export interface SpikoToken {
  balance: Call<{ account: string }, bigint>;
  mint: Call<{ account: string; amount: bigint; caller: string }, null>;
  transfer: Call<{ from: string; to: string; amount: bigint }, null>;
  set_permission_manager: Call<{ permission_manager: string }, null>;
  set_redemption: Call<{ redemption: string }, null>;
}

/** One redemption: token, holder, shares and idempotency key. */
export type RedemptionOperation = readonly [token: string, holder: string, shares: bigint, key: string];

/** The functions of Spiko's redemption contract the scripts use. */
export interface SpikoRedemption {
  add_token: Call<{ token_contract_address: string }, null>;
  set_permission_manager: Call<{ permission_manager: string }, null>;
  execute_redemptions: Call<{ caller: string; operations: RedemptionOperation[] }, null>;
}

/** Clients for Spiko's contracts, built from the interface in their own bytecode. */
export async function connectSpiko(ids: Pick<SpikoIds, SpikoBytecodeKey>, actor: Actor) {
  const [roles, fund, redemption] = await Promise.all([
    ContractClient.from<PermissionManager>(actor.clientOptions(ids.roles)),
    ContractClient.from<SpikoToken>(actor.clientOptions(ids.fund)),
    ContractClient.from<SpikoRedemption>(actor.clientOptions(ids.redemption)),
  ]);
  return { roles, fund, redemption };
}

/** Typed clients for our contracts next to the fund, acting as `actor`. Any NAV feed answers like `nav-oracle` (SEP-40). */
export async function connectOurs(ids: FundIds, actor: Actor) {
  return {
    cash: await connectSac(ids.cash, actor),
    faucet: new sacFaucet.Client(actor.clientOptions(ids.faucet)),
    oracle: new navOracle.Client(actor.clientOptions(ids.oracle)),
    adapter: new spikoAdapter.Client(actor.clientOptions(ids.adapter)),
    vault: new spillwayVault.Client(actor.clientOptions(ids.vault)),
  };
}

/** The hash of the bytecode a contract runs now, on mainnet unless `network` is another server. */
export async function runningWasmHash(contractId: string, network: rpc.Server = mainnet): Promise<string | undefined> {
  const entry: rpc.Api.LedgerEntryResult = await network.getContractData(
    contractId,
    xdr.ScVal.scvLedgerKeyContractInstance(),
  );
  if (entry.val.type !== "contractData") return undefined;
  const value = entry.val.value.val;
  if (value.type !== "scvContractInstance") return undefined;
  const { executable } = value.value;
  return executable.type === "contractExecutableWasm" ? executable.value.toString() : undefined;
}

/**
 * Makes sure Spiko's three bytecodes are on testnet. One that is missing is
 * read from mainnet, checked against its hash and uploaded.
 */
export async function ensureSpikoBytecode(journal: Journal, uploader: Actor, log = console.log): Promise<void> {
  for (const { label, hash } of Object.values(SPIKO_BYTECODE)) {
    if (await wasmIsLive(hash)) {
      log(`    = Spiko's ${label} bytecode already on testnet (${hash.slice(0, 12)}…)`);
      continue;
    }
    const bytes = await mainnet.getContractWasmByHash(Buffer.from(hash, "hex")).catch((error: unknown) => {
      const why = errorText(error);
      throw new Error(
        `testnet no longer has Spiko's ${label} bytecode, and it could not be read from Stellar mainnet (${MAINNET_RPC_URL}: ${why}). ` +
          "Set STELLAR_MAINNET_RPC_URL to another public RPC.",
      );
    });
    if (createHash("sha256").update(bytes).digest("hex") !== hash) throw new Error(`unexpected bytecode for ${label}`);
    await sendOperation(journal, `upload Spiko's ${label} bytecode, read from mainnet`, uploader, uploadWasmOperation(Buffer.from(bytes)));
  }
}

/** A NAV and where it was read. */
export interface SourcedNav extends PublishedNav {
  from: string;
}

/** eurSAFO's official NAV from its two publishers. */
export interface OfficialNavs {
  /** For the fund's own feed: Spiko's NAV. */
  fund: SourcedNav;
  /** For the reference feed: Chainlink's NAV. */
  reference: SourcedNav;
  /** Which source did not answer and what stands in for it, to be shown. Absent when both answered. */
  caveat?: string;
}

/** eurSAFO's NAV on 2026-12-21, on both sources: used when neither can be read. */
export const RECORDED_NAV: SourcedNav = {
  price: 1_020_167n,
  decimals: 6,
  updatedAt: Date.UTC(2026, 11, 21, 19, 42, 12) / 1_000,
  from: "the value recorded on 2026-12-21",
};

/**
 * Reads eurSAFO's NAV from Spiko's own feed and from Chainlink's. When one
 * does not answer, the other's NAV stands in for it; when neither does, the
 * recorded one. A NAV is never made up, and `caveat` says what happened.
 */
export async function readOfficialNavs(read: typeof readPublishedNav = readPublishedNav): Promise<OfficialNavs> {
  const [fund, reference] = await Promise.all(
    [EURSAFO_NAV.spiko, EURSAFO_NAV.chainlink].map((source) =>
      read(source).then(
        (nav): SourcedNav => ({ ...nav, from: source.name }),
        () => undefined,
      ),
    ),
  );
  if (fund && reference) return { fund, reference };
  const known = fund ?? reference;
  if (!known) {
    return {
      fund: RECORDED_NAV,
      reference: RECORDED_NAV,
      caveat: "Neither source answered. This run uses the NAV both had on 2026-12-21, recorded in the code.",
    };
  }
  const missing = fund ? EURSAFO_NAV.chainlink : EURSAFO_NAV.spiko;
  return {
    fund: known,
    reference: known,
    caveat: `The ${missing.name} did not answer. The ${known.from} stands in for it: in this run the second NAV confirms nothing.`,
  };
}

/** A published NAV as our feeds store it. */
export const feedNav = (nav: PublishedNav): bigint => scaleNav(nav, NAV_DECIMALS);

export type FundConfig = Pick<StackConfig, "settlementDelay" | "vaultParams"> & {
  /** How far below the shares' value the issuer's payment may be, in basis points. */
  maxShortfallBps: number;
};

export type SpikoConfig = FundConfig & Pick<StackConfig, "administrator"> & { navs: OfficialNavs };

/** The adapter's default tolerance: 0.50%, the vault's own limit for a NAV move. */
export const DEFAULT_SHORTFALL_BPS = 50;

/**
 * Deploys `fund` on Spiko's bytecode, its stablecoin and its vault, all
 * administered by `issuer`, then sets them up. `oracleOf` deploys the NAV feed of
 * the fund whose ID it gets. Returns the contract IDs.
 */
export async function deployFund(
  journal: Journal,
  issuer: Actor,
  fund: DemoFund,
  wasm: Record<Exclude<OurKey, "oracle">, string>,
  config: FundConfig,
  oracleOf: (fundId: string) => Promise<string>,
  log = console.log,
): Promise<FundIds> {
  const owner = issuer.address;
  const ours = (key: keyof typeof wasm, args: Record<string, unknown>) => {
    const artifact = SPIKO_CONTRACTS.find((c) => c.key === key);
    if (!artifact) throw new Error(`unknown contract ${key}`);
    return deployContract(journal, issuer, artifact, wasm[key], args, log);
  };
  const theirs = (key: SpikoBytecodeKey, args: Record<string, unknown>) => {
    const { label, hash } = SPIKO_BYTECODE[key];
    return deployContract(journal, issuer, { key: `spiko-${key}`, label: `Spiko's ${label}` }, hash, args, log);
  };

  const roles = await theirs("roles", { admin: owner });
  const token = await theirs("fund", { owner, name: fund.name, symbol: fund.code, decimals: SHARE_DECIMALS });
  const redemption = await theirs("redemption", { owner });
  const cash = await issueAsset(journal, issuer, fund.stablecoin, 0, log);
  const oracle = await oracleOf(token);
  const faucet = await ours("faucet", { admin: owner, asset: cash.sac });
  const adapter = await ours("adapter", {
    admin: owner,
    settings: {
      fund: token,
      stablecoin: cash.sac,
      oracle,
      permission_manager: roles,
      settlement_delay: config.settlementDelay,
      max_shortfall_bps: config.maxShortfallBps,
    },
  });
  const vault = await ours("vault", { admin: owner, fund: token, asset: cash.sac, oracle, desk: adapter, params: config.vaultParams });
  await handOver(journal, cash, { name: "faucet", id: faucet }, log);

  const ids: FundIds = { roles, fund: token, redemption, cash: cash.sac, oracle, faucet, adapter, vault };
  await wireFund(journal, issuer, ids, log);
  const client = new spikoAdapter.Client(issuer.clientOptions(adapter));
  if ((await client.vault()).result) log("    = adapter bound to the vault: already done");
  else await send(journal, "adapter.set_vault(vault)", await client.set_vault({ vault }));
  return ids;
}

/** Deploys the euro fund with its two NAV feeds, which start with `config.navs`. Returns the contract IDs. */
export async function deploySpikoStack(
  journal: Journal,
  issuer: Actor,
  wasm: Record<SpikoWasmKey, string>,
  config: SpikoConfig,
  log = console.log,
): Promise<SpikoIds> {
  const administrator = config.administrator ?? issuer;
  const feeds = await deployNavFeeds(journal, issuer, wasm, log, administrator, "EUR");
  const ids = await deployFund(journal, issuer, EURO_FUND, wasm, config, () => Promise.resolve(feeds.oracle), log);
  const all: SpikoIds = { ...ids, ...feeds };
  await wireFeeds(journal, issuer, administrator, all, config.navs, log);
  return all;
}

/**
 * The issuer's side, as Spiko sets up a fund: the token and the redemption
 * contract follow the permission manager, the redemption contract may burn,
 * the operator may approve, issue and execute, and the redemption contract,
 * the adapter and the vault are approved holders. The approvals come last,
 * so a vault that is approved means all of it is done.
 */
async function wireFund(journal: Journal, issuer: Actor, ids: FundIds, log: (line: string) => void): Promise<void> {
  const { roles, fund, redemption } = await connectSpiko(ids, issuer);
  if (typeof (await roles.has_role({ account: ids.vault, role: ROLE.holder })).result === "number") {
    log("    = fund roles: already set");
    return;
  }
  const caller = issuer.address;
  const permission_manager = ids.roles;
  await send(journal, "token.set_permission_manager", await fund.set_permission_manager({ permission_manager }));
  await send(journal, "token.set_redemption", await fund.set_redemption({ redemption: ids.redemption }));
  await send(journal, "redemption.set_permission_manager", await redemption.set_permission_manager({ permission_manager }));
  await send(journal, "redemption.add_token", await redemption.add_token({ token_contract_address: ids.fund }));
  for (const [account, role, name] of [
    [ids.redemption, ROLE.burner, "redemption contract"],
    [caller, ROLE.approver, "issuer"],
    [caller, ROLE.minter, "issuer"],
    [caller, ROLE.executor, "issuer"],
  ] as const) {
    await send(journal, `grant_role(${name}, ${role})`, await roles.grant_role({ caller, account, role }));
  }
  await send(
    journal,
    "issuer approves the redemption contract, the adapter and the vault as holders",
    await roles.grant_role_batch({ caller, users: [ids.redemption, ids.adapter, ids.vault], role: ROLE.holder }),
  );
}

/**
 * Adds `mock-operator` to a stack: anyone can then become a holder with test
 * shares (`join`) and have the vault's redemptions paid (`pay`).
 */
export async function deployOperator(
  journal: Journal,
  issuer: Actor,
  ids: FundIds,
  wasmHash: string,
  log = console.log,
): Promise<string> {
  const config: mockOperator.OperatorConfig = {
    fund: ids.fund,
    permission_manager: ids.roles,
    redemption: ids.redemption,
    adapter: ids.adapter,
    stablecoin: ids.cash,
    faucet: ids.faucet,
  };
  const operator = await deployContract(journal, issuer, OPERATOR_CONTRACT, wasmHash, { config }, log);
  const { roles } = await connectSpiko(ids, issuer);
  for (const role of [ROLE.approver, ROLE.minter, ROLE.executor]) {
    if (typeof (await roles.has_role({ account: operator, role })).result === "number") {
      log(`    = operator has the role ${role}: already done`);
      continue;
    }
    await send(
      journal,
      `grant_role(operator, ${role})`,
      await roles.grant_role({ caller: issuer.address, account: operator, role }),
    );
  }
  return operator;
}

/** Makes `lp` the vault's first LP with `assets` from the faucet. Skipped when the vault has assets. */
export async function seedLiquidity(
  journal: Journal,
  lp: Actor,
  ids: FundIds,
  fund: DemoFund,
  assets: bigint,
  log = console.log,
): Promise<void> {
  const { faucet, vault } = await connectOurs(ids, lp);
  if ((await vault.total_assets()).result > 0n) {
    log("    = first LP deposit: already done");
    return;
  }
  const text = `${assets / ONE} ${fund.stablecoin}`;
  await send(journal, `faucet: ${text} to ${lp.name}`, await faucet.faucet({ to: lp.address, amount: assets }));
  await send(
    journal,
    `first LP deposit: ${text}`,
    await vault.deposit({ assets, receiver: lp.address, from: lp.address, operator: lp.address }),
  );
}

/** The two feeds carry the NAV, and the vault checks one against the other. */
async function wireFeeds(
  journal: Journal,
  issuer: Actor,
  administrator: Actor,
  ids: SpikoIds,
  navs: OfficialNavs,
  log: (line: string) => void,
): Promise<void> {
  const c = await connectOurs(ids, issuer);
  const asset = fundAsset(ids);
  for (const [feed, publisher, nav, name] of [
    [c.oracle, issuer, navs.fund, `fund NAV feed ← ${navs.fund.from}`],
    [new navOracle.Client(administrator.clientOptions(ids.reference)), administrator, navs.reference, `reference NAV feed ← ${navs.reference.from}`],
  ] as const) {
    if ((await feed.lastprice({ asset })).result) log(`    = ${name}: already published`);
    else
      await send(
        journal,
        `${name}: ${(Number(nav.price) / 10 ** nav.decimals).toFixed(nav.decimals)}`,
        await feed.publish({ asset, price: feedNav(nav), publisher: publisher.address }),
      );
  }
  if ((await c.vault.reference_feed()).result === ids.reference) log("    = vault checks the reference feed: already done");
  else await send(journal, "vault.set_reference_feed(reference)", await c.vault.set_reference_feed({ feed: ids.reference }));
}
