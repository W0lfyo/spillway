import { useCallback, useMemo, useState } from "react";
import type { SpikoFund } from "../funds.ts";
import { explainError } from "../lib/errors.ts";
import { type Company, type CompanyState, createCompany, forgetCompany, type Invoice, loadCompany, payInvoice, readCompany } from "../stellar/company.ts";
import { usePolling } from "./usePolling.ts";

/** One paid invoice, as the screen shows it. */
export interface Receipt extends Invoice {
  hash: string;
  /** Fund shares sold. */
  shares: bigint;
  /** What the platform paid the network, in stroops. */
  fee: bigint;
}

export interface CompanyDemo {
  /** The accounts, once created. */
  accounts?: { company: string; platform: string; supplier: string };
  state?: CompanyState;
  /** What is running now. */
  busy?: "creating" | "paying";
  /** Why the last action failed, as a sentence. */
  problem?: string;
  receipt?: Receipt;
  create: () => Promise<void>;
  pay: (invoice: Invoice) => Promise<void>;
  /** Clears the receipt and the last problem. */
  next: () => void;
  /** Drops the accounts, to start again with new ones. */
  forget: () => void;
}

const POLL_MS = 20_000;

/** The demo company of this browser: its accounts, what they hold, and its payments. Calls `onPaid` after each one. */
export function useCompany(fund: SpikoFund, onPaid: () => void): CompanyDemo {
  const [parties, setParties] = useState<Company | undefined>(() => loadCompany(fund));
  const [busy, setBusy] = useState<CompanyDemo["busy"]>();
  const [problem, setProblem] = useState<string>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useMemo(
    () =>
      parties &&
      (async (): Promise<CompanyState | undefined> => {
        const state = await readCompany(fund, parties);
        // Testnet was reset: these accounts are gone.
        if (!state) {
          forgetCompany(fund);
          setParties(undefined);
        }
        return state;
      }),
    [fund, parties],
  );
  const { data: state } = usePolling(load, POLL_MS, parties?.company.publicKey() ?? "", refreshKey);

  const run = useCallback(async (kind: CompanyDemo["busy"], action: () => Promise<void>): Promise<void> => {
    setBusy(kind);
    setProblem(undefined);
    try {
      await action();
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setProblem(explainError(error));
    } finally {
      setBusy(undefined);
    }
  }, []);

  return {
    accounts: parties && {
      company: parties.company.publicKey(),
      platform: parties.platform.publicKey(),
      supplier: parties.supplier.publicKey(),
    },
    state,
    busy,
    problem,
    receipt,
    create: () => run("creating", async () => setParties(await createCompany(fund))),
    pay: async (invoice) => {
      if (!parties) return;
      // Another invoice's receipt would hide what happens to this one.
      setReceipt((shown) => (shown?.number === invoice.number && shown.to === invoice.to ? shown : undefined));
      await run("paying", async () => {
        const { hash, result: shares, fee } = await payInvoice(fund, parties, invoice);
        setReceipt({ ...invoice, hash, shares, fee });
        onPaid();
      });
    },
    next: () => {
      setReceipt(undefined);
      setProblem(undefined);
    },
    forget: () => {
      forgetCompany(fund);
      setParties(undefined);
      setReceipt(undefined);
      setProblem(undefined);
    },
  };
}
