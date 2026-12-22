import type { rpc } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DOVN } from "../funds.ts";
import { ActivityFeed } from "./activity.ts";

const VAULT = DOVN.ids.vault;

/** The chain of the test: one settlement per ledger, and the requests the feed made. */
let settlements: number[];
let requests: rpc.Api.GetEventsRequest[];

const cursorAt = (ledger: number): string => `${BigInt(ledger) << 32n}-0`;

vi.mock("./clients.ts", () => ({
  server: {
    getHealth: () => Promise.resolve({ oldestLedger: 1 }),
    getEvents: async (request: rpc.Api.GetEventsRequest) => {
      requests.push(request);
      await new Promise((resolve) => setTimeout(resolve, 5));
      const from = request.cursor === undefined ? 0 : Number(BigInt(request.cursor.split("-")[0] ?? "0") >> 32n);
      const latest = Math.max(...settlements);
      const events = settlements
        .filter((ledger) => ledger > from)
        .map((ledger) => ({
          id: `event-${ledger}`,
          txHash: String(ledger),
          ledgerClosedAt: "2026-12-22T12:00:00Z",
          contractId: { contractId: () => VAULT },
          topic: [],
          value: ledger,
        }));
      return { events, cursor: cursorAt(latest), latestLedger: latest };
    },
  },
  reader: () => ({
    vault: { parseEvent: (_topic: unknown, id: number) => ({ name: "RedemptionSettled", data: { id, shares: 10_000_000n, payout: 10_000_000n } }) },
  }),
}));

beforeEach(() => {
  settlements = [10, 11];
  requests = [];
});

describe("ActivityFeed", () => {
  it("adds what happened since the last read, and knows the latest redemption paid", async () => {
    const feed = new ActivityFeed(DOVN);
    expect((await feed.load()).lastSettlement?.txHash).toBe("11");
    settlements.push(12);
    const { items, lastSettlement } = await feed.load();
    expect(items.map((item) => item.txHash)).toEqual(["12", "11", "10"]);
    expect(lastSettlement?.txHash).toBe("12");
  });
  it("reads once at a time when a refresh comes during a read", async () => {
    const feed = new ActivityFeed(DOVN);
    const [, second] = await Promise.all([feed.load(), feed.load()]);
    expect(second.items.map((item) => item.txHash)).toEqual(["11", "10"]);
    // The second read starts where the first one ended.
    expect(requests.map((request) => request.cursor)).toEqual([undefined, cursorAt(11)]);
  });
});
