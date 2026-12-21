/**
 * Live reads of the vault and of one account, through RPC simulations of
 * view functions. A read that fails (for example a price that a guard
 * blocks) comes back as undefined instead of failing the whole snapshot.
 */
import type { spillwayVault } from "@spillway/contracts";
import { CONTRACTS } from "../config.ts";
import { FUND_ASSET, reader, server } from "./clients.ts";
import { read } from "./tx.ts";
import { forgetWithdrawal, knownWithdrawals } from "../lib/storage.ts";

export interface Nav {
  price: bigint;
  /** Unix seconds. */
  timestamp: number;
}

export interface OpenRedemption {
  id: bigint;
  shares: bigint;
  /** Unix seconds at which the desk can settle it. */
  readyAt?: number;
  requestedAt?: number;
}

export interface VaultState {
  /** Close time of the latest ledger, Unix seconds. */
  now: number;
  totalAssets?: bigint;
  freeLiquidity?: bigint;
  /** dOVN the vault holds or has at the desk, not settled yet. */
  fundExposure?: bigint;
  /** `fundExposure` at the latest NAV, in tUSD. */
  exposureValue?: bigint;
  queueDebt?: bigint;
  /** spLP supply. */
  totalSupply?: bigint;
  /** tUSD held by the vault. */
  cash?: bigint;
  /** dOVN held by the vault, not yet sent to the desk. */
  fundShares?: bigint;
  params?: spillwayVault.VaultParams;
  paused?: boolean;
  nav?: Nav;
  previousNav?: Nav;
  /** The reference feed the vault checks the NAV against (null when none is set). */
  referenceFeed?: string | null;
  /** The latest NAV of the reference feed. */
  referenceNav?: Nav;
  openRedemptions: OpenRedemption[];
  gateRemaining?: bigint;
  deskReserve?: bigint;
}

/**
 * The gap between the fund's NAV and the reference NAV, in basis points of
 * the reference, as the vault computes it (rounded down).
 */
export function navGapBps(nav: Nav, reference: Nav): number {
  const gap = nav.price > reference.price ? nav.price - reference.price : reference.price - nav.price;
  return Number((gap * 10_000n) / reference.price);
}

export interface AccountState {
  /** Whether the account exists on testnet (funded with XLM). */
  exists: boolean;
  verified?: boolean;
  usd?: bigint;
  fundShares?: bigint;
  lpShares?: bigint;
  /** tUSD value of `lpShares` at the current share price. */
  lpValue?: bigint;
  /** Largest exit payout the vault accepts from this holder now. */
  exitCapacity?: bigint;
  /** Largest instant LP withdrawal, in tUSD. */
  maxWithdraw?: bigint;
  /** Queued LP withdrawals of this account that are not paid yet. */
  withdrawals: WithdrawalRequest[];
}

export interface WithdrawalRequest {
  id: bigint;
  assets: bigint;
  claimable: boolean;
}

/** NAV prices have 7 decimals. */
const NAV_SCALE = 10_000_000n;

/** `promise`'s value, or undefined if it fails. */
async function optional<T>(promise: Promise<T>): Promise<T | undefined> {
  try {
    return await promise;
  } catch {
    return undefined;
  }
}

function toNav(price: { price: bigint; timestamp: bigint } | undefined): Nav | undefined {
  return price ? { price: price.price, timestamp: Number(price.timestamp) } : undefined;
}

export async function readVault(): Promise<VaultState> {
  const { vault, fund, usd, oracle, reference, desk } = reader;
  const [
    latest,
    totalAssets,
    freeLiquidity,
    fundExposure,
    queueDebt,
    totalSupply,
    cash,
    fundShares,
    params,
    paused,
    prices,
    open,
    gateRemaining,
    deskReserve,
    referenceFeed,
    referencePrice,
  ] = await Promise.all([
    server.getLatestLedger(),
    optional(read(vault.total_assets())),
    optional(read(vault.free_liquidity())),
    optional(read(vault.fund_exposure())),
    optional(read(vault.queue_debt())),
    optional(read(vault.total_supply())),
    optional(read(usd.balance({ account: CONTRACTS.vault }))),
    optional(read(fund.balance({ account: CONTRACTS.vault }))),
    optional(read(vault.params())),
    optional(read(vault.paused())),
    optional(read(oracle.prices({ asset: FUND_ASSET, records: 2 }))),
    optional(read(vault.open_redemptions())),
    optional(read(desk.gate_remaining())),
    optional(read(desk.reserve())),
    optional(read(vault.reference_feed())),
    optional(read(reference.lastprice({ asset: FUND_ASSET }))),
  ]);
  const openRedemptions = await Promise.all(
    (open ?? []).map(async ({ id, shares }): Promise<OpenRedemption> => {
      const request = await optional(read(desk.request({ id })));
      return {
        id,
        shares,
        readyAt: request ? Number(request.ready_at) : undefined,
        requestedAt: request ? Number(request.requested_at) : undefined,
      };
    }),
  );
  const nav = toNav(prices?.[0]);
  return {
    now: Number(latest.closeTime),
    totalAssets,
    freeLiquidity,
    fundExposure,
    exposureValue: fundExposure !== undefined && nav ? (fundExposure * nav.price) / NAV_SCALE : undefined,
    queueDebt,
    totalSupply,
    cash,
    fundShares,
    params,
    paused,
    nav,
    previousNav: toNav(prices?.[1]),
    referenceFeed,
    referenceNav: toNav(referencePrice ?? undefined),
    openRedemptions,
    gateRemaining,
    deskReserve,
  };
}

export async function readAccount(address: string): Promise<AccountState> {
  const exists = await server.getAccount(address).then(
    () => true,
    () => false,
  );
  if (!exists) return { exists, withdrawals: [] };
  const { vault, fund, usd, kyc } = reader;
  const [verified, usdBalance, fundShares, lpShares, exitCapacity, maxWithdraw, withdrawals] = await Promise.all([
    optional(read(kyc.is_verified({ account: address }))),
    optional(read(usd.balance({ account: address }))),
    optional(read(fund.balance({ account: address }))),
    optional(read(vault.balance({ account: address }))),
    optional(read(vault.exit_capacity({ holder: address }))),
    optional(read(vault.max_withdraw({ owner: address }))),
    readWithdrawals(address),
  ]);
  const lpValue = lpShares ? await optional(read(vault.convert_to_assets({ shares: lpShares }))) : 0n;
  return { exists, verified, usd: usdBalance, fundShares, lpShares, lpValue, exitCapacity, maxWithdraw, withdrawals };
}

/** The unpaid LP withdrawal requests this browser made for `owner`. Paid ones are forgotten. */
async function readWithdrawals(owner: string): Promise<WithdrawalRequest[]> {
  const found = await Promise.all(
    knownWithdrawals(owner).map(async (id) => {
      const request = await optional(read(reader.vault.withdraw_request({ id })));
      if (request === undefined) return undefined;
      if (request === null || request.claimed || request.owner !== owner) {
        forgetWithdrawal(owner, id);
        return undefined;
      }
      const claimable = (await optional(read(reader.vault.is_claimable({ id })))) ?? false;
      return { id, assets: request.assets, claimable };
    }),
  );
  return found.filter((request): request is WithdrawalRequest => request !== undefined);
}
