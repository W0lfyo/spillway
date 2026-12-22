/**
 * Measures the redemptions of tokenized funds from their public events, as
 * pure functions: `scripts/demand.ts` reads the events, `demand.test.ts`
 * covers the arithmetic.
 */

/** One event of the redemption contract. Shares are raw units. */
export interface RedemptionEvent {
  /** `INIT` when the holder hands the shares over, `EXEC` when the issuer burns them, `CANCEL` when it gives them back. */
  stage: "INIT" | "EXEC" | "CANCEL";
  token: string;
  holder: string;
  shares: bigint;
  /** The request's unique key. */
  salt: string;
  /** Ledger close time, ISO 8601. */
  closedAt: string;
  txHash: string;
}

/** What was redeemed from one fund, or on one day. */
export interface Flow {
  redemptions: number;
  /** Distinct accounts that redeemed. */
  wallets: number;
  shares: bigint;
  /** The middle redemption by size: half are smaller. */
  medianShares: bigint;
  /** The 10 largest redemptions together. */
  top10Shares: bigint;
}

/**
 * The redemptions the issuer executed, once each. A request the issuer
 * cancelled, or whose execution is outside the events read, is not counted.
 */
export function executedRedemptions(events: readonly RedemptionEvent[]): RedemptionEvent[] {
  const byRequest = new Map<string, RedemptionEvent>();
  for (const event of events) {
    if (event.stage !== "EXEC") continue;
    byRequest.set([event.token, event.holder, event.shares, event.salt].join("|"), event);
  }
  return [...byRequest.values()];
}

/** Adds up `redemptions`. */
export function flowOf(redemptions: readonly RedemptionEvent[]): Flow {
  const sizes = redemptions.map((r) => r.shares).sort((a, b) => (a === b ? 0 : a > b ? -1 : 1));
  const sum = (values: readonly bigint[]) => values.reduce((total, value) => total + value, 0n);
  return {
    redemptions: redemptions.length,
    wallets: new Set(redemptions.map((r) => r.holder)).size,
    shares: sum(sizes),
    medianShares: sizes[Math.floor(sizes.length / 2)] ?? 0n,
    top10Shares: sum(sizes.slice(0, 10)),
  };
}

/** The flow of each group of `redemptions`, by `key`. */
export function flowBy(
  redemptions: readonly RedemptionEvent[],
  key: (redemption: RedemptionEvent) => string,
): Map<string, Flow> {
  const groups = new Map<string, RedemptionEvent[]>();
  for (const redemption of redemptions) {
    const group = groups.get(key(redemption));
    if (group) group.push(redemption);
    else groups.set(key(redemption), [redemption]);
  }
  return new Map([...groups].map(([name, group]) => [name, flowOf(group)]));
}

const DAY_MS = 86_400_000;

/** A UTC calendar day of the period measured. */
export interface Day {
  /** `YYYY-MM-DD`. */
  date: string;
  weekend: boolean;
  /** Whether the period covers all of it: the first and last days of a rolling window rarely are. */
  whole: boolean;
}

/** Every UTC day from the day of `from` to the day of `to`, so days without any redemption show too. */
export function daysBetween(from: string, to: string): Day[] {
  const days: Day[] = [];
  const last = to.slice(0, 10);
  for (const day = new Date(`${from.slice(0, 10)}T00:00:00Z`); ; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if (date > last) return days;
    const whole = day.getTime() >= Date.parse(from) && day.getTime() + DAY_MS <= Date.parse(to);
    days.push({ date, weekend: day.getUTCDay() === 0 || day.getUTCDay() === 6, whole });
  }
}

/** The flow of each business day seen in full: a whole day on which some fund was redeemed. */
export function businessDays(redemptions: readonly RedemptionEvent[], days: readonly Day[], token: string): { date: string; flow: Flow }[] {
  const on = (date: string) => redemptions.filter((r) => r.closedAt.startsWith(date));
  return days
    .filter(({ date, whole }) => whole && on(date).length > 0)
    .map(({ date }) => ({ date, flow: flowOf(on(date).filter((r) => r.token === token)) }));
}

/** One movement of fund shares, from the token's own events. Shares are raw units. */
export interface ShareMove {
  kind: "transfer" | "mint" | "burn";
  /** Empty for a mint. */
  from: string;
  /** Empty for a burn. */
  to: string;
  shares: bigint;
  /** Ledger close time, ISO 8601. */
  closedAt: string;
  txHash: string;
}

/** What one account redeemed on one day, when that is more than the issuer pays at once. Shares are raw units. */
export interface LargeOrder {
  account: string;
  /** `YYYY-MM-DD`. */
  date: string;
  shares: bigint;
  /** The part above the limit. */
  above: bigint;
  /** The transactions that handed the shares over. */
  transactions: string[];
}

/**
 * What each account redeemed in a day above `limit` shares, oldest first.
 * Orders less than `slack` above it are left out: accounts that redeem the
 * limit itself end up slightly above when one NAV is used for a whole week.
 */
