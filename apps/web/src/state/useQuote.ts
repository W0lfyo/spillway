import type { spillwayVault } from "@spillway/contracts";
import { useEffect, useState } from "react";
import { reader } from "../stellar/clients.ts";
import { read } from "../stellar/tx.ts";

export interface QuoteState {
  quote?: spillwayVault.ExitQuote;
  error?: unknown;
  loading: boolean;
}

interface Fetched {
  shares: bigint;
  refreshKey: unknown;
  quote?: spillwayVault.ExitQuote;
  error?: unknown;
}

/**
 * The vault's live quote for selling `shares` dOVN, fetched 400 ms after the
 * amount stops changing and again when `refreshKey` changes. A quote for
 * another amount is never returned, so a sale never uses a stale minimum.
 */
export function useExitQuote(shares: bigint | undefined, refreshKey: unknown): QuoteState {
  const [fetched, setFetched] = useState<Fetched | undefined>();
  useEffect(() => {
    if (shares === undefined || shares <= 0n) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      read(reader.vault.quote_exit({ shares })).then(
        (quote) => !cancelled && setFetched({ shares, refreshKey, quote }),
        (error: unknown) => !cancelled && setFetched({ shares, refreshKey, error }),
      );
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shares, refreshKey]);
  if (shares === undefined || shares <= 0n) return { loading: false };
  if (fetched?.shares !== shares) return { loading: true };
  return { quote: fetched.quote, error: fetched.error, loading: fetched.refreshKey !== refreshKey };
}
