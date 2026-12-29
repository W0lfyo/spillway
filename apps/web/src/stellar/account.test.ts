import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEON } from "../funds.ts";
import { server } from "./clients.ts";
import { type Company, readCompany } from "./company.ts";
import { readAccount } from "./reads.ts";

const company: Company = { company: Keypair.random(), platform: Keypair.random(), supplier: Keypair.random() };
const address = company.company.publicKey();

afterEach(() => vi.restoreAllMocks());

describe("an account testnet does not know", () => {
  it("is reported as missing", async () => {
    vi.spyOn(server, "getLedgerEntries").mockResolvedValue({ entries: [], latestLedger: 1 });
    expect(await readCompany(DEON, company)).toBeUndefined();
    expect(await readAccount(DEON, address)).toEqual({ exists: false, withdrawals: [] });
  });
});

describe("a request that fails", () => {
  it("is an error, never a missing account", async () => {
    vi.spyOn(server, "getLedgerEntries").mockRejectedValue(new Error("Network Error"));
    await expect(readCompany(DEON, company)).rejects.toThrow("Network Error");
    await expect(readAccount(DEON, address)).rejects.toThrow("Network Error");
  });
});
