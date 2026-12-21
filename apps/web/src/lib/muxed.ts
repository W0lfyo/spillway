/**
 * Muxed addresses for custodial exits: a custodian's omnibus account (G…)
 * plus a client sub-account ID gives an `M…` address. The vault pays the
 * custodian's account and both the tUSD transfer event and the vault's
 * `InstantExit` event carry the ID.
 */
import { Account, MuxedAccount } from "@stellar/stellar-sdk";

/** Largest sub-account ID: muxed IDs are unsigned 64-bit integers. */
const MAX_ID = 2n ** 64n - 1n;

/**
 * Parses a sub-account ID typed by a user. Returns `null` for an empty field
 * (no sub-account), the ID for a whole number from 0 to 2^64 − 1, and
 * undefined for anything else.
 */
export function parseSubAccount(text: string): bigint | null | undefined {
  const cleaned = text.trim();
  if (cleaned === "") return null;
  if (!/^\d+$/.test(cleaned)) return undefined;
  const id = BigInt(cleaned);
  return id <= MAX_ID ? id : undefined;
}

/** Whether `address` is a Stellar account (G…), the only kind the app muxes. */
export function canMux(address: string): boolean {
  return address.startsWith("G");
}

/** The muxed `M…` address of account `address` with sub-account `id`. */
export function muxedAddress(address: string, id: bigint): string {
  return new MuxedAccount(new Account(address, "0"), id.toString()).accountId();
}
