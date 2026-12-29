import { useEffect, useRef, useState } from "react";
import { GuardsCard } from "../components/GuardsCard.tsx";
import { Stage } from "../components/Stage.tsx";
import { AmountBlank, AmountNote, Balance, Connect, Part, RecentTxs } from "../components/ui.tsx";
import { cashText, sharesText } from "../funds.ts";
import { dayInWords, issuerPaysOn } from "../lib/calendar.ts";
import { explainError } from "../lib/errors.ts";
import { exitProblem, minimumPayout, suggestedSale } from "../lib/exit.ts";
import { formatAmount, formatBps, formatDuration, parseAmount, shortAddress, toInputValue } from "../lib/format.ts";
import { canMux, muxedAddress, parseSubAccount } from "../lib/muxed.ts";
import type { Phase } from "../liquid/scene.ts";
import { useApp } from "../state/app.tsx";
import { href } from "../state/route.ts";
import { useExitQuote } from "../state/useQuote.ts";
import { HolderSetup } from "./HolderSetup.tsx";

/** Slippage allowed between the quote and the exit: 0.5%. */
const SLIPPAGE_BPS = 50n;
/** Fund shares a demo holder gets: what a visitor without any is shown a sale of. */
const DEMO_SHARES = 10_000n;

/** A sale the network confirmed. */
interface Sale {
  shares: bigint;
  amount: bigint;
  subAccount: bigint | null;
}

