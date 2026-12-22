/**
 * The vault's recent contract events, read with RPC `getEvents`.
 *
 * The RPC keeps about 7 days of ledgers and scans at most 10,000 ledgers
 * per request, so the first read pages through the whole window (about 13
 * requests); later reads start from the cursor the previous read returned.
 */
import type { rpc } from "@stellar/stellar-sdk";
import { CONTRACTS } from "../config.ts";
import { type ActivityLine, describeEvent } from "../lib/activity.ts";
import { reader, server } from "./clients.ts";

export interface Activity extends ActivityLine {
  /** The RPC event id, unique and ordered. */
  id: string;
  txHash: string;
  /** Close time of the event's ledger, Unix milliseconds. */
  at: number;
}

export interface VaultActivity {
  /** The latest events, newest first. */
  items: Activity[];
  /** The latest redemption the issuer's desk paid, even when `items` no longer has it. */
  lastSettlement?: Activity;
}

/** How many events the table keeps, newest first. */
const KEEP = 30;
/** Pages read per call, so a long window never blocks one refresh for long. */
const MAX_PAGES = 16;
const PAGE_LIMIT = 100;

const filters: rpc.Api.EventFilter[] = [{ type: "contract", contractIds: [CONTRACTS.vault] }];

/** The ledger a `getEvents` cursor points at (event ids are `ledger << 32 | ...`). */
export function cursorLedger(cursor: string): number {
  const head = cursor.split("-")[0] ?? "0";
  return Number(BigInt(head) >> 32n);
}

/** Reads new vault events on every call and keeps the latest {@link KEEP}. */
export class ActivityFeed {
  private cursor?: string;
  private items: Activity[] = [];
  private lastSettlement?: Activity;

  async load(): Promise<VaultActivity> {
    let request: rpc.Api.GetEventsRequest;
    if (this.cursor === undefined) {
      const health = await server.getHealth();
      request = { startLedger: health.oldestLedger + 1, filters, limit: PAGE_LIMIT };
    } else {
      request = { cursor: this.cursor, filters, limit: PAGE_LIMIT };
    }
    for (let page = 0; page < MAX_PAGES; page++) {
      const response = await server.getEvents(request);
      this.add(response.events);
      this.cursor = response.cursor;
      const reachedEnd = response.events.length < PAGE_LIMIT && cursorLedger(response.cursor) >= response.latestLedger - 1;
      if (reachedEnd) break;
      request = { cursor: response.cursor, filters, limit: PAGE_LIMIT };
    }
    return { items: this.items, lastSettlement: this.lastSettlement };
  }

  private add(events: rpc.Api.EventResponse[]): void {
    const fresh: Activity[] = [];
    for (const event of events) {
      if (this.items.some((item) => item.id === event.id)) continue;
      let line: ActivityLine | undefined;
      let settlement = false;
      try {
        const parsed = reader.vault.parseEvent(event.topic, event.value);
        line = parsed ? describeEvent(parsed) : undefined;
        settlement = parsed?.name === "RedemptionSettled";
      } catch {
        line = undefined;
      }
      if (!line) continue;
      const item: Activity = { ...line, id: event.id, txHash: event.txHash, at: Date.parse(event.ledgerClosedAt) };
      fresh.push(item);
      if (settlement) this.lastSettlement = item;
    }
    if (fresh.length > 0) this.items = [...fresh.reverse(), ...this.items].slice(0, KEEP);
  }
}
