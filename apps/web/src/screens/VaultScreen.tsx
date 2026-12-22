import { type ReactNode, useMemo } from "react";
import { Amount, Sim, Stat, TxLink } from "../components/ui.tsx";
import { explorer, REPO_URL } from "../config.ts";
import { cashText, type ContractKind, sharesText } from "../funds.ts";
import { formatAmount, formatBps, formatDuration, ratioBps, shortAddress } from "../lib/format.ts";
import { guardReadings, type Reading } from "../lib/guards.ts";
import { useApp } from "../state/app.tsx";
import { type Polled, usePolling } from "../state/usePolling.ts";
import { type Activity, ActivityFeed, type VaultActivity } from "../stellar/activity.ts";
import type { VaultState } from "../stellar/reads.ts";
import { Redemptions } from "./Redemptions.tsx";

const KIND_TAGS: Record<ContractKind, ReactNode> = {
  product: <span className="good small">the product</span>,
  "real-code": <Sim>real code, simulated fund</Sim>,
  simulated: <Sim />,
};

/** What the current build adds (decision 0010). */
const OLDER_BUILD_URL = `${REPO_URL}/blob/main/docs/decisions/0010-fee-release-redemption-size-weekends.md`;

export function VaultScreen() {
  const { fund, vault, refreshKey } = useApp();
  const feed = useMemo(() => new ActivityFeed(fund), [fund]);
  const load = useMemo(() => () => feed.load(), [feed]);
  const activity = usePolling(load, 20_000, `activity:${fund.key}`, refreshKey);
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
        <Stat label="Total assets" value={<Amount value={v?.totalAssets} digits={0} />} sub={`${fund.cash}, owned by LPs`} />
        <Stat label="Free liquidity" value={<Amount value={v?.freeLiquidity} digits={0} />} sub="ready for exits and withdrawals" />
        <Stat
          label="Fund shares at NAV"
          value={<Amount value={v?.exposureValue} digits={0} />}
          sub={`${fund.cash}: ${sharesText(fund, v?.fundExposure, 0)} held or at the issuer`}
        />
        <Stat label="Withdrawal queue" value={<Amount value={v?.queueDebt} digits={0} />} sub={`${fund.cash} owed to queued LPs`} />
      </div>
      <div className="bar" style={{ height: 14, marginBottom: 6 }}>
        <i style={{ width: `${cashPct}%`, background: "var(--accent)" }} />
        <i style={{ width: `${whole > 0n ? 100 - cashPct : 0}%`, background: "var(--accent2)" }} />
      </div>
      <div className="mut small" style={{ marginBottom: 20 }}>
        <span className="good">■</span> cash {cashText(fund, cash, 0)} · <span style={{ color: "var(--accent2)" }}>■</span> fund shares
        at NAV {cashText(fund, exposure, 0)}
      </div>
      <div className="grid g2">
        <GuardStatus v={v} />
        <Redemptions v={v} last={activity.data?.lastSettlement} />
      </div>
      <RecentActivity activity={activity} />
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Contracts on testnet</h2>
        {fund.olderBuild && (
          <div className="note">
            This vault runs an earlier build of Spillway, without{" "}
            <a href={OLDER_BUILD_URL} target="_blank" rel="noreferrer">
              three later improvements ↗
            </a>
            . The dEON vault runs the current one.
          </div>
        )}
        <table>
          <tbody>
            {fund.contracts.map(({ name, id, kind }) => (
              <tr key={id}>
                <td>
                  {name} {KIND_TAGS[kind]}
                </td>
                <td>
                  <a className="mono" href={explorer.contract(id)} target="_blank" rel="noreferrer">
                    {id.slice(0, 6)}…{id.slice(-6)} ↗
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
  const { fund } = useApp();
  const params = v?.params;
  const { navAge, navMove, referenceAge, navGap } = guardReadings(fund, v);
  const mark = ({ ok }: Reading): string | undefined => (ok === undefined ? undefined : ok ? "good" : "bad");
  const reference = v?.referenceNav;
  return (
    <div className="card">
      <h2>Guard status</h2>
      <div className="row">
        <span>{fund.kind === "spiko" ? "NAV, last copy of Spiko's feed" : "NAV"}</span>
        <span>{v?.nav ? `${formatAmount(v.nav.price, 7, 7)} ${fund.cash} per ${fund.share}` : "–"}</span>
      </div>
      <div className="row">
        <span>NAV freshness {fund.navAgeSkipsWeekends && <span className="mut small">(weekends not counted)</span>}</span>
        <span className={mark(navAge)}>
          {navAge.value !== undefined ? formatDuration(navAge.value) : "–"} (max {navAge.limit !== undefined ? formatDuration(navAge.limit) : "–"})
        </span>
      </div>
      <div className="row">
        <span>NAV move vs previous</span>
        <span className={mark(navMove)}>
          {navMove.value !== undefined ? formatBps(navMove.value, 3) : "–"} (max {navMove.limit !== undefined ? formatBps(navMove.limit) : "–"})
        </span>
      </div>
      <div className="row">
        <span>
          {fund.kind === "spiko" ? "Second NAV, last copy of Chainlink's feed" : <>Second NAV source <Sim /></>}
        </span>
        <span className={referenceAge.ok === false ? "bad" : undefined}>
          {v?.referenceFeed === null
            ? "none set"
            : reference
              ? `${formatAmount(reference.price, 7, 7)} (${referenceAge.value !== undefined ? formatDuration(referenceAge.value) : "–"} old)`
              : "–"}
        </span>
      </div>
      <div className="row">
        <span>Gap between the two NAVs</span>
        <span className={mark(navGap)}>
          {navGap.value !== undefined ? formatBps(navGap.value, 3) : "–"} (max {navGap.limit !== undefined ? formatBps(navGap.limit) : "–"})
        </span>
      </div>
      <div className="row">
        <span>Exit fee</span>
        <span>{params ? formatBps(params.fee_bps) : "–"}</span>
      </div>
      {fund.kind === "sep57" && (
        <div className="row">
          <span>
            Issuer's daily gate left <span className="mut small">(10% of the fund a day, for all redeemers)</span>
          </span>
          <span>{sharesText(fund, v?.gateRemaining, 0)}</span>
        </div>
      )}
      <div className="row">
        <span>Pause</span>
        <span className={v?.paused === undefined ? undefined : v.paused ? "bad" : "good"}>
          {v?.paused === undefined ? "–" : v.paused ? "Paused" : "Not paused"}
        </span>
      </div>
    </div>
  );
}

/** Who made the call of an event: this visitor, the account the event names, or who may make it. */
function Caller({ item, mine }: { item: Activity; mine: boolean }) {
  if (mine) return <b className="small">you</b>;
  if (item.account) {
    return (
      <a className="mono" href={explorer.account(item.account)} target="_blank" rel="noreferrer">
        {shortAddress(item.account)}
      </a>
    );
  }
  return <span className="mut small">{item.role === "anyone" ? "anyone may call it" : (item.role ?? "–")}</span>;
}

/** The vault's latest events from testnet RPC (about the last 7 days), with explorer links. */
export function RecentActivity({ activity }: { activity: Polled<VaultActivity> }) {
  const { txs } = useApp();
  const items = activity.data?.items ?? [];
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h2>
        Recent activity <span className="mut small">· events from testnet RPC, last 7 days</span>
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
                <th>Who</th>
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
                    <Caller item={item} mine={txs.some((tx) => tx.hash === item.txHash)} />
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
