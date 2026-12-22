import { useState } from "react";
import { GuardsCard } from "../components/GuardsCard.tsx";
import { AmountField, ConnectCard, RecentTxs } from "../components/ui.tsx";
import { cashText, sharesText } from "../funds.ts";
import { explainError } from "../lib/errors.ts";
import { exitProblem, minimumPayout, suggestedSale } from "../lib/exit.ts";
import { formatAmount, formatBps, formatDuration, parseAmount, shortAddress, toInputValue } from "../lib/format.ts";
import { canMux, muxedAddress, parseSubAccount } from "../lib/muxed.ts";
import { useApp } from "../state/app.tsx";
import { href } from "../state/route.ts";
import { useExitQuote } from "../state/useQuote.ts";
import { HolderSetup } from "./HolderSetup.tsx";

/** Slippage allowed between the quote and the exit: 0.5%. */
const SLIPPAGE_BPS = 50n;

export function ExitScreen() {
  const { fund, signer, account, vault, send, sending } = useApp();
  const [text, setText] = useState("");
  const [subText, setSubText] = useState("");
  const [lastPayout, setLastPayout] = useState<{ amount: bigint; subAccount: bigint | null }>();
  const shares = parseAmount(text, fund.shareDecimals);
  const subAccount = parseSubAccount(subText);
  const { quote, error: quoteError, loading } = useExitQuote(fund, shares, vault.data?.nav?.timestamp);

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
  const minOut = quote ? minimumPayout(quote.payout, SLIPPAGE_BPS) : undefined;
  // Without shares there is nothing to sell yet: getting some comes first. After a sale, its result does.
  const newcomer = balance === 0n && lastPayout === undefined;
  const problem = exitProblem(fund, {
    shares,
    // The onboarding card above already says that a newcomer has no shares and no approval yet.
    balance: newcomer ? undefined : balance,
    approved: newcomer ? undefined : me?.approved,
    gross: quote?.gross,
    capacity: me?.exitCapacity,
  });
  const muxable = canMux(signer.address);
  // A sub-account ID pays the same account through its muxed address (M…).
  const payTo = subAccount !== undefined && subAccount !== null && muxable ? muxedAddress(signer.address, subAccount) : undefined;
  const canSell =
    !sending &&
    !newcomer &&
    me?.approved === true &&
    shares !== undefined &&
    shares > 0n &&
    problem === undefined &&
    quote !== undefined &&
    minOut !== undefined &&
    subAccount !== undefined;

  const sell = async (): Promise<void> => {
    if (!canSell) return;
    const forClient = subAccount === null ? "" : ` for sub-account ${subAccount.toString()}`;
    const sent = await send(`Sell ${sharesText(fund, shares)} to the vault${forClient}`, (c) =>
      c.vault.instant_exit({ holder: payTo ?? signer.address, shares, min_out: minOut }),
    );
    if (sent) {
      setLastPayout({ amount: sent.result, subAccount });
      setText("");
    }
  };

  // Offer some of the shares just received, unless an amount is typed already.
  const offer = (received: bigint): void => setText((typed) => typed || toInputValue(suggestedSale(fund, received), fund.shareDecimals));

  return (
    <div className="two">
      <div>
        {newcomer && <HolderSetup onShares={offer} />}
        <div className="card">
          <h2>Instant exit</h2>
          <div className="mut" style={{ marginBottom: 10 }}>
            Sell {fund.share} fund shares to the vault now, instead of waiting for the issuer's T+1 redemption.
          </div>
          <AmountField
            label="You sell"
            token={fund.share}
            text={text}
            onText={setText}
            balance={balance}
            max={balance}
            decimals={fund.shareDecimals}
          />
          <div className="field">
            <label>You receive (estimate)</label>
            <div className="big">
              <span className="good">{quote ? formatAmount(quote.payout) : loading ? "…" : "0.00"}</span>
              <span className="tok">{fund.cash}</span>
            </div>
          </div>
          {quoteError !== undefined && <div className="error-box">{explainError(quoteError)}</div>}
          {problem !== undefined && <div className="error-box">{problem}</div>}
          <div className="row">
            <span className="mut">Guarded NAV</span>
            <span>{quote ? `${formatAmount(quote.nav, 7, 7)} ${fund.cash} / ${fund.share}` : "–"}</span>
          </div>
          <div className="row">
            <span className="mut">Exit fee ({vault.data?.params ? formatBps(vault.data.params.fee_bps) : "–"})</span>
            <span>{quote ? `− ${cashText(fund, quote.fee)}` : "–"}</span>
          </div>
          <div className="row">
            <span className="mut">Minimum received (slippage {formatBps(Number(SLIPPAGE_BPS), 1)})</span>
            <span>{cashText(fund, minOut)}</span>
          </div>
          <div className="row">
            <span className="mut">Waiting for the issuer instead</span>
            <span>
              T+1 business day <span className="mut small">({formatDuration(fund.settlementDelay)} on this testnet)</span>
            </span>
          </div>
          {muxable && (
            <div className="field compact">
              <label htmlFor="sub-account">Client sub-account ID (optional, for custodians)</label>
              <div className="big">
                <input
                  id="sub-account"
                  inputMode="numeric"
                  placeholder="none"
                  value={subText}
                  onChange={(event) => setSubText(event.target.value)}
                />
              </div>
              {subAccount === undefined ? (
                <div className="bad small">Enter a whole number from 0 to 18,446,744,073,709,551,615, or leave it empty.</div>
              ) : payTo !== undefined ? (
                <div className="mut small">
                  Paid to <span className="mono">{shortAddress(payTo)}</span>: your own account, tagged with sub-account{" "}
                  {subAccount?.toString()} in the payment and exit events.
                </div>
              ) : (
                <div className="mut small">Holding shares for clients in one account? Tag the payout with the client's ID.</div>
              )}
            </div>
          )}
          <p>
            <button className="btn full" disabled={!canSell} onClick={() => void sell()}>
              Sell to Spillway
            </button>
          </p>
          <div className="mut small">One transaction: you sign once and the vault pays you in the same ledger.</div>
          {lastPayout !== undefined && (
            <div className="check good">
              <span className="dot">✓</span>
              <span>
                You received {cashText(fund, lastPayout.amount)}
                {lastPayout.subAccount === null ? "" : ` on sub-account ${lastPayout.subAccount.toString()}`}. The vault now holds
                the shares and has to redeem them with the issuer.{" "}
                <a href={href("vault", fund.key)}>{fund.kind === "spiko" ? "Finish that redemption yourself →" : "Follow them on the Vault page →"}</a>
              </span>
            </div>
          )}
        </div>
        <RecentTxs />
      </div>
      <div>
        <GuardsCard vault={vault.data} account={me} />
        {!newcomer && <HolderSetup onShares={offer} />}
      </div>
    </div>
  );
}
