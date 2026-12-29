import { useCallback, useState } from "react";
import { explainError } from "../lib/errors.ts";

/** One attack: what is running, and how it ended. */
export interface Attack<R> {
  running: boolean;
  result?: R;
  /** Why it could not be tried, as a sentence: not a refusal. */
  problem?: string;
  run: (attack: () => Promise<R>) => Promise<void>;
}

/** The state of one attack button. A new run clears the last result. */
export function useAttack<R>(): Attack<R> {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<R>();
  const [problem, setProblem] = useState<string>();
  const run = useCallback(async (attack: () => Promise<R>) => {
    setRunning(true);
    setResult(undefined);
    setProblem(undefined);
    try {
      setResult(await attack());
    } catch (error) {
      setProblem(explainError(error));
    } finally {
      setRunning(false);
    }
  }, []);
  return { running, result, problem, run };
}
