/**
 * Writes the proofs `proven-nav` checks: a Chainlink price on Ethereum, from
 * the signatures of Ethereum's validators down to the feed's storage. Works
 * in Node and in a browser, with public servers and no key. Written by hand.
 *
 * Nothing here has to be trusted: a wrong answer from a server gives a proof
 * the contract refuses. The servers only decide whether there is a proof.
 *
 * - The consensus servers ("beacon") give the signed and finalized headers
 *   (https://ethereum.github.io/beacon-APIs/#/Beacon, light client).
 * - The execution servers give the header of the block behind them, and the
 *   storage proofs (`eth_getProof`, EIP-1186).
 *
 * Ethereum's Glamsterdam upgrade changes what the consensus servers answer.
 * Both forms are read, so nothing here changes on that day.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import type { Committee, PriceProof, SignedBlock } from "./proven-nav/types.ts";

/** Public servers, asked at the same time: the first good answer wins. */
export interface EthereumServers {
  beacon: readonly string[];
  execution: readonly string[];
}

export const PUBLIC_SERVERS: EthereumServers = {
  beacon: ["https://ethereum-beacon-api.publicnode.com", "https://lodestar-mainnet.chainsafe.io"],
  execution: [
    "https://ethereum-rpc.publicnode.com",
    "https://eth.drpc.org",
    "https://eth-mainnet.public.blastapi.io",
    "https://rpc.flashbots.net",
    "https://ethereum.public.blockpi.network/v1/rpc/public",
  ],
};

/** Hash that names Ethereum mainnet in every signature (`/eth/v1/beacon/genesis`). */
export const MAINNET_VALIDATORS_ROOT = "4b363db94e286120d76eb905340fdd4e54bfe9f06bf33ff6cf5ad27f511bfe95";
/** When Ethereum's slot 0 was, in Unix seconds: 1 December 2020, 12:00:23 UTC. */
export const MAINNET_GENESIS_TIME = 1_606_824_023;
/**
 * First slot of Ethereum's Glamsterdam upgrade: epoch 505,600, on 26 January
 * 2027 at 14:40 UTC (`GLOAS_FORK_EPOCH` in `/eth/v1/config/spec`). It moves
 * the fields these proofs go through; the contract knows both places.
 */
export const GLAMSTERDAM_SLOT = 505_600n * 32n;
/** Slots a sync committee is in office: about 27 hours. */
export const SLOTS_PER_PERIOD = 8_192;
/** Seconds a server has to answer. */
const PATIENCE = 12_000;

/** The rules a block is signed under, before Glamsterdam and since (`FULU_FORK_VERSION`, `GLOAS_FORK_VERSION`). */
export const MAINNET_VERSIONS = { before: "06000000", since: "07000000" } as const;
/** The names servers give them. */
const READABLE: readonly string[] = ["fulu", "gloas"];

/** A price with its proof, ready for `proven-nav`. */
export interface ProvenPrice {
  block: SignedBlock;
  proof: PriceProof;
  /** The feed's price, with the feed's own decimals. */
  answer: bigint;
  /** When Chainlink wrote it, in Unix seconds. */
  timestamp: number;
  /** Slot of the finalized block. */
  slot: number;
  /** Its number, for Etherscan. */
  blockNumber: number;
  /** Validators of the 512 that signed. */
  signers: number;
  /** The committee that signed: the contract must know it. */
  period: number;
}

/** The proof that a committee is the next one, ready for `proven-nav`. */
export interface NextCommittee {
  block: SignedBlock;
  next: Uint8Array;
  branch: Uint8Array;
  /** The period of the new committee. */
  period: number;
}

interface BeaconHeader {
  slot: string;
  proposer_index: string;
  parent_root: string;
  state_root: string;
  body_root: string;
}

interface ExecutionHeader {
  parent_hash: string;
  fee_recipient: string;
  state_root: string;
  receipts_root: string;
  logs_bloom: string;
  prev_randao: string;
  block_number: string;
  gas_limit: string;
  gas_used: string;
  timestamp: string;
  extra_data: string;
  base_fee_per_gas: string;
  block_hash: string;
  transactions_root: string;
  withdrawals_root: string;
  blob_gas_used: string;
  excess_blob_gas: string;
}

