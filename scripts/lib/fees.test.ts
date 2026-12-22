import assert from "node:assert/strict";
import { test } from "node:test";
import { OWN_FEE_LIMIT, PricedServer } from "@spillway/contracts/fees";
import { Account, FeeBumpTransaction, Keypair, Networks, rpc, SorobanDataBuilder, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { uploadWasmOperation } from "./tx.ts";

const XLM = 10_000_000n;
const networkPassphrase = Networks.TESTNET;
const source = Keypair.random();

/** An account entry as the RPC gives it. */
function accountEntry(address: string, balance: bigint) {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const entry = new xdr.AccountEntry({
    accountId,
    balance,
    seqNum: 7n,
    numSubEntries: 0,
    inflationDest: null,
    flags: 0,
    homeDomain: "",
    thresholds: new Uint8Array([1, 0, 0, 0]),
    signers: [],
    ext: xdr.AccountEntryExt.v0(),
  });
  return {
    key: xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })).toXdr("base64"),
    xdr: xdr.LedgerEntryData.account(entry).toXdr("base64"),
    lastModifiedLedgerSeq: 1,
  };
}

/** A network that prices every transaction at `price` stroops, and on which Friendbot gives `gift` stroops. */
function networkAsking(price: bigint, gift = 10_000n * XLM) {
  const balances = new Map<string, bigint>();
  const sent: (Transaction | FeeBumpTransaction)[] = [];
  const paid: bigint[] = [];
  const server = new PricedServer("https://rpc.test", {
    networkPassphrase,
    fund: (address) => Promise.resolve(void balances.set(address, (balances.get(address) ?? 0n) + gift)),
    onPaid: (xlm) => paid.push(xlm),
  });
  const answer = (method: string, params: { transaction?: string }): unknown => {
    if (method === "simulateTransaction") {
      const transactionData = new SorobanDataBuilder().setResources(1_000, 0, 200).setResourceFee(price).build().toXdr("base64");
      const results = [{ auth: [], xdr: xdr.ScVal.scvVoid().toXdr("base64") }];
      return { latestLedger: 1, minResourceFee: price.toString(), transactionData, results };
    }
    if (method === "getLedgerEntries") return { latestLedger: 1, entries: [...balances].map(([address, balance]) => accountEntry(address, balance)) };
    sent.push(TransactionBuilder.fromXdr(params.transaction ?? "", networkPassphrase));
    return { status: "PENDING", hash: "00", latestLedger: 1, latestLedgerCloseTime: "1" };
  };
  const post = (_url: string, { method, params }: { method: string; params: { transaction?: string } }) =>
    Promise.resolve({ data: { jsonrpc: "2.0", id: 1, result: answer(method, params) } });
  server.httpClient.post = post as unknown as typeof server.httpClient.post;
  return { server, sent, paid };
}

/** Simulates, signs and sends an upload the way the SDK's contract clients do. */
async function upload(server: PricedServer): Promise<Transaction> {
  const built = new TransactionBuilder(new Account(source.publicKey(), "7"), { fee: "100", networkPassphrase })
    .addOperation(uploadWasmOperation(Buffer.from([0, 97, 115, 109])))
    .setTimeout(60)
    .build();
  const simulation = await server.simulateTransaction(built);
  assert.ok(rpc.Api.isSimulationSuccess(simulation));
  const tx = new Transaction(server.atRealPrice(rpc.assembleTransaction(built, simulation).build().toXdr()), networkPassphrase);
  tx.sign(source);
  await server.sendTransaction(tx);
  return tx;
}

test("up to 100 XLM, the account that acts pays for its own transaction", async () => {
  const { server, sent, paid } = networkAsking(OWN_FEE_LIMIT);
  await upload(server);
  assert.ok(sent[0] instanceof Transaction);
  assert.equal(sent[0].fee, (OWN_FEE_LIMIT + 100n).toString());
  assert.deepEqual(paid, []);
});

test("above that, another account wraps the signed transaction and pays, whatever a transaction can carry", async () => {
  for (const price of [OWN_FEE_LIMIT + 1n, 400n * XLM, 3_803n * XLM]) {
    const { server, sent, paid } = networkAsking(price);
    const signed = await upload(server);
    const [bump] = sent;
    assert.ok(bump instanceof FeeBumpTransaction);
    assert.notEqual(bump.feeSource, source.publicKey());
    assert.equal(BigInt(bump.fee), price + 20_000n);
    // The transaction inside is the one its source signed, at the real price.
    assert.deepEqual(bump.innerTransaction.hash(), signed.hash());
    assert.ok(source.verify(signed.hash(), signed.signatures[0]?.signature ?? new Uint8Array()));
    const envelope = bump.innerTransaction.toEnvelope();
    assert.ok(envelope.type === "envelopeTypeTx" && envelope.value.tx.ext.type === "sorobanData");
    assert.equal(envelope.value.tx.ext.value.resourceFee, price);
    assert.deepEqual(paid, [price / XLM]);
  }
});

test("the paying account is refilled when it runs low, and says when a price is out of reach", async () => {
  const { server, sent } = networkAsking(6_000n * XLM);
  await upload(server);
  await upload(server);
  assert.equal(sent.length, 2);
  await assert.rejects(upload(networkAsking(30_000n * XLM).server), /asks 30000 XLM for this transaction, more than a test account can hold/);
});
