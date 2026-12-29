/**
 * Public facts about Spiko's tokenized funds, read from the networks they run
 * on: their contracts on Stellar mainnet and their official NAV feeds.
 *
 * Spillway is not affiliated with Spiko. Everything here is read-only and
 * public; addresses come from Spiko's documentation
 * (https://docs.spiko.io/documentation/tokenization/nav) and repository
 * (https://github.com/spiko-tech/stellar-contracts), then checked on chain.
 */
import { errorText, PATIENCE, withPatience } from "@spillway/contracts/patience";
import { rpc } from "@stellar/stellar-sdk";

/** A public RPC of Stellar mainnet. It keeps the last 7 days of events. */
export const MAINNET_RPC_URL = process.env.STELLAR_MAINNET_RPC_URL ?? "https://mainnet.sorobanrpc.com";

export const mainnet = withPatience(new rpc.Server(MAINNET_RPC_URL, PATIENCE));

/** Explorer links for Stellar mainnet. */
export const mainnetExplorer = {
  tx: (hash: string): string => `https://stellar.expert/explorer/public/tx/${hash}`,
  contract: (id: string): string => `https://stellar.expert/explorer/public/contract/${id}`,
};

/** The contract every Spiko fund on Stellar sends its redemptions to. */
export const SPIKO_REDEMPTION = "CAVZK26ERVGKGXLQGEOKPAQGIZS2YKN4BSXOYDMUY365EV66ZNSFEDBS";

/**
 * The account that receives what is left of each instant withdrawal once it
 * is redeemed. Our reading of the transfers: Spiko does not document it.
 */
export const SPIKO_INSTANT_HUB = "GDIOD5AQAAJOPWFZFPFYLS5YTGSPNF7COOXRWDLCB7MKRWQSI26TWTXZ";

/** eurSAFO, the Spiko Amundi Overnight Swap Fund in euros: the largest fund on Stellar. */
export const EURSAFO = "CBOOCGZSVRSZFRE4U2NWR2B4RXYVJWRCBTGOUD2JPI2TDJPWMTJX7FZP";
/** SAFO, the same fund's dollar share class, on Stellar mainnet. */
export const SAFO = "CDGSC6BA4TCAOVSFQCUEHDMOIIHYYVNYBT6YEARS4MX3ITAHUINVGQHX";

/** eurSAFO's yearly yield, from its NAV on Spiko's feed: 1.007297 on 2026-07-01, 1.020167 on 2026-12-21. */
export const EURSAFO_YIELD = 0.028;

/** SAFO's, from its NAV on Chainlink's feed: 1.023415 on 2026-10-07, 1.033611 on 2026-12-29. */
export const SAFO_YIELD = 0.0438;

/** What Spiko pays a client's bank account at once and free of charge, in euros a day (https://docs.spiko.io/documentation/account_management/deposits_withdrawals). */
export const SPIKO_INSTANT_LIMIT = 500_000;

/** An official NAV feed on another chain, read with `eth_call` (Chainlink's `AggregatorV3Interface`). */
export interface NavSource {
  /** Who publishes it and where. */
  name: string;
  /** Public RPC endpoints, tried in order. */
  rpcUrls: readonly string[];
  address: string;
}

/** The two official eurSAFO NAV feeds: Spiko's own, and Chainlink's. */
export const EURSAFO_NAV: Record<"spiko" | "chainlink", NavSource> = {
  spiko: {
    name: "Spiko feed on Arbitrum One",
    rpcUrls: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    address: "0x385d443ffa5b6fb462b988d023a5dc3b37ef1644",
  },
  chainlink: {
    name: "Chainlink feed on Ethereum",
    rpcUrls: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"],
    address: "0x799fdc55150583b5Baa0b47065E1C901862c95d5",
  },
};

/** SAFO's official NAV in dollars, the one `proven-nav` proves. */
export const SAFO_NAV: NavSource = {
  name: "Chainlink feed on Ethereum",
  rpcUrls: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com"],
  address: "0xC1E5FA6d48ba11cA163b03f2aBf843471eB7B2fB",
};

/** A NAV as its source published it. */
export interface PublishedNav {
  /** The price, with `decimals` decimals. */
  price: bigint;
  decimals: number;
  /** When the source published it, in Unix seconds. */
  updatedAt: number;
}

/** `decimals()` and `latestRoundData()`. */
const DECIMALS_CALL = "0x313ce567";
const LATEST_ROUND_CALL = "0xfeaf968c";

/** Splits an ABI-encoded answer into its 32-byte words. */
export function abiWords(data: string): bigint[] {
  if (!/^0x([0-9a-fA-F]{64})+$/.test(data)) throw new Error(`unexpected answer ${data.slice(0, 80)}`);
  return (data.slice(2).match(/.{64}/g) ?? []).map((word) => BigInt(`0x${word}`));
}

/** Reads `(roundId, answer, startedAt, updatedAt, answeredInRound)` and refuses an empty or negative price. */
export function parseLatestRound(data: string, decimals: number): PublishedNav {
  const [, price, , updatedAt] = abiWords(data);
  if (price === undefined || updatedAt === undefined) throw new Error("latestRoundData: missing words");
  if (price <= 0n || price >= 1n << 255n) throw new Error("latestRoundData: no valid price");
  return { price, decimals, updatedAt: Number(updatedAt) };
}

async function ethCall(rpcUrl: string, to: string, data: string): Promise<string> {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
    signal: AbortSignal.timeout(8_000),
  });
  const body = (await response.json()) as { result?: string; error?: { message: string } };
  if (!body.result) throw new Error(body.error?.message ?? `HTTP ${response.status}`);
  return body.result;
}

/** The latest NAV of `source`, from the first of its endpoints that answers. */
export async function readPublishedNav(source: NavSource): Promise<PublishedNav> {
  const failures: string[] = [];
  for (const rpcUrl of source.rpcUrls) {
    try {
      const [decimals] = abiWords(await ethCall(rpcUrl, source.address, DECIMALS_CALL));
      return parseLatestRound(await ethCall(rpcUrl, source.address, LATEST_ROUND_CALL), Number(decimals));
    } catch (error) {
      failures.push(`${rpcUrl}: ${errorText(error)}`);
    }
  }
  throw new Error(`${source.name} did not answer (${failures.join("; ")})`);
}

/** `nav` with `decimals` decimals, rounded down when it has more. */
export function scaleNav(nav: PublishedNav, decimals: number): bigint {
  return decimals >= nav.decimals
    ? nav.price * 10n ** BigInt(decimals - nav.decimals)
    : nav.price / 10n ** BigInt(nav.decimals - decimals);
}