interface SyncCommittee {
  pubkeys: string[];
  aggregate_pubkey: string;
}

/** Before Glamsterdam a server gives the fields of the execution block, and since then its hash. */
type FinalizedHeader = { beacon: BeaconHeader; execution_branch: string[] } & ({ execution: ExecutionHeader } | { execution_block_hash: string });

/** What both light client answers have. */
interface SignedUpdate {
  attested_header: { beacon: BeaconHeader };
  finalized_header: FinalizedHeader;
  finality_branch: string[];
  sync_aggregate: { sync_committee_bits: string; sync_committee_signature: string };
  signature_slot: string;
}

interface CommitteeUpdate extends SignedUpdate {
  next_sync_committee: SyncCommittee;
  next_sync_committee_branch: string[];
}

interface Versioned<T> {
  version: string;
  data: T;
}

/** The header of an execution block, as `eth_getBlockByHash` gives it. */
type RpcBlock = Record<string, string | undefined>;

interface AccountProof {
  accountProof: string[];
  codeHash: string;
  storageProof: { key: string; value: string; proof: string[] }[];
}

// ------------------------------------------------------------------ proofs

/** Proves the latest price of the Chainlink feed at `feed` (`0x…`). */
export async function provePrice(feed: string, servers = PUBLIC_SERVERS): Promise<ProvenPrice> {
  const { version, data: update } = await beacon<Versioned<SignedUpdate>>(servers, "/eth/v1/beacon/light_client/finality_update");
  const period = signingPeriod(update);
  const { finalized_header: finalized } = update;
  const { hash, branch } = executionBlock(finalized);
  const header = headerOf(hash, servers);
  const [committee, storage, { rlp, number }] = await Promise.all([
    committeeOf(period, servers),
    header.then((block) => priceStorage(feed, block, servers)),
    header,
  ]);
  return {
    block: signedBlock(update, version, committee),
    proof: { header: rlp, header_branch: branch, nodes: storage.nodes },
    answer: storage.answer,
    timestamp: storage.timestamp,
    slot: Number(finalized.beacon.slot),
    blockNumber: number,
    signers: signersOf(update),
    period,
  };
}

/** Proves the committee of `period + 1`, signed by the committee of `period`. */
export async function proveNextCommittee(period: number, servers = PUBLIC_SERVERS): Promise<NextCommittee> {
  const [update, committee] = await Promise.all([committeeUpdate(period, servers), committeeOf(period, servers)]);
  return {
    block: signedBlock(update.data, update.version, committee),
    next: committeeRoot(update.data.next_sync_committee),
    branch: join(...update.data.next_sync_committee_branch.map(hex)),
    period: period + 1,
  };
}

/** The committee of `period` as the contract stores it: the start of its trust. */
export async function committeeAt(period: number, servers = PUBLIC_SERVERS): Promise<Committee> {
  return { period: BigInt(period), root: committeeRoot(await committeeOf(period, servers)) };
}

/** The period whose committee signs now. */
export async function currentPeriod(servers = PUBLIC_SERVERS): Promise<number> {
  const { data } = await beacon<Versioned<SignedUpdate>>(servers, "/eth/v1/beacon/light_client/finality_update");
  return signingPeriod(data);
}

/** The hashes of the code of a feed and of the aggregator behind it. */
export async function feedCode(feed: string, servers = PUBLIC_SERVERS): Promise<{ feed: Uint8Array; aggregator: Uint8Array }> {
  const proxy = await proofAt(feed, [PHASE_SLOT], "latest", servers);
  const aggregator = await proofAt(aggregatorOf(proxy), [], "latest", servers);
  return { feed: hex(proxy.codeHash), aggregator: hex(aggregator.codeHash) };
}

// --------------------------------------------------------------- consensus

/** The committee that signs a header of slot `n` is the one of slot `n + 1`. */
const signingPeriod = (update: SignedUpdate): number =>
  Math.floor((Number(update.attested_header.beacon.slot) + 1) / SLOTS_PER_PERIOD);

