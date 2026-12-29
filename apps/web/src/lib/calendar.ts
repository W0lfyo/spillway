/**
 * When the issuer itself would pay, for comparison. Spiko takes orders for the
 * SAFO funds until 3 pm in Paris, and gives access to the money the next
 * business day (https://docs.spiko.io/documentation/product_overview/smart_cash/funds/).
 */

/** Weekdays when neither euro nor dollar payments settle, until the end of the testnet deployment. A fund may close on more days. */
const HOLIDAYS = new Set(["2026-12-25", "2027-01-01", "2027-03-26"]);
const CUT_OFF_HOUR = 15;
const DAY = 86_400_000;

const PARIS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

const isBusinessDay = (day: Date): boolean =>
  day.getUTCDay() !== 0 && day.getUTCDay() !== 6 && !HOLIDAYS.has(day.toISOString().slice(0, 10));

/** `day` (midnight UTC), or the first business day after it. */
function businessDayFrom(day: Date): Date {
  let next = day;
  while (!isBusinessDay(next)) next = new Date(next.getTime() + DAY);
  return next;
}

const dayAfter = (day: Date): Date => new Date(day.getTime() + DAY);

/** The earliest day the issuer pays shares sent back to it at `now`, as midnight UTC of that day. */
export function issuerPaysOn(now: Date): Date {
  const part = (name: string): number => Number(PARIS.formatToParts(now).find(({ type }) => type === name)?.value);
  const today = new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
  const inTime = isBusinessDay(today) && part("hour") < CUT_OFF_HOUR;
  const order = inTime ? today : businessDayFrom(dayAfter(today));
  return businessDayFrom(dayAfter(order));
}

/** A day in words, for example `"Tuesday 5 January"`. */
export const dayInWords = (day: Date): string =>
  day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
