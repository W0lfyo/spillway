/**
 * Brings today's official price of SAFO to the live dollar vault, with its
 * proof from Ethereum: `npm run prove`.
 *
 * No key of ours is involved. A throwaway account created for this run asks
 * public Ethereum servers for the signatures of the validators and for the
 * storage of Chainlink's price feed, and sends them. The contract
 * (`proven-nav`) checks everything itself.
 */
import { errorText } from "@spillway/contracts/patience";
import { freshActor } from "./lib/accounts.ts";
import { say } from "./lib/demo.ts";
import { requireDeployment } from "./lib/deployment.ts";
import { amount, heading } from "./lib/format.ts";
import { explorer } from "./lib/network.ts";
import { bringPrice, SAFO_FEED } from "./lib/proven-nav.ts";
import { Journal } from "./lib/tx.ts";

async function main(): Promise<void> {
  const { dollar } = requireDeployment();
  if (!dollar) throw new Error("deployments/testnet.json has no dollar vault");
  say(heading("SAFO's official price, proven from Ethereum"));
  const messenger = await freshActor("messenger");
  say(`  sent by ${messenger.address}, a new account with no rights`);
  const { price, isNew } = await bringPrice(new Journal(), messenger, dollar.contracts.oracle, say);
  say(`\n  price      ${amount(price.answer, 6, SAFO_FEED.decimals)} dollars per share`);
  say(`  written    ${new Date(price.timestamp * 1_000).toISOString()} by Chainlink: https://etherscan.io/address/${SAFO_FEED.address}`);
  say(`  signed by  ${price.signers} of 512 Ethereum validators: https://beaconcha.in/slot/${price.slot}`);
  say(`  checked by ${explorer.contract(dollar.contracts.oracle)}`);
  if (!isNew) say("\n  Nothing to bring: the vault already uses this price.");
}

main().catch((error: unknown) => {
  console.error(`\n✖ ${errorText(error)}`);
  process.exitCode = 1;
});
