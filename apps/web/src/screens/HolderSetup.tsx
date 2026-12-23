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
}

/** Turns the connected account into a holder of the fund with test shares to sell. */
export function HolderSetup() {
  const { fund, signer, account } = useApp();
  const me = account.data;
  if (!signer || !me) return null;
  return (
    <div className="setup">
      <h3>
        {(me.fundShares ?? 0n) > 0n ? "Need more fund shares?" : "No fund shares yet?"} <Sim />
      </h3>
      {fund.kind === "spiko" ? <JoinSpikoFund fund={fund} me={me} /> : <SubscribeToDesk fund={fund} me={me} />}
    </div>
  );
}

/** The main button of the page for a newcomer, a quiet one below the sale for a holder. */
const buttonFor = (me: AccountState): string => ((me.fundShares ?? 0n) > 0n ? "pill" : "btn full");

/** One transaction: the contract that plays the issuer approves the account and issues shares to it. */
function JoinSpikoFund({ fund, me }: SetupProps<SpikoFund>) {
  const { signer, send, sending } = useApp();
  const holds = (me.fundShares ?? 0n) > 0n;
  if (!signer) return null;

  const join = (): Promise<unknown> => send(`Get 10,000 ${fund.share} (simulated issuer)`, (c) => issuerOf(c, "spiko").join(signer.address));

  return (
    <>
      <button className={buttonFor(me)} disabled={sending} aria-busy={sending || undefined} onClick={() => void join()}>
        {sending ? "Waiting for the network" : `Get 10,000 ${fund.share} (1 transaction)`}
      </button>
      <p className="note">
        A contract of ours plays the fund's issuer. It approves your account in the permission manager, as after a KYC, and issues test
        shares to you.
      </p>
      <Check state={me.approved ? "ok" : "unknown"}>Approved as a holder (role WLISTED)</Check>
      <Check state={holds ? "ok" : "unknown"}>
        10,000 {fund.share} of test shares{holds ? `: you hold ${sharesText(fund, me.fundShares)}` : ""}
      </Check>
    </>
  );
}

/** KYC, test stablecoin, then a subscription at the fund's desk, the way an investor would do it. */
function SubscribeToDesk({ fund, me }: SetupProps<Sep57Fund>) {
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
      await send("Invest 10,000 tUSD in the demo fund", (c) => issuerOf(c, "sep57").subscribe(signer.address, SUBSCRIPTION));
    } finally {
      setRunning(false);
    }
  };

  const steps = (!verified ? 1 : 0) + (!hasCash ? 1 : 0) + 1;
  return (
    <>
      <button className={buttonFor(me)} disabled={sending || running} aria-busy={running || undefined} onClick={() => void run()}>
        {running ? "Waiting for the network" : `Get about 10,000 ${fund.share} (${steps} transaction${steps > 1 ? "s" : ""})`}
      </button>
      <p className="note">
        Become a holder of the Demo Overnight Fund the way an investor would: pass the issuer's KYC, then subscribe at its desk at NAV.
      </p>
      <Check state={verified ? "ok" : "unknown"}>KYC with the issuer (self-service on testnet only)</Check>
      {/* The faucet's tUSD is spent by the subscription: holding shares means this step was done. */}
      <Check state={hasCash || holds ? "ok" : "unknown"}>10,000 test tUSD from the faucet</Check>
      <Check state={holds ? "ok" : "unknown"}>
        Subscribe 10,000 tUSD at the fund's desk{holds ? `: you hold ${sharesText(fund, me.fundShares)}` : ""}
      </Check>
    </>
  );
}
