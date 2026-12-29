/**
 * What a payment platform does for its clients: it opens accounts that hold
 * no XLM, and pays the network fee of transactions the client signed. The
 * platform wraps such a transaction (a fee-bump) and cannot change it.
 */
import { type Asset, type FeeBumpTransaction, type Keypair, Operation, rpc, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import { NETWORK } from "../config.ts";
import { server } from "./clients.ts";
import { FailedOnChain, type Sent, valueOf } from "./tx.ts";

/** Highest inclusion fee per operation, in stroops: above the minimum in case testnet is busy. */
const FEE = "10000";

export interface SponsoredSent<T> extends Sent<T> {
  /** What the platform paid, in stroops. */
  fee: bigint;
}

/** Creates `accounts` with 0 XLM and a trustline for `asset`, in one transaction. `platform` locks their reserves. */
export async function openAccounts(platform: Keypair, accounts: readonly Keypair[], asset: Asset): Promise<void> {
  const source = await server.getAccount(platform.publicKey());
  const builder = new TransactionBuilder(source, { fee: FEE, networkPassphrase: NETWORK.passphrase });
  for (const account of accounts) {
    const address = account.publicKey();
    builder
      .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: address }))
      .addOperation(Operation.createAccount({ destination: address, startingBalance: "0" }))
      .addOperation(Operation.changeTrust({ source: address, asset }))
      .addOperation(Operation.endSponsoringFutureReserves({ source: address }));
  }
  const tx = builder.setTimeout(60).build();
  tx.sign(platform, ...accounts);
  await submit(tx);
}

/**
 * Sends a contract call signed by the client that built it, with a network
 * fee paid by `platform`. Throws when the simulation is refused, before
 * anything is signed.
 */
export async function sendSponsored<T>(tx: AssembledTransaction<T>, platform: Keypair): Promise<SponsoredSent<T>> {
  const result = valueOf(tx);
  await tx.sign();
  if (!tx.signed) throw new Error("The transaction was not signed.");
  return { result, ...(await submit(sponsored(tx.signed, platform))) };
}

/** `tx`, signed by a client, in a transaction of `platform` that pays its network fee. */
export function sponsored(tx: Transaction, platform: Keypair): FeeBumpTransaction {
  const bump = TransactionBuilder.buildFeeBumpTransaction(platform, FEE, tx, NETWORK.passphrase);
  bump.sign(platform);
  return bump;
}

/** Sends a signed transaction and waits until it lands. */
async function submit(tx: Transaction | FeeBumpTransaction): Promise<{ hash: string; fee: bigint }> {
  const { status, hash } = await server.sendTransaction(tx);
  if (status === "ERROR" || status === "TRY_AGAIN_LATER") throw new Error(`The network did not take the transaction (${status}).`);
  const final = await server.pollTransaction(hash, { attempts: 30 });
  if (final.status === rpc.Api.GetTransactionStatus.FAILED) throw new FailedOnChain();
  if (final.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error(`The transaction did not succeed (${final.status}).`);
  return { hash, fee: final.resultXdr.feeCharged };
}
