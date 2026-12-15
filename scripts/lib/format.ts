/** Console formatting helpers shared by the scripts. */

/** Decimals of tUSD, dOVN and the NAV. */
export const TOKEN_DECIMALS = 7;
/** Decimals of the vault's spLP shares (token decimals + the vault's offset of 3). */
export const SPLP_DECIMALS = 10;

/**
 * Formats a fixed-point amount, for example `amount(123456789n)` →
 * `"12.3456789"`. Trailing zeros are dropped, keeping at least `minFraction`
 * decimals.
 */
export function amount(value: bigint, minFraction = 2, decimals = TOKEN_DECIMALS): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const scale = 10n ** BigInt(decimals);
  const whole = (abs / scale).toLocaleString("en-US");
  let fraction = (abs % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  if (fraction.length < minFraction) fraction = fraction.padEnd(minFraction, "0");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/** A section title. */
export function heading(text: string): string {
  return `\n${text}\n${"─".repeat(Math.min(text.length, 78))}`;
}
