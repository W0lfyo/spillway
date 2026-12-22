/**
 * Keeps the long-lived testnet deployment (`deployments/testnet.json`)
 * running: `npm run keeper`. CI runs it on a schedule
 * (`.github/workflows/keeper.yml`); anyone can run it by hand.
 *
 * It serves the three vaults of the deployment: the main one (dOVN), the
 * classic-asset one (dGOV) and the one of the fund that runs Spiko's bytecode
 * (dEON). One run completes a whole redemption cycle:
 *   1. publishes the NAV on the two feeds of each vault: the fund's own, and
 *      the reference feed the vault checks it against. For dOVN and dGOV the
 *      NAV is simulated (4% yearly yield, accrued since the last one, when it
 *      is older than `NAV_REFRESH_SECONDS`). For dEON it is eurSAFO's
 *      official NAV, copied from Spiko's feed (Arbitrum One) and from
 *      Chainlink's (Ethereum) when they have a new one. The keeper key holds
 *      the feeds' `publisher` role and nothing else;
 *   2. settles every redemption the desk can pay, and sends the fund shares
 *      the vault bought to the desk, within the desk's daily gate. For dEON,
 *      it first asks the simulated operator to pay (`mock-operator`);
 *   3. waits for the redemptions that mature within `MAX_WAIT_SECONDS` (T+1
 *      is one minute on this deployment), publishes the NAV they are priced
 *      at, and settles them.
 * Settling and submitting are open to anyone: no special right is needed.
 *
 * The keeper key comes from `SPILLWAY_KEEPER_SECRET`, or from the Stellar
 * CLI identity named by `SPILLWAY_KEEPER` (default `spillway-keeper`).
 *
 * Usage: npm run keeper [-- --force-nav]
 */
import { mockOperator } from "@spillway/contracts";
import { Err } from "@stellar/stellar-sdk/contract";
import { type Actor, actorFromKeypair, friendbot } from "./lib/accounts.ts";
import { connectClassic, FUND_CODE, STABLECOIN_CODE } from "./lib/classic.ts";
import { say, waitUntil } from "./lib/demo.ts";
import { type DeploymentRecord, requireDeployment } from "./lib/deployment.ts";
import { errorText } from "./lib/errors.ts";
import { amount, heading } from "./lib/format.ts";
import { adapterStep, isNewNav, orDoneByOthers, redemptionStep, submissionStep, waitForMaturity } from "./lib/keeper-plan.ts";
import { KEEPER_KEY, loadKeypair } from "./lib/keys.ts";
import { explorer, ledgerTime, server } from "./lib/network.ts";
import { EURSAFO_NAV, readPublishedNav } from "./lib/spiko.ts";
import * as spiko from "./lib/spiko-stack.ts";
import { connect, type Contracts, DEFAULT_FUND_APY_BPS, fundAsset, NAV_FEEDS } from "./lib/stack.ts";
import { Journal, send } from "./lib/tx.ts";

/** Publish a new NAV when the last one is at least this old (20 minutes). */
const NAV_REFRESH_SECONDS = 20 * 60;
/** Longest wait for a redemption to mature within one run. */
const MAX_WAIT_SECONDS = 150;

/** One vault of the deployment and what the keeper needs to serve it. */
interface ServedVault {
  /** The fund share's and the stablecoin's symbols, for logs. */
  fund: string;
  usd: string;
  ids: { fund: string; vault: string };
  contracts: Pick<Contracts, "oracle" | "reference" | "vault"> & {
    desk: Pick<Contracts["desk"], "request" | "gate_remaining">;
  };
  /** Decimals of the fund share. */
  decimals: number;
  /** The fund shares the vault holds. */
  heldShares: () => Promise<bigint>;
  /** The operator that pays redemptions, for a fund behind an adapter. */
  operator?: Pick<mockOperator.Client, "is_paid" | "pay">;
}

/** What every step needs: who signs, at which yield the NAV accrues, and the journal. */
interface Run {
  journal: Journal;
  publisher: string;
  apyBps: number;
}

function ago(seconds: number): string {
  if (seconds < 120) return `${seconds}s ago`;
  if (seconds < 7_200) return `${Math.round(seconds / 60)} min ago`;
  return `${(seconds / 3_600).toFixed(1)} h ago`;
}

