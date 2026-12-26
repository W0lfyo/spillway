/** Small shared building blocks. */
import { type CSSProperties, type ReactNode, useState } from "react";
import { explorer, TOKEN_DECIMALS } from "../config.ts";
import { formatAmount, parseAmount, toInputValue } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";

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

interface StatProps {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  /** For a share of a whole, in percent: its box is larger, and filled up to there. */
  share?: number;
}

/** One figure in its box, what it is and where it comes from. */
export function Stat({ label, value, sub, share }: StatProps) {
  const filled = share !== undefined && ({ "--share": `${share}%` } as CSSProperties);
  return (
    <div className={filled ? "stat share" : "stat"} style={filled || undefined}>
      <div className="k">{label}</div>
      <div className="v">{value}</div>
      {sub !== undefined && <div className="s">{sub}</div>}
    </div>
  );
}

/** A section of a page: its title on the left, its content on the right. */
export function Part({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="part">
      <header>
        <h2>{title}</h2>
        {note !== undefined && <p>{note}</p>}
      </header>
      <div>{children}</div>
    </section>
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

interface BlankProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  readOnly?: boolean;
  inputMode?: "decimal" | "text";
  /** Cuts a long value, such as an address, until the field is edited. */
  short?: boolean;
}

/** A field written into a sentence, as wide as what it holds. */
export function Blank({ label, value, onChange, placeholder, invalid, readOnly, inputMode, short }: BlankProps) {
  return (
    <span className={short ? "blank short" : "blank"} data-value={value || placeholder}>
      <input
        size={1}
        aria-label={label}
        aria-invalid={invalid}
        autoComplete="off"
        inputMode={inputMode}
        placeholder={placeholder}
        readOnly={readOnly}
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  );
}

interface AmountProps {
  /** What the visitor typed. */
  text: string;
  decimals?: number;
}

/** The blank of a token amount. */
export function AmountBlank({
  text,
  decimals = TOKEN_DECIMALS,
  label,
  onText,
  readOnly,
}: AmountProps & { label: string; onText: (text: string) => void; readOnly?: boolean }) {
  const invalid = text !== "" && parseAmount(text, decimals) === undefined;
  return <Blank label={label} value={text} onChange={onText} placeholder="0.00" invalid={invalid} readOnly={readOnly} inputMode="decimal" />;
}

/** An amount as it was understood, with every decimal typed and two at least. */
function readBack(amount: bigint, decimals: number): string {
  const typed = toInputValue(amount, decimals).split(".")[1]?.length ?? 0;
  return formatAmount(amount, decimals, Math.max(2, typed));
}

/** Under a sentence: how the amount was read, then what the visitor has. */
export function AmountNote({ text, decimals = TOKEN_DECIMALS, token, children }: AmountProps & { token: string; children?: ReactNode }) {
  const amount = parseAmount(text, decimals);
  return (
    <p className="note" aria-live="polite">
      {text !== "" && amount === undefined && <span className="bad">Not a valid amount: write it like 1500.50 or 1,500.50. </span>}
      {/* A comma means thousands to some and decimals to others: say how it was read. */}
      {amount !== undefined && text.includes(",") && <b>Read as {readBack(amount, decimals)} {token}. </b>}
      {children}
    </p>
  );
}

/** A balance that fills the field when pressed. */
export function Balance({ label = "Balance", value, decimals = TOKEN_DECIMALS, onMax }: { label?: string; value?: bigint; decimals?: number; onMax: (text: string) => void }) {
  if (value === undefined) return null;
  return (
    <>
      {label} {formatAmount(value, decimals)}
      {value > 0n && (
        <>
          {" · "}
          <button type="button" className="linkish" onClick={() => onMax(toInputValue(value, decimals))}>
            Max
          </button>
        </>
      )}
    </>
  );
}

/** Asks the visitor to start a demo account or connect a wallet. */
export function Connect() {
  const { connectDemo, connectWallet, connecting } = useApp();
  // A visitor who picks a wallet is not creating an account.
  const [demo, setDemo] = useState(false);
  const creating = connecting && demo;
  const start = (withDemo: boolean): void => {
    setDemo(withDemo);
    void (withDemo ? connectDemo() : connectWallet());
  };
  return (
    <>
      <div className="actions">
        <button className="btn full" disabled={connecting} aria-busy={creating || undefined} onClick={() => start(true)}>
          {creating ? "Creating the account" : "Start with a demo account"}
        </button>
        <button className="linkish" disabled={connecting} onClick={() => start(false)}>
          Connect a wallet
        </button>
      </div>
      <p className="note">
        A demo account is a throwaway testnet key kept in this browser, funded by Friendbot. Nothing to install. Or use Varial
        (formerly Freighter), xBull, Lobstr, Albedo, Hana, Rabet and more, set to Testnet.
      </p>
    </>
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
    <Part title="Your transactions" note="Sent from this browser. Each link opens a public explorer.">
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
    </Part>
  );
}
