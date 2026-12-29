/**
 * Live reads of a fund's vault and of one account, through RPC simulations
 * of view functions. A read that fails (for example a price that a guard
 * blocks) comes back as undefined instead of failing the whole snapshot.
 */
import type { provenNav, spillwayVault } from "@spillway/contracts";
import { type Fund, valueAtNav } from "../funds.ts";
import { ContractError } from "../lib/errors.ts";
import { forgetWithdrawal, knownWithdrawals } from "../lib/storage.ts";
import { type Contracts, navAsset, reader, server, xlmOf } from "./clients.ts";
import { read } from "./tx.ts";

export interface Nav {
  price: bigint;
  /** Unix seconds. */
  timestamp: number;
}

export interface OpenRedemption {
  id: bigint;
  shares: bigint;
  /** Unix seconds from which the issuer pays it. */
  readyAt?: number;
  requestedAt?: number;
  /** For a fund behind an adapter: whether the simulated issuer burned the shares and paid. */
  paid?: boolean;
}

export interface VaultState {
  /** Close time of the latest ledger, Unix seconds. */
  now: number;
  totalAssets?: bigint;
  freeLiquidity?: bigint;
  /** Fund shares the vault holds or has at the issuer, not settled yet. */
  fundExposure?: bigint;
  /** `fundExposure` at the latest NAV, in stablecoin. */
  exposureValue?: bigint;
  queueDebt?: bigint;
  /** spLP supply. */
  totalSupply?: bigint;
  /** Stablecoin held by the vault. */
  cash?: bigint;
  /** Fund shares held by the vault, not yet sent to the issuer. */
  fundShares?: bigint;
  params?: spillwayVault.VaultParams;
  paused?: boolean;
  nav?: Nav;
  previousNav?: Nav;
  /** The reference feed the vault checks the NAV against (null when none is set). */
  referenceFeed?: string | null;
  /** The latest NAV of the reference feed. */
  referenceNav?: Nav;
  /** How the latest NAV was proven, for a proven one. */
  proof?: provenNav.ProofRecord;
  /** Who may change the vault's rules (null: nobody any more). */
  admin?: string | null;
  /** Oldest first. */
  openRedemptions: OpenRedemption[];
  /** Fund shares the issuer's desk still takes today. */
  gateRemaining?: bigint;
  /** The vault's error if it refuses to send the shares it holds now, for example `RedemptionTooSmall`. */
  submitRefusal?: string;
}

export interface AccountState {
  /** Whether the account exists on testnet (funded with XLM). */
  exists: boolean;
  /** Whether the fund's issuer approved it as a holder. */
  approved?: boolean;
  /** Stablecoin balance. */
  cash?: bigint;
  fundShares?: bigint;
  lpShares?: bigint;
  /** Value of `lpShares` at the current share price, in stablecoin. */
  lpValue?: bigint;
  /** Largest exit the vault accepts from this holder now, in stablecoin at NAV. */
  exitCapacity?: bigint;
  /** Largest instant LP withdrawal, in stablecoin. */
  maxWithdraw?: bigint;
  /** Queued LP withdrawals of this account that are not paid yet. */
  withdrawals: WithdrawalRequest[];
}

export interface WithdrawalRequest {
  id: bigint;
  assets: bigint;
  claimable: boolean;
}

/** `promise`'s value, or undefined if it fails. */
async function optional<T>(promise: Promise<T>): Promise<T | undefined> {
  try {
    return await promise;
  } catch {
    return undefined;
  }
}