async function main(): Promise<void> {
  const deployment = requireDeployment();
  const keeper = actorFromKeypair("keeper", loadKeypair(KEEPER_KEY));
  const run: Run = {
    journal: new Journal(),
    publisher: keeper.address,
    apyBps: deployment.settings.fundApyBps ?? DEFAULT_FUND_APY_BPS,
  };

  say(heading("Spillway keeper (Stellar testnet, long-lived deployment)"));
  say(`  keeper ${keeper.address}`);
  if (deployment.keeper && deployment.keeper !== keeper.address) {
    say(`  ! deployments/testnet.json names ${deployment.keeper} as keeper: publishing the NAV will be refused.`);
  }
  await server.getAccount(keeper.address).catch(() => friendbot(keeper.address));

  const vaults = await servedVaults(deployment, keeper);
  const readyTimes: number[] = [];
  for (const served of vaults) {
    say(heading(`${served.fund} vault`));
    say(`  ${explorer.contract(served.ids.vault)}`);
    await publishNavs(run, served, NAV_REFRESH_SECONDS);
    await settleRedemptions(run, served);
    await submitShares(run, served);
    readyTimes.push(...(await openReadyTimes(served)));
  }

  const until = waitForMaturity(readyTimes, await ledgerTime(), MAX_WAIT_SECONDS);
  if (until !== undefined) {
    say(heading("Redemptions that mature during this run"));
    await waitUntil(until);
    for (const served of vaults) {
      if ((await openReadyTimes(served)).length === 0) continue;
      say(`\n  ${served.fund} vault`);
      // The desk pays at a NAV published after the request.
      await publishNavs(run, served, 0);
      await settleRedemptions(run, served);
    }
  }

  for (const served of vaults) await report(served);
  say(`\n${run.journal.records.length} transaction(s) sent.`);
}

/** The vaults of the deployment, with clients acting as `keeper`. */
async function servedVaults(deployment: DeploymentRecord, keeper: Actor): Promise<ServedVault[]> {
  const ids = deployment.contracts;
  const dovn = connect(ids, keeper);
  const vaults: ServedVault[] = [
    {
      fund: "dOVN",
      usd: "tUSD",
      ids,
      contracts: dovn,
      decimals: 7,
      heldShares: async () => (await dovn.fund.balance({ account: ids.vault })).result,
    },
  ];
  if (deployment.classic) {
    const classicIds = deployment.classic.contracts;
    const classic = await connectClassic(classicIds, keeper);
    vaults.push({
      fund: FUND_CODE,
      usd: STABLECOIN_CODE,
      ids: classicIds,
      contracts: classic,
      decimals: 7,
      heldShares: async () => (await classic.fund.balance({ id: classicIds.vault })).result,
    });
  }
  if (deployment.spiko) {
    const spikoIds = deployment.spiko.contracts;
    const [ours, { fund }] = await Promise.all([spiko.connectOurs(spikoIds, keeper), spiko.connectSpiko(spikoIds, keeper)]);
    vaults.push({
      fund: spiko.FUND_CODE,
      usd: spiko.STABLECOIN_CODE,
      ids: spikoIds,
      contracts: { ...ours, desk: ours.adapter },
      decimals: spiko.SHARE_DECIMALS,
      heldShares: async () => (await fund.balance({ account: spikoIds.vault })).result,
      operator: new mockOperator.Client(keeper.clientOptions(spikoIds.operator)),
    });
  }
  return vaults;
}

/** Copies eurSAFO's official NAV to the two feeds, each from its own source, when the source has a new one. */
async function copyNavs(run: Run, { fund, ids, contracts }: ServedVault): Promise<void> {
  const asset = fundAsset(ids);
  say(`  ${fund} NAV (eurSAFO's official one, copied from its two public feeds)`);
  for (const [key, source] of [
    ["oracle", EURSAFO_NAV.spiko],
    ["reference", EURSAFO_NAV.chainlink],
  ] as const) {
    const feed = contracts[key];
    const last = (await feed.lastprice({ asset })).result;
    let nav;
    try {
      nav = await readPublishedNav(source);
    } catch (error) {
      // The next run tries again; meanwhile the vault's NAV age limit applies.
      say(`  ! ${errorText(error)}`);
      continue;
    }
    say(`  ${source.name}: ${amount(nav.price, 6, nav.decimals)}, published ${new Date(nav.updatedAt * 1_000).toISOString()}`);
    if (!isNewNav(nav.updatedAt, last ? Number(last.timestamp) : undefined)) continue;
    await send(
      run.journal,
      `${key}.publish(${fund} ${amount(nav.price, 6, nav.decimals)}, from ${source.name})`,
      await feed.publish({ asset, price: spiko.feedNav(nav), publisher: run.publisher }),
    );
  }
}

/** Publishes the next simulated NAV on each feed whose last one is at least `maxAge` seconds old. */
async function publishNavs(run: Run, served: ServedVault, maxAge: number): Promise<void> {
  if (served.operator) return copyNavs(run, served);
  const { fund, ids, contracts } = served;
  const asset = fundAsset(ids);
  say(`  ${fund} NAV (simulated: the fund's own feed and the reference feed)`);
  for (const { key, name } of NAV_FEEDS) {
    const feed = contracts[key];
    const last = (await feed.lastprice({ asset })).result;
    if (!last) throw new Error(`the ${name} has no NAV for ${fund}: run \`npm run deploy\` first`);
    const age = (await ledgerTime()) - Number(last.timestamp);
    say(`  ${name}: last NAV ${amount(last.price, 7)}, published ${ago(age)}`);
    if (age < maxAge && !process.argv.includes("--force-nav")) continue;
    const { result: nav } = await send(
      run.journal,
      `${key}.publish_accrued(${fund}, ${run.apyBps / 100}% a year)`,
      await feed.publish_accrued({ asset, apy_bps: run.apyBps, publisher: run.publisher }),
    );
    say(`    new NAV ${amount(nav, 7)}`);
  }
}

