import { FUNDS } from "../funds.ts";
import { useApp } from "../state/app.tsx";
import { hasRoute, href, type Route } from "../state/route.ts";

/** Says on every screen what is simulated, and lets the visitor choose among the funds that have this screen. */
export function FundLine({ route }: { route: Route }) {
  const { fund } = useApp();
  const funds = FUNDS.filter((option) => hasRoute(route, option));
  return (
    <div className="fund-line">
      <details className="notice">
        <summary>Testnet demo. Real vault, simulated fund{fund.kind === "spiko" && ", not affiliated with Spiko"}.</summary>
        <p>
          The Spillway vault is the product and runs for real on Stellar testnet.{" "}
          {fund.kind === "spiko" ? (
            <>
              {fund.share} is a simulated fund of our own, with no assets. It runs the contract code of Spiko's {fund.model} at {fund.model}
              's official NAV, {fund.nav === "proven" ? "proven from Ethereum" : "copied by our keeper"}. A contract of ours plays its
              issuer, and {fund.cash} is a test stablecoin.
            </>
          ) : (
            <>
              The fund (dOVN), its KYC registry, its NAV feeds, its redemption desk and the tUSD stablecoin are simulated by our own
              contracts, because no tokenized money-market fund exists on testnet. This vault runs an earlier build of Spillway than the
              dSOFR one.
            </>
          )}
        </p>
      </details>
      {funds.length > 1 && (
        <nav className="funds" aria-label="Fund">
          {funds.map((option) => (
            <a
              key={option.key}
              href={href(route, option.key)}
              title={option.summary}
              aria-current={option.key === fund.key ? "true" : undefined}
            >
              {option.title}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