export function ExitScreen() {
  const { fund, signer, connecting, account, vault, send, sending } = useApp();
  // Undefined until the visitor types an amount: a sale is then suggested.
  const [typed, setTyped] = useState<string>();
  const [subText, setSubText] = useState("");
  const [selling, setSelling] = useState(false);
  const [sale, setSale] = useState<Sale>();

  const me = signer ? account.data : undefined;
  const balance = me?.fundShares;
  // Without shares there is nothing to sell yet: getting some comes first. After a sale, its result does.
  const newcomer = balance === 0n && sale === undefined;
  const suggested = suggestedSale(fund, balance ? balance : DEMO_SHARES * 10n ** BigInt(fund.shareDecimals));
  const text = typed ?? toInputValue(suggested, fund.shareDecimals);
  const shares = parseAmount(text, fund.shareDecimals);
  const subAccount = parseSubAccount(subText);
  const { quote, error: quoteError, loading } = useExitQuote(fund, shares, vault.data?.nav?.timestamp);
  const minOut = quote ? minimumPayout(quote.payout, SLIPPAGE_BPS) : undefined;
  const problem = exitProblem(fund, {
    shares,
    // The step on screen already says that a newcomer has no shares and no approval yet.
    balance: newcomer ? undefined : balance,
    approved: newcomer ? undefined : me?.approved,
    gross: quote?.gross,
    capacity: me?.exitCapacity,
  });
  const muxable = signer !== undefined && canMux(signer.address);
  // A sub-account ID pays the same account through its muxed address (M…).
  const payTo = subAccount !== undefined && subAccount !== null && muxable ? muxedAddress(signer.address, subAccount) : undefined;
  const canSell =
    signer !== undefined &&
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
    setSelling(true);
    const sent = await send(`Sell ${sharesText(fund, shares)} to the vault${forClient}`, (c) =>
      c.vault.instant_exit({ holder: payTo ?? signer.address, shares, min_out: minOut }),
    );
    setSelling(false);
    if (sent) setSale({ shares, amount: sent.result, subAccount });
  };

  const sellMore = (): void => {
    setSale(undefined);
    setTyped(undefined);
  };

  const phase: Phase =
    signer === undefined ? (connecting ? "creating" : "idle") : sale ? "done" : selling ? "sending" : balance ? "ready" : sending ? "creating" : "idle";

  return (
    <>
      <Stage
        route="exit"
        phase={phase}
        captions={[
          { label: "Your shares", value: sharesText(fund, balance) },
          { label: "Vault, ready to pay out", value: cashText(fund, vault.data?.freeLiquidity) },
          { label: "Your cash", value: cashText(fund, me?.cash) },
        ]}
      >
        <div>
          <h1 className="unseen">Sell fund shares</h1>
          {phase === "done" && sale ? (
            <div className="sentence">
              <div>
                Sold <output>{formatAmount(sale.shares, fund.shareDecimals)}</output> {fund.share}
              </div>
              <div>
                for <output>{formatAmount(sale.amount)}</output> {fund.cash}
              </div>
            </div>
          ) : (
            <div className="sentence">
              <div>
                {selling ? "Selling" : "Sell"}{" "}
                <AmountBlank label="You sell" text={text} onText={setTyped} decimals={fund.shareDecimals} readOnly={selling} /> {fund.share}
              </div>
              <div>
                for <output aria-label="You receive (estimate)">{quote ? formatAmount(quote.payout) : loading ? "…" : "0.00"}</output> {fund.cash}
              </div>
            </div>
          )}
          {phase !== "done" && (
            <AmountNote text={text} token={fund.share} decimals={fund.shareDecimals}>
              {me && !newcomer && <Balance value={balance} decimals={fund.shareDecimals} onMax={setTyped} />}
            </AmountNote>
          )}
        </div>
        {!signer ? (
          <div className="next">
            <Connect />
          </div>
        ) : sale ? (
          <Sold sale={sale} onMore={sellMore} />
        ) : newcomer ? (
          <div className="next">
            <HolderSetup />
          </div>
        ) : (
          <div className="next">
            <button className="btn full" disabled={!canSell} aria-busy={selling || undefined} onClick={() => void sell()}>
              {selling ? "Waiting for the network" : "Sell to Spillway"}
            </button>
            {quoteError !== undefined && <div className="error-box">{explainError(quoteError)}</div>}
            {problem !== undefined && <div className="error-box">{problem}</div>}
            <p className="note">{selling ? "The gate stays shut until the network confirms." : "You sign once and the vault pays you in the same transaction."}</p>
            <div className="quote">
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
                  {dayInWords(issuerPaysOn(new Date()))} at the earliest, {formatDuration(fund.settlementDelay)} on this testnet
                </span>
              </div>
            </div>
          </div>
        )}
      </Stage>
      <RecentTxs />
      <GuardsCard vault={vault.data} account={me} />
      {muxable && (
        <Part title="Holding shares for clients?" note="For custodians with one account for several clients.">
          <div className="field">
            <label htmlFor="sub-account">Client sub-account ID (optional)</label>
            <input
              id="sub-account"
              inputMode="numeric"
              placeholder="none"
              value={subText}
              onChange={(event) => setSubText(event.target.value)}
            />
          </div>
          {subAccount === undefined ? (
            <p className="note bad">Enter a whole number from 0 to 18,446,744,073,709,551,615, or leave it empty.</p>
          ) : payTo !== undefined ? (
            <p className="note">
              Your next sale is paid to <span className="mono">{shortAddress(payTo)}</span>: your own account, tagged with sub-account{" "}
              {subAccount?.toString()} in the payment and exit events.
            </p>
          ) : (
            <p className="note">Tag the payout with the client's ID, and your books tell whose sale it was.</p>
          )}
        </Part>
      )}
      {me && !newcomer && (
        <Part title="More test shares">
          <HolderSetup />
        </Part>
      )}
    </>
  );
}

function Sold({ sale, onMore }: { sale: Sale; onMore: () => void }) {
  const { fund } = useApp();
  const card = useRef<HTMLDivElement>(null);
  // The button the visitor pressed is gone: the result takes its place on screen and in the keyboard's path.
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <div className="next receipt" ref={card} tabIndex={-1}>
      <p>
        You received {cashText(fund, sale.amount)}
        {sale.subAccount === null ? "" : ` on sub-account ${sale.subAccount.toString()}`}. The vault now holds the shares and has to redeem
        them with the issuer.
      </p>
      <div className="actions">
        <a className="btn" href={href("vault", fund.key)}>
          {fund.kind === "spiko" ? "Finish that redemption yourself" : "Follow them on the Vault page"}
        </a>
        <button className="linkish" onClick={onMore}>
          Sell more
        </button>
      </div>
    </div>
  );
}
