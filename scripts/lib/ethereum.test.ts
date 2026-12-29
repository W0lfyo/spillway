/** `packages/contracts/src/ethereum.ts`, offline: the answers of real servers, saved with the contract's test data. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Address, Networks } from "@stellar/stellar-sdk";
import { provenNav } from "@spillway/contracts";
import { committeeAt, decompressG1, decompressG2, hex, proveNextCommittee, provePrice, toHex } from "@spillway/contracts/ethereum";
import { REPO_ROOT } from "./artifacts.ts";

const SAFO_FEED = "0xC1E5FA6d48ba11cA163b03f2aBf843471eB7B2fB";
const DATA = join(REPO_ROOT, "contracts", "proven-nav", "testdata");
const answersOf = (file: string) => JSON.parse(readFileSync(join(DATA, file), "utf8")) as Record<string, unknown>;
const MAINNET = answersOf("servers.json");
/** Ethereum's test network, which has had the Glamsterdam upgrade since 6 October 2026. */
const SEPOLIA = answersOf("sepolia-servers.json");
const SERVERS = { beacon: ["https://beacon.test"], execution: ["https://execution.test"] };

const { spec } = new provenNav.Client({
  contractId: Address.contract(Buffer.alloc(32)).toString(),
  networkPassphrase: Networks.TESTNET,
  rpcUrl: "https://rpc.test",
});
/** The arguments of a contract call, as hexadecimal XDR. */
const encoded = (name: string, args: Record<string, unknown>): string[] =>
  spec.funcArgsToScVals(name, args).map((value) => toHex(value.toXdr()));
const saved = (file: string): string => toHex(readFileSync(join(DATA, file)));

/** Runs `body` with `fetch` answering from the saved `answers`, after `change`. */
async function offline<T>(body: () => Promise<T>, change: (key: string, answer: unknown) => unknown = (_, a) => a, answers = MAINNET): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const { pathname, search } = new URL(input);
    const key = init?.body ? JSON.stringify((JSON.parse(init.body as string) as { params: unknown }).params) : pathname + search;
    const answer = change(key, structuredClone(answers[key]));
    return Promise.resolve(new Response(JSON.stringify(answer ?? { error: { message: `nothing saved for ${key}` } })));
  };
  try {
    return await body();
  } finally {
    globalThis.fetch = original;
  }
}

test("the saved answers give the proof the contract accepts in its own tests", async () => {
  const price = await offline(() => provePrice(SAFO_FEED, SERVERS));
  assert.deepEqual(encoded("update", { block: price.block, proof: price.proof }), [saved("price-block.xdr"), saved("price-proof.xdr")]);
  const { answer, timestamp, slot, blockNumber, signers, period } = price;
  assert.deepEqual(
    { answer, timestamp, slot, blockNumber, signers, period },
    { answer: 1_033_611n, timestamp: 1_798_560_431, slot: 15_979_136, blockNumber: 26_738_150, signers: 505, period: 1_950 },
  );
});

test("a committee proves the one the contract knows next", async () => {
  const [next, committee] = await offline(() => Promise.all([proveNextCommittee(1_949, SERVERS), committeeAt(1_950, SERVERS)]));
  assert.equal(encoded("advance", { ...next })[0], saved("committee-block.xdr"));
  assert.equal(next.period, 1_950);
  assert.equal(toHex(next.next), toHex(committee.root));
});

test("a network that has had the Glamsterdam upgrade gives proofs too", async () => {
  const [price, next] = await offline(
    () => Promise.all([provePrice("0x7447b4b2180257dE521B278cF3691E38A42Dc07D", SERVERS), proveNextCommittee(1_452, SERVERS)]),
    undefined,
    SEPOLIA,
  );
  assert.deepEqual(encoded("update", { block: price.block, proof: price.proof }), [
    saved("sepolia-price-block.xdr"),
    saved("sepolia-price-proof.xdr"),
  ]);
  assert.equal(encoded("advance", { ...next })[0], saved("sepolia-committee-block.xdr"));
  const { answer, timestamp, slot, signers } = price;
  assert.deepEqual({ answer, timestamp, slot, signers }, { answer: 10_015n, timestamp: 1_798_579_980, slot: 11_904_160, signers: 455 });
});