/** The best update of `period`: it carries the next committee. */
async function committeeUpdate(period: number, servers: EthereumServers): Promise<Versioned<CommitteeUpdate>> {
  const path = `/eth/v1/beacon/light_client/updates?start_period=${period}&count=1`;
  const [update] = await beacon<Versioned<CommitteeUpdate>[]>(servers, path, (answer) => answer.length === 1);
  if (!update) throw new Error(`no update for period ${period}`);
  return update;
}

const committeeOf = async (period: number, servers: EthereumServers): Promise<SyncCommittee> =>
  (await committeeUpdate(period - 1, servers)).data.next_sync_committee;

function signedBlock(update: SignedUpdate, version: string, committee: SyncCommittee): SignedBlock {
  if (!READABLE.includes(version)) throw new Error(`Ethereum runs the ${version} upgrade, whose blocks this contract cannot read`);
  const participation = hex(update.sync_aggregate.sync_committee_bits);
  const absent = committee.pubkeys.filter((_, i) => ((participation[i >> 3] ?? 0) >> (i & 7)) % 2 === 0);
  return {
    keys: join(...committee.pubkeys.map(hex)),
    absent: join(...absent.map((key) => decompressG1(hex(key)).slice(48))),
    aggregate: decompressG1(hex(committee.aggregate_pubkey)),
    participation,
    signature: decompressG2(hex(update.sync_aggregate.sync_committee_signature)),
    attested: headerBytes(update.attested_header.beacon),
    finalized: headerBytes(update.finalized_header.beacon),
    finality_branch: join(...update.finality_branch.map(hex)),
  };
}

const signersOf = (update: SignedUpdate): number =>
  hex(update.sync_aggregate.sync_committee_bits).reduce((sum, byte) => sum + byte.toString(2).replaceAll("0", "").length, 0);

const headerBytes = (header: BeaconHeader): Uint8Array =>
  join(uint(header.slot), uint(header.proposer_index), hex(header.parent_root), hex(header.state_root), hex(header.body_root));

/** The hash tree root of a committee: its 512 keys, then their sum. */
function committeeRoot({ pubkeys, aggregate_pubkey }: SyncCommittee): Uint8Array {
  const leaf = (key: string) => sha256(join(hex(key), new Uint8Array(16)));
  return sha256(join(treeLevels(pubkeys.map(leaf)).at(-1)?.[0] ?? ZERO, leaf(aggregate_pubkey)));
}

/** The hash of the execution block behind a finalized header, and the hashes that lead from it to the header's body root. */
function executionBlock(finalized: FinalizedHeader): { hash: string; branch: Uint8Array } {
  const branch = finalized.execution_branch.map(hex);
  if ("execution" in finalized) return { hash: finalized.execution.block_hash, branch: join(blockHashBranch(finalized.execution), ...branch) };
  // A block from before Glamsterdam has a shorter branch. In an answer of the
  // new form, zeros fill its start.
  const start = branch.findIndex((node) => node.some((byte) => byte !== 0));
  return { hash: finalized.execution_block_hash, branch: join(...branch.slice(start)) };
}

/** The five hashes from an execution header's block hash (field 12) to its own root. */
function blockHashBranch(header: ExecutionHeader): Uint8Array {
  const extra = hex(header.extra_data);
  const bloom = hex(header.logs_bloom);
  const fields = [
    hex(header.parent_hash),
    padded(hex(header.fee_recipient)),
    hex(header.state_root),
    hex(header.receipts_root),
    treeLevels(Array.from({ length: 8 }, (_, i) => bloom.slice(i * 32, i * 32 + 32))).at(-1)?.[0] ?? ZERO,
    hex(header.prev_randao),
    uint(header.block_number),
    uint(header.gas_limit),
    uint(header.gas_used),
    uint(header.timestamp),
    sha256(join(padded(extra), uint(extra.length))),
    uint(header.base_fee_per_gas),
    hex(header.block_hash),
    hex(header.transactions_root),
    hex(header.withdrawals_root),
    uint(header.blob_gas_used),
    uint(header.excess_blob_gas),
  ];
  while (fields.length < 32) fields.push(ZERO);
  const levels = treeLevels(fields);
  return join(...Array.from({ length: 5 }, (_, level) => levels[level]?.[(12 >> level) ^ 1] ?? ZERO));
}

