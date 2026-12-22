import { useEffect, useRef, useState } from "react";
import { type NextCall, nextCall } from "../lib/redemptions.ts";
import { issuerOf } from "../stellar/clients.ts";
import { readVault, type VaultState } from "../stellar/reads.ts";
import { useApp } from "./app.tsx";

export interface RedemptionRun {
  running: boolean;
  /** Ledger time the run waits for, while the issuer's delay is running. */
  waitingUntil?: number;
  start: () => Promise<void>;
}

/** How often the vault is read again when it still shows the state before a call that landed. */
const LAG_RETRIES = 5;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const nameOf = (call: NextCall): string => ("id" in call ? `${call.do}:${call.id}` : call.do);

/**
 * Runs, from this browser and with the visitor's account, the calls that move
 * the vault's redemptions forward: anyone may make them. The vault is read
 * again before each one, so the scheduled keeper or another visitor may act
 * at the same time.
 *
 * With a fund whose simulated issuer pays on demand, the run waits for the
 * issuer's delay and goes on until the money is back in the vault. With a
 * fund priced at the next NAV it stops there: only the keeper publishes it.
 * Leaving the page stops the run after the current call.
 */
export function useRedemptionRun(): RedemptionRun {
  const { fund, send, showError } = useApp();
  const [running, setRunning] = useState(false);
  const [waitingUntil, setWaitingUntil] = useState<number>();
  const onPage = useRef(true);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  /** Sends the call. Returns whether it landed. */
  const make = async (call: NextCall): Promise<boolean> => {
    switch (call.do) {
      case "submit":
        return (await send(`Send the vault's ${fund.share} to the issuer`, (c) => c.vault.submit_redemptions())) !== undefined;
      case "pay":
        return (
          (await send(`Simulated issuer burns and pays redemption #${call.id}`, (c) => issuerOf(c, "spiko").pay(call.id))) !== undefined
        );
      case "settle":
        return (await send(`Collect redemption #${call.id}`, (c) => c.vault.settle({ id: call.id }))) !== undefined;
      default:
        return false;
    }
  };

  /** Waits for ledger time `until`, or until the visitor leaves the page. */
  const wait = async (until: number, now: number): Promise<void> => {
    setWaitingUntil(until);
    const end = Date.now() + (until - now + 2) * 1_000;
    while (onPage.current && Date.now() < end) await sleep(500);
    setWaitingUntil(undefined);
  };

  const run = async (): Promise<void> => {
    let last: { name: string; landed: boolean } | undefined;
    let repeats = 0;
    while (onPage.current) {
      const vault: VaultState = await readVault(fund);
      const call = nextCall(vault);
      if (call.do === "nothing") return;
      if (call.do === "wait") {
        if (fund.kind !== "spiko") return;
        await wait(call.until, vault.now);
        continue;
      }
      const name = nameOf(call);
      if (name === last?.name) {
        // Refused, or this RPC node does not show the last call yet.
        if (!last.landed || ++repeats > LAG_RETRIES) return;
        await sleep(2_000);
        continue;
      }
      repeats = 0;
      last = { name, landed: await make(call) };
    }
  };

  const start = async (): Promise<void> => {
    setRunning(true);
    try {
      await run();
    } catch (error) {
      showError(error);
    } finally {
      setRunning(false);
    }
  };

  return { running, waitingUntil, start };
}
