import { useState } from "react";
import { Check, Sim } from "../components/ui.tsx";
import { type Sep57Fund, sharesText, type SpikoFund } from "../funds.ts";
import { useApp } from "../state/app.tsx";
import { issuerOf } from "../stellar/clients.ts";
import type { AccountState } from "../stellar/reads.ts";

const ONE = 10_000_000n;
/** tUSD a demo holder invests in the simulated dOVN fund. */
const SUBSCRIPTION = 10_000n * ONE;

interface SetupProps<F> {
  fund: F;
  me: AccountState;
  onShares: (received: bigint) => void;
}

/** Turns the connected account into a holder of the fund with test shares to sell, and tells how many it got. */
export function HolderSetup({ onShares }: Pick<SetupProps<never>, "onShares">) {
  const { fund, signer, account } = useApp();
  const me = account.data;
  if (!signer || !me) return null;
  return (
    <div className="card">
      <h2>
        {(me.fundShares ?? 0n) > 0n ? "Need more fund shares?" : "No fund shares yet?"} <Sim />
      </h2>
      {fund.kind === "spiko" ? <JoinSpikoFund fund={fund} me={me} onShares={onShares} /> : <SubscribeToDesk fund={fund} me={me} onShares={onShares} />}
    </div>
  );
}

/** One transaction: the contract that plays the issuer approves the account and issues shares to it. */
function JoinSpikoFund({ fund, me, onShares }: SetupProps<SpikoFund>) {
  const { signer, send, sending } = useApp();
  const holds = (me.fundShares ?? 0n) > 0n;
  if (!signer) return null;

  const join = async (): Promise<void> => {
    const sent = await send(`Get 10,000 ${fund.share} (simulated issuer)`, (c) => issuerOf(c, "spiko").join(signer.address));
    if (sent) onShares(sent.result);
  };

  return (
    <>
      <div className="mut small" style={{ marginBottom: 8 }}>
        A contract of ours plays the fund's issuer. In one transaction it approves your account in the permission manager, as
        after a KYC, and issues test shares to you.
      </div>
      <Check state={me.approved ? "ok" : "unknown"}>Approved as a holder (role WLISTED)</Check>
      <Check state={holds ? "ok" : "unknown"}>
        10,000 {fund.share} of test shares{holds ? `: you hold ${sharesText(fund, me.fundShares)}` : ""}
      </Check>
      <p>
        <button className="btn ghost full" disabled={sending} onClick={() => void join()}>
          Get 10,000 {fund.share} (1 transaction)
        </button>
      </p>
    </>
  );
}

/** KYC, test stablecoin, then a subscription at the fund's desk, the way an investor would do it. */
function SubscribeToDesk({ fund, me, onShares }: SetupProps<Sep57Fund>) {
  const { signer, send, sending } = useApp();
  const [running, setRunning] = useState(false);
  if (!signer) return null;

  const verified = me.approved === true;
  const hasCash = (me.cash ?? 0n) >= SUBSCRIPTION;
  const holds = (me.fundShares ?? 0n) > 0n;

  const run = async (): Promise<void> => {
    setRunning(true);
    try {
      if (!verified && !(await send("Verify me (simulated KYC)", (c) => issuerOf(c, "sep57").selfVerify(signer.address)))) return;
      if (!hasCash && !(await send("Get 10,000 test tUSD (faucet)", (c) => c.faucet(signer.address, SUBSCRIPTION)))) return;
      const sent = await send("Invest 10,000 tUSD in the demo fund", (c) =>
        issuerOf(c, "sep57").subscribe(signer.address, SUBSCRIPTION),
      );
      if (sent) onShares(sent.result);
    } finally {
      setRunning(false);
    }
  };

  const steps = (!verified ? 1 : 0) + (!hasCash ? 1 : 0) + 1;
  return (
    <>
      <div className="mut small" style={{ marginBottom: 8 }}>
        Become a holder of the Demo Overnight Fund the way an investor would: pass the issuer's KYC, then subscribe at its desk
        at NAV.
      </div>
      <Check state={verified ? "ok" : "unknown"}>KYC with the issuer (self-service on testnet only)</Check>
      {/* The faucet's tUSD is spent by the subscription: holding shares means this step was done. */}
      <Check state={hasCash || holds ? "ok" : "unknown"}>10,000 test tUSD from the faucet</Check>
      <Check state={holds ? "ok" : "unknown"}>
        Subscribe 10,000 tUSD at the fund's desk{holds ? `: you hold ${sharesText(fund, me.fundShares)}` : ""}
      </Check>
      <p>
        <button className="btn ghost full" disabled={sending || running} onClick={() => void run()}>
          {running ? "Working…" : `Get about 10,000 ${fund.share} (${steps} transaction${steps > 1 ? "s" : ""})`}
        </button>
      </p>
    </>
  );
}
