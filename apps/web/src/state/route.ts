import { useEffect, useMemo, useState } from "react";
import { DSOFR, type Fund, type FundKey, fundByKey, FUNDS } from "../funds.ts";
import { rememberedFund, rememberFund } from "../lib/storage.ts";

export type Route = "home" | "exit" | "pay" | "lp" | "vault" | "cheat";

const ROUTES: readonly Route[] = ["home", "exit", "pay", "lp", "vault", "cheat"];

/** Whether `fund` has this screen: payments need `fund-pay`, and only a proven price can be put to the test. */
export function hasRoute(route: Route, fund: Fund): boolean {
  if (route === "pay") return fund.kind === "spiko";
  if (route === "cheat") return fund.kind === "spiko" && fund.nav === "proven";
  return true;
}

export interface Location {
  route: Route;
  /** The fund named in the address, if any. */
  fund?: FundKey;
}

/** Reads a hash such as `#/exit?fund=dovn`. A screen the fund does not have opens on the dollar fund, which has them all. */
export function parseHash(hash: string): Location {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const route = ROUTES.find((name) => name === path) ?? "home";
  const fund = fundByKey(new URLSearchParams(query).get("fund"));
  if (FUNDS.every((other) => hasRoute(route, other))) return { route, fund: fund?.key };
  return { route, fund: fund && hasRoute(route, fund) ? fund.key : DSOFR.key };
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
    // An address that names a fund without this screen is corrected.
    if (location.fund && !window.location.hash.endsWith(`fund=${location.fund}`)) {
      window.history.replaceState(null, "", href(location.route, location.fund));
    }
  }, [location]);
  return useMemo(() => {
    const fund = fundByKey(location.fund) ?? fundByKey(rememberedFund()) ?? FUNDS[0];
    if (!fund) throw new Error("no fund configured");
    return { route: location.route, fund };
  }, [location]);
}
