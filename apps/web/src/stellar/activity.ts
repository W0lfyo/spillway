/**
 * The recent events of a fund's vault (and of its simulated issuer, when a
 * contract plays it), read with RPC `getEvents`.
 *
 * The RPC keeps about 7 days of ledgers and scans at most 10,000 ledgers
 * per request, so the first read pages through the whole window (about 13
 * requests); later reads start from the cursor the previous read returned.
 */
import { mockOperator } from "@spillway/contracts";
import type { rpc } from "@stellar/stellar-sdk";
import { NETWORK } from "../config.ts";
import type { Fund } from "../funds.ts";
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
  /** The latest redemption the issuer paid, even when `items` no longer has it. */
  lastSettlement?: Activity;
}

/** How many events the table keeps, newest first. */
const KEEP = 30;
/** Pages read per call, so a long window never blocks one refresh for long. */
const MAX_PAGES = 16;
const PAGE_LIMIT = 100;

/** The ledger a `getEvents` cursor points at (event ids are `ledger << 32 | ...`). */
export function cursorLedger(cursor: string): number {
  const head = cursor.split("-")[0] ?? "0";
  return Number(BigInt(head) >> 32n);
}

/** Reads new events on every call and keeps the latest {@link KEEP}. */
export class ActivityFeed {
  private readonly filters: rpc.Api.EventFilter[];
  private readonly issuer?: { id: string; client: mockOperator.Client };
  private cursor?: string;
  private items: Activity[] = [];
  private lastSettlement?: Activity;
  private reading: Promise<unknown> = Promise.resolve();

  constructor(private readonly fund: Fund) {
    if (fund.kind === "spiko") {
      const id = fund.ids.operator;
      const client = new mockOperator.Client({ contractId: id, rpcUrl: NETWORK.rpcUrl, networkPassphrase: NETWORK.passphrase });
      this.issuer = { id, client };
    }
    this.filters = [{ type: "contract", contractIds: [fund.ids.vault, ...(this.issuer ? [this.issuer.id] : [])] }];
  }

  /** One read at a time: two at once would start from the same cursor and add the same events twice. */
  load(): Promise<VaultActivity> {
    const next = this.reading.then(() => this.read());
    this.reading = next.catch(() => undefined);
    return next;
  }

  private async read(): Promise<VaultActivity> {
    const { filters } = this;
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

  private parse(event: rpc.Api.EventResponse) {
    return event.contractId?.contractId() === this.issuer?.id
      ? this.issuer?.client.parseEvent(event.topic, event.value)
      : reader(this.fund).vault.parseEvent(event.topic, event.value);
  }

  private add(events: rpc.Api.EventResponse[]): void {
    const fresh: Activity[] = [];
    for (const event of events) {
      if (this.items.some((item) => item.id === event.id)) continue;
      let line: ActivityLine | undefined;
      let settlement = false;
      try {
        const parsed = this.parse(event);
        line = parsed ? describeEvent(this.fund, parsed) : undefined;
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
