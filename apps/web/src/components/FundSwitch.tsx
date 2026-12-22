import { FUNDS } from "../funds.ts";
import { useApp } from "../state/app.tsx";
import { href, type Route } from "../state/route.ts";

/** Chooses the fund on every screen, then says what is simulated about it. */
export function FundSwitch({ route }: { route: Route }) {
  const { fund } = useApp();
  return (
    <>
      <nav className="funds" aria-label="Fund">
        {FUNDS.map((option) => (
          <a
            key={option.key}
            href={href(route, option.key)}
            className={option.key === fund.key ? "on" : undefined}
            aria-current={option.key === fund.key ? "true" : undefined}
          >
            <b>{option.title}</b>
            <span>{option.summary}</span>
          </a>
        ))}
      </nav>
      <div className="banner">
        Testnet demo. The Spillway vault is the product and runs for real on Stellar testnet.{" "}
        {fund.kind === "spiko" ? (
          <>
            dEON is a simulated fund with no assets, not affiliated with Spiko: it runs the contract code of Spiko's eurSAFO at
            eurSAFO's official NAV, and a contract of ours plays its issuer. ctEUR is a test stablecoin.
          </>
        ) : (
          <>
            The fund (dOVN), its KYC registry, its NAV feeds, its redemption desk and the tUSD stablecoin are simulated by our
            own contracts, because no tokenized money-market fund exists on testnet.
          </>
        )}
      </div>
    </>
  );
}
