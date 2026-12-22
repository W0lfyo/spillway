import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, FeeBumpTransaction, Keypair, type rpc, SorobanDataBuilder, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { actorFromKeypair } from "./accounts.ts";
import { NETWORK } from "./network.ts";
import { priced, uploadWasmOperation } from "./tx.ts";

const source = actorFromKeypair("source", Keypair.random());

/** An upload, and a simulation that prices it at `stroops`. */
function upload(stroops: bigint): [Transaction, rpc.Api.SimulateTransactionSuccessResponse] {
  const built = new TransactionBuilder(new Account(source.address, "7"), { fee: "100", networkPassphrase: NETWORK.passphrase })
    .addOperation(uploadWasmOperation(Buffer.from([0, 97, 115, 109])))
    .setTimeout(60)
    .build();
  const simulation = {
    _parsed: true,
    minResourceFee: stroops.toString(),
    transactionData: new SorobanDataBuilder().setResources(1_000, 0, 200).setResourceFee(stroops),
    result: { auth: [] },
  };
  return [built, simulation as unknown as rpc.Api.SimulateTransactionSuccessResponse];
}

test("a transaction pays its own fee up to what its fee field can hold", () => {
  const tx = priced(source, ...upload(4_294_967_195n));
  assert.ok(tx instanceof Transaction);
  assert.equal(tx.fee, "4294967295");
  assert.equal(tx.signatures.length, 1);
});

test("above that, the source wraps its transaction in a fee-bump that carries the whole fee", () => {
  const resourceFee = 43_731_462_396n;
  const [built, simulation] = upload(resourceFee);
  const tx = priced(source, built, simulation);
  assert.ok(tx instanceof FeeBumpTransaction);
  assert.equal(tx.feeSource, source.address);
  assert.equal(BigInt(tx.fee), resourceFee + 20_000n);
  assert.equal(tx.innerTransaction.sequence, built.sequence);
  assert.equal(tx.innerTransaction.signatures.length, 1);
  const envelope = tx.innerTransaction.toEnvelope();
  assert.ok(envelope.type === "envelopeTypeTx" && envelope.value.tx.ext.type === "sorobanData");
  assert.equal(envelope.value.tx.ext.value.resourceFee, resourceFee);
});
