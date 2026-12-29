/**
 * The price feed after Ethereum's next upgrade, on Stellar testnet:
 * `npm run check:glamsterdam`.
 *
 * On 26 January 2027 Ethereum mainnet gets the Glamsterdam upgrade, which moves
 * the fields the proofs go through. Its test network, Sepolia, has had it since
 * 6 October 2026. This run binds the same `proven-nav` Wasm as the live dollar
 * vault's feed to a feed on Sepolia, brings it a price from there, then tries
 * a false one. It needs no secret.
 */
import { provenNav } from "@spillway/contracts";
import { errorText } from "@spillway/contracts/patience";
import { withPrice } from "@spillway/contracts/tampering";
import { freshActor } from "./lib/accounts.ts";
import { PROVEN_NAV_CONTRACT } from "./lib/artifacts.ts";
import { say, summary } from "./lib/demo.ts";
import { amount, heading } from "./lib/format.ts";
import { bringPrice, deployProvenNav, type EthereumFeed } from "./lib/proven-nav.ts";
import { ensureWasm } from "./lib/stack.ts";
import { expectRefusal, Journal } from "./lib/tx.ts";

/**
 * Chainlink's feed of USHP, a tokenized fund, on Sepolia: the one we found
 * there that keeps its price where SAFO's feed does. Its proxy runs the same
 * code; its aggregator is another build of the same contract.
 */
const SEPOLIA_FEED: EthereumFeed = {
  network: {
    servers: {
      beacon: ["https://ethereum-sepolia-beacon-api.publicnode.com", "https://lodestar-sepolia.chainsafe.io"],
      execution: ["https://ethereum-sepolia-rpc.publicnode.com", "https://sepolia.drpc.org"],
    },
    validatorsRoot: "d8ea171f3c94aea21ebc42a1ed61052acf3f9209c00e4efbaaddac09ed9b8078",
    genesisTime: 1_655_733_600,
    glamsterdamSlot: 353_024n * 32n,
    versions: { before: "90000075", since: "90000076" },
  },
  address: "0x7447b4b2180257dE521B278cF3691E38A42Dc07D",
  decimals: 4,
  code: "bd6f524cdc4268b6bd1bb6f77a8821faeea9c52ee9e0afa0b6d948ce82c966c2",
  aggregatorCode: "36fff37d22352081a754e6203dd02305a2277c8480d09aa1ef6b7099c2ad7a3b",
};

/** The refusal of a price that is not in Ethereum's state. */
const NOT_IN_STATE = "Error(Contract, #10)";

async function main(): Promise<void> {
  const started = Date.now();
  const journal = new Journal();
  say(heading("The price feed after Ethereum's Glamsterdam upgrade"));
  const messenger = await freshActor("messenger");
  const { oracle: wasm } = await ensureWasm(journal, messenger, [PROVEN_NAV_CONTRACT]);
  // USHP is not on Stellar: the messenger's own address stands for the token priced.
  const feed = await deployProvenNav(journal, messenger, wasm, messenger.address, 1, say, SEPOLIA_FEED);
  const { price } = await bringPrice(journal, messenger, feed, say, undefined, SEPOLIA_FEED);
  const lie = price.answer + 100n;
  const client = new provenNav.Client(messenger.clientOptions(feed));
  const refusal = await expectRefusal(() => client.check(withPrice(price, lie)));
  if (!refusal.startsWith(NOT_IN_STATE)) throw new Error(refusal);
  say(`  The same proof with ${amount(lie, 4, SEPOLIA_FEED.decimals)} written in it is refused (simulated only):`);
  say(`    ✖ ${refusal}`);

  say(`\n  price      ${amount(price.answer, 4, SEPOLIA_FEED.decimals)}`);
  say(`  written    ${new Date(price.timestamp * 1_000).toISOString()} by Chainlink: https://sepolia.etherscan.io/address/${SEPOLIA_FEED.address}`);
  say(`  signed by  ${price.signers} of 512 validators, under the new rules: https://sepolia.beaconcha.in/slot/${price.slot}`);
  summary([{ label: PROVEN_NAV_CONTRACT.label, id: feed, simulated: false }], journal, started);
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${errorText(error)}`);
  process.exitCode = 1;
});
