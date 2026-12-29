/**
 * Deploys and wires the dollar fund and its vault. The fund (`dSOFR`,
 * SIMULATED) runs the bytecode of Spiko's SAFO, as the euro one runs
 * eurSAFO's (`spiko-stack.ts`): it is the same bytecode. Two things differ:
 *
 * - its NAV is SAFO's official one, proven from Ethereum by `proven-nav`. No
 *   key can publish a price, so there is no second feed to check it against;
 * - once it is set up, the vault and its adapter have no admin. Nobody can
 *   change the fee, the limits or the feed, or pause the vault.
 *
 * Not affiliated with Spiko. See `docs/decisions/0013-proven-nav.md`.
 */
import { spikoAdapter, spillwayVault } from "@spillway/contracts";
import type { Actor } from "./accounts.ts";
import type { DollarWasmKey } from "./artifacts.ts";
import { deployPay } from "./pay.ts";
import { bringPrice, type Brought, deployProvenNav } from "./proven-nav.ts";
import { type DemoFund, deployFund, deployOperator, type FundConfig, type FundIds, type LiveIds } from "./spiko-stack.ts";
import { DEFAULT_VAULT_PARAMS, ONE } from "./stack.ts";
import { type Journal, send } from "./tx.ts";

export const DOLLAR_FUND: DemoFund = { code: "dSOFR", name: "Demo Dollar Overnight Fund", stablecoin: "ctUSD" };

/**
 * The vault's parameters, fixed at its creation: a fee of 0.05%, and limits
 * for a vault of a million dollars. A NAV may be 7 days old (Saturdays and
 * Sundays not counted) because the price comes only when somebody brings it,
 * and Chainlink writes none on holidays.
 */
export const DOLLAR_VAULT_PARAMS: spillwayVault.VaultParams = {
  ...DEFAULT_VAULT_PARAMS,
  fee_bps: 5,
  max_nav_age: 7n * 24n * 3_600n,
  max_exit_per_tx: 100_000n * ONE,
  max_exit_per_holder_per_day: 200_000n * ONE,
  max_exit_per_day: 500_000n * ONE,
};

export type DollarConfig = Pick<FundConfig, "settlementDelay" | "maxShortfallBps"> & {
  /** How many Ethereum servers must give the same validators when the feed is created. */
  quorum: number;
};

export interface DollarStack {
  ids: FundIds & LiveIds;
  /** The first price of the feed, or the latest one when it already had some. */
  brought: Brought;
}

/** Deploys the dollar fund, its proven NAV, its vault, its simulated operator and `fund-pay`. */
export async function deployDollarStack(
  journal: Journal,
  issuer: Actor,
  wasm: Record<DollarWasmKey, string>,
  config: DollarConfig,
  log = console.log,
): Promise<DollarStack> {
  const oracleOf = (fund: string) => deployProvenNav(journal, issuer, wasm.oracle, fund, config.quorum, log);
  const ids = await deployFund(journal, issuer, DOLLAR_FUND, wasm, { ...config, vaultParams: DOLLAR_VAULT_PARAMS }, oracleOf, log);
  const operator = await deployOperator(journal, issuer, ids, wasm.operator, log);
  const pay = await deployPay(journal, issuer, ids.vault, wasm.pay, log);
  const brought = await bringPrice(journal, issuer, ids.oracle, log);
  return { ids: { ...ids, operator, pay }, brought };
}

/** Gives up the admin role of the vault and of its adapter, for good. Skipped when done. */
export async function renounceAdmin(journal: Journal, admin: Actor, ids: FundIds, log = console.log): Promise<void> {
  for (const [name, client] of [
    ["vault", new spillwayVault.Client(admin.clientOptions(ids.vault))],
    ["adapter", new spikoAdapter.Client(admin.clientOptions(ids.adapter))],
  ] as const) {
    if ((await client.get_admin()).result) await send(journal, `${name}.renounce_admin`, await client.renounce_admin());
    else log(`    = ${name} without an admin: already done`);
  }
}