export function largeOrders(moves: readonly ShareMove[], redemption: string, limit: bigint, slack: bigint): LargeOrder[] {
  const orders = new Map<string, LargeOrder>();
  for (const { kind, from: account, to, shares, closedAt, txHash } of moves) {
    if (kind !== "transfer" || to !== redemption) continue;
    const date = closedAt.slice(0, 10);
    const order = orders.get(`${account}|${date}`) ?? { account, date, shares: 0n, above: 0n, transactions: [] };
    orders.set(`${account}|${date}`, order);
    order.shares += shares;
    order.above = order.shares - limit;
    order.transactions.push(txHash);
  }
  return [...orders.values()].filter(({ above }) => above > slack).sort((x, y) => x.date.localeCompare(y.date));
}

/** The addresses that tell an instant withdrawal from another transfer. */
export interface InstantServiceAddresses {
  /** The contract that receives redeemed shares. */
  redemption: string;
  /** The account that receives what is left once an instant withdrawal is redeemed. */
  hub: string;
}

/** An instant withdrawal that was then redeemed with the fund. */
export interface InstantWithdrawal {
  /** The account in between, which receives the shares and redeems them. */
  account: string;
  startedAt: string;
  redeemedAt: string;
  /** Shares the holder gave. */
  received: bigint;
  /** Shares redeemed: the rest is what the service keeps. */
  redeemed: bigint;
}

/** A service that keeps more than this part of the shares is not recognised: 0.1%. */
const MOST_KEPT = 1_000n;

/**
 * Finds the withdrawals an issuer paid at once and redeemed later. **This is
 * our reading of the events, not something the issuer documents**: a holder
 * sends shares to an account, and that account later redeems the same amount
 * or up to 0.1% less (each redemption is matched once). `started` holds every
 * such transfer of at least `smallest` shares, redeemed yet or not.
 */
export function instantWithdrawals(
  moves: readonly ShareMove[],
  { redemption, hub }: InstantServiceAddresses,
  smallest: bigint,
): { started: ShareMove[]; redeemed: InstantWithdrawal[] } {
  const apart = new Set([redemption, hub]);
  // Accounts that burn shares themselves do something else, such as a move to another chain.
  const burners = new Set(moves.filter((move) => move.kind === "burn").map((move) => move.from));
  const started = moves
    .filter(({ kind, from, to, shares }) => kind === "transfer" && !apart.has(from) && !apart.has(to) && !burners.has(to) && shares >= smallest)
    .sort((a, b) => a.closedAt.localeCompare(b.closedAt));
  const redemptions = new Map<string, ShareMove[]>();
  for (const move of moves) {
    if (move.kind !== "transfer" || move.to !== redemption) continue;
    redemptions.set(move.from, [...(redemptions.get(move.from) ?? []), move]);
  }
  const redeemed: InstantWithdrawal[] = [];
  for (const { to: account, shares, closedAt } of started) {
    const candidates = redemptions.get(account) ?? [];
    const index = candidates.findIndex(
      (move) => move.closedAt > closedAt && move.shares <= shares && (shares - move.shares) * MOST_KEPT <= shares,
    );
    const [match] = index === -1 ? [] : candidates.splice(index, 1);
    if (match) redeemed.push({ account, startedAt: closedAt, redeemedAt: match.closedAt, received: shares, redeemed: match.shares });
  }
  return { started, redeemed };
}

/** The value at `rank` (0 to 1) of `values` once sorted: 0.5 is the median. */
export function quantile(values: readonly number[], rank: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * rank))] ?? 0;
}

/**
 * What the service kept from its clients, in basis points of the amount
 * redeemed. Withdrawals below `smallest` shares are left out of the median:
 * one unit of rounding weighs too much in them.
 */
export function keptBps(withdrawals: readonly InstantWithdrawal[], smallest: bigint): { median: number; average: number; p90: number } {
  const each = withdrawals.filter(({ received }) => received > smallest).map((w) => (Number(w.received - w.redeemed) / Number(w.redeemed)) * 10_000);
  const sum = (key: "received" | "redeemed") => withdrawals.reduce((total, w) => total + w[key], 0n);
  const redeemed = sum("redeemed");
  return {
    median: quantile(each, 0.5),
    average: redeemed === 0n ? 0 : (Number(sum("received") - redeemed) / Number(redeemed)) * 10_000,
    p90: quantile(each, 0.9),
  };
}

const PARIS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", hourCycle: "h23" });

