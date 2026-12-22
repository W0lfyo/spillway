/**
 * The keeper's decisions, as pure functions of what it read on the network:
 * no network access here, so `keeper-plan.test.ts` covers every case.
 */

/**
 * Makes a call that anyone may make. When it fails and `done` shows that
 * someone else made it first, that is no failure: returns undefined.
 */
export async function orDoneByOthers<T>(call: () => Promise<T>, done: () => Promise<boolean>): Promise<T | undefined> {
  try {
    return await call();
  } catch (error) {
    if (await done()) return undefined;
    throw error;
  }
}

/** A desk redemption request, as the keeper needs it. Times are Unix seconds. */
export interface DeskRequest {
  requested_at: bigint;
  ready_at: bigint;
  settled: boolean;
}

/** What the keeper can do now with a redemption the vault waits for. */
export type RedemptionStep =
  | { do: "settle" }
  /** The desk pays it from `readyAt` on. */
  | { do: "wait"; readyAt: number }
  /** Mature, but the desk prices it with a NAV published after the request. */
  | { do: "publish-nav" };

/**
 * The next step for `request` at ledger time `now`, when the fund's last NAV
 * was published at `navAt`. A request the desk already settled can still be
 * collected by the vault.
 */
export function redemptionStep(request: DeskRequest, navAt: number | undefined, now: number): RedemptionStep {
  if (request.settled) return { do: "settle" };
  const readyAt = Number(request.ready_at);
  if (now < readyAt) return { do: "wait", readyAt };
  if (navAt === undefined || navAt <= Number(request.requested_at)) return { do: "publish-nav" };
  return { do: "settle" };
}

/** What the keeper can do now with a redemption sent through an issuer's adapter. */
export type AdapterStep = { do: "wait"; readyAt: number } | { do: "pay" } | { do: "settle" };

/**
 * The next step for a redemption behind an adapter. The simulated operator
 * pays it once it is due (`paid` tells whether it did), then the vault
 * collects the payment.
 */
export function adapterStep(request: DeskRequest, paid: boolean, now: number): AdapterStep {
  if (paid) return { do: "settle" };
  const readyAt = Number(request.ready_at);
  return now < readyAt ? { do: "wait", readyAt } : { do: "pay" };
}

/**
 * Whether to copy a NAV its source published at `sourceAt` to our feed, whose
 * last price is from `copiedAt`. An unchanged NAV is not copied again: our
 * feed's age then shows how old the source's NAV is, and the vault stops
 * exits when the source stops.
 */
export function isNewNav(sourceAt: number, copiedAt: number | undefined): boolean {
  return copiedAt === undefined || sourceAt > copiedAt;
}

/** What the keeper does with the fund shares the vault holds. */
export type SubmissionStep = { do: "nothing-held" } | { do: "gate-used" } | { do: "submit"; shares: bigint };

/** `held` shares against what is `gate` left of the desk's daily gate. */
export function submissionStep(held: bigint, gate: bigint): SubmissionStep {
  if (held <= 0n) return { do: "nothing-held" };
  if (gate <= 0n) return { do: "gate-used" };
  return { do: "submit", shares: held < gate ? held : gate };
}

/**
 * The ledger time until which one run waits to finish the redemptions that
 * mature soon, or undefined when none does within `maxWait` seconds. On this
 * deployment T+1 is one minute, so a run completes the redemption it sends;
 * with a real T+1 the next run does.
 */
export function waitForMaturity(readyTimes: readonly number[], now: number, maxWait: number): number | undefined {
  const soon = readyTimes.filter((readyAt) => readyAt - now <= maxWait);
  return soon.length === 0 ? undefined : Math.max(...soon);
}
