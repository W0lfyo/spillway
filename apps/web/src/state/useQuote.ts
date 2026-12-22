import type { spillwayVault } from "@spillway/contracts";
import { useEffect, useState } from "react";
import type { Fund } from "../funds.ts";
import { reader } from "../stellar/clients.ts";
import { read } from "../stellar/tx.ts";

export interface QuoteState {
  quote?: spillwayVault.ExitQuote;
  error?: unknown;
  loading: boolean;
}

interface Fetched {
  fund: Fund;
  shares: bigint;
  refreshKey: unknown;
  quote?: spillwayVault.ExitQuote;
  error?: unknown;
}

/**
 * The vault's live quote for selling `shares` of `fund`, fetched 400 ms after
 * the amount stops changing and again when `refreshKey` changes. A quote for
 * another amount or fund is never returned, so a sale never uses a stale
 * minimum.
 */
export function useExitQuote(fund: Fund, shares: bigint | undefined, refreshKey: unknown): QuoteState {
  const [fetched, setFetched] = useState<Fetched | undefined>();
  useEffect(() => {
    if (shares === undefined || shares <= 0n) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      read(reader(fund).vault.quote_exit({ shares })).then(
        (quote) => !cancelled && setFetched({ fund, shares, refreshKey, quote }),
        (error: unknown) => !cancelled && setFetched({ fund, shares, refreshKey, error }),
      );
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fund, shares, refreshKey]);
  if (shares === undefined || shares <= 0n) return { loading: false };
  if (fetched?.shares !== shares || fetched.fund !== fund) return { loading: true };
  return { quote: fetched.quote, error: fetched.error, loading: fetched.refreshKey !== refreshKey };
}