/** A binary tree of SHA-256 hashes, from its leaves to its root. */
function treeLevels(leaves: Uint8Array[]): Uint8Array[][] {
  const levels = [leaves];
  for (let level = leaves; level.length > 1; ) {
    level = Array.from({ length: level.length / 2 }, (_, i) => sha256(join(...level.slice(2 * i, 2 * i + 2))));
    levels.push(level);
  }
  return levels;
}

// --------------------------------------------------------------- execution

/** Where the proxy names its aggregator, and the aggregator its last round and its prices. */
const PHASE_SLOT = word(2);
const HOT_VARS_SLOT = word(11);
const TRANSMISSIONS_SLOT = word(12);

/** The fields of an execution block's header, in order. The last two came with Glamsterdam. */
const HEADER_FIELDS = [
  ...["parentHash", "sha3Uncles", "miner", "stateRoot", "transactionsRoot", "receiptsRoot", "logsBloom", "difficulty", "number"],
  ...["gasLimit", "gasUsed", "timestamp", "extraData", "mixHash", "nonce", "baseFeePerGas", "withdrawalsRoot", "blobGasUsed"],
  ...["excessBlobGas", "parentBeaconBlockRoot", "requestsHash", "blockAccessListHash", "slotNumber"],
];
/** Those that are numbers, written without leading zeros. */
const NUMBERS = new Set(["difficulty", "number", "gasLimit", "gasUsed", "timestamp", "baseFeePerGas", "blobGasUsed", "excessBlobGas", "slotNumber"]);

interface ExecutionBlock {
  /** The header as Ethereum hashes it. */
  rlp: Uint8Array;
  number: number;
  stateRoot: Uint8Array;
}

/** The header of the execution block `hash`. A header with another hash is refused. */
function headerOf(hash: string, servers: EthereumServers): Promise<ExecutionBlock> {
  return askExecution(servers, "eth_getBlockByHash", [hash, false], (block) => {
    const present = HEADER_FIELDS.filter((name) => block[name] !== undefined);
    const rlp = rlpList(present.map((name) => (NUMBERS.has(name) ? minimal(block[name] ?? "") : hex(block[name] ?? ""))));
    if (toHex(keccak_256(rlp)) !== toHex(hex(hash))) throw new Error("the header is of another block");
    return { rlp, number: Number(block.number), stateRoot: hex(block.stateRoot ?? "") };
  });
}

async function priceStorage(
  feed: string,
  block: ExecutionBlock,
  servers: EthereumServers,
): Promise<{ nodes: Uint8Array; answer: bigint; timestamp: number }> {
  const at = (address: string, slots: Uint8Array[]) =>
    proofAt(address, slots, `0x${block.number.toString(16)}`, servers, block.stateRoot);
  const proxy = await at(feed, [PHASE_SLOT]);
  const aggregator = aggregatorOf(proxy);
  const hot = await at(aggregator, [HOT_VARS_SLOT]);
  // The round number: 4 bytes, after 6 others from the right.
  const round = (storageValue(hot, 0) >> 48n) & 0xffff_ffffn;
  const price = await at(aggregator, [keccak_256(join(word(round), TRANSMISSIONS_SLOT))]);
  const transmission = storageValue(price, 0);
  return {
    nodes: join(
      ...[proxy.accountProof, proxy.storageProof[0]?.proof, hot.accountProof, hot.storageProof[0]?.proof, price.storageProof[0]?.proof].map(
        (nodes) => nodeList(nodes ?? []),
      ),
    ),
    answer: transmission & ((1n << 192n) - 1n),
    timestamp: Number(transmission >> 224n),
  };
}

const storageValue = (proof: AccountProof, i: number): bigint => BigInt(proof.storageProof[i]?.value ?? 0);

