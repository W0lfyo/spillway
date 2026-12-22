/**
 * What this browser remembers between visits: the fund last chosen and, per
 * account, the LP withdrawal requests it made (so it can show and claim them)
 * and its recent transactions. Everything is testnet-only.
 */
import type { FundKey } from "../funds.ts";

const FUND_KEY = "spillway:fund";

/** The fund last chosen in this browser. */
export const rememberedFund = (): string | null => localStorage.getItem(FUND_KEY);

export const rememberFund = (fund: FundKey): void => localStorage.setItem(FUND_KEY, fund);

const prefix = (address: string): string => `spillway:testnet:${address}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Request ids are per vault. The dOVN key names no fund: it is older than the second fund. */
const withdrawalsKey = (address: string, fund: FundKey): string =>
  `${prefix(address)}${fund === "dovn" ? "" : `:${fund}`}:withdrawals`;

/** Ids of the LP withdrawal requests `address` made from this browser in the vault of `fund`. */
export function knownWithdrawals(address: string, fund: FundKey): bigint[] {
  return readJson<string[]>(withdrawalsKey(address, fund), []).map((id) => BigInt(id));
}

export function rememberWithdrawal(address: string, fund: FundKey, id: bigint): void {
  const ids = new Set(knownWithdrawals(address, fund).map(String));
  ids.add(id.toString());
  localStorage.setItem(withdrawalsKey(address, fund), JSON.stringify([...ids]));
}

export function forgetWithdrawal(address: string, fund: FundKey, id: bigint): void {
  const ids = knownWithdrawals(address, fund).filter((known) => known !== id);
  localStorage.setItem(withdrawalsKey(address, fund), JSON.stringify(ids.map(String)));
}

export interface TxRecord {
  label: string;
  hash: string;
  /** Unix milliseconds. */
  at: number;
}

const MAX_TXS = 30;

/** The latest transactions `address` sent from this browser, newest first. */
export function recentTxs(address: string): TxRecord[] {
  return readJson<TxRecord[]>(`${prefix(address)}:txs`, []);
}

export function rememberTx(address: string, record: TxRecord): TxRecord[] {
  const txs = [record, ...recentTxs(address)].slice(0, MAX_TXS);
  localStorage.setItem(`${prefix(address)}:txs`, JSON.stringify(txs));
  return txs;
}
