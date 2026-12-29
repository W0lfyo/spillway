/**
 * How much do holders of tokenized funds redeem on Stellar today? Reads it
 * from Stellar MAINNET, without any key: `npm run demand`.
 *
 * Every Spiko fund on Stellar sends its redemptions to one contract, which
 * emits an event when a holder hands shares over and another when the issuer
 * burns them. This script reads the events a public RPC still has (7 days),
 * adds them up by fund and by day, finds the withdrawals that had been paid
 * at once before (when, at what price), looks at what the accounts that
 * redeemed hold of their own, and prints the result. What the numbers show,
 * and what they do not: `docs/DEMAND.md`.
 *
 * Usage: npm run demand [-- --json <file>]
 */
import { writeFileSync } from "node:fs";
import { errorText } from "@spillway/contracts/patience";
import { Keypair, Networks, type rpc, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { type AssembledTransaction, Client as ContractClient } from "@stellar/stellar-sdk/contract";
import {
  breakEvenShare,
  businessDays,
  daysBetween,
  executedRedemptions,
  flowBy,
  flowOf,
  type HolderAccount,
  holderMeans,
  instantServiceUse,
  largeOrders,
  type RedemptionEvent,
  sameDayEntries,
  type ShareMove,
} from "./lib/demand.ts";
import { say } from "./lib/demo.ts";
import { amount, heading } from "./lib/format.ts";
import { DEFAULT_VAULT_PARAMS } from "./lib/stack.ts";
import {
  EURSAFO,
  EURSAFO_NAV,
  EURSAFO_YIELD,
  MAINNET_RPC_URL,
  mainnet,
  mainnetExplorer,
  readPublishedNav,
  SAFO,
  SAFO_NAV,
  SPIKO_INSTANT_HUB,
  SPIKO_INSTANT_LIMIT,
  SPIKO_REDEMPTION,
} from "./lib/spiko.ts";

/** Every Spiko fund share has 5 decimals. */
const SHARE_DECIMALS = 5;
/** Ledgers skipped at the start of the RPC's window, which moves on while we read. */
const WINDOW_MARGIN = 60;
/** Ledger entries a public RPC returns per request. */
const ENTRIES_PER_REQUEST = 200;
/** The period is read in this many parts at the same time. */
const PARTS = 4;
/** Contracts a public RPC accepts in one event filter. */
const CONTRACTS_PER_FILTER = 5;
/** Transfers below one share are not counted as withdrawals. */
const SMALLEST_WITHDRAWAL = 10n ** BigInt(SHARE_DECIMALS);
/** Below 1,000 shares, one unit of rounding hides the price of a withdrawal. */
const SMALLEST_PRICED = 1_000n * SMALLEST_WITHDRAWAL;
/** Orders less than 1,000 shares above the issuer's limit are at the limit. */
const LIMIT_SLACK = 1_000n * SMALLEST_WITHDRAWAL;
/** The vault size used for the break-even comparison, in euros. */
const EXAMPLE_VAULT = 10_000_000;

/** The read-only methods of a fund token this script calls. */
interface FundToken {
  symbol: () => Promise<AssembledTransaction<string>>;
  name: () => Promise<AssembledTransaction<string>>;
  decimals: () => Promise<AssembledTransaction<number>>;
  total_supply: () => Promise<AssembledTransaction<bigint>>;
}

/** Decodes one event of the redemption contract, or returns undefined for another kind of event. */
function decode(event: rpc.Api.EventResponse): RedemptionEvent | undefined {
  const [name, stage] = event.topic.map((topic) => scValToNative(topic) as unknown);
  if (name !== "REDEEM" || (stage !== "INIT" && stage !== "EXEC" && stage !== "CANCEL")) return undefined;
  const [token, holder, shares, salt] = scValToNative(event.value) as [string, string, bigint, string];
  return { stage, token, holder, shares, salt, closedAt: event.ledgerClosedAt, txHash: event.txHash };
}

/** Decodes a transfer, an issue or a burn of fund shares, or returns undefined for another kind of event. */
function decodeMove(event: rpc.Api.EventResponse): (ShareMove & { token: string }) | undefined {
  const [kind, first, second] = event.topic.map((topic) => scValToNative(topic) as unknown) as [string, string, string?];
  if (kind !== "transfer" && kind !== "mint" && kind !== "burn") return undefined;
  // A transfer to a muxed address carries a map instead of the amount alone.
  const value = scValToNative(event.value) as bigint | { amount: bigint };
  return {
    kind,
    token: event.contractId?.toString() ?? "",
    from: kind === "mint" ? "" : first,
    to: kind === "mint" ? first : kind === "burn" ? "" : (second ?? ""),
    shares: typeof value === "bigint" ? value : value.amount,
    closedAt: event.ledgerClosedAt,
    txHash: event.txHash,
  };
}

/** The ledgers the RPC still has events for. */
async function readWindow(): Promise<{ from: number; to: number }> {
  const { oldestLedger, latestLedger } = await mainnet.getHealth();
  return { from: oldestLedger + WINDOW_MARGIN, to: latestLedger };
}

/** Reads every event of `contractIds` between two ledgers, in order, and decodes the ones `read` knows. */
async function readEvents<T>(
  contractIds: readonly string[],
  { from, to }: { from: number; to: number },
  read: (event: rpc.Api.EventResponse) => T | undefined,
): Promise<T[]> {
  const filters: rpc.Api.EventFilter[] = [];
  for (let i = 0; i < contractIds.length; i += CONTRACTS_PER_FILTER) {
    filters.push({ type: "contract", contractIds: contractIds.slice(i, i + CONTRACTS_PER_FILTER) });
  }
  const size = Math.ceil((to + 1 - from) / PARTS);
  const readPart = async (start: number, end: number): Promise<T[]> => {
    const events: T[] = [];
    let page = await mainnet.getEvents({ startLedger: start, endLedger: end, filters, limit: 1_000 });
    for (;;) {
      events.push(...page.events.filter((event) => event.ledger < end).map(read).filter((event) => event !== undefined));
      // A cursor starts with the ledger it stopped at, in the high 32 bits.
      const reached = Number(BigInt(page.cursor.split("-")[0] ?? "0") >> 32n);
      if (reached >= end - 1) return events;
      page = await mainnet.getEvents({ cursor: page.cursor, filters, limit: 1_000 });
    }
  };
  const starts = Array.from({ length: PARTS }, (_, i) => from + i * size).filter((start) => start <= to);
  return (await Promise.all(starts.map((start) => readPart(start, Math.min(start + size, to + 1))))).flat();
}

/** Reads the accounts among `holders`, without the ones that no longer exist. */
async function readAccounts(holders: readonly string[]): Promise<HolderAccount[]> {
  const keys = holders
    .filter((holder) => StrKey.isValidEd25519PublicKey(holder))
    .map((holder) => xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(holder).xdrAccountId() })));
  const accounts: HolderAccount[] = [];
  for (let i = 0; i < keys.length; i += ENTRIES_PER_REQUEST) {
    const { entries } = await mainnet.getLedgerEntries(...keys.slice(i, i + ENTRIES_PER_REQUEST));
    for (const { val } of entries) {
      if (val.type !== "account") continue;
      const { balance, numSubEntries, signers, ext } = val.account;
      const sponsoredReserves = ext.type === "v1" && ext.v1.ext.type === "v2" ? ext.v1.ext.v2.numSponsored : 0;
      // An account's own minimum balance is two reserves.
      accounts.push({ xlm: balance, sponsored: sponsoredReserves >= 2, entries: numSubEntries - signers.length });
    }
  }
  return accounts;
}