test("a finalized block from before the upgrade, in an answer of the new form, gives the same proof", async () => {
  const inNewForm = (key: string, answer: unknown): unknown => {
    if (!key.endsWith("finality_update")) return answer;
    const update = answer as { version: string; data: { finalized_header: Record<string, unknown> } };
    const header = update.data.finalized_header;
    const branch = Array.from({ length: 9 }, (_, i) => `0x${toHex(own.proof.header_branch.slice(i * 32, i * 32 + 32))}`);
    const zero = `0x${"00".repeat(32)}`;
    update.data.finalized_header = {
      beacon: header.beacon,
      execution_block_hash: (header.execution as { block_hash: string }).block_hash,
      execution_branch: [zero, zero, ...branch],
    };
    return { ...update, version: "gloas" };
  };
  const own = await offline(() => provePrice(SAFO_FEED, SERVERS));
  assert.deepEqual(await offline(() => provePrice(SAFO_FEED, SERVERS), inNewForm), own);
});

test("a header of another block is refused before it is sent", async () => {
  const other = offline(
    () => provePrice(SAFO_FEED, SERVERS),
    (_, answer) => {
      const { result } = (answer ?? {}) as { result?: { gasUsed?: string } };
      if (result?.gasUsed) result.gasUsed = "0x1";
      return answer;
    },
  );
  await assert.rejects(other, /execution\.test: the header is of another block/);
});

test("a storage proof of another block is refused before it is sent", async () => {
  const other = offline(
    () => provePrice(SAFO_FEED, SERVERS),
    (key, answer) => {
      const { result } = (answer ?? {}) as { result?: { accountProof?: string[] } };
      if (result?.accountProof) result.accountProof[0] = `0x${"00".repeat(40)}`;
      return answer;
    },
  );
  await assert.rejects(other, /execution\.test: the proof is of another block/);
});

test("an upgrade of Ethereum the contract cannot read is named", async () => {
  const later = offline(
    () => provePrice(SAFO_FEED, SERVERS),
    (key, answer) => (key.endsWith("finality_update") ? { ...(answer as object), version: "heze" } : answer),
  );
  await assert.rejects(later, /runs the heze upgrade/);
});

test("points of the curve are decompressed", () => {
  // The generators of both groups, from the BLS12-381 specification.
  const g1 = "97f1d3a73197d7942695638c4fa9ac0fc3688c4f9774b905a14e3a3f171bac586c55e83ff97a1aeffb3af00adb22c6bb";
  const y1 = "08b3f481e3aaa0f1a09e30ed741d8ae4fcf5e095d5d00af600db18cb2c04b3edd03cc744a2888ae40caa232946c5e7e1";
  const minusY1 = "114d1d6855d545a8aa7d76c8cf2e21f267816aef1db507c96655b9d5caac42364e6f38ba0ecb751bad54dcd6b939c2ca";
  assert.equal(toHex(decompressG1(hex(g1))), `1${g1.slice(1)}${y1}`);
  assert.equal(toHex(decompressG1(hex(`b${g1.slice(1)}`))), `1${g1.slice(1)}${minusY1}`);
  const g2 =
    "93e02b6052719f607dacd3a088274f65596bd0d09920b61ab5da61bbdc7f5049334cf11213945d57e5ac7d055d042b7e" +
    "024aa2b2f08f0a91260805272dc51051c6e47ad4fa403b02b4510b647ae3d1770bac0326a805bbefd48056c8c121bdb8";
  const y2 =
    "0606c4a02ea734cc32acd2b02bc28b99cb3e287e85a763af267492ab572e99ab3f370d275cec1da1aaa9075ff05f79be" +
    "0ce5d527727d6e118cc9cdc6da2e351aadfd9baa8cbdd3a76d429a695160d12c923ac9cc3baca289e193548608b82801";
  assert.equal(toHex(decompressG2(hex(g2))), `1${g2.slice(1)}${y2}`);
  // x = 1 has no y: 1 + 4 is not a square in this field.
  assert.throws(() => decompressG1(hex(`80${"00".repeat(46)}01`)), /not a point of the curve/);
  assert.throws(() => decompressG1(hex(`1${g1.slice(1)}`)), /not a compressed point/);
  assert.throws(() => decompressG2(hex(g1)), /not a compressed point/);
  assert.throws(() => hex("0x0g"), /not hexadecimal/);
});
