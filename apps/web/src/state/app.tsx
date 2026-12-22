/**
 * App-wide state: the fund on screen, who signs (demo account or wallet), live vault and
 * account reads, the transactions sent from this browser, and toasts.
 */
import type { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import type { Fund } from "../funds.ts";
import { explainError } from "../lib/errors.ts";
import { recentTxs, rememberTx, type TxRecord } from "../lib/storage.ts";
import { type Contracts, contracts } from "../stellar/clients.ts";
import { type AccountState, readAccount, readVault, type VaultState } from "../stellar/reads.ts";
import {
  connectWallet as openWalletPicker,
  createDemoSigner,
  disconnectWallet,
  forgetDemoSigner,
  loadDemoSigner,
  type Signer,
} from "../stellar/signer.ts";
import { againIfFailed, type Sent, signAndSend } from "../stellar/tx.ts";
import { type Polled, usePolling } from "./usePolling.ts";

export interface Toast {
  id: number;
  kind: "pending" | "success" | "error";
  text: string;
  hash?: string;
}

export interface AppState {
  /** The fund the visitor chose: every screen shows its vault. */
  fund: Fund;
  signer?: Signer;
  connecting: boolean;
  connectDemo: () => Promise<void>;
  connectWallet: () => Promise<void>;
  disconnect: () => Promise<void>;
  vault: Polled<VaultState>;
  account: Polled<AccountState>;
  /** Reloads the vault and account now. */
  refresh: () => void;
  /** Changes at every refresh: a screen that polls something else reloads it too. */
  refreshKey: number;
  /** Transactions this account sent from this browser, newest first. */
  txs: TxRecord[];
  /** Whether a transaction is being signed or sent. */
  sending: boolean;
  /**
   * Builds a contract call on the fund's contracts, signs and sends it,
   * records it and refreshes the reads. Shows a toast for each stage.
   * Returns undefined when it failed (the toast explains why).
   */
  send: <T>(label: string, build: (c: Contracts) => Promise<AssembledTransaction<T>>) => Promise<Sent<T> | undefined>;
  toasts: Toast[];
  dismissToast: (id: number) => void;
  showError: (error: unknown) => void;
}

const AppContext = createContext<AppState | undefined>(undefined);

const POLL_MS = 20_000;
let nextToastId = 1;

export function AppProvider({ fund, children }: { fund: Fund; children: ReactNode }) {
  const [signer, setSigner] = useState<Signer | undefined>(() => loadDemoSigner());
  const [connecting, setConnecting] = useState(false);
  const [sending, setSending] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [txs, setTxs] = useState<TxRecord[]>(() => (signer ? recentTxs(signer.address) : []));
  const [toasts, setToasts] = useState<Toast[]>([]);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const loadVault = useMemo(() => () => readVault(fund), [fund]);
  const vault = usePolling(loadVault, POLL_MS, fund.key, refreshKey);
  const address = signer?.address;
  const loadAccount = useMemo(() => (address ? () => readAccount(fund, address) : undefined), [fund, address]);
  const account = usePolling(loadAccount, POLL_MS, `${fund.key}:${address ?? ""}`, refreshKey);

  const pushToast = useCallback((toast: Omit<Toast, "id">): number => {
    const id = nextToastId++;
    setToasts((list) => [...list.slice(-3), { ...toast, id }]);
    return id;
  }, []);
  const updateToast = useCallback((id: number, toast: Omit<Toast, "id">) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...toast, id } : t)));
    if (toast.kind === "success") setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 12_000);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const showError = useCallback((error: unknown) => void pushToast({ kind: "error", text: explainError(error) }), [pushToast]);

  const switchSigner = useCallback((next: Signer | undefined) => {
    setSigner(next);
    setTxs(next ? recentTxs(next.address) : []);
  }, []);

  const connectDemo = useCallback(async () => {
    setConnecting(true);
    const toast = pushToast({ kind: "pending", text: "Creating a demo account and funding it with testnet XLM (Friendbot)…" });
    try {
      await disconnectWallet();
      switchSigner(await createDemoSigner());
      updateToast(toast, { kind: "success", text: "Demo account ready. It lives in this browser only." });
    } catch (error) {
      updateToast(toast, { kind: "error", text: explainError(error) });
    } finally {
      setConnecting(false);
    }
  }, [pushToast, updateToast, switchSigner]);

  const connectWallet = useCallback(async () => {
    setConnecting(true);
    try {
      const next = await openWalletPicker();
      forgetDemoSigner();
      switchSigner(next);
    } catch (error) {
      showError(error);
    } finally {
      setConnecting(false);
    }
  }, [showError, switchSigner]);

  const disconnect = useCallback(async () => {
    if (signer?.kind === "demo") forgetDemoSigner();
    else await disconnectWallet();
    switchSigner(undefined);
  }, [signer, switchSigner]);

  const send = useCallback(
    async <T,>(label: string, build: (c: Contracts) => Promise<AssembledTransaction<T>>): Promise<Sent<T> | undefined> => {
      if (!signer) {
        showError(new Error("Connect a wallet or start a demo account first."));
        return undefined;
      }
      setSending(true);
      const toast = pushToast({
        kind: "pending",
        text: signer.kind === "wallet" ? `${label}: confirm in your wallet…` : `${label}: sending…`,
      });
      try {
        const sent = await againIfFailed(async () => signAndSend(await build(contracts(fund, signer))));
        setTxs(rememberTx(signer.address, { label, hash: sent.hash, at: Date.now() }));
        updateToast(toast, { kind: "success", text: label, hash: sent.hash });
        refresh();
        return sent;
      } catch (error) {
        updateToast(toast, { kind: "error", text: `${label}: ${explainError(error)}` });
        return undefined;
      } finally {
        setSending(false);
      }
    },
    [fund, signer, pushToast, updateToast, showError, refresh],
  );

  const value: AppState = {
    fund,
    signer,
    connecting,
    connectDemo,
    connectWallet,
    disconnect,
    vault,
    account,
    refresh,
    refreshKey,
    txs,
    sending,
    send,
    toasts,
    dismissToast,
    showError,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error("useApp must be used inside <AppProvider>");
  return state;
}
