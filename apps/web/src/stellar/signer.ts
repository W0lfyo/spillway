/**
 * Who signs transactions: a demo account (a throwaway testnet key kept in
 * this browser, funded by Friendbot) or the visitor's own wallet through
 * Stellar Wallets Kit (Freighter, xBull, Lobstr, Albedo, …).
 */
import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/contract";
import { NETWORK } from "../config.ts";

export type SignTransaction = ReturnType<typeof basicNodeSigner>["signTransaction"];

export interface Signer {
  kind: "demo" | "wallet";
  address: string;
  signTransaction: SignTransaction;
}

const DEMO_KEY = "spillway:testnet:demo-secret";

/**
 * The demo account kept in this browser, if any. Its secret is a testnet
 * key with no value, stored in localStorage so a reload keeps the account.
 */
export function loadDemoSigner(): Signer | undefined {
  const secret = localStorage.getItem(DEMO_KEY);
  if (!secret) return undefined;
  try {
    return signerOf(Keypair.fromSecret(secret));
  } catch {
    localStorage.removeItem(DEMO_KEY);
    return undefined;
  }
}

/** Creates a new demo account and funds it with testnet XLM from Friendbot. */
export async function createDemoSigner(): Promise<Signer> {
  const keypair = Keypair.random();
  await friendbot(keypair.publicKey());
  localStorage.setItem(DEMO_KEY, keypair.secret());
  return signerOf(keypair);
}

/** Forgets the demo account kept in this browser. */
export function forgetDemoSigner(): void {
  localStorage.removeItem(DEMO_KEY);
}

/** A signer for a throwaway key kept in this browser. */
export function signerOf(keypair: Keypair): Signer {
  const { signTransaction } = basicNodeSigner(keypair, NETWORK.passphrase);
  return { kind: "demo", address: keypair.publicKey(), signTransaction };
}

/** Funds `address` with testnet XLM. An account that exists gets more when it holds less than 10,000. */
export async function friendbot(address: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${NETWORK.friendbotUrl}?addr=${encodeURIComponent(address)}`);
      if (response.ok) return;
      const body = await response.text();
      if (body.includes("createAccountAlreadyExist") || body.includes("already funded")) return;
      throw new Error(`Friendbot answered ${response.status}`);
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

type Kit = typeof import("@creit.tech/stellar-wallets-kit").StellarWalletsKit;
let kitPromise: Promise<Kit> | undefined;

/** Loads and initialises Stellar Wallets Kit once, on first use. */
function walletsKit(): Promise<Kit> {
  kitPromise ??= (async () => {
    const [{ StellarWalletsKit, Networks }, { defaultModules }] = await Promise.all([
      import("@creit.tech/stellar-wallets-kit"),
      import("@creit.tech/stellar-wallets-kit/modules/utils"),
    ]);
    StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
    return StellarWalletsKit;
  })();
  return kitPromise;
}

/**
 * Opens the wallet picker and returns a signer for the chosen account.
 * Throws when the wallet is not on testnet.
 */
export async function connectWallet(): Promise<Signer> {
  const kit = await walletsKit();
  const { address } = await kit.authModal();
  const network = await kit.getNetwork().catch(() => undefined);
  if (network && network.networkPassphrase && network.networkPassphrase !== NETWORK.passphrase) {
    throw new Error(`Your wallet is on ${network.network || "another network"}. Switch it to Testnet and connect again.`);
  }
  const signTransaction: SignTransaction = async (xdr, opts) => {
    const signed = await kit.signTransaction(xdr, {
      networkPassphrase: opts?.networkPassphrase ?? NETWORK.passphrase,
      address,
    });
    return { signedTxXdr: signed.signedTxXdr, signerAddress: signed.signerAddress ?? address };
  };
  return { kind: "wallet", address, signTransaction };
}

/** Disconnects the wallet kept by Stellar Wallets Kit, if one was loaded. */
export async function disconnectWallet(): Promise<void> {
  if (!kitPromise) return;
  const kit = await kitPromise;
  await kit.disconnect().catch(() => undefined);
}