/** When something happened in Paris, where the fund is run: at the weekend, on a weekday outside 9:00 to 18:00, or in office hours. */
export function parisTime(iso: string): "weekend" | "evening or night" | "office hours" {
  const parts = new Map(PARIS.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  const day = parts.get("weekday");
  if (day === "Sat" || day === "Sun") return "weekend";
  const hour = Number(parts.get("hour"));
  return hour >= 9 && hour < 18 ? "office hours" : "evening or night";
}

/** How much of each whole business day's redemptions the shares issued that same day would cover. */
export function sameDayEntries(
  moves: readonly ShareMove[],
  days: readonly Day[],
  redemption: string,
): { date: string; entered: bigint; redeemed: bigint; covered: bigint }[] {
  const sum = (date: string, test: (move: ShareMove) => boolean) =>
    moves.reduce((total, move) => (move.closedAt.startsWith(date) && test(move) ? total + move.shares : total), 0n);
  return days
    .filter(({ whole }) => whole)
    .map(({ date }) => {
      const entered = sum(date, ({ kind }) => kind === "mint");
      const redeemed = sum(date, ({ kind, to }) => kind === "transfer" && to === redemption);
      return { date, entered, redeemed, covered: entered < redeemed ? entered : redeemed };
    })
    .filter(({ redeemed }) => redeemed > 0n);
}

/** What `npm run demand` keeps of one fund's instant withdrawals. Shares are raw units. */
export interface InstantServiceUse {
  /** Redemptions of the fund, and how many of them had been paid at once before. */
  redemptions: number;
  paidAtOnce: number;
  redeemedShares: bigint;
  paidAtOnceShares: bigint;
  /** Different accounts in between. */
  accounts: number;
  /** Instant withdrawals started in the period, redeemed yet or not. */
  started: number;
  startedShares: bigint;
  medianShares: number;
  largestShares: number;
  startedAt: Record<ReturnType<typeof parisTime>, number>;
  keptBps: ReturnType<typeof keptBps>;
  /** Hours from the withdrawal to its redemption: the wait somebody else carried. */
  hoursCarried: { median: number; p90: number };
}

/** Sums up the instant withdrawals of one fund. */
export function instantServiceUse(
  moves: readonly ShareMove[],
  addresses: InstantServiceAddresses,
  { smallest, smallestPriced }: { smallest: bigint; smallestPriced: bigint },
): InstantServiceUse {
  const { started, redeemed } = instantWithdrawals(moves, addresses, smallest);
  const redemptions = moves.filter(({ kind, to }) => kind === "transfer" && to === addresses.redemption);
  const sizes = started.map(({ shares }) => Number(shares));
  const hours = redeemed.map(({ startedAt, redeemedAt }) => (Date.parse(redeemedAt) - Date.parse(startedAt)) / 3_600_000);
  const at = (when: ReturnType<typeof parisTime>) => started.filter(({ closedAt }) => parisTime(closedAt) === when).length;
  const sum = (values: readonly bigint[]) => values.reduce((total, value) => total + value, 0n);
  return {
    redemptions: redemptions.length,
    paidAtOnce: redeemed.length,
    redeemedShares: sum(redemptions.map(({ shares }) => shares)),
    paidAtOnceShares: sum(redeemed.map((w) => w.redeemed)),
    accounts: new Set(redeemed.map(({ account }) => account)).size,
    started: started.length,
    startedShares: sum(started.map(({ shares }) => shares)),
    medianShares: quantile(sizes, 0.5),
    largestShares: quantile(sizes, 1),
    startedAt: { weekend: at("weekend"), "evening or night": at("evening or night"), "office hours": at("office hours") },
    keptBps: keptBps(redeemed, smallestPriced),
    hoursCarried: { median: quantile(hours, 0.5), p90: quantile(hours, 0.9) },
  };
}

/** What a holder's account has of its own on Stellar. */
export interface HolderAccount {
  /** In stroops. */
  xlm: bigint;
  /** Whether another account pays its minimum balance. */
  sponsored: boolean;
  /** Trustlines, offers and data entries. */
  entries: number;
}

/** How many of `accounts` could receive a stablecoin, or pay for a trustline, by themselves. */
export function holderMeans(accounts: readonly HolderAccount[]) {
  const count = (test: (account: HolderAccount) => boolean) => accounts.filter(test).length;
  return {
    accounts: accounts.length,
    withoutXlm: count(({ xlm }) => xlm === 0n),
    sponsored: count(({ sponsored }) => sponsored),
    withoutTrustline: count(({ entries }) => entries === 0),
  };
}

/** Business days in a year, as in `docs/ECONOMICS.md`. */
const BUSINESS_DAYS = 250;

/**
 * The share of a fund's daily redemptions a vault must buy for its LPs to
 * earn as much as by holding the fund: they need `use × days × fee + use ×
 * yield = yield` (`docs/ECONOMICS.md`), and `use × vaultSize` is what must
 * be exited per business day.
 */
export function breakEvenShare(
  vaultSize: number,
  dailyRedemptions: number,
  { fee, fundYield }: { fee: number; fundYield: number },
): number {
  const use = fundYield / (BUSINESS_DAYS * fee + fundYield);
  return (use * vaultSize) / dailyRedemptions;
}
