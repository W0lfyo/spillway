import type { spillwayVault } from "@spillway/contracts";
import { useEffect, useState } from "react";
import { reader } from "../stellar/clients.ts";
import { read } from "../stellar/tx.ts";

export interface QuoteState {
  quote?: spillwayVault.ExitQuote;
  error?: unknown;
  loading: boolean;
}

/** The vault's live quote for selling `shares` dOVN, refreshed 400 ms after the amount stops changing. */
export function useExitQuote(shares: bigint | undefined, refreshKey: unknown): QuoteState {
  const [state, setState] = useState<QuoteState>({ loading: false });
  useEffect(() => {
    if (shares === undefined || shares <= 0n) {
      setState({ loading: false });
      return;
    }
    let cancelled = false;
    setState((previous) => ({ ...previous, loading: true }));
    const timer = setTimeout(() => {
      read(reader.vault.quote_exit({ shares })).then(
        (quote) => !cancelled && setState({ quote, loading: false }),
        (error: unknown) => !cancelled && setState({ error, loading: false }),
      );
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shares, refreshKey]);
  return state;
}
