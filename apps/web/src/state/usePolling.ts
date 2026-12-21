import { useEffect, useRef, useState } from "react";

export interface Polled<T> {
  data?: T;
  error?: unknown;
  /** True until the first load finishes. */
  loading: boolean;
}

/**
 * Calls `load` now, then every `intervalMs` while the page is visible, and
 * again whenever `key` changes. Keeps the last good value on errors.
 */
export function usePolling<T>(load: (() => Promise<T>) | undefined, intervalMs: number, key: string): Polled<T> {
  const [state, setState] = useState<Polled<T>>({ loading: load !== undefined });
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!loadRef.current) {
      setState({ loading: false });
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async (): Promise<void> => {
      const current = loadRef.current;
      if (current && document.visibilityState !== "hidden") {
        try {
          const data = await current();
          if (!cancelled) setState({ data, loading: false });
        } catch (error) {
          if (!cancelled) setState((previous) => ({ ...previous, error, loading: false }));
        }
      }
      if (!cancelled) timer = setTimeout(() => void tick(), intervalMs);
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [intervalMs, key]);

  return state;
}
