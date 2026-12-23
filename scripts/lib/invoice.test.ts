import assert from "node:assert/strict";
import { test } from "node:test";
import { invoiceReference } from "@spillway/contracts/invoice";
import { Account, MuxedAccount } from "@stellar/stellar-sdk";

const BAKER = "GASCIPQMDLKQG33LNC5V476NLENS3NBSPCXCM5CWYT2VN4UYGWUUALR5";
const PRINTER = "GCFLHZBTSMNZ753AN7YEVQPWSXCVDC553SKKDTMQRT34KGANUUMYR2XP";
const reference = (supplier: string, number: string) => Buffer.from(invoiceReference(supplier, number)).toString("hex");
const client = (id: string) => new MuxedAccount(new Account(BAKER, "0"), id).accountId();

test("two suppliers with the same invoice number get two references", () => {
  assert.notEqual(reference(BAKER, "2026-001"), reference(PRINTER, "2026-001"));
});

test("the same supplier and number always give the same reference, spaces around them aside", () => {
  assert.equal(reference(BAKER, "2026-001"), reference(BAKER, "2026-001"));
  assert.equal(reference(` ${BAKER}`, " 2026-001\n"), reference(BAKER, "2026-001"));
  assert.notEqual(reference(BAKER, "2026-001"), reference(BAKER, "2026-002"));
});

test("it is the SHA-256 of address, colon and number: anyone can compute it again", () => {
  // printf '%s' "$BAKER:2026-001" | sha256sum
  assert.equal(reference(BAKER, "2026-001"), "827cae56658ef145ac0173a690c113d3f9ef0c610eed441a65f5819c1c45f6a1");
});

test("two clients of one custodian are two suppliers, and neither is the custodian", () => {
  const references = [client("1"), client("2"), BAKER].map((supplier) => reference(supplier, "2026-001"));
  assert.equal(new Set(references).size, 3);
});

test("a number that contains the separator cannot pass for another supplier's invoice", () => {
  assert.notEqual(reference(BAKER, `${PRINTER}:2026-001`), reference(PRINTER, "2026-001"));
  assert.notEqual(reference(BAKER, "2026:001"), reference(BAKER, "2026001"));
});