/** The asset contract's error for an account without a trustline: it holds none of that asset. */
const NO_TRUSTLINE = /Error\(Contract, #13\)/;

/** `account`'s balance of `token`: 0 when it has no trustline for a classic stablecoin yet. */
async function balance(token: Contracts["cash"], account: string): Promise<bigint> {
  try {
    return await read(token.balance({ account }));
  } catch (error) {
    if (error instanceof Error && NO_TRUSTLINE.test(error.message)) return 0n;
    throw error;
  }
}

function toNav(price: { price: bigint; timestamp: bigint } | undefined): Nav | undefined {
  return price ? { price: price.price, timestamp: Number(price.timestamp) } : undefined;
}

/** The vault's error when a call it would refuse is simulated, or undefined when it would accept it. */
async function refusal(call: Promise<unknown>): Promise<string | undefined> {
  try {
    await call;
    return undefined;
  } catch (error) {
    return error instanceof ContractError ? error.code : "Unknown";
  }
}

export async function readVault(fund: Fund): Promise<VaultState> {
  const { vault, share, cash: stablecoin, oracle, reference, proven, desk, issuer } = reader(fund);
  const asset = navAsset(fund);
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
    referenceFeed,
    referencePrice,
    proof,
    admin,
  ] = await Promise.all([
    server.getLatestLedger(),
    optional(read(vault.total_assets())),
    optional(read(vault.free_liquidity())),
    optional(read(vault.fund_exposure())),
    optional(read(vault.queue_debt())),
    optional(read(vault.total_supply())),
    optional(balance(stablecoin, fund.ids.vault)),
    optional(balance(share, fund.ids.vault)),
    optional(read(vault.params())),
    optional(read(vault.paused())),
    optional(read(oracle.prices({ asset, records: 2 }))),
    optional(read(vault.open_redemptions())),
    optional(read(desk.gate_remaining())),
    optional(read(vault.reference_feed())),
    reference && optional(read(reference.lastprice({ asset }))),
    proven && optional(read(proven.last_proof())),
    optional(read(vault.get_admin())),
  ]);
  const [openRedemptions, submitRefusal] = await Promise.all([
    Promise.all(
      (open ?? []).map(async ({ id, shares }): Promise<OpenRedemption> => {
        const [request, paid] = await Promise.all([
          optional(read(desk.request({ id }))),
          issuer.kind === "spiko" ? optional(read(issuer.isPaid(id))) : undefined,
        ]);
        return {
          id,
          shares,
          readyAt: request ? Number(request.ready_at) : undefined,
          requestedAt: request ? Number(request.requested_at) : undefined,
          paid,
        };
      }),
    ),
    fundShares ? refusal(read(vault.submit_redemptions())) : undefined,
  ]);
  const nav = toNav(prices?.[0]);
  return {
    now: Number(latest.closeTime),
    totalAssets,
    freeLiquidity,
    fundExposure,
    exposureValue: fundExposure !== undefined && nav ? valueAtNav(fund, fundExposure, nav.price) : undefined,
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
    proof: proof ?? undefined,
    admin,
    openRedemptions,
    gateRemaining,
    submitRefusal,
  };
}

export async function readAccount(fund: Fund, address: string): Promise<AccountState> {
  const exists = (await xlmOf(address)) !== undefined;
  if (!exists) return { exists, withdrawals: [] };
  const { vault, share, cash: stablecoin, isApproved } = reader(fund);
  const [approved, cash, fundShares, lpShares, exitCapacity, maxWithdraw, withdrawals] = await Promise.all([
    optional(read(isApproved(address))),
    optional(balance(stablecoin, address)),
    optional(balance(share, address)),
    optional(read(vault.balance({ account: address }))),
    optional(read(vault.exit_capacity({ holder: address }))),
    optional(read(vault.max_withdraw({ owner: address }))),
    readWithdrawals(fund, address),
  ]);
  const lpValue = lpShares ? await optional(read(vault.convert_to_assets({ shares: lpShares }))) : 0n;
  return { exists, approved, cash, fundShares, lpShares, lpValue, exitCapacity, maxWithdraw, withdrawals };
}

/** The unpaid LP withdrawal requests this browser made for `owner`. Paid ones are forgotten. */
async function readWithdrawals(fund: Fund, owner: string): Promise<WithdrawalRequest[]> {
  const { vault } = reader(fund);
  const found = await Promise.all(
    knownWithdrawals(owner, fund.key).map(async (id) => {
      const request = await optional(read(vault.withdraw_request({ id })));
      if (request === undefined) return undefined;
      if (request === null || request.claimed || request.owner !== owner) {
        forgetWithdrawal(owner, fund.key, id);
        return undefined;
      }
      const claimable = (await optional(read(vault.is_claimable({ id })))) ?? false;
      return { id, assets: request.assets, claimable };
    }),
  );
  return found.filter((request): request is WithdrawalRequest => request !== undefined);
}
