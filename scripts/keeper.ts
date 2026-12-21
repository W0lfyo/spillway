/**
 * Keeps the long-lived testnet deployment (`deployments/testnet.json`)
 * running: `npm run keeper`. CI runs it on a schedule
 * (`.github/workflows/keeper.yml`); anyone can run it by hand.
 *
 * Each run:
 *   1. publishes the next simulated NAV (the fund's 4% yearly yield,
 *      accrued since the last NAV) on each of the two NAV feeds whose last
 *      NAV is older than `NAV_REFRESH_SECONDS`: the fund's own feed and the
 *      reference feed the vault checks it against. Without it the vault's
 *      NAV guard stops instant exits `max_nav_age` after the last NAV (7
 *      days on this deployment, see `LIVE_VAULT_PARAMS` in
 *      `deploy.ts`). On a real
 *      fund two different parties publish them (the issuer, and for example
 *      the fund administrator); here both are simulated and the keeper key
 *      holds the two feeds' `publisher` role and nothing else;
 *   2. settles every vault redemption the desk can pay (mature, and priced
 *      by a NAV published after the request);
 *   3. sends the fund shares the vault bought to the desk
 *      (`submit_redemptions`), within the desk's daily gate.
 * Steps 2 and 3 are open to anyone: no special right is needed.
 *
 * The keeper key comes from `SPILLWAY_KEEPER_SECRET`, or from the Stellar
 * CLI identity named by `SPILLWAY_KEEPER` (default `spillway-keeper`).
 *
 * Usage: npm run keeper [-- --force-nav]
 */
import { Err } from "@stellar/stellar-sdk/contract";
import { actorFromKeypair, friendbot } from "./lib/accounts.ts";
import { requireDeployment } from "./lib/deployment.ts";
import { amount, heading } from "./lib/format.ts";
import { KEEPER_KEY, loadKeypair } from "./lib/keys.ts";
import { explorer, ledgerTime, server } from "./lib/network.ts";
import { connect, DEFAULT_FUND_APY_BPS, fundAsset, NAV_FEEDS } from "./lib/stack.ts";
import { Journal, send } from "./lib/tx.ts";

/** Publish a new NAV when the last one is at least this old (20 minutes). */
const NAV_REFRESH_SECONDS = 20 * 60;

const say = (line = ""): void => console.log(line);

function ago(seconds: number): string {
  if (seconds < 120) return `${seconds}s ago`;
  if (seconds < 7_200) return `${Math.round(seconds / 60)} min ago`;
  return `${(seconds / 3_600).toFixed(1)} h ago`;
}

async function main(): Promise<void> {
  const deployment = requireDeployment();
  const ids = deployment.contracts;
  const keeper = actorFromKeypair("keeper", loadKeypair(KEEPER_KEY));
  const journal = new Journal();
  const c = connect(ids, keeper);
  const asset = fundAsset(ids);
  const apyBps = deployment.settings.fundApyBps ?? DEFAULT_FUND_APY_BPS;

  say(heading("Spillway keeper (Stellar testnet, long-lived deployment)"));
  say(`  keeper ${keeper.address}`);
  say(`  vault  ${explorer.contract(ids.vault)}`);
  if (deployment.keeper && deployment.keeper !== keeper.address) {
    say(`  ! deployments/testnet.json names ${deployment.keeper} as keeper: publishing the NAV will be refused.`);
  }
  await server.getAccount(keeper.address).catch(() => friendbot(keeper.address));

  // 1. NAV -----------------------------------------------------------------
  say(heading("1/3  NAV feeds (simulated: the fund's own feed and the reference feed)"));
  for (const { key, name } of NAV_FEEDS) {
    const feed = c[key];
    const last = (await feed.lastprice({ asset })).result;
    if (!last) throw new Error(`the ${name} has no NAV for the fund: run \`npm run deploy\` first`);
    const age = (await ledgerTime()) - Number(last.timestamp);
    say(`  ${name}: last NAV ${amount(last.price, 7)}, published ${ago(age)}`);
    if (age >= NAV_REFRESH_SECONDS || process.argv.includes("--force-nav")) {
      const { result: nav } = await send(
        journal,
        `${key}.publish_accrued (${apyBps / 100}% a year)`,
        await feed.publish_accrued({ asset, apy_bps: apyBps, publisher: keeper.address }),
      );
      say(`    new NAV ${amount(nav, 7)}`);
    } else {
      say(`    fresh enough (refreshed after ${NAV_REFRESH_SECONDS / 60} min)`);
    }
  }

  // 2. Settle matured redemptions ------------------------------------------
  say(heading("2/3  Settle matured redemptions"));
  const now = await ledgerTime();
  const nav = (await c.oracle.lastprice({ asset })).result;
  const open = (await c.vault.open_redemptions()).result;
  if (open.length === 0) say("  none open");
  for (const { id, shares } of open) {
    const request = (await c.desk.request({ id })).result;
    if (!request) {
      say(`  ! request #${id} is unknown to the desk`);
      continue;
    }
    const ready = request.settled || now >= Number(request.ready_at);
    const priced = request.settled || (nav !== null && nav.timestamp > request.requested_at);
    if (!ready || !priced) {
      const why = !ready ? `matures in ${Number(request.ready_at) - now}s` : "waits for a NAV published after it";
      say(`  request #${id} (${amount(shares)} dOVN) ${why}`);
      continue;
    }
    const { result: payout } = await send(journal, `vault.settle(#${id})`, await c.vault.settle({ id }));
    say(`  request #${id}: ${amount(shares)} dOVN redeemed for ${amount(payout, 7)} tUSD`);
  }

  // 3. Submit the vault's fund shares --------------------------------------
  say(heading("3/3  Send the vault's fund shares to the desk"));
  const held = (await c.fund.balance({ account: ids.vault })).result;
  const gate = (await c.desk.gate_remaining()).result;
  if (held === 0n) {
    say("  the vault holds no fund shares");
  } else if (gate === 0n) {
    say(`  the vault holds ${amount(held)} dOVN, but the desk's daily gate is used up: next run`);
  } else {
    const tx = await c.vault.submit_redemptions();
    // The SDK returns a known contract error as an `Err` value instead of throwing.
    const simulated: unknown = tx.result;
    if (simulated instanceof Err) {
      say(`  not submitted: ${(simulated as Err<{ message: string }>).unwrapErr().message}`);
    } else {
      const { result: id } = await send(journal, "vault.submit_redemptions", tx);
      say(`  desk request #${id}: ${amount(held < gate ? held : gate)} dOVN, settled by a later run`);
    }
  }

  // Summary ----------------------------------------------------------------
  say(heading("Vault"));
  const [total, free, exposure] = await Promise.all([
    c.vault.total_assets(),
    c.vault.free_liquidity(),
    c.vault.fund_exposure(),
  ]);
  say(`  total assets   ${amount(total.result)} tUSD`);
  say(`  free liquidity ${amount(free.result)} tUSD`);
  say(`  fund exposure  ${amount(exposure.result)} dOVN (held or at the desk)`);
  say(`\n${journal.records.length} transaction(s) sent.`);
}

main().catch((error: unknown) => {
  console.error(`\n✖ Keeper failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
