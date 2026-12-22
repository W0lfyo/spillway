/** The vault's NAV guards, recomputed from what the app read, for display. The vault itself decides. */
import type { Fund } from "../funds.ts";
import type { VaultState } from "../stellar/reads.ts";
import { gapBps } from "./format.ts";

const DAY = 86_400;
const WEEK = 7 * DAY;
/** 1 January 1970 was a Thursday: the first Saturday starts two days later. */
const FIRST_SATURDAY = 2 * DAY;

/** Seconds of Saturdays and Sundays (UTC) between the Unix epoch and `t`. */
function weekendTime(t: number): number {
  const thisWeek = Math.min(Math.max((t % WEEK) - FIRST_SATURDAY, 0), 2 * DAY);
  return Math.floor(t / WEEK) * 2 * DAY + thisWeek;
}

/** Seconds between `from` and `to`, without Saturdays and Sundays (UTC). */
export function weekdaySeconds(from: number, to: number): number {
  return Math.max(0, to - from - (weekendTime(to) - weekendTime(from)));
}

/** One reading against its limit. `ok` is undefined until both are known. */
export interface Reading {
  value?: number;
  limit?: number;
  ok?: boolean;
}

export interface GuardReadings {
  /** Seconds since the fund's NAV was published. */
  navAge: Reading;
  /** Change from the previous NAV, in basis points. */
  navMove: Reading;
  /** Seconds since the second feed's NAV was published. */
  referenceAge: Reading;
  /** Gap between the two NAVs, in basis points. */
  navGap: Reading;
}

export function guardReadings(fund: Fund, vault?: VaultState): GuardReadings {
  const { params, nav, previousNav, referenceNav, now } = vault ?? {};
  const maxAge = params ? Number(params.max_nav_age) : undefined;
  const age = (published?: number): Reading => {
    if (published === undefined || now === undefined) return { limit: maxAge };
    const counted = fund.navAgeSkipsWeekends ? weekdaySeconds(published, now) : now - published;
    return { value: now - published, limit: maxAge, ok: maxAge === undefined ? undefined : counted <= maxAge };
  };
  const gap = (price?: bigint, base?: bigint, limit?: number): Reading => {
    if (price === undefined || base === undefined) return { limit };
    const value = gapBps(price, base);
    return { value, limit, ok: limit === undefined ? undefined : value <= limit };
  };
  return {
    navAge: age(nav?.timestamp),
    navMove: gap(nav?.price, previousNav?.price, params?.max_nav_jump_bps),
    referenceAge: age(referenceNav?.timestamp),
    navGap: gap(nav?.price, referenceNav?.price, params?.max_nav_divergence_bps),
  };
}
