/**
 * Accounts that sign transactions in the scripts: throwaway testnet
 * accounts funded by Friendbot, or a deployer read from a secret key.
 */
import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner, type ClientOptions } from "@stellar/stellar-sdk/contract";
import { NETWORK, server, sleep } from "./network.ts";

/** A named account that can sign transactions and auth entries. */
export interface Actor {
  name: string;
  address: string;
  keypair: Keypair;
  /** Client options for this account, without a contract (for deploys). */
  options: Omit<ClientOptions, "contractId">;
  /** Options for a generated contract client acting as this account. */
  clientOptions: (contractId: string) => ClientOptions;
}

export function actorFromKeypair(name: string, keypair: Keypair): Actor {
  const address = keypair.publicKey();
  const options = {
    rpcUrl: NETWORK.rpcUrl,
    server,
    networkPassphrase: NETWORK.passphrase,
    publicKey: address,
    ...basicNodeSigner(keypair, NETWORK.passphrase),
  };
  return {
    name,
    address,
    keypair,
    options,
    clientOptions: (contractId) => ({ ...options, contractId }),
  };
}

/** Funds `address` with testnet XLM from Friendbot, retrying on errors. */
export async function friendbot(address: string, attempts = 4): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${NETWORK.friendbotUrl}?addr=${encodeURIComponent(address)}`);
      if (response.ok) return;
      const body = await response.text();
      // An account that already exists cannot be funded again: that is fine.
      if (body.includes("createAccountAlreadyExist")) return;
      throw new Error(`Friendbot answered ${response.status}: ${body.slice(0, 200)}`);
    } catch (error) {
      if (attempt >= attempts) throw error;
      await sleep(1_500 * attempt);
    }
  }
}

/** A fresh random testnet account, funded by Friendbot. */
export async function freshActor(name: string): Promise<Actor> {
  const actor = actorFromKeypair(name, Keypair.random());
  await friendbot(actor.address);
  return actor;
}
