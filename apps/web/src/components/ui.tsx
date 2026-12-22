/** Small shared building blocks. */
import type { ReactNode } from "react";
import { explorer, TOKEN_DECIMALS } from "../config.ts";
import { formatAmount, parseAmount, toInputValue } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#3ddc97" />
      <path d="M6 11h14a4 4 0 0 1 0 8H12" stroke="#04130c" strokeWidth="3" strokeLinecap="round" />
      <path d="M9 21l-3-2 3-2" stroke="#04130c" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 25h20" stroke="#04130c" strokeWidth="2.5" strokeLinecap="round" opacity=".55" />
    </svg>
  );
}

/** Marks a part of the testnet setup that stands in for the real world. */
export function Sim({ children = "simulated" }: { children?: ReactNode }) {
  return <span className="sim">{children}</span>;
}

export function TxLink({ hash }: { hash: string }) {
  return (
    <a href={explorer.tx(hash)} target="_blank" rel="noreferrer" className="mono">
      {hash.slice(0, 4)}…{hash.slice(-4)} ↗
    </a>
  );
}

/** An amount, or a dash while it is loading or unavailable. */
export function Amount({ value, decimals = TOKEN_DECIMALS, digits = 2 }: { value?: bigint; decimals?: number; digits?: number }) {
  return <>{value === undefined ? "–" : formatAmount(value, decimals, digits)}</>;
}

export function Stat({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card stat">
      <div className="k">{label}</div>
      <div className="v">{value}</div>
      {sub !== undefined && <div className="s">{sub}</div>}
    </div>
  );
}

export type CheckState = "ok" | "warn" | "bad" | "unknown";

export function Check({ state, children }: { state: CheckState; children: ReactNode }) {
  const mark = ({ ok: ["", "✓"], warn: ["w", "!"], bad: ["b", "✕"], unknown: ["m", "…"] } as const)[state];
  return (
    <div className="check">
      <span className={`dot ${mark[0]}`}>{mark[1]}</span>
      <span>{children}</span>
    </div>
  );
}

/** An amount as it was understood, with every decimal typed and two at least. */
function readBack(amount: bigint, decimals: number): string {
  const typed = toInputValue(amount, decimals).split(".")[1]?.length ?? 0;
  return formatAmount(amount, decimals, Math.max(2, typed));
}

/** A token amount input with a balance hint and a Max button. */
export function AmountField({
  label,
  token,
  text,
  onText,
  balance,
  balanceLabel = "Balance",
  max,
  decimals = TOKEN_DECIMALS,
  extra,
}: {
  label: string;
  token: string;
  text: string;
  onText: (text: string) => void;
  balance?: bigint;
  balanceLabel?: string;
  max?: bigint;
  decimals?: number;
  extra?: ReactNode;
}) {
  const amount = parseAmount(text, decimals);
  const invalid = text !== "" && amount === undefined;
  return (
    <div className="field">
      <label>{label}</label>
      <div className="big">
        <input
          inputMode="decimal"
          placeholder="0.00"
          value={text}
          onChange={(event) => onText(event.target.value)}
          aria-label={label}
          aria-invalid={invalid}
        />
        <span className="tok">{token}</span>
      </div>
      <div className="mut small">
        {invalid && <span className="bad">Not a valid amount: write it like 1500.50 or 1,500.50. </span>}
        {/* A comma means thousands to some and decimals to others: say how it was read. */}
        {amount !== undefined && text.includes(",") && <b>Read as {readBack(amount, decimals)} {token}. </b>}
        {balance !== undefined && (
          <>
            {balanceLabel} {formatAmount(balance, decimals)}
          </>
        )}
        {max !== undefined && max > 0n && (
          <>
            {" · "}
            <button type="button" className="linkish" onClick={() => onText(toInputValue(max, decimals))}>
              Max
            </button>
          </>
        )}
        {extra}
      </div>
    </div>
  );
}

/** Asks the visitor to start a demo account or connect a wallet. */
export function ConnectCard({ purpose }: { purpose: string }) {
  const { connectDemo, connectWallet, connecting } = useApp();
  return (
    <div className="card">
      <h2>Connect to {purpose}</h2>
      <p className="mut">
        Everything runs on Stellar testnet. The quickest way is a demo account: a throwaway testnet key kept in this browser,
        funded by Friendbot. No wallet or extension needed.
      </p>
      <div className="actions">
        <button className="btn" disabled={connecting} onClick={() => void connectDemo()}>
          Start with a demo account
        </button>
        <button className="btn ghost" disabled={connecting} onClick={() => void connectWallet()}>
          Connect a wallet
        </button>
      </div>
      <div className="note">Wallets: Freighter, xBull, Lobstr, Albedo, Hana, Rabet and more, through Stellar Wallets Kit. Set your wallet to Testnet.</div>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.kind}`}>
          {toast.kind === "pending" && <span className="spinner" />}
          <div>
            {toast.text}
            {toast.hash && (
              <div className="small">
                Confirmed on testnet: <TxLink hash={toast.hash} />
              </div>
            )}
          </div>
          {toast.kind !== "pending" && (
            <button className="x" aria-label="Dismiss" onClick={() => dismissToast(toast.id)}>
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** The transactions this account sent from this browser, with explorer links. */
export function RecentTxs() {
  const { txs, signer } = useApp();
  if (!signer || txs.length === 0) return null;
  return (
    <div className="card">
      <h2>Your transactions</h2>
      <table>
        <tbody>
          {txs.slice(0, 8).map((tx) => (
            <tr key={tx.hash}>
              <td>{tx.label}</td>
              <td className="mut small">{new Date(tx.at).toLocaleTimeString()}</td>
              <td>
                <TxLink hash={tx.hash} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
