/**
 * `proven-nav` on the network: creating the feed of SAFO's official NAV, and
 * bringing it a new price. Neither needs a right: the proof is what counts.
 * See `docs/decisions/0013-proven-nav.md`.
 */
import { provenNav } from "@spillway/contracts";
import {
  committeeAt,
  currentPeriod,
  type EthereumServers,
  GLAMSTERDAM_SLOT,
  hex,
  MAINNET_GENESIS_TIME,
  MAINNET_VALIDATORS_ROOT,
  MAINNET_VERSIONS,
  provePrice,
  proveNextCommittee,
  type ProvenPrice,
  PUBLIC_SERVERS,
  toHex,
} from "@spillway/contracts/ethereum";
import { errorText } from "@spillway/contracts/patience";
import type { Actor } from "./accounts.ts";
import { PROVEN_NAV_CONTRACT } from "./artifacts.ts";
import { orDoneByOthers } from "./keeper-plan.ts";
import { SAFO_NAV } from "./spiko.ts";
import { deployContract } from "./stack.ts";
import { type Journal, send } from "./tx.ts";

/** An Ethereum network, as the contract and the public servers know it. */
export interface EthereumNetwork {
  servers: EthereumServers;
  validatorsRoot: string;
  genesisTime: number;
  glamsterdamSlot: bigint;
  versions: { before: string; since: string };
}

/**
 * A Chainlink feed on Ethereum, and the hashes of its code and of the code of
 * the aggregator behind it. The contract refuses a feed that runs other code,
 * whose storage could mean something else.
 */
export interface EthereumFeed {
  network: EthereumNetwork;
  address: string;
  decimals: number;
  code: string;
  aggregatorCode: string;
}

const MAINNET: EthereumNetwork = {
  servers: PUBLIC_SERVERS,
  validatorsRoot: MAINNET_VALIDATORS_ROOT,
  genesisTime: MAINNET_GENESIS_TIME,
  glamsterdamSlot: GLAMSTERDAM_SLOT,
  versions: MAINNET_VERSIONS,
};

/** SAFO's official NAV. */
export const SAFO_FEED: EthereumFeed = {
  network: MAINNET,
  address: SAFO_NAV.address,
  decimals: 6,
  code: "bd6f524cdc4268b6bd1bb6f77a8821faeea9c52ee9e0afa0b6d948ce82c966c2",
  aggregatorCode: "06a99e0beeb8b19dede95c4031dbcd85d1f668858b51de71fa4828ac642c6b5a",
};

/** The settings of the feed of `fund`, fixed when it is created. */
export function provenNavConfig(fund: string, feed = SAFO_FEED): provenNav.ProvenNavConfig {
  const { network } = feed;
  return {
    fund,
    base: { tag: "Other", values: ["USD"] },
    feed: hex(feed.address),
    feed_code: hex(feed.code),
    aggregator_code: hex(feed.aggregatorCode),
    feed_decimals: feed.decimals,
    genesis_validators_root: hex(network.validatorsRoot),
    genesis_time: BigInt(network.genesisTime),
    glamsterdam_slot: network.glamsterdamSlot,
    version_before: hex(network.versions.before),
    version_since: hex(network.versions.since),
  };
}

/**
 * The committee in office, where the contract's trust starts. Each server is
 * asked alone; all that answer must agree, and at least `quorum` must answer.
 */
export async function checkpoint(quorum: number, { servers } = MAINNET): Promise<{ committee: provenNav.Committee; servers: number }> {
  const period = await currentPeriod(servers);
  const answers = await Promise.allSettled(servers.beacon.map((url) => committeeAt(period, { ...servers, beacon: [url] })));
  const committees = answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
  const [first] = committees;
  if (!first || committees.length < quorum) {
    const reasons = answers.flatMap((answer) => (answer.status === "rejected" ? [errorText(answer.reason)] : []));
    throw new Error(`only ${committees.length} Ethereum server(s) gave the validators in office: ${reasons.join("; ")}`);
  }
  if (committees.some(({ root }) => toHex(root) !== toHex(first.root))) {
    throw new Error(`Ethereum servers disagree about the validators of period ${period}`);
  }
  return { committee: first, servers: committees.length };
}

/**
 * Creates the feed of `fund`, unless it exists. Its address depends on its
 * settings, not on the committee it starts from, which changes every day.
 */
export async function deployProvenNav(
  journal: Journal,
  deployer: Actor,
  wasmHash: string,
  fund: string,
  quorum: number,
  log = console.log,
  feed = SAFO_FEED,
): Promise<string> {
  const config = provenNavConfig(fund, feed);
  return deployContract(journal, deployer, PROVEN_NAV_CONTRACT, wasmHash, { config }, log, async () => {
    const { committee, servers } = await checkpoint(quorum, feed.network);
    log(`    Ethereum's validators of period ${committee.period}: ${toHex(committee.root).slice(0, 12)}…, the same on ${servers} server(s)`);
    return { committee };
  });
}

export interface Brought {
  price: ProvenPrice;
  /** Whether this run brought it. Someone else, or an earlier run, may have. */
  isNew: boolean;
}

/**
 * Brings the latest official price to the feed at `contractId`, after the
 * validators' committees it does not know yet. Any funded account can. With
 * `ready`, a price proven a moment ago, Ethereum's servers are not asked again.
 */
export async function bringPrice(
  journal: Journal,
  actor: Actor,
  contractId: string,
  log = console.log,
  ready?: ProvenPrice,
  feed = SAFO_FEED,
): Promise<Brought> {
  const { servers } = feed.network;
  const nav = new provenNav.Client(actor.clientOptions(contractId));
  const newest = async () => Number((await nav.committees()).result.at(-1)?.period ?? 0);
  const start = await newest();
  // Validators who left since then no longer count for a contract created with their successors.
  const price = ready && ready.period >= start ? ready : await provePrice(feed.address, servers);
  for (let known = start; known < price.period; known += 1) {
    const { period, ...next } = await proveNextCommittee(known, servers);
    await orDoneByOthers(
      async () => send(journal, `proven-nav.advance: Ethereum's validators of period ${period}`, await nav.advance(next)),
      async () => (await newest()) >= period,
    );
  }
  const latest = async () => Number((await nav.last_proof()).result?.timestamp ?? 0);
  if ((await latest()) >= price.timestamp) {
    log(`    = the feed already has the price of ${new Date(price.timestamp * 1_000).toISOString()}`);
    return { price, isNew: false };
  }
  const { block, proof } = price;
  const sent = await orDoneByOthers(
    async () =>
      send(
        journal,
        `proven-nav.update: ${Number(price.answer) / 10 ** feed.decimals}, signed by ${price.signers} of 512 validators`,
        await nav.update({ block, proof }),
      ),
    async () => (await latest()) >= price.timestamp,
  );
  return { price, isNew: sent !== undefined };
}
