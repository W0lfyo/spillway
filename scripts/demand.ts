/**
 * How much do holders of tokenized funds redeem on Stellar today? Reads it
 * from Stellar MAINNET, without any key: `npm run demand`.
 *
 * Every Spiko fund on Stellar sends its redemptions to one contract, which
 * emits an event when a holder hands shares over and another when the issuer
 * burns them. This script reads the events a public RPC still has (7 days),
 * adds them up by fund and by day, and prints the result. What the numbers
 * show, and what they do not: `docs/DEMAND.md`.
 *
 * Usage: npm run demand [-- --json <file>]
 */
import { writeFileSync } from "node:fs";
import { Networks, type rpc, scValToNative } from "@stellar/stellar-sdk";
import { type AssembledTransaction, Client as ContractClient } from "@stellar/stellar-sdk/contract";
import { breakEvenShare, daysBetween, executedRedemptions, flowBy, flowOf, type RedemptionEvent } from "./lib/demand.ts";
import { say } from "./lib/demo.ts";
import { errorText } from "./lib/errors.ts";
import { amount, heading } from "./lib/format.ts";
import { DEFAULT_FUND_APY_BPS, DEFAULT_VAULT_PARAMS } from "./lib/stack.ts";
import {
  EURSAFO,
  EURSAFO_NAV,
  MAINNET_RPC_URL,
  mainnet,
  mainnetExplorer,
  readPublishedNav,
  SPIKO_REDEMPTION,
} from "./lib/spiko.ts";

/** Every Spiko fund share has 5 decimals. */
const SHARE_DECIMALS = 5;
/** Ledgers skipped at the start of the RPC's window, which moves on while we read. */
const WINDOW_MARGIN = 60;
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

/** Reads every event of the redemption contract the RPC still has. */
async function readEvents(): Promise<{ events: RedemptionEvent[]; from: number; to: number }> {
  const { oldestLedger, latestLedger } = await mainnet.getHealth();
  const filters: rpc.Api.EventFilter[] = [{ type: "contract", contractIds: [SPIKO_REDEMPTION] }];
  const from = oldestLedger + WINDOW_MARGIN;
  const events: RedemptionEvent[] = [];
  let page = await mainnet.getEvents({ startLedger: from, filters, limit: 1_000 });
  for (;;) {
    events.push(...page.events.map(decode).filter((event) => event !== undefined));
    // A cursor starts with the ledger it stopped at, in the high 32 bits.
    const reached = Number(BigInt(page.cursor.split("-")[0] ?? "0") >> 32n);
    if (reached >= latestLedger) return { events, from, to: latestLedger };
    page = await mainnet.getEvents({ cursor: page.cursor, filters, limit: 1_000 });
  }
}

/** Name, symbol and supply of a fund token. */
async function readFund(contractId: string) {
  const token = await ContractClient.from<FundToken>({
    contractId,
    rpcUrl: MAINNET_RPC_URL,
    networkPassphrase: Networks.PUBLIC,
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
  const { events, from, to } = await readEvents();
  const redemptions = executedRedemptions(events);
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
  const funds = await Promise.all([...byFund].map(async ([id, flow]) => ({ ...(await readFund(id)), flow })));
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
  const euros = (Number(eur.flow.shares) / 10 ** SHARE_DECIMALS) * navValue;
  const businessDays = days.filter((day) => day.flow.redemptions > 0).length;
  const share = breakEvenShare(EXAMPLE_VAULT, euros / businessDays, {
    fee: DEFAULT_VAULT_PARAMS.fee_bps / 10_000,
    fundYield: DEFAULT_FUND_APY_BPS / 10_000,
  });
  const million = (value: number) => `€${(value / 1e6).toFixed(1)}M`;
  say(heading("The largest fund, eurSAFO, in euros"));
  say(`  NAV ${navValue} (${EURSAFO_NAV.spiko.name}, ${new Date(nav.updatedAt * 1_000).toISOString()})`);
  say(`  redeemed ${million(euros)} over ${businessDays} days with redemptions: ${million(euros / businessDays)} a day`);
  say(`  median redemption ${shares(eur.flow.medianShares)} shares; the 10 largest are ${percent(eur.flow.top10Shares, eur.flow.shares)}% of the total`);
  say(`  a ${million(EXAMPLE_VAULT)} Spillway vault breaks even for its LPs with ${(share * 100).toFixed(1)}% of that flow`);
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
