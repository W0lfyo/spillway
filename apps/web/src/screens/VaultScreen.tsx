import { useMemo, useState } from "react";
import { Amount, Sim, Stat, TxLink } from "../components/ui.tsx";
import { type ContractKey, CONTRACTS, explorer } from "../config.ts";
import { formatAmount, formatBps, formatDuration, gapBps, ratioBps, shortAddress } from "../lib/format.ts";
import { keeperCalls, redemptionStatus } from "../lib/redemptions.ts";
import { useApp } from "../state/app.tsx";
import { type Polled, usePolling } from "../state/usePolling.ts";
import { type Activity, ActivityFeed, type VaultActivity } from "../stellar/activity.ts";
import type { VaultState } from "../stellar/reads.ts";

const CONTRACT_LABELS: { key: ContractKey; name: string; simulated: boolean }[] = [
  { key: "vault", name: "Spillway vault", simulated: false },
  { key: "fund", name: "Fund share token (dOVN)", simulated: true },
  { key: "kyc", name: "KYC registry", simulated: true },
  { key: "compliance", name: "Compliance", simulated: true },
  { key: "oracle", name: "NAV oracle (the fund's own feed)", simulated: true },
  { key: "reference", name: "Second NAV feed (reference)", simulated: true },
  { key: "desk", name: "Redemption desk", simulated: true },
  { key: "usd", name: "tUSD stablecoin", simulated: true },
];

