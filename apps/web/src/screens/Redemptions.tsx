import { useEffect, useState } from "react";
import { Part, TxLink } from "../components/ui.tsx";
import { type Fund, sharesText } from "../funds.ts";
import { formatDuration } from "../lib/format.ts";
import { callsLeft, nextCall, redemptionStatus } from "../lib/redemptions.ts";
import { useApp } from "../state/app.tsx";
import { useRedemptionRun } from "../state/useRedemptionRun.ts";
import type { Activity } from "../stellar/activity.ts";
import type { OpenRedemption, VaultState } from "../stellar/reads.ts";

/** The three steps of a redemption, in the fund's own terms. */
function stepsOf(fund: Fund): { title: string; text: string }[] {
  const delay = formatDuration(fund.settlementDelay);
  return fund.kind === "spiko"
    ? [
        { title: "Sent", text: "The vault calls the fund's own redeem" },
        { title: "Burned and paid", text: `By the simulated issuer, after ${delay}` },
        { title: "Collected", text: "The money is back in the vault" },
      ]
    : [
        { title: "Sent", text: "To the issuer's desk, within its daily gate" },
        { title: "Priced", text: `At the next NAV, after ${delay}` },
        { title: "Settled", text: "The money is back in the vault" },
      ];
}

/** The step in progress: 1 to 3, or undefined when the vault has nothing to redeem. */
function currentStep(v: VaultState): number | undefined {
  const [oldest] = v.openRedemptions;
  if (oldest) return redemptionStatus(oldest, v) === "ready" ? 3 : 2;
  return (v.fundShares ?? 0n) > 0n ? 1 : undefined;
}

/** The ledger clock, advanced every second between two reads of the vault. */
function useLedgerClock(v?: VaultState): number {
  const read = v?.now ?? 0;
  const [clock, setClock] = useState({ read, now: read });
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setClock({ read, now: read + Math.floor((Date.now() - start) / 1_000) }), 1_000);
    return () => clearInterval(timer);
  }, [read]);
  return clock.read === read ? clock.now : read;
}

function statusText(r: OpenRedemption, v: VaultState, now: number): string {
  switch (redemptionStatus(r, v)) {
    case "ready":
      return "paid by the issuer: ready to collect";
    case "payable":
      return "due: the issuer can burn and pay it";
    case "waits-for-nav":
      return "waits for the next NAV";
    case "maturing":
      return r.readyAt === undefined ? "–" : `due in ${formatDuration(r.readyAt - now)}`;
  }
}

/** The vault's redemptions at the issuer, and the button that lets any visitor move them forward. */
export function Redemptions({ v, last }: { v?: VaultState; last?: Activity }) {
  const { fund, signer, sending } = useApp();
  const { running, waitingUntil, start } = useRedemptionRun();
  const now = useLedgerClock(v);
  const issuerPays = fund.kind === "spiko";
  const step = v ? currentStep(v) : undefined;
  const next = v ? nextCall(v) : undefined;
  const calls = v ? callsLeft(v, issuerPays) : 0;
  const canRun = next !== undefined && (next.do !== "nothing" && (next.do !== "wait" || issuerPays));

  return (
    <Part
      title="Redemptions at the issuer"
      note={
        <>
          Anyone can make these calls, with no special right: the money can only go back to the vault.{" "}
          {issuerPays
            ? "Here you can finish the whole redemption yourself. If nobody does, a scheduled keeper job does it later."
            : "A keeper job on GitHub Actions makes them too, and publishes the two simulated NAVs, on a schedule GitHub may delay or skip."}
        </>
      }
    >
      <ol className="flow">
        {stepsOf(fund).map(({ title, text }, index) => (
          <li key={title} className={step === index + 1 ? "on" : undefined} aria-current={step === index + 1 ? "step" : undefined}>
            <b>
              {index + 1}. {title}
            </b>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <div className="row">
        <span className="mut">{fund.share} in the vault, not sent yet</span>
        <span>{sharesText(fund, v?.fundShares)}</span>
      </div>
      {v?.openRedemptions.length === 0 && (
        <div className="row">
          <span className="mut">Open requests at the issuer</span>
          <span>none</span>
        </div>
      )}
      {v?.openRedemptions.map((r) => (
        <div className="row" key={r.id.toString()}>
          <span>
            Request #{r.id.toString()}: {sharesText(fund, r.shares)}
          </span>
          <span className="small">{statusText(r, v, now)}</span>
        </div>
      ))}
      {last && (
        <div className="row">
          <span className="mut">Last redemption paid</span>
          <span className="small">
            {last.detail}, {new Date(last.at).toLocaleDateString()} <TxLink hash={last.txHash} />
          </span>
        </div>
      )}
      {running || canRun ? (
        <div className="actions">
          <button className="btn" disabled={!signer || sending || running} onClick={() => void start()}>
            {running ? "Working…" : issuerPays ? "Finish the redemption" : "Run the redemption calls"}
            {!running && ` (${calls} transaction${calls === 1 ? "" : "s"})`}
          </button>
          {!signer && <span className="mut"> Connect to run it.</span>}
          {waitingUntil !== undefined && (
            <span className="mut"> The issuer pays in {formatDuration(waitingUntil - now)}. Keep this page open.</span>
          )}
        </div>
      ) : (
        next && <p className="note">{idleText(next, v, now)}</p>
      )}
    </Part>
  );
}

function idleText(next: ReturnType<typeof nextCall>, v: VaultState | undefined, now: number): string {
  if (next.do === "nothing") return next.why;
  if (next.do !== "wait") return "";
  const held = (v?.fundShares ?? 0n) > 0n ? " The shares the vault still holds go with the next request." : "";
  return `The desk can price the oldest request in ${formatDuration(next.until - now)}, at the next NAV the keeper publishes.${held}`;
}
