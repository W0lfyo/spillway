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

/** What the accounts that redeemed more than `limit` shares in a day redeemed, and how much of it is above the limit. */
export function aboveDailyLimit(
  redemptions: readonly RedemptionEvent[],
  limit: bigint,
): { accounts: number; shares: bigint; above: bigint } {
  const perAccountDay = flowBy(redemptions, ({ holder, closedAt }) => `${holder}|${closedAt.slice(0, 10)}`);
  const large = [...perAccountDay].filter(([, flow]) => flow.shares > limit);
  return {
    accounts: new Set(large.map(([key]) => key.split("|")[0])).size,
    shares: large.reduce((sum, [, flow]) => sum + flow.shares, 0n),
    above: large.reduce((sum, [, flow]) => sum + flow.shares - limit, 0n),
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
