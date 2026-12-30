import type { ReactNode } from "react";
import { explorer } from "../config.ts";
import type { Fund } from "../funds.ts";
import { cashText } from "../funds.ts";
import { formatAmount, formatBps, formatDuration } from "../lib/format.ts";
import { guardReadings, type Reading } from "../lib/guards.ts";
import { useApp } from "../state/app.tsx";
import { href } from "../state/route.ts";
import { issuerOf } from "../stellar/clients.ts";
import type { AccountState, VaultState } from "../stellar/reads.ts";
import { Check, type CheckState, Part, Sim } from "./ui.tsx";

const state = ({ ok }: Reading): CheckState => (ok === undefined ? "unknown" : ok ? "ok" : "bad");

/** Like `state`, with a warning in the last fifth before the limit. */
const ageState = (age: Reading): CheckState =>
  age.ok && age.value !== undefined && age.limit !== undefined && age.value > age.limit * 0.8 ? "warn" : state(age);

/** What the vault checks before it buys, as it stands now. */
export function GuardsCard({ vault, account }: { vault?: VaultState; account?: AccountState }) {
  const { fund, signer } = useApp();
  const params = vault?.params;
  const firstNav = vault?.nav !== undefined && vault.previousNav === undefined;
  const { navAge, navMove, referenceAge, navGap } = guardReadings(fund, vault);
  const cap = (value: bigint | undefined): string => (value === undefined ? "–" : formatAmount(value, 7, 0));
  const ago = (age: Reading): string => (age.value === undefined ? "–" : `${formatDuration(age.value)} ago`);
  const ageLimit = `limit ${navAge.limit === undefined ? "–" : formatDuration(navAge.limit)}${fund.navAgeSkipsWeekends ? ", weekends not counted" : ""}`;
  const gapText = navGap.value === undefined ? "–" : formatBps(navGap.value, 3);
  const gapLimit = `limit ${navGap.limit === undefined ? "–" : formatBps(navGap.limit)}`;
  const proven = fund.kind === "spiko" && fund.nav === "proven";
  const reference: CheckState =
    vault?.referenceFeed === null ? "warn" : navGap.ok === undefined ? "unknown" : navGap.ok && referenceAge.ok ? "ok" : "bad";

  return (
    <Part
      title="What the vault checks first"
      note="One red line and the contract refuses the sale. These are its own values, read from testnet."
    >
      {signer && <Approval fund={fund} approved={account?.approved} holds={(account?.fundShares ?? 0n) > 0n} />}
      <Check state={ageState(navAge)}>
        {proven
          ? `${fund.model}'s official NAV, written on Ethereum by Chainlink`
          : fund.kind === "spiko"
            ? "Spiko's own NAV, from its feed on Arbitrum One: copied to testnet"
            : "NAV fresh: published"}{" "}
        {ago(navAge)} ({ageLimit})
      </Check>
      {proven && (
        <Check state={vault?.proof ? "ok" : "unknown"}>
          {vault?.proof ? (
            <>
              Proven: {vault.proof.signers} of Ethereum's 512 validators{" "}
              <a href={explorer.slot(vault.proof.slot)} target="_blank" rel="noreferrer">
                signed the block it is in ↗
              </a>
            </>
          ) : (
            "Reading how that NAV was proven"
          )}
          <div className="mut small">
            A contract checked their signature. No key of ours can publish a price, and <a href={href("cheat", fund.key)}>you can try</a>.
          </div>
        </Check>
      )}
      <Check state={firstNav ? "unknown" : state(navMove)}>
        NAV move since the previous one:{" "}
        {firstNav ? "nothing to compare yet, it is the first" : navMove.value === undefined ? "–" : formatBps(navMove.value, 3)} (limit{" "}
        {navMove.limit === undefined ? "–" : formatBps(navMove.limit)})
      </Check>
      {!proven && (
        <Check state={reference}>
          {vault?.referenceFeed === null ? (
            "No second NAV source: the fund's own feed alone prices exits"
          ) : fund.kind === "spiko" ? (
            <>
              Chainlink's NAV on Ethereum agrees: {gapText} apart ({gapLimit})
              <div className="mut small">
                Both are eurSAFO's official NAV, as our keeper last copied it. The keeper can run many hours after Spiko publishes a new
                one: until then, exits are priced at this copy.
              </div>
            </>
          ) : (
            <>
              Second NAV source agrees: {gapText} apart, published {ago(referenceAge)} ({gapLimit}) <Sim />
            </>
          )}
        </Check>
      )}
      <Check state={params ? "ok" : "unknown"}>
        Caps: {cap(params?.max_exit_per_tx)} {fund.cash} per exit, {cap(params?.max_exit_per_holder_per_day)} per holder per day,{" "}
        {cap(params?.max_exit_per_day)} for the vault per day
      </Check>
      {account?.exitCapacity !== undefined && (
        <Check state={account.exitCapacity > 0n ? "ok" : "warn"}>
          You can exit up to {cashText(fund, account.exitCapacity)} right now (caps and free liquidity)
        </Check>
      )}
      <Check state={vault?.paused === undefined ? "unknown" : vault.paused ? "bad" : "ok"}>
        {vault?.paused
          ? "Exits are paused by the guardian"
          : vault?.admin === null
            ? "Nobody can pause the vault or change its rules: its admin role was given up"
            : "Vault not paused"}
      </Check>
    </Part>
  );
}

/** Whether the fund itself accepts this account as a holder. Without approval, only an account with shares to sell has a problem. */
function Approval({ fund, approved, holds }: { fund: Fund; approved?: boolean; holds: boolean }) {
  const { signer, send, sending } = useApp();
  const check: CheckState = approved ? "ok" : approved === false && holds ? "bad" : "unknown";
  let text: ReactNode;
  if (fund.kind === "spiko") {
    text =
      approved === false
        ? "Not approved yet in the fund's permission manager (role WLISTED)"
        : "Approved in the fund's permission manager (role WLISTED)";
  } else {
    text = approved === false ? "Not on the fund's KYC allowlist" : "Account verified in the fund's KYC registry";
  }
  return (
    <Check state={check}>
      {text} <Sim />
      {approved === false && fund.kind === "sep57" && signer && (
        <div>
          <button
            className="pill"
            disabled={sending}
            onClick={() => void send("Verify me (simulated KYC)", (c) => issuerOf(c, "sep57").selfVerify(signer.address))}
          >
            Verify me (testnet only)
          </button>
        </div>
      )}
    </Check>
  );
}
