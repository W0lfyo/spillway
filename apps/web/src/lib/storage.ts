/**
 * What this browser remembers between visits: the LP withdrawal requests it
 * made (so it can show and claim them) and its recent transactions.
 * Everything is per account and testnet-only.
 */

const prefix = (address: string): string => `spillway:testnet:${address}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Ids of the LP withdrawal requests `address` made from this browser. */
export function knownWithdrawals(address: string): bigint[] {
  return readJson<string[]>(`${prefix(address)}:withdrawals`, []).map((id) => BigInt(id));
}

export function rememberWithdrawal(address: string, id: bigint): void {
  const ids = new Set(knownWithdrawals(address).map(String));
  ids.add(id.toString());
  localStorage.setItem(`${prefix(address)}:withdrawals`, JSON.stringify([...ids]));
}

export function forgetWithdrawal(address: string, id: bigint): void {
  const ids = knownWithdrawals(address).filter((known) => known !== id);
  localStorage.setItem(`${prefix(address)}:withdrawals`, JSON.stringify(ids.map(String)));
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
