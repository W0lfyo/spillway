/**
 * Accounts that sign transactions in the scripts: throwaway testnet
 * accounts funded by Friendbot, or a deployer read from a secret key.
 */
import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner, type ClientOptions } from "@stellar/stellar-sdk/contract";
import { friendbot, NETWORK, server } from "./network.ts";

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
  const { signTransaction, signAuthEntry } = basicNodeSigner(keypair, NETWORK.passphrase);
  const options: Actor["options"] = {
    rpcUrl: NETWORK.rpcUrl,
    server,
    networkPassphrase: NETWORK.passphrase,
    publicKey: address,
    signTransaction: (tx, opts) => signTransaction(server.atRealPrice(tx), opts),
    signAuthEntry,
  };
  return {
    name,
    address,
    keypair,
    options,
    clientOptions: (contractId) => ({ ...options, contractId }),
  };
}

/** A fresh random testnet account, funded by Friendbot. */
export async function freshActor(name: string): Promise<Actor> {
  const actor = actorFromKeypair(name, Keypair.random());
  await friendbot(actor.address);
  return actor;
}