/** The current aggregator: 20 bytes, after the 2 of the phase number from the right. */
const aggregatorOf = (proxy: AccountProof): string =>
  `0x${((storageValue(proxy, 0) >> 16n) & ((1n << 160n) - 1n)).toString(16).padStart(40, "0")}`;

/** The account and storage proofs of `address`. With `stateRoot`, only from a server that has that state. */
function proofAt(
  address: string,
  slots: Uint8Array[],
  block: string,
  servers: EthereumServers,
  stateRoot?: Uint8Array,
): Promise<AccountProof> {
  const params = [address, slots.map((slot) => `0x${toHex(slot)}`), block];
  return askExecution(servers, "eth_getProof", params, (proof) => {
    const top = proof.accountProof[0];
    if (!top || (stateRoot && toHex(keccak_256(hex(top))) !== toHex(stateRoot))) throw new Error("the proof is of another block");
    return proof;
  });
}

/** What the execution servers answer to each request. */
interface ExecutionAnswers {
  eth_getBlockByHash: RpcBlock;
  eth_getProof: AccountProof;
}

/** Asks the execution servers. An answer that `read` refuses is not a good one. */
const askExecution = <M extends keyof ExecutionAnswers, R>(
  servers: EthereumServers,
  method: M,
  params: unknown[],
  read: (result: ExecutionAnswers[M]) => R,
): Promise<R> =>
  firstGood(servers.execution, async (url) => {
    const answer = await getJson<{ result?: ExecutionAnswers[M] | null; error?: { message: string } }>(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    if (!answer.result) throw new Error(answer.error?.message ?? "no result");
    return read(answer.result);
  });

/** A list of trie nodes as the contract reads it. */
const nodeList = (nodes: string[]): Uint8Array =>
  join(
    Uint8Array.of(nodes.length),
    ...nodes.map(hex).flatMap((node) => [Uint8Array.of(node.length >> 8, node.length & 255), node]),
  );

/** A list of strings in RLP, Ethereum's encoding. */
const rlpList = (items: Uint8Array[]): Uint8Array => rlp(0xc0, join(...items.map((item) => rlp(0x80, item))));

function rlp(kind: 0x80 | 0xc0, data: Uint8Array): Uint8Array {
  if (kind === 0x80 && data.length === 1 && (data[0] ?? 0) < 0x80) return data;
  if (data.length < 56) return join(Uint8Array.of(kind + data.length), data);
  const length = minimal(data.length);
  return join(Uint8Array.of(kind + 55 + length.length), length, data);
}

/** A number without leading zeros: none at all for zero. */
function minimal(n: string | number): Uint8Array {
  const digits = BigInt(n).toString(16);
  return digits === "0" ? new Uint8Array(0) : hex(digits.padStart(digits.length + (digits.length % 2), "0"));
}

// ------------------------------------------------------------------ curves

/** The prime of the field BLS12-381 is defined over. */
const P = 0x1a0111ea397fe69a4b1ba7b6434bacd764774b84f38512bf6730d2a0f6b0f6241eabfffeb153ffffb9feffffffffaaabn;
const mod = (n: bigint): bigint => ((n % P) + P) % P;

function power(base: bigint, exponent: bigint): bigint {
  let result = 1n;
  for (let square = mod(base), e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * square) % P;
    square = (square * square) % P;
  }
  return result;
}

const invert = (n: bigint): bigint => power(n, P - 2n);

/** The square root of `n`, or undefined when it has none. */
function squareRoot(n: bigint): bigint | undefined {
  const root = power(n, (P + 1n) / 4n);
  return (root * root) % P === mod(n) ? root : undefined;
}

/** Splits a compressed point into its flags and its first coordinate. */
function pointBytes(key: Uint8Array, length: number): { larger: boolean; x: Uint8Array } {
  const first = key[0] ?? 0;
  if (key.length !== length || (first & 0xc0) !== 0x80) throw new Error("not a compressed point");
  const x = key.slice();
  x[0] = first & 0x1f;
  return { larger: (first & 0x20) !== 0, x };
}

const isLarger = (y: bigint): boolean => y > (P - 1n) / 2n;

