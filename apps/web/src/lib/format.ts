/** Fixed-point amounts, addresses and durations, for display and input. */
import { TOKEN_DECIMALS } from "../config.ts";

/**
 * Formats a fixed-point amount with thousands separators, rounding down to
 * `maxFraction` decimals, for example `formatAmount(123456789n)` → `"12.34"`.
 */
export function formatAmount(value: bigint, decimals = TOKEN_DECIMALS, maxFraction = 2): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = (abs / scale).toLocaleString("en-US");
  const shown = Math.min(maxFraction, decimals);
  const fraction = (abs % scale).toString().padStart(decimals, "0").slice(0, shown);
  return `${negative ? "−" : ""}${whole}${shown > 0 ? `.${fraction}` : ""}`;
}

/** `1,000` or `1,000,000.5`: commas in strict groups of three separate thousands. */
const THOUSANDS = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?$/;
/** `500,00`: any other single comma is a decimal comma. */
const DECIMAL_COMMA = /^\d*,\d*$/;

/**
 * Parses a decimal amount typed by a user into a fixed-point bigint, with at
 * most `decimals` fraction digits. The decimal sign is a point or a comma:
 * `500.00` and `500,00` are the same amount. Commas are thousands separators
 * only in strict groups of three (`1,000.50`). Returns undefined for anything
 * else, such as `1.500,50` or an empty string.
 */
export function parseAmount(text: string, decimals = TOKEN_DECIMALS): bigint | undefined {
  const typed = text.trim();
  const plain = THOUSANDS.test(typed) ? typed.replace(/,/g, "") : DECIMAL_COMMA.test(typed) ? typed.replace(",", ".") : typed;
  const match = /^(\d*)(?:\.(\d*))?$/.exec(plain);
  if (!match || plain === "" || plain === ".") return undefined;
  const whole = match[1] ?? "";
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) return undefined;
  return BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0");
}

/** The plain decimal string of a fixed-point amount, for an input field. */
export function toInputValue(value: bigint, decimals = TOKEN_DECIMALS): string {
  const scale = 10n ** BigInt(decimals);
  const fraction = (value % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${value / scale}${fraction ? `.${fraction}` : ""}`;
}

/** `GB7K…4QXA` */
export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

/** Basis points as a percentage, for example `20` → `"0.20%"`. */
export function formatBps(bps: number | bigint, fractionDigits = 2): string {
  return `${(Number(bps) / 100).toFixed(fractionDigits)}%`;
}

/** `part / whole` in basis points, rounded down; 0 when `whole` is 0. */
export function ratioBps(part: bigint, whole: bigint): number {
  if (whole <= 0n) return 0;
  return Number((part * 10_000n) / whole);
}

/**
 * The gap between two NAV prices in basis points of `base`, rounded up to
 * 1/1,000 of a basis point: above a whole limit exactly when the vault's own
 * check is.
 */
export function gapBps(price: bigint, base: bigint): number {
  if (base <= 0n) return 0;
  const gap = price > base ? price - base : base - price;
  return Number((gap * 10_000_000n + base - 1n) / base) / 1_000;
}

/** A duration in seconds as `45 s`, `12 min`, `3.5 h` or `2.0 days`. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 90) return `${s} s`;
  if (s < 5_400) return `${Math.round(s / 60)} min`;
  if (s < 172_800) return `${(s / 3_600).toFixed(1)} h`;
  return `${(s / 86_400).toFixed(1)} days`;
}
