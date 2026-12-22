import { FundSwitch } from "../components/FundSwitch.tsx";
import { Amount, Stat } from "../components/ui.tsx";
import { formatAmount, formatBps, formatDuration } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";
import { href } from "../state/route.ts";

const REDSTONE_URL = "https://www.redstone.finance/research/next-phase-rwa-stellar-2026/";

/** One line of "What's real vs simulated". */
interface Part {
  part: string;
  status: string;
  real?: boolean;
}

const VAULT_PART: Part = {
  part: "Spillway vault: instant exit, guards, LP shares, withdrawal queue, keeper calls",
  status: "Real contract on testnet",
  real: true,
};

const SPIKO_PARTS: Part[] = [
  VAULT_PART,
  { part: "Adapter between the vault and Spiko's contracts", status: "Real contract on testnet", real: true },
  { part: "Pay from the fund: sale and payment in one signature", status: "Real contract on testnet", real: true },
  {
    part: "Fund token, permission manager, redemption contract",
    status: "Bytecode eurSAFO runs on mainnet; our own fund, no assets",
  },
  { part: "NAV", status: "eurSAFO's official one, copied to testnet by our keeper, sometimes many hours late" },
  { part: "Issuer: approvals, burns and payments", status: "Simulated by our contract; T+1 compressed to 60 s" },
  { part: "Stablecoin (ctEUR)", status: "Faucet token" },
];

const SEP57_PARTS: Part[] = [
  VAULT_PART,
  { part: "Fund token (dOVN), KYC registry, both NAV feeds, redemption desk", status: "Simulated by our contracts" },
  { part: "Stablecoin (tUSD)", status: "Faucet token" },
  { part: "NAV updates and redemption settlement", status: "Scheduled keeper job (best effort); T+1 compressed to 60 s" },
];

export function HomeScreen() {
  const { fund, vault } = useApp();
  const v = vault.data;
  const navAge = v?.nav ? v.now - v.nav.timestamp : undefined;
  return (
    <section>
      <h1>
        Your fund shares can't be sold.
        <br />
        <span className="good">Spillway buys them now.</span>
      </h1>
      <p className="lead">
        Most tokenized fund shares on Stellar have no market: the way out is the issuer, one business day later. Spillway pays you
        in stablecoin in seconds, day or night, for a {v?.params ? `${formatBps(v.params.fee_bps)} ` : "small "}fee.
      </p>
      <div className="actions">
        <a className="btn" href={href("exit", fund.key)}>
          Exit a position
        </a>
        {fund.kind === "spiko" ? (
          <a className="btn ghost" href={href("pay", fund.key)}>
            Pay from the fund
          </a>
        ) : (
          <a className="btn ghost" href={href("lp", fund.key)}>
            Earn as an LP
          </a>
        )}
      </div>
      <FundSwitch route="home" />

      <div className="grid g4" style={{ margin: "28px 0" }}>
        <Stat
          label="RWA value on Stellar with no on-chain market"
          value="83%"
          sub={
            <a href={REDSTONE_URL} target="_blank" rel="noreferrer">
              RedStone, Oct 2026 ↗
            </a>
          }
        />
        <Stat label="Vault total assets (live)" value={<Amount value={v?.totalAssets} digits={0} />} sub={fund.cash} />
        <Stat label="Free liquidity for exits (live)" value={<Amount value={v?.freeLiquidity} digits={0} />} sub={fund.cash} />
        <Stat
          label={fund.kind === "spiko" ? "eurSAFO's official NAV, our last copy" : "Fund NAV (simulated)"}
          value={v?.nav ? formatAmount(v.nav.price, 7, 6) : "–"}
          sub={navAge !== undefined ? `${fund.kind === "spiko" ? "copied to testnet" : "published"} ${formatDuration(navAge)} ago` : `${fund.cash} per ${fund.share}`}
        />
      </div>

      <h2>How it works</h2>
      <div className="steps">
        <div>
          <b>1</b>Holder sells {fund.share} shares
        </div>
        <div>
          <b>2</b>Vault checks approval, NAV, caps
        </div>
        <div>
          <b>3</b>Holder gets {fund.cash} instantly
        </div>
        <div>
          <b>4</b>Vault redeems with the issuer (T+1)
        </div>
        <div>
          <b>5</b>LPs earn the fee{v?.params ? ` (${formatBps(v.params.fee_bps)})` : ""} + fund yield
        </div>
      </div>

      <div className="card">
        <h3>What's real vs simulated</h3>
        {(fund.kind === "spiko" ? SPIKO_PARTS : SEP57_PARTS).map(({ part, status, real }) => (
          <div className="row" key={status + part}>
            <span>{part}</span>
            <span className={real ? "good" : "warn"}>{status}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
