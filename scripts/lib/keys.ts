/**
 * Reads the keys of the long-lived deployment's operators. A key comes from
 * an environment variable (for CI) or from a Stellar CLI identity (on a
 * developer machine). Secrets are never printed.
 */
import { execFileSync } from "node:child_process";
import { Keypair } from "@stellar/stellar-sdk";
import "./env.ts";

export interface KeySource {
  /** What the key is for, in error messages. */
  role: string;
  /** Environment variable that may hold the secret key. */
  secretVar: string;
  /** Environment variable that may name the Stellar CLI identity. */
  identityVar: string;
  /** Stellar CLI identity used when neither variable is set. */
  defaultIdentity: string;
}

/** The admin of every contract and simulated issuer (`npm run deploy`). */
export const DEPLOYER_KEY: KeySource = {
  role: "deployer",
  secretVar: "SPILLWAY_DEPLOYER_SECRET",
  identityVar: "SPILLWAY_DEPLOYER",
  defaultIdentity: "spillway-deployer",
};

/** The keeper: NAV publisher and caller of the vault's keeper functions (`npm run keeper`). */
export const KEEPER_KEY: KeySource = {
  role: "keeper",
  secretVar: "SPILLWAY_KEEPER_SECRET",
  identityVar: "SPILLWAY_KEEPER",
  defaultIdentity: "spillway-keeper",
};

function identityName(source: KeySource): string {
  return process.env[source.identityVar] ?? source.defaultIdentity;
}

function missingKey(source: KeySource): Error {
  const identity = identityName(source);
  return new Error(
    `No ${source.role} key. Set ${source.secretVar}, or create the Stellar CLI identity ` +
      `"${identity}" (stellar keys generate ${identity} --network testnet --fund).`,
  );
}

/** The key pair of `source`. Throws when no key is available. */
export function loadKeypair(source: KeySource): Keypair {
  const fromEnv = process.env[source.secretVar];
  if (fromEnv) return Keypair.fromSecret(fromEnv.trim());
  try {
    const secret = execFileSync("stellar", ["keys", "secret", identityName(source)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return Keypair.fromSecret(secret.trim());
  } catch {
    throw missingKey(source);
  }
}

/**
 * The public address of `source`, without reading its secret when a CLI
 * identity holds it. Returns undefined when no key is available.
 */
export function loadAddress(source: KeySource): string | undefined {
  const fromEnv = process.env[source.secretVar];
  if (fromEnv) return Keypair.fromSecret(fromEnv.trim()).publicKey();
  try {
    return execFileSync("stellar", ["keys", "address", identityName(source)], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
}
