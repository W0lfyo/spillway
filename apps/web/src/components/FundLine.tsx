import { type Fund, FUNDS } from "../funds.ts";
import { useApp } from "../state/app.tsx";
import { href, type Route } from "../state/route.ts";

/** The same screen for another fund. Only dEON has "Pay from the fund": the other fund opens on its exit screen. */
const screenFor = (route: Route, fund: Fund): string => href(route === "pay" && fund.kind !== "spiko" ? "exit" : route, fund.key);

/** Says on every screen what is simulated, and lets the visitor choose the fund. */
export function FundLine({ route }: { route: Route }) {
  const { fund } = useApp();
  return (
    <div className="fund-line">
      <details className="notice">
        <summary>Testnet demo. Real vault, simulated fund{fund.kind === "spiko" && ", not affiliated with Spiko"}.</summary>
        <p>
          The Spillway vault is the product and runs for real on Stellar testnet.{" "}
          {fund.kind === "spiko" ? (
            <>
              dEON is a simulated fund with no assets, not affiliated with Spiko: it runs the contract code of Spiko's eurSAFO at
              eurSAFO's official NAV, and a contract of ours plays its issuer. ctEUR is a test stablecoin.
            </>
          ) : (
            <>
              The fund (dOVN), its KYC registry, its NAV feeds, its redemption desk and the tUSD stablecoin are simulated by our
              own contracts, because no tokenized money-market fund exists on testnet. This vault runs an earlier build of Spillway
              than the dEON one.
            </>
          )}
        </p>
      </details>
      <nav className="funds" aria-label="Fund">
        {FUNDS.map((option) => (
          <a
            key={option.key}
            href={screenFor(route, option)}
            title={option.summary}
            aria-current={option.key === fund.key ? "true" : undefined}
          >
            {option.title}
          </a>
        ))}
      </nav>
    </div>
  );
}
