import { type ReactNode, useMemo, useState } from "react";
import { Head } from "../components/Stage.tsx";
import { Amount, Part, Sim, TxLink } from "../components/ui.tsx";
import { explorer, source } from "../config.ts";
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

const KNOWN_LIMITS_URL = source("docs/SECURITY.md#known-limits");

export function VaultScreen() {
  const { fund, vault, refreshKey } = useApp();
  const feed = useMemo(() => new ActivityFeed(fund), [fund]);
  const load = useMemo(() => () => feed.load(), [feed]);
  const activity = usePolling(load, 20_000, `activity:${fund.key}`, refreshKey);
  const v = vault.data;
  const cash = v?.cash ?? 0n;
  const exposure = v?.exposureValue ?? 0n;
  const sharesPct = cash + exposure > 0n ? ratioBps(exposure, cash + exposure) / 100 : 0;
  return (
    <>
      <Head
        route="vault"
        level={
          <div className="tank" aria-hidden="true">
            {v && <i className="shares" style={{ width: `${sharesPct}%` }} />}
            {v && <i className="cash" />}
          </div>
        }
        captions={[
          {
            label: <>Fund shares at NAV: {sharesText(fund, v?.fundExposure, 0)} held or at the issuer</>,
            value: cashText(fund, v?.exposureValue, 0),
          },
          { label: "Owed to providers in the queue", value: cashText(fund, v?.queueDebt, 0) },
          { label: "Free liquidity, ready for exits and withdrawals", value: cashText(fund, v?.freeLiquidity, 0) },
        ]}
      >
        <h1>
          <Amount value={v?.totalAssets} digits={0} /> {fund.cash} <br />
          in the vault.
        </h1>
        <div className="say">
          <p>It belongs to the liquidity providers. Every figure on this page is read from testnet, again every 20 seconds.</p>
          {vault.error !== undefined && !v && <div className="error-box">Cannot read the vault right now. Testnet RPC may be busy.</div>}
        </div>
      </Head>
      <Redemptions v={v} last={activity.data?.lastSettlement} />
      <GuardStatus v={v} />
      <RecentActivity activity={activity} />
      <Part
        title="Contracts on testnet"
        note={
          fund.olderBuild ? (
            <>
              This vault runs an earlier build of Spillway, with{" "}
              <a href={KNOWN_LIMITS_URL} target="_blank" rel="noreferrer">
                known weaknesses corrected since ↗
              </a>
              . The dSOFR vault runs the current one.
            </>
          ) : (
            "Open any of them in a public explorer."
          )
        }
      >
        {fund.contracts.map(({ name, id, kind }) => (
          <div className="row" key={id}>
            <span>
              {name} {KIND_TAGS[kind]}
            </span>
            <a className="mono" href={explorer.contract(id)} target="_blank" rel="noreferrer">
              {id.slice(0, 6)}…{id.slice(-6)} ↗
            </a>
          </div>
        ))}
      </Part>
    </>
  );
}

function GuardStatus({ v }: { v?: VaultState }) {
  const { fund } = useApp();
  const params = v?.params;
  const { navAge, navMove, referenceAge, navGap } = guardReadings(fund, v);
  const mark = ({ ok }: Reading): string | undefined => (ok === undefined ? undefined : ok ? "good" : "bad");
  const reference = v?.referenceNav;
  const proven = fund.kind === "spiko" && fund.nav === "proven";
  return (
    <Part title="Guards" note="The vault buys only while every one of these holds.">
      <div className="row">
        <span>{proven ? `${fund.model}'s official NAV` : fund.kind === "spiko" ? "NAV, last copy of Spiko's feed" : "NAV"}</span>
        <span>{v?.nav ? `${formatAmount(v.nav.price, 7, 7)} ${fund.cash} per ${fund.share}` : "–"}</span>
      </div>
      {proven && (
        <div className="row">
          <span>
            Proven from Ethereum <span className="mut small">(by a contract, without a publisher)</span>
          </span>
          <span className={v?.proof && "good"}>
            {v?.proof ? (
              <a href={explorer.slot(v.proof.slot)} target="_blank" rel="noreferrer">
                {v.proof.signers} of 512 validators signed ↗
              </a>
            ) : (
              "–"
            )}
          </span>
        </div>
      )}
      <div className="row">
        <span>NAV freshness {fund.navAgeSkipsWeekends && <span className="mut small">(weekends not counted)</span>}</span>
        <span className={mark(navAge)}>
          {navAge.value !== undefined ? formatDuration(navAge.value) : "–"} (max{" "}
          {navAge.limit !== undefined ? formatDuration(navAge.limit) : "–"})
        </span>
      </div>
      <div className="row">
        <span>NAV move vs previous</span>
        <span className={mark(navMove)}>
          {navMove.value !== undefined ? formatBps(navMove.value, 3) : "–"} (max{" "}
          {navMove.limit !== undefined ? formatBps(navMove.limit) : "–"})
        </span>
      </div>
      {!proven && (
        <>
          <div className="row">
            <span>
              {fund.kind === "spiko" ? (
                "Second NAV, last copy of Chainlink's feed"
              ) : (
                <>
                  Second NAV source <Sim />
                </>
              )}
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
              {navGap.value !== undefined ? formatBps(navGap.value, 3) : "–"} (max{" "}
              {navGap.limit !== undefined ? formatBps(navGap.limit) : "–"})
            </span>
          </div>
        </>
      )}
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
      <div className="row">
        <span>Admin</span>
        <span>
          {v?.admin === undefined ? (
            "–"
          ) : v.admin === null ? (
            <>
              <span className="good">None.</span> Nobody can pause the vault or change its rules
            </>
          ) : (
            <a className="mono" href={explorer.account(v.admin)} target="_blank" rel="noreferrer">
              {shortAddress(v.admin)} ↗
            </a>
          )}
        </span>
      </div>
    </Part>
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
/** Lines of the activity table before the visitor asks for all of them. */
const FIRST_LINES = 8;

export function RecentActivity({ activity }: { activity: Polled<VaultActivity> }) {
  const { txs } = useApp();
  const [all, setAll] = useState(false);
  const items = activity.data?.items ?? [];
  return (
    <Part title="Recent activity" note="Events from testnet RPC, last 7 days.">
      {activity.loading && <p className="mut">Reading events…</p>}
      {!activity.loading && activity.error !== undefined && items.length === 0 && (
        <div className="error-box">Cannot read events right now. Testnet RPC may be busy.</div>
      )}
      {!activity.loading && activity.error === undefined && items.length === 0 && (
        <p className="mut">No vault activity in the last 7 days.</p>
      )}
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
              {(all ? items : items.slice(0, FIRST_LINES)).map((item) => (
                <tr key={item.id}>
                  <td className="mut small nowrap" title={new Date(item.at).toISOString()}>
                    {new Date(item.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
                  </td>
                  <td>{item.label}</td>
                  <td>
                    <Caller item={item} mine={txs.some((tx) => tx.hash === item.txHash)} />
                  </td>
                  <td className="small">{item.detail}</td>
                  <td className="nowrap">
                    <TxLink hash={item.txHash} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.length > FIRST_LINES && (
            <button className="linkish" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${items.length.toString()}`}
            </button>
          )}
        </div>
      )}
    </Part>
  );
}
