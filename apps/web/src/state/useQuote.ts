import type { fundPay, spillwayVault } from "@spillway/contracts";
import { useEffect, useMemo, useState } from "react";
import type { Fund, SpikoFund } from "../funds.ts";
import { reader } from "../stellar/clients.ts";
import { quotePayment } from "../stellar/company.ts";
import { read } from "../stellar/tx.ts";

export interface QuoteState<Q> {
  quote?: Q;
  error?: unknown;
  loading: boolean;
}

type Load<Q> = () => Promise<Q>;

interface Fetched<Q> {
  load: Load<Q>;
  refreshKey: unknown;
  quote?: Q;
  error?: unknown;
}

/**
 * A live quote, fetched 400 ms after `load` stops changing and again when
 * `refreshKey` changes. `load` is a new function for each fund or amount
 * (undefined: nothing to quote): a quote for another one is never returned,
 * so a transaction never uses a stale limit.
 */
function useQuote<Q>(load: Load<Q> | undefined, refreshKey: unknown): QuoteState<Q> {
  const [fetched, setFetched] = useState<Fetched<Q> | undefined>();
  useEffect(() => {
    if (!load) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      load().then(
        (quote) => !cancelled && setFetched({ load, refreshKey, quote }),
        (error: unknown) => !cancelled && setFetched({ load, refreshKey, error }),
      );
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [load, refreshKey]);
  if (!load) return { loading: false };
  if (fetched?.load !== load) return { loading: true };
  return { quote: fetched.quote, error: fetched.error, loading: fetched.refreshKey !== refreshKey };
}

/** The vault's quote for selling `shares` of `fund`. */
export function useExitQuote(fund: Fund, shares: bigint | undefined, refreshKey: unknown): QuoteState<spillwayVault.ExitQuote> {
  const load = useMemo(
    () => (shares === undefined || shares <= 0n ? undefined : () => read(reader(fund).vault.quote_exit({ shares }))),
    [fund, shares],
  );
  return useQuote(load, refreshKey);
}

/** What paying a supplier exactly `amount` takes in shares of `fund`. */
export function usePaymentQuote(fund: SpikoFund, amount: bigint | undefined, refreshKey: unknown): QuoteState<fundPay.PaymentQuote> {
  const load = useMemo(() => (amount === undefined || amount <= 0n ? undefined : () => quotePayment(fund, amount)), [fund, amount]);
  return useQuote(load, refreshKey);
}
