import { useState } from "react";
import { SETTLEMENT_DELAY_SECONDS } from "../config.ts";
import { AmountField, Check, type CheckState, ConnectCard, RecentTxs, Sim } from "../components/ui.tsx";
import { explainError } from "../lib/errors.ts";
import { formatAmount, formatBps, formatDuration, parseAmount, ratioBps } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";
import { useExitQuote } from "../state/useQuote.ts";
import type { AccountState, VaultState } from "../stellar/reads.ts";
import { HolderSetup } from "./HolderSetup.tsx";

/** Slippage allowed between the quote and the exit: 0.5%. */
const SLIPPAGE_BPS = 50n;

export function ExitScreen() {
  const { signer, account, vault, send, sending } = useApp();
  const [text, setText] = useState("");
  const [lastPayout, setLastPayout] = useState<bigint>();
  const shares = parseAmount(text);
  const { quote, error: quoteError, loading } = useExitQuote(shares, vault.data?.nav?.timestamp);

  if (!signer) {
    return (
      <div className="two">
        <ConnectCard purpose="sell fund shares instantly" />
        <GuardsCard vault={vault.data} />
      </div>
    );
  }

  const me = account.data;
  const balance = me?.fundShares;
  const minOut = quote ? (quote.payout * (10_000n - SLIPPAGE_BPS)) / 10_000n : undefined;
  const tooMany = shares !== undefined && balance !== undefined && shares > balance;
  const overCapacity = quote !== undefined && me?.exitCapacity !== undefined && quote.gross > me.exitCapacity;
  const canSell =
    !sending && me?.verified === true && shares !== undefined && shares > 0n && !tooMany && quote !== undefined && minOut !== undefined && !overCapacity;

  const sell = async (): Promise<void> => {
    if (!canSell || shares === undefined || minOut === undefined) return;
    const sent = await send(`Sell ${formatAmount(shares)} dOVN to the vault`, (c) =>
      c.vault.instant_exit({ holder: signer.address, shares, min_out: minOut }),
    );
    if (sent) {
      setLastPayout(sent.result);
      setText("");
    }
  };

  return (
    <div className="two">
      <div>
        <div className="card">
          <h2>Instant exit</h2>
          <div className="mut" style={{ marginBottom: 10 }}>
            Sell dOVN fund shares to the vault now, instead of waiting for the issuer's T+1 redemption.
          </div>
          <AmountField label="You sell" token="dOVN" text={text} onText={setText} balance={balance} max={balance} />
          <div className="field">
            <label>You receive (estimate)</label>
            <div className="big">
              <span className="good">{quote ? formatAmount(quote.payout) : loading ? "…" : "0.00"}</span>
              <span className="tok">tUSD</span>
            </div>
          </div>
          {quoteError !== undefined && <div className="error-box">{explainError(quoteError)}</div>}
          {tooMany && <div className="error-box">You hold only {formatAmount(balance ?? 0n)} dOVN.</div>}
          {overCapacity && (
            <div className="error-box">
              Above what the vault can take from you right now ({formatAmount(me?.exitCapacity ?? 0n)} tUSD: daily caps and free
              liquidity).
            </div>
          )}
          <div className="row">
            <span className="mut">Guarded NAV</span>
            <span>{quote ? `${formatAmount(quote.nav, 7, 7)} tUSD / dOVN` : "–"}</span>
          </div>
          <div className="row">
            <span className="mut">Exit fee ({vault.data?.params ? formatBps(vault.data.params.fee_bps) : "–"})</span>
            <span>{quote ? `− ${formatAmount(quote.fee)} tUSD` : "–"}</span>
          </div>
          <div className="row">
            <span className="mut">Minimum received (slippage {formatBps(Number(SLIPPAGE_BPS), 1)})</span>
            <span>{minOut !== undefined ? `${formatAmount(minOut)} tUSD` : "–"}</span>
          </div>
          <div className="row">
            <span className="mut">Waiting for the issuer instead</span>
            <span>
              T+1 business day <span className="mut small">({formatDuration(SETTLEMENT_DELAY_SECONDS)} on this testnet desk)</span>
            </span>
          </div>
          <p>
            <button className="btn full" disabled={!canSell} onClick={() => void sell()}>
              Sell to Spillway
            </button>
          </p>
          <div className="mut small">One transaction: you sign once and the vault pays you in the same ledger.</div>
          {lastPayout !== undefined && (
            <div className="check good">
              <span className="dot">✓</span>
              <span>You received {formatAmount(lastPayout)} tUSD. The vault now redeems the shares with the issuer.</span>
            </div>
          )}
        </div>
        <RecentTxs />
      </div>
      <div>
        <GuardsCard vault={vault.data} account={me} />
        <HolderSetup />
      </div>
    </div>
  );
}

function GuardsCard({ vault, account }: { vault?: VaultState; account?: AccountState }) {
  const { send, signer, sending } = useApp();
  const params = vault?.params;
  const nav = vault?.nav;
  const age = vault && nav ? vault.now - nav.timestamp : undefined;
  const maxAge = params ? Number(params.max_nav_age) : undefined;
  const ageState: CheckState = age === undefined || maxAge === undefined ? "unknown" : age <= maxAge ? (age > maxAge * 0.8 ? "warn" : "ok") : "bad";
  const move =
    nav && vault?.previousNav
      ? ratioBps(nav.price > vault.previousNav.price ? nav.price - vault.previousNav.price : vault.previousNav.price - nav.price, vault.previousNav.price)
      : undefined;
  const moveState: CheckState = move === undefined || !params ? "unknown" : move <= params.max_nav_jump_bps ? "ok" : "bad";
  const kycState: CheckState = account?.verified === undefined ? "unknown" : account.verified ? "ok" : "bad";

  return (
    <div className="card">
      <h2>Eligibility and guards</h2>
      {signer && (
        <Check state={kycState}>
          {kycState === "bad" ? (
            <>
              Not on the fund's KYC allowlist <Sim />
              <div>
                <button
                  className="btn ghost small"
                  disabled={sending}
                  onClick={() => void send("Verify me (simulated KYC)", (c) => c.kyc.self_verify({ account: signer.address }))}
                >
                  Verify me (testnet only)
                </button>
              </div>
            </>
          ) : (
            <>
              Account verified in the fund's KYC registry <Sim />
            </>
          )}
        </Check>
      )}
      <Check state={ageState}>
        NAV fresh: published {age === undefined ? "–" : `${formatDuration(age)} ago`} (limit {maxAge ? formatDuration(maxAge) : "–"})
      </Check>
      <Check state={moveState}>
        NAV move since the previous one: {move === undefined ? "–" : formatBps(move, 3)} (limit {params ? formatBps(params.max_nav_jump_bps) : "–"})
      </Check>
      <Check state={params ? "ok" : "unknown"}>
        Caps: {params ? formatAmount(params.max_exit_per_tx, 7, 0) : "–"} tUSD per exit,{" "}
        {params ? formatAmount(params.max_exit_per_holder_per_day, 7, 0) : "–"} per holder per day,{" "}
        {params ? formatAmount(params.max_exit_per_day, 7, 0) : "–"} for the vault per day
      </Check>
      {account?.exitCapacity !== undefined && (
        <Check state={account.exitCapacity > 0n ? "ok" : "warn"}>
          You can exit up to {formatAmount(account.exitCapacity)} tUSD right now (caps and free liquidity)
        </Check>
      )}
      <Check state={vault?.paused === undefined ? "unknown" : vault.paused ? "bad" : "ok"}>
        {vault?.paused ? "Exits are paused by the guardian" : "Vault not paused"}
      </Check>
    </div>
  );
}
