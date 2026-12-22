import assert from "node:assert/strict";
import { test } from "node:test";
import { EURSAFO_NAV, type NavSource, type PublishedNav } from "./spiko.ts";
import { readOfficialNavs, RECORDED_NAV } from "./spiko-stack.ts";

const SPIKO: PublishedNav = { price: 1_020_200n, decimals: 6, updatedAt: 1_797_900_000 };
const CHAINLINK: PublishedNav = { price: 1_020_200_000n, decimals: 9, updatedAt: 1_797_900_100 };

/** Reads the NAV of the sources that answer, and fails for the others. */
const answering =
  (...up: NavSource[]) =>
  (source: NavSource): Promise<PublishedNav> =>
    up.includes(source)
      ? Promise.resolve(source === EURSAFO_NAV.spiko ? SPIKO : CHAINLINK)
      : Promise.reject(new Error(`${source.name} did not answer`));

const FROM_SPIKO = { ...SPIKO, from: "Spiko feed on Arbitrum One" };
const FROM_CHAINLINK = { ...CHAINLINK, from: "Chainlink feed on Ethereum" };

test("each feed gets the NAV of its own source, with nothing to say about it", async () => {
  const navs = await readOfficialNavs(answering(EURSAFO_NAV.spiko, EURSAFO_NAV.chainlink));
  assert.deepEqual(navs, { fund: FROM_SPIKO, reference: FROM_CHAINLINK });
});

test("when one source is down, the other stands in for it and the demo says so", async () => {
  const withoutChainlink = await readOfficialNavs(answering(EURSAFO_NAV.spiko));
  assert.deepEqual([withoutChainlink.fund, withoutChainlink.reference], [FROM_SPIKO, FROM_SPIKO]);
  assert.match(withoutChainlink.caveat ?? "", /Chainlink feed on Ethereum did not answer.*confirms nothing/);

  const withoutSpiko = await readOfficialNavs(answering(EURSAFO_NAV.chainlink));
  assert.deepEqual([withoutSpiko.fund, withoutSpiko.reference], [FROM_CHAINLINK, FROM_CHAINLINK]);
  assert.match(withoutSpiko.caveat ?? "", /Spiko feed on Arbitrum One did not answer/);
});

test("when both are down, the recorded NAV is used and named as such", async () => {
  const navs = await readOfficialNavs(answering());
  assert.deepEqual([navs.fund, navs.reference], [RECORDED_NAV, RECORDED_NAV]);
  assert.match(navs.fund.from, /recorded/);
  assert.match(navs.caveat ?? "", /Neither source answered.*2026-12-21/);
});