export function VaultScreen() {
  const { vault } = useApp();
  const feed = useMemo(() => new ActivityFeed(), []);
  const load = useMemo(() => () => feed.load(), [feed]);
  const activity = usePolling(load, 20_000, "activity");
  const v = vault.data;
  const cash = v?.cash ?? 0n;
  const exposure = v?.exposureValue ?? 0n;
  const whole = cash + exposure;
  const cashPct = whole > 0n ? ratioBps(cash, whole) / 100 : 0;
  return (
    <section>
      <h2>
        Vault dashboard <span className="mut small">· live from testnet RPC, refreshed every 20 s</span>
      </h2>
      {vault.error !== undefined && !v && <div className="error-box">Cannot read the vault right now. Testnet RPC may be busy.</div>}
      <div className="grid g4" style={{ margin: "16px 0" }}>
        <Stat label="Total assets" value={<Amount value={v?.totalAssets} digits={0} />} sub="tUSD, owned by LPs" />
        <Stat label="Free liquidity" value={<Amount value={v?.freeLiquidity} digits={0} />} sub="ready for exits and withdrawals" />
        <Stat
          label="Fund shares at NAV"
          value={<Amount value={v?.exposureValue} digits={0} />}
          sub={`tUSD: ${v?.fundExposure !== undefined ? formatAmount(v.fundExposure, 7, 0) : "–"} dOVN held or at the issuer's desk`}
        />
        <Stat label="Withdrawal queue" value={<Amount value={v?.queueDebt} digits={0} />} sub="tUSD owed to queued LPs" />
      </div>
      <div className="bar" style={{ height: 14, marginBottom: 6 }}>
        <i style={{ width: `${cashPct}%`, background: "var(--accent)" }} />
        <i style={{ width: `${whole > 0n ? 100 - cashPct : 0}%`, background: "var(--accent2)" }} />
      </div>
      <div className="mut small" style={{ marginBottom: 20 }}>
        <span className="good">■</span> cash {formatAmount(cash, 7, 0)} tUSD · <span style={{ color: "var(--accent2)" }}>■</span> fund shares
        at NAV {formatAmount(exposure, 7, 0)} tUSD
      </div>
      <div className="grid g2">
        <GuardStatus v={v} />
        <Redemptions v={v} last={activity.data?.lastSettlement} />
      </div>
      <RecentActivity activity={activity} />
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Contracts on testnet</h2>
        <table>
          <tbody>
            {CONTRACT_LABELS.map(({ key, name, simulated }) => (
              <tr key={key}>
                <td>
                  {name} {simulated ? <Sim /> : <span className="good small">the product</span>}
                </td>
                <td>
                  <a className="mono" href={explorer.contract(CONTRACTS[key])} target="_blank" rel="noreferrer">
                    {CONTRACTS[key].slice(0, 6)}…{CONTRACTS[key].slice(-6)} ↗
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function GuardStatus({ v }: { v?: VaultState }) {
  const params = v?.params;
  const age = v?.nav ? v.now - v.nav.timestamp : undefined;
  const maxAge = params ? Number(params.max_nav_age) : undefined;
  const move = v?.nav && v.previousNav ? gapBps(v.nav.price, v.previousNav.price) : undefined;
  const reference = v?.referenceNav;
  const refAge = v && reference ? v.now - reference.timestamp : undefined;
  const gap = v?.nav && reference ? gapBps(v.nav.price, reference.price) : undefined;
  return (
    <div className="card">
      <h2>Guard status</h2>
      <div className="row">
        <span>NAV</span>
        <span>{v?.nav ? `${formatAmount(v.nav.price, 7, 7)} tUSD per dOVN` : "–"}</span>
      </div>
      <div className="row">
        <span>NAV freshness</span>
        <span className={age !== undefined && maxAge !== undefined && age > maxAge ? "bad" : "good"}>
          {age !== undefined ? formatDuration(age) : "–"} (max {maxAge !== undefined ? formatDuration(maxAge) : "–"})
        </span>
      </div>
      <div className="row">
        <span>NAV move vs previous</span>
        <span className={move !== undefined && params && move > params.max_nav_jump_bps ? "bad" : "good"}>
          {move !== undefined ? formatBps(move, 3) : "–"} (max {params ? formatBps(params.max_nav_jump_bps) : "–"})
        </span>
      </div>
      <div className="row">
        <span>
          Second NAV source <Sim />
        </span>
        <span className={refAge !== undefined && maxAge !== undefined && refAge > maxAge ? "bad" : undefined}>
          {v?.referenceFeed === null
            ? "none set"
            : reference
              ? `${formatAmount(reference.price, 7, 7)} (${refAge !== undefined ? formatDuration(refAge) : "–"} old)`
              : "–"}
        </span>
      </div>
      <div className="row">
        <span>Gap between the two NAVs</span>
        <span className={gap !== undefined && params && gap > params.max_nav_divergence_bps ? "bad" : "good"}>
          {gap !== undefined ? formatBps(gap, 3) : "–"} (max {params ? formatBps(params.max_nav_divergence_bps) : "–"})
        </span>
      </div>
      <div className="row">
        <span>Exit fee</span>
        <span>{params ? formatBps(params.fee_bps) : "–"}</span>
      </div>
      <div className="row">
        <span>
          Issuer's daily gate left <span className="mut small">(10% of the fund a day, for all redeemers)</span>
        </span>
        <span>{v?.gateRemaining !== undefined ? `${formatAmount(v.gateRemaining, 7, 0)} dOVN` : "–"}</span>
      </div>
      <div className="row">
        <span>Pause</span>
        <span className={v?.paused ? "bad" : "good"}>{v?.paused === undefined ? "–" : v.paused ? "Paused" : "Not paused"}</span>
      </div>
    </div>
  );
}

export function Redemptions({ v, last }: { v?: VaultState; last?: Activity }) {
  const { signer, send, sending } = useApp();
  const [running, setRunning] = useState(false);
  const calls = v ? keeperCalls(v) : undefined;
  const count = calls ? calls.settle.length + (calls.submit ? 1 : 0) : 0;

  const runKeeper = async (): Promise<void> => {
    if (!calls) return;
    setRunning(true);
    try {
      for (const r of calls.settle) {
        await send(`Settle redemption #${r.id}`, (c) => c.vault.settle({ id: r.id }));
      }
      if (calls.submit) await send("Send the vault's dOVN to the desk", (c) => c.vault.submit_redemptions());
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="card">
      <h2>Redemptions at the issuer</h2>
      <div className="row">
        <span className="mut">dOVN in the vault, not sent yet</span>
        <span>{v?.fundShares !== undefined ? formatAmount(v.fundShares) : "–"}</span>
      </div>
      {v?.openRedemptions.length === 0 && (
        <div className="row">
          <span className="mut">Open desk requests</span>
          <span>none</span>
        </div>
      )}
      {v?.openRedemptions.map((r) => (
        <div className="row" key={r.id.toString()}>
          <span>
            Request #{r.id.toString()}: {formatAmount(r.shares)} dOVN
          </span>
          <span className="small">
            {redemptionStatus(r, v) === "ready"
              ? "ready to settle"
              : redemptionStatus(r, v) === "waits-for-nav"
                ? "waits for the next NAV"
                : r.readyAt !== undefined
                  ? `matures in ${formatDuration(r.readyAt - v.now)}`
                  : "–"}
          </span>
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
      <div className="note">
        Anyone can send the vault's shares to the desk and collect what it pays: these calls need no special right. A keeper job on
        GitHub Actions does both and publishes the two simulated NAVs, on a schedule GitHub may delay or skip.
      </div>
      {calls?.idle === undefined ? (
        <p>
          <button className="btn ghost" disabled={!signer || sending || running || count === 0} onClick={() => void runKeeper()}>
            {running ? "Working…" : `Run keeper (${count} call${count === 1 ? "" : "s"})`}
          </button>
          {!signer && <span className="mut small"> Connect to run it.</span>}
        </p>
      ) : (
        <div className="note">{calls.idle}</div>
      )}
    </div>
  );
}

/** The vault's latest events from testnet RPC (about the last 7 days), with explorer links. */
function RecentActivity({ activity }: { activity: Polled<VaultActivity> }) {
  const items = activity.data?.items ?? [];
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h2>
        Recent activity <span className="mut small">· vault events from testnet RPC, last 7 days</span>
      </h2>
      {activity.loading && <p className="mut">Reading events…</p>}
      {!activity.loading && activity.error !== undefined && items.length === 0 && (
        <div className="error-box">Cannot read events right now. Testnet RPC may be busy.</div>
      )}
      {!activity.loading && activity.error === undefined && items.length === 0 && <p className="mut">No vault activity in the last 7 days.</p>}
      {items.length > 0 && (
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>What</th>
                <th>Account</th>
                <th>Amounts</th>
                <th>Tx</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="mut small" title={new Date(item.at).toISOString()}>
                    {new Date(item.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
                  </td>
                  <td>{item.label}</td>
                  <td>
                    {item.account ? (
                      <a className="mono" href={explorer.account(item.account)} target="_blank" rel="noreferrer">
                        {shortAddress(item.account)}
                      </a>
                    ) : (
                      <span className="mut small">{item.role ?? "–"}</span>
                    )}
                  </td>
                  <td className="small">{item.detail}</td>
                  <td>
                    <TxLink hash={item.txHash} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
