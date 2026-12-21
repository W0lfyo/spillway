import { Amount, Stat } from "../components/ui.tsx";
import { formatAmount, formatBps, formatDuration } from "../lib/format.ts";
import { useApp } from "../state/app.tsx";
import { href } from "../state/route.ts";

const REDSTONE_URL = "https://www.redstone.finance/research/next-phase-rwa-stellar-2026/";

export function HomeScreen() {
  const { vault } = useApp();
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
        Tokenized funds on Stellar are gated: only approved wallets can hold them, so there is no market and the only way out is
        the issuer's T+1 redemption. Spillway is an approved holder with a stablecoin vault. It buys your shares instantly at a
        guarded NAV minus a small fee, then redeems them with the issuer on the fund's own schedule.
      </p>
      <div className="actions">
        <a className="btn" href={href("exit")}>
          Exit a position
        </a>
        <a className="btn ghost" href={href("lp")}>
          Earn as an LP
        </a>
      </div>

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
        <Stat label="Vault total assets (live)" value={<Amount value={v?.totalAssets} digits={0} />} sub="tUSD" />
        <Stat label="Free liquidity for exits (live)" value={<Amount value={v?.freeLiquidity} digits={0} />} sub="tUSD" />
        <Stat
          label="Fund NAV (live)"
          value={v?.nav ? formatAmount(v.nav.price, 7, 4) : "–"}
          sub={navAge !== undefined ? `published ${formatDuration(navAge)} ago` : "tUSD per dOVN"}
        />
      </div>

      <h2>How it works</h2>
      <div className="steps">
        <div>
          <b>1</b>Holder sells dOVN shares
        </div>
        <div>
          <b>2</b>Vault checks KYC, NAV, caps
        </div>
        <div>
          <b>3</b>Holder gets tUSD instantly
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
        <div className="row">
          <span>Spillway vault: instant exit, guards, LP shares, withdrawal queue, keeper calls</span>
          <span className="good">Real contract on testnet</span>
        </div>
        <div className="row">
          <span>Fund token (dOVN), KYC registry, both NAV feeds, redemption desk</span>
          <span className="warn">Simulated by our contracts</span>
        </div>
        <div className="row">
          <span>Stablecoin (tUSD)</span>
          <span className="warn">Faucet token</span>
        </div>
        <div className="row">
          <span>NAV updates and redemption settlement</span>
          <span className="warn">Keeper job scheduled every 30 minutes; T+1 compressed to 60 s</span>
        </div>
      </div>
    </section>
  );
}