/** Collects every open redemption the desk can pay now. */
async function settleRedemptions({ journal }: Run, served: ServedVault): Promise<void> {
  const { fund, usd, ids, contracts: c, decimals, operator } = served;
  const text = (shares: bigint) => `${amount(shares, 2, decimals)} ${fund}`;
  const [now, nav, open] = await Promise.all([
    ledgerTime(),
    c.oracle.lastprice({ asset: fundAsset(ids) }),
    c.vault.open_redemptions(),
  ]);
  const navAt = nav.result ? Number(nav.result.timestamp) : undefined;
  if (open.result.length === 0) say("  no redemption open at the desk");
  for (const { id, shares } of open.result) {
    const request = (await c.desk.request({ id })).result;
    if (!request) {
      say(`  ! request #${id} is unknown to the desk`);
      continue;
    }
    const step = operator
      ? adapterStep(request, (await operator.is_paid({ id })).result, now)
      : redemptionStep(request, navAt, now);
    // A visitor of the web app may make the same calls at the same moment.
    if (operator && step.do === "pay") {
      const paid = await orDoneByOthers(
        async () => send(journal, `operator.pay(#${id})`, await operator.pay({ id })),
        async () => (await operator.is_paid({ id })).result,
      );
      say(
        paid
          ? `    the simulated issuer burned the shares of #${id} and paid ${amount(paid.result, 7)} ${usd}`
          : `    request #${id}: a visitor had it paid first`,
      );
    }
    if (step.do === "settle" || step.do === "pay") {
      const settled = await orDoneByOthers(
        async () => send(journal, `vault.settle(#${id})`, await c.vault.settle({ id })),
        async () => !(await c.vault.open_redemptions()).result.some((still) => still.id === id),
      );
      say(
        settled
          ? `    request #${id}: ${text(shares)} redeemed for ${amount(settled.result, 7)} ${usd}`
          : `    request #${id}: a visitor collected it first`,
      );
    } else {
      const why = step.do === "wait" ? `matures in ${step.readyAt - now}s` : "waits for a NAV published after it";
      say(`  request #${id} (${text(shares)}) ${why}`);
    }
  }
}

/** Sends the fund shares the vault holds to the desk, within today's gate. */
async function submitShares({ journal }: Run, served: ServedVault): Promise<void> {
  const { fund, contracts: c, decimals } = served;
  const held = await served.heldShares();
  const step = submissionStep(held, (await c.desk.gate_remaining()).result);
  if (step.do === "nothing-held") {
    say("  the vault holds no fund shares to send");
    return;
  }
  if (step.do === "gate-used") {
    say(`  the vault holds ${amount(held, 2, decimals)} ${fund}, but the desk's daily gate is used up until 00:00 UTC`);
    return;
  }
  const tx = await c.vault.submit_redemptions();
  // The SDK returns a known contract error as an `Err` value instead of throwing.
  const simulated: unknown = tx.result;
  if (simulated instanceof Err) {
    say(`  not submitted: ${(simulated as Err<{ message: string }>).unwrapErr().message}`);
    return;
  }
  const sent = await orDoneByOthers(
    () => send(journal, "vault.submit_redemptions", tx),
    async () => (await served.heldShares()) < held,
  );
  say(sent ? `    desk request #${sent.result}: ${amount(step.shares, 2, decimals)} ${fund}` : "    a visitor sent the shares first");
}

/** When each open redemption of the vault matures (Unix seconds). */
async function openReadyTimes({ contracts: c }: ServedVault): Promise<number[]> {
  const open = (await c.vault.open_redemptions()).result;
  const requests = await Promise.all(open.map(async ({ id }) => (await c.desk.request({ id })).result));
  return requests.flatMap((request) => (request ? [Number(request.ready_at)] : []));
}

async function report({ fund, usd, contracts: c, decimals }: ServedVault): Promise<void> {
  const [total, free, exposure] = await Promise.all([
    c.vault.total_assets(),
    c.vault.free_liquidity(),
    c.vault.fund_exposure(),
  ]);
  say(heading(`${fund} vault after this run`));
  say(`  total assets   ${amount(total.result)} ${usd}`);
  say(`  free liquidity ${amount(free.result)} ${usd}`);
  say(`  fund exposure  ${amount(exposure.result, 2, decimals)} ${fund} (held or at the desk)`);
}

main().catch((error: unknown) => {
  console.error(`\n✖ Keeper failed: ${errorText(error)}`);
  process.exitCode = 1;
});
