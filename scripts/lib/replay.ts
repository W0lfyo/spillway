/**
 * What a vault would have done with orders that really took place, as pure
 * functions: `scripts/replay.ts` reads the orders, `replay.test.ts` covers the
 * arithmetic. It answers "how much could a vault of this size have paid", not
 * "how many holders would have used it": it assumes that all of them do.
 */

/** What holders want to sell on one business day, in the fund's currency at NAV, in the order they came. */
export interface OrderDay {
  /** `YYYY-MM-DD`. */
  date: string;
  orders: readonly number[];
}

/** Every fund share of Spiko has 5 decimals. */
const SHARE_UNITS = 100_000;

/** Orders counted in raw share units, as days of amounts at `nav`, in the order the chain has them. */
export function ordersByDay(orders: readonly { date: string; shares: bigint }[], nav: number): OrderDay[] {
  const days = new Map<string, number[]>();
  for (const { date, shares } of orders) {
    days.set(date, [...(days.get(date) ?? []), (Number(shares) / SHARE_UNITS) * nav]);
  }
  return [...days].map(([date, amounts]) => ({ date, orders: amounts }));
}

export interface VaultTerms {
  /** Cash of the LPs at the start. */
  size: number;
  /** Exit fee, as a fraction. */
  fee: number;
  /** The fund's yearly yield, as a fraction: the vault earns it on the shares it waits for. */
  fundYield: number;
  /**
   * Whether the issuer's money for one day's shares is there for the sales of
   * the next business day. The chain does not tell at what time holders ask.
   */
  paidInTime: boolean;
  /** The most it buys of one order, and in one day. Without them, only its cash limits it. */
  caps?: { perSale: number; perDay: number };
}

export interface Replay {
  /** Orders paid in full, out of all of them. */
  paidInFull: number;
  orders: number;
  /** Value of the shares bought, and of all the orders. */
  bought: number;
  asked: number;
  /** The day on which the smallest part was bought. */
  worstDay: { date: string; part: number };
  /** Days on which an order was not bought in full. */
  shortDays: number;
  /** What the LPs earned once everything is paid: the fees, and the yield on the shares they carried. */
  earned: { fees: number; fundYield: number };
}

const DAY_MS = 86_400_000;

/** Nights from one date to another. */
const nights = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/** The business day after `date`, bank holidays aside. */
export function nextBusinessDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  do day.setUTCDate(day.getUTCDate() + 1);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6);
  return day.toISOString().slice(0, 10);
}

/**
 * Plays `days` against a vault. It pays each order as long as it has cash,
 * and room under its caps, and the last one in part. The shares it bought go to the issuer the same
 * day and are paid the next business day, with the fund's yield in between.
 */
export function replay(days: readonly OrderDay[], { size, fee, fundYield, paidInTime, caps }: VaultTerms): Replay {
  let cash = size;
  let waiting: { paidOn: string; amount: number }[] = [];
  const result: Replay = {
    paidInFull: 0,
    orders: 0,
    bought: 0,
    asked: 0,
    worstDay: { date: "", part: Infinity },
    shortDays: 0,
    earned: { fees: 0, fundYield: 0 },
  };
  for (const { date, orders } of days) {
    const arrived = ({ paidOn }: { paidOn: string }) => (paidInTime ? paidOn <= date : paidOn < date);
    cash += waiting.filter(arrived).reduce((sum, { amount }) => sum + amount, 0);
    waiting = waiting.filter((payment) => !arrived(payment));

    let bought = 0;
    for (const order of orders) {
      const value = Math.min(order, cash / (1 - fee), caps?.perSale ?? Infinity, (caps?.perDay ?? Infinity) - bought);
      cash = Math.max(0, cash - value * (1 - fee));
      bought += value;
      if (value === order) result.paidInFull++;
    }
    const paidOn = nextBusinessDay(date);
    const carried = (bought * fundYield * nights(date, paidOn)) / 365;
    waiting.push({ paidOn, amount: bought + carried });

    const asked = orders.reduce((sum, order) => sum + order, 0);
    result.orders += orders.length;
    result.asked += asked;
    result.bought += bought;
    result.earned.fees += bought * fee;
    result.earned.fundYield += carried;
    if (bought < asked) result.shortDays++;
    if (asked > 0 && bought / asked < result.worstDay.part) result.worstDay = { date, part: bought / asked };
  }
  return result;
}

/** What `size` earns by staying in the fund, from the first day of `days` until the last one is paid. */
export function heldInFund(days: readonly OrderDay[], size: number, fundYield: number): number {
  const [first, last] = [days[0], days.at(-1)];
  return first && last ? (size * fundYield * nights(first.date, nextBusinessDay(last.date))) / 365 : 0;
}