/** A public key (48 bytes) with both its coordinates (96 bytes): `y² = x³ + 4`. */
export function decompressG1(key: Uint8Array): Uint8Array {
  const { larger, x } = pointBytes(key, 48);
  const n = toBigInt(x);
  const y = squareRoot(n ** 3n + 4n);
  if (y === undefined) throw new Error("not a point of the curve");
  return join(x, bytes(isLarger(y) === larger ? y : P - y, 48));
}

/**
 * A signature (96 bytes) with both its coordinates (192 bytes):
 * `y² = x³ + 4(1 + u)`, with numbers `a + bu` where `u² = -1`.
 */
export function decompressG2(signature: Uint8Array): Uint8Array {
  const { larger, x } = pointBytes(signature, 96);
  const [b, a] = [toBigInt(x.slice(0, 48)), toBigInt(x.slice(48))];
  // x³ + 4 + 4u
  const [a2, b2] = [mod(a * a - b * b), mod(2n * a * b)];
  const [c, d] = [mod(a2 * a - b2 * b + 4n), mod(a2 * b + b2 * a + 4n)];
  // A root r + su has r² = (c ± √(c² + d²)) / 2 and s = d / 2r.
  const norm = squareRoot(c * c + d * d);
  if (norm === undefined) throw new Error("not a point of the curve");
  const half = invert(2n);
  const r = squareRoot(mod(c + norm) * half) ?? squareRoot(mod(c - norm) * half);
  if (!r) throw new Error("not a point of the curve");
  const s = mod(d * invert(2n * r));
  if (mod(r * r - s * s) !== c) throw new Error("not a point of the curve");
  const isLargerRoot = s === 0n ? isLarger(r) : isLarger(s);
  const [yb, ya] = isLargerRoot === larger ? [s, r] : [mod(-s), mod(-r)];
  return join(x, bytes(yb, 48), bytes(ya, 48));
}

// ----------------------------------------------------------------- servers

const beacon = <T>(servers: EthereumServers, path: string, good: (answer: T) => boolean = () => true): Promise<T> =>
  firstGood(servers.beacon, async (url) => {
    const answer = await getJson<T>(url + path);
    if (!good(answer)) throw new Error("incomplete answer");
    return answer;
  });

async function getJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(PATIENCE) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** The first answer that comes without an error. */
async function firstGood<T>(urls: readonly string[], ask: (url: string) => Promise<T>): Promise<T> {
  try {
    return await Promise.any(urls.map(ask));
  } catch (error) {
    const reasons = error instanceof AggregateError ? error.errors : [error];
    const lines = urls.map((url, i) => {
      const reason: unknown = reasons[i];
      return `${new URL(url).host}: ${reason instanceof Error ? reason.message : String(reason)}`;
    });
    throw new Error(`no Ethereum server answered (${lines.join("; ")})`, { cause: error });
  }
}

// ------------------------------------------------------------------- bytes

const ZERO = new Uint8Array(32);

export function hex(text: string): Uint8Array {
  const digits = text.replace(/^0x/, "");
  if (!/^([0-9a-fA-F]{2})*$/.test(digits)) throw new Error("not hexadecimal");
  return Uint8Array.from(digits.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

export const toHex = (data: Uint8Array): string => Array.from(data, (byte) => byte.toString(16).padStart(2, "0")).join("");

function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** `data` with zeros up to 32 bytes. */
const padded = (data: Uint8Array): Uint8Array => join(data, new Uint8Array(32 - data.length));

const toBigInt = (data: Uint8Array): bigint => BigInt(`0x${toHex(data)}`);

/** `n` in `length` bytes, big endian. */
function bytes(n: bigint, length: number): Uint8Array {
  return hex(n.toString(16).padStart(length * 2, "0"));
}

/** `n` as an Ethereum storage word. */
function word(n: number | bigint): Uint8Array {
  return bytes(BigInt(n), 32);
}

/** `n` as an SSZ leaf: 32 bytes, little endian. */
const uint = (n: string | number): Uint8Array => bytes(BigInt(n), 32).reverse();
