import { useEffect, useMemo, useState } from "react";
import { DEON, type Fund, type FundKey, fundByKey, FUNDS } from "../funds.ts";
import { rememberedFund, rememberFund } from "../lib/storage.ts";

export type Route = "home" | "exit" | "pay" | "lp" | "vault";

const ROUTES: readonly Route[] = ["home", "exit", "pay", "lp", "vault"];

export interface Location {
  route: Route;
  /** The fund named in the address, if any. */
  fund?: FundKey;
}

/** Reads a hash such as `#/exit?fund=dovn`. "Pay from the fund" exists for dEON only. */
export function parseHash(hash: string): Location {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const route = ROUTES.find((name) => name === path) ?? "home";
  if (route === "pay") return { route, fund: DEON.key };
  return { route, fund: fundByKey(new URLSearchParams(query).get("fund"))?.key };
}

/** The address of a screen for a fund, so a shared link opens the same one. */
export const href = (route: Route, fund: FundKey): string => `#/${route === "home" ? "" : route}?fund=${fund}`;

/**
 * The screen and the fund named by the URL hash, so links work on static
 * hosting. Without a fund in the address: the last one chosen in this
 * browser, then the first of `FUNDS`.
 */
export function useLocation(): { route: Route; fund: Fund } {
  const [location, setLocation] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = (): void =>
      setLocation((previous) => {
        const next = parseHash(window.location.hash);
        if (next.route !== previous.route) window.scrollTo(0, 0);
        return next;
      });
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  useEffect(() => {
    if (location.fund) rememberFund(location.fund);
    // The payment page always pays from dEON: an address that names another fund is corrected.
    if (location.route === "pay") window.history.replaceState(null, "", href("pay", DEON.key));
  }, [location]);
  return useMemo(() => {
    const fund = fundByKey(location.fund) ?? fundByKey(rememberedFund()) ?? FUNDS[0];
    if (!fund) throw new Error("no fund configured");
    return { route: location.route, fund };
  }, [location]);
}
