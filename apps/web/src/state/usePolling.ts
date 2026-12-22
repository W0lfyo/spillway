import { useEffect, useRef, useState } from "react";

export interface Polled<T> {
  data?: T;
  error?: unknown;
  /** True until the first load finishes. */
  loading: boolean;
}

/**
 * Calls `load` now, then every `intervalMs` while the page is visible, as soon
 * as a hidden page is shown, and whenever `scope` or `refreshKey` changes. Keeps the last good value
 * on errors and refreshes, never across scopes: what was read for one fund or
 * account is not shown for another.
 */
export function usePolling<T>(load: (() => Promise<T>) | undefined, intervalMs: number, scope: string, refreshKey = 0): Polled<T> {
  const [state, setState] = useState<Polled<T> & { scope: string }>({ scope, loading: load !== undefined });
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!loadRef.current) {
      setState({ scope, loading: false });
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let skipped = false;
    const tick = async (): Promise<void> => {
      const current = loadRef.current;
      skipped = document.visibilityState === "hidden";
      if (current && !skipped) {
        try {
          const data = await current();
          if (!cancelled) setState({ scope, data, loading: false });
        } catch (error) {
          if (!cancelled) {
            setState((previous) => ({ scope, data: previous.scope === scope ? previous.data : undefined, error, loading: false }));
          }
        }
      }
      if (!cancelled) timer = setTimeout(() => void tick(), intervalMs);
    };
    const onVisible = (): void => {
      if (!skipped || document.visibilityState === "hidden") return;
      if (timer) clearTimeout(timer);
      void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    void tick();
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearTimeout(timer);
    };
  }, [intervalMs, scope, refreshKey]);

  return state.scope === scope ? state : { loading: load !== undefined };
}