/** Name, symbol and supply of a fund token. */
async function readFund(contractId: string) {
  const token = await ContractClient.from<FundToken>({
    contractId,
    rpcUrl: MAINNET_RPC_URL,
    networkPassphrase: Networks.PUBLIC,
    server: mainnet,
  });
  const [symbol, name, decimals, supply] = await Promise.all([
    token.symbol(),
    token.name(),
    token.decimals(),
    token.total_supply(),
  ]);
  if (decimals.result !== SHARE_DECIMALS) throw new Error(`${symbol.result} has ${decimals.result} decimals`);
  return { contractId, symbol: symbol.result, name: name.result, supply: supply.result };
}

const shares = (value: bigint) => amount(value / 10n ** BigInt(SHARE_DECIMALS), 0, 0);
const percent = (part: bigint, whole: bigint) => (whole === 0n ? 0 : Number((part * 10_000n) / whole) / 100);

async function main(): Promise<void> {
  say(heading("Redemptions of Spiko's tokenized funds on Stellar MAINNET (read-only)"));
  say(`  redemption contract ${mainnetExplorer.contract(SPIKO_REDEMPTION)}`);
  const { from, to } = await readWindow();
  const redemptions = executedRedemptions(await readEvents([SPIKO_REDEMPTION], { from, to }, decode));
  const first = await mainnet.getLedgers({ startLedger: from, pagination: { limit: 1 } });
  const start = new Date(Number(first.ledgers[0]?.ledgerCloseTime ?? 0) * 1_000).toISOString();
  const end = new Date(first.latestLedgerCloseTime * 1_000).toISOString();
  say(`  ledgers ${from} to ${to}, ${start} to ${end}`);

  const total = flowOf(redemptions);
  say(`\n  ${amount(BigInt(total.redemptions), 0, 0)} redemptions by ${amount(BigInt(total.wallets), 0, 0)} different accounts`);

  say(heading("By day (UTC), all funds"));
  const byDay = flowBy(redemptions, (r) => r.closedAt.slice(0, 10));
  const days = daysBetween(start, end).map((day) => ({ ...day, flow: byDay.get(day.date) ?? flowOf([]) }));
  for (const { date, weekend, flow } of days) {
    say(`  ${date}${weekend ? "  weekend" : "         "}  ${String(flow.redemptions).padStart(5)} redemptions`);
  }

  say(heading("By fund (shares are not added up across funds: their currencies differ)"));
  const byFund = flowBy(redemptions, (r) => r.token);
  const [funds, moves] = await Promise.all([
    Promise.all([...byFund].map(async ([id, flow]) => ({ ...(await readFund(id)), flow }))),
    readEvents([...byFund.keys()], { from, to }, decodeMove),
  ]);
  funds.sort((a, b) => b.flow.redemptions - a.flow.redemptions);
  for (const { symbol, supply, flow } of funds) {
    say(
      `  ${symbol.padEnd(9)} ${String(flow.redemptions).padStart(5)} redemptions, ${String(flow.wallets).padStart(5)} accounts, ` +
        `${shares(flow.shares).padStart(12)} shares = ${percent(flow.shares, supply)}% of the fund`,
    );
  }

  const eur = funds.find((fund) => fund.contractId === EURSAFO);
  if (!eur) throw new Error("no eurSAFO redemption in the period");
  const nav = await readPublishedNav(EURSAFO_NAV.spiko);
  const navValue = Number(nav.price) / 10 ** nav.decimals;
  const inEuros = (value: bigint) => (Number(value) / 10 ** SHARE_DECIMALS) * navValue;
  const million = (value: number) => `€${(value / 1e6).toFixed(1)}M`;
  say(heading("The largest fund, eurSAFO, in euros"));
  say(`  NAV ${navValue} (${EURSAFO_NAV.spiko.name}, ${new Date(nav.updatedAt * 1_000).toISOString()}), size ${million(inEuros(eur.supply))}`);
  say(`  redeemed ${million(inEuros(eur.flow.shares))} in the whole period`);
  say(`  median redemption ${shares(eur.flow.medianShares)} shares; the 10 largest are ${percent(eur.flow.top10Shares, eur.flow.shares)}% of the total`);
  const limit = BigInt(Math.round((SPIKO_INSTANT_LIMIT / navValue) * 10 ** SHARE_DECIMALS));
  const large = largeOrders(moves.filter((move) => move.token === EURSAFO), SPIKO_REDEMPTION, limit, LIMIT_SLACK);
  const above = large.reduce((sum, order) => sum + order.above, 0n);
  say(`  above the ${amount(BigInt(SPIKO_INSTANT_LIMIT), 0, 0)} euros a day Spiko pays at once for free: ${million(inEuros(above))}, ${percent(above, eur.flow.shares)}% of the total, by ${new Set(large.map(({ account }) => account)).size} accounts`);
  const daily = businessDays(redemptions, days, EURSAFO).map(({ date, flow }) => ({ date, euros: inEuros(flow.shares) }));
  if (daily.length > 0) {
    const average = daily.reduce((sum, day) => sum + day.euros, 0) / daily.length;
    const share = breakEvenShare(EXAMPLE_VAULT, average, {
      fee: DEFAULT_VAULT_PARAMS.fee_bps / 10_000,
      fundYield: EURSAFO_YIELD,
    });
    say(`  business days seen in full: ${daily.map((day) => `${day.date.slice(5)} ${million(day.euros)}`).join(", ")}`);
    say(`  average ${million(average)} a day: a ${million(EXAMPLE_VAULT)} Spillway vault breaks even for its LPs with ${(share * 100).toFixed(1)}% of it`);
  }

  const usd = funds.find((fund) => fund.contractId === SAFO);
  const usdNav = await readPublishedNav(SAFO_NAV);
  const usdNavValue = Number(usdNav.price) / 10 ** usdNav.decimals;
  // Without a free limit and its tolerance, every order counts: the issuer pays no dollar holder at once.
  const usdOrders = largeOrders(moves.filter((move) => move.token === SAFO), SPIKO_REDEMPTION, 0n, 0n);
  if (usd) {
    const inDollars = (value: bigint) => (Number(value) / 10 ** SHARE_DECIMALS) * usdNavValue;
    say(heading("The dollar fund, SAFO"));
    say(`  NAV ${usdNavValue} (${SAFO_NAV.name}, ${new Date(usdNav.updatedAt * 1_000).toISOString()}), size $${(inDollars(usd.supply) / 1e6).toFixed(1)}M`);
    say(`  redeemed $${(inDollars(usd.flow.shares) / 1e6).toFixed(2)}M in the whole period, by ${usdOrders.length} accounts and days; what a vault could have paid: npm run replay`);
  }

  say(heading("Withdrawals paid at once, then redeemed (our reading of the transfers, see docs/DEMAND.md)"));
  const service = funds.map(({ contractId, symbol }) => ({
    symbol,
    use: instantServiceUse(
      moves.filter((move) => move.token === contractId),
      { redemption: SPIKO_REDEMPTION, hub: SPIKO_INSTANT_HUB },
      { smallest: SMALLEST_WITHDRAWAL, smallestPriced: SMALLEST_PRICED },
    ),
  }));
  for (const { symbol, use } of service) {
    say(`  ${symbol.padEnd(9)} ${String(use.paidAtOnce).padStart(5)} of ${String(use.redemptions).padStart(5)} redemptions had been paid at once`);
  }
  const eurUse = service.find(({ symbol }) => symbol === eur.symbol)?.use;
  if (eurUse && eurUse.started > 0) {
    const inEurosNumber = (value: number) => amount(BigInt(Math.round((value / 10 ** SHARE_DECIMALS) * navValue)), 0, 0);
    const { startedAt, keptBps: kept, hoursCarried } = eurUse;
    const outside = startedAt.weekend + startedAt["evening or night"];
    say(`  eurSAFO: ${amount(BigInt(eurUse.started), 0, 0)} started, ${million(inEuros(eurUse.startedShares))}; half are under €${inEurosNumber(eurUse.medianShares)}, the largest is €${inEurosNumber(eurUse.largestShares)}`);
    say(`  ${((100 * outside) / eurUse.started).toFixed(0)}% started outside office hours in Paris, ${startedAt.weekend} of them at the weekend`);
    say(`  somebody carried the wait for ${hoursCarried.median.toFixed(1)} h (median), ${hoursCarried.p90.toFixed(1)} h for one in ten`);
    say(`  the service kept ${kept.median.toFixed(2)} basis points (median), ${kept.average.toFixed(2)} on average; Spillway's fee is ${DEFAULT_VAULT_PARAMS.fee_bps}`);
  }
  const entries = sameDayEntries(moves.filter((move) => move.token === EURSAFO), days, SPIKO_REDEMPTION);
  if (entries.length > 0) {
    const sum = (key: "covered" | "redeemed") => entries.reduce((sumOf, day) => sumOf + day[key], 0n);
    say(`  shares issued the same day cover ${percent(sum("covered"), sum("redeemed")).toFixed(0)}% of eurSAFO's redemptions (${entries.length} whole business days)`);
  }

  say(heading("The accounts that redeemed, now"));
  const means = holderMeans(await readAccounts([...new Set(redemptions.map((r) => r.holder))]));
  const part = (value: number) => `${amount(BigInt(value), 0, 0)} (${((100 * value) / means.accounts).toFixed(0)}%)`;
  say(`  ${amount(BigInt(means.accounts), 0, 0)} accounts: ${part(means.withoutXlm)} hold no XLM at all, ${part(means.sponsored)} have their reserve paid by another account,`);
  say(`  ${part(means.withoutTrustline)} have no trustline, so they cannot receive a stablecoin yet`);
  say("\n  What this shows and what it does not: docs/DEMAND.md");

  const fileFlag = process.argv.indexOf("--json");
  const file = fileFlag === -1 ? undefined : process.argv[fileFlag + 1];
  if (file === undefined) return;
  const latest = redemptions.at(-1);
  const record = {
    source: `getEvents of ${MAINNET_RPC_URL}`,
    contract: SPIKO_REDEMPTION,
    ledgers: { from, to },
    period: { from: start, to: end },
    redemptions: total.redemptions,
    accounts: total.wallets,
    accountsNow: means,
    days: days.map(({ date, flow }) => ({ date, redemptions: flow.redemptions })),
    funds: funds.map(({ contractId, symbol, name, supply, flow }) => ({
      contract: contractId,
      symbol,
      name,
      supply,
      redemptions: flow.redemptions,
      accounts: flow.wallets,
      shares: flow.shares,
      medianShares: flow.medianShares,
      top10Shares: flow.top10Shares,
    })),
    paidAtOnce: Object.fromEntries(service.map(({ symbol, use }) => [symbol, use])),
    eurSafoLargeOrders: { limitEuros: SPIKO_INSTANT_LIMIT, orders: large.map(({ account: _account, ...order }) => order) },
    safoOrders: usdOrders.map(({ date, shares: redeemed, transactions }) => ({ date, shares: redeemed, transactions })),
    safoNav: { value: usdNavValue, source: SAFO_NAV.name, updatedAt: new Date(usdNav.updatedAt * 1_000).toISOString() },
    eurSafoSameDayEntries: entries,
    eurSafoNav: { value: navValue, source: EURSAFO_NAV.spiko, updatedAt: new Date(nav.updatedAt * 1_000).toISOString() },
    lastExecution: latest && { transaction: latest.txHash, closedAt: latest.closedAt },
  };
  writeFileSync(file, `${JSON.stringify(record, (_key, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2)}\n`);
  say(`\n  written to ${file}`);
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${errorText(error)}`);
  console.error("  Public mainnet RPCs limit requests: running it again usually works, or set STELLAR_MAINNET_RPC_URL.");
  process.exitCode = 1;
});
