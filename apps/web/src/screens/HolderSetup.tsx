import { useState } from "react";
import { Check, Sim } from "../components/ui.tsx";
import { formatAmount } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";

const ONE = 10_000_000n;
/** tUSD a demo holder invests in the simulated fund. */
const SUBSCRIPTION = 10_000n * ONE;

/**
 * Turns the connected account into a fund holder, the way a real investor
 * would be one: KYC with the issuer, then a subscription at the fund's desk.
 * Every part is simulated on testnet.
 */
export function HolderSetup() {
  const { signer, account, send, sending } = useApp();
  const [running, setRunning] = useState(false);
  const me = account.data;
  if (!signer || !me) return null;

  const verified = me.verified === true;
  const hasCash = (me.usd ?? 0n) >= SUBSCRIPTION;
  const holds = (me.fundShares ?? 0n) > 0n;

  const run = async (): Promise<void> => {
    setRunning(true);
    try {
      if (!verified) {
        const ok = await send("Verify me (simulated KYC)", (c) => c.kyc.self_verify({ account: signer.address }));
        if (!ok) return;
      }
      if (!hasCash) {
        const ok = await send("Get 10,000 test tUSD (faucet)", (c) => c.usd.faucet({ to: signer.address, amount: SUBSCRIPTION }));
        if (!ok) return;
      }
      await send("Invest 10,000 tUSD in the demo fund", (c) => c.desk.subscribe({ investor: signer.address, amount: SUBSCRIPTION }));
    } finally {
      setRunning(false);
    }
  };

  const steps = (!verified ? 1 : 0) + (!hasCash ? 1 : 0) + 1;
  return (
    <div className="card">
      <h2>{holds ? "Need more fund shares?" : "No fund shares yet?"}</h2>
      <div className="mut small" style={{ marginBottom: 8 }}>
        Become a holder of the Demo Overnight Fund the way an investor would: pass the issuer's KYC, then subscribe at its desk
        at NAV. <Sim />
      </div>
      <Check state={verified ? "ok" : "unknown"}>KYC with the issuer (self-service on testnet only)</Check>
      {/* The faucet's tUSD is spent by the subscription: holding shares means this step was done. */}
      <Check state={hasCash || holds ? "ok" : "unknown"}>10,000 test tUSD from the faucet</Check>
      <Check state={holds ? "ok" : "unknown"}>
        Subscribe 10,000 tUSD at the fund's desk{holds ? `: you hold ${formatAmount(me.fundShares ?? 0n)} dOVN` : ""}
      </Check>
      <p>
        <button className="btn ghost full" disabled={sending || running} onClick={() => void run()}>
          {running ? "Working…" : `Get about 10,000 dOVN (${steps} transaction${steps > 1 ? "s" : ""})`}
        </button>
      </p>
    </div>
  );
}
