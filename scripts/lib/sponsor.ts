/**
 * Accounts that hold no XLM at all, and transactions whose network fee
 * another account pays: what a payment platform does for its clients.
 *
 * The client signs what it does; the platform only wraps it (a fee-bump
 * transaction) and cannot change it.
 */
import { errorText } from "@spillway/contracts/patience";
import { type Asset, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import type { Actor } from "./accounts.ts";
import { NETWORK, server } from "./network.ts";
import { CLASSIC_FEE, describeContractError, type Journal, type Sent, submit, type TxRecord } from "./tx.ts";

/**
 * Creates each of `accounts` with 0 XLM and a trustline for `asset`, in one
 * transaction. `sponsor` pays the fee and locks the XLM reserve of every
 * entry; it gets the reserve back when the entry is removed.
 */
export async function openSponsoredAccounts(
  journal: Journal,
  label: string,
  sponsor: Actor,
  accounts: readonly Actor[],
  asset: Asset,
): Promise<TxRecord> {
  const source = await server.getAccount(sponsor.address);
  const builder = new TransactionBuilder(source, { fee: CLASSIC_FEE, networkPassphrase: NETWORK.passphrase });
  for (const { address } of accounts) {
    builder
      .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: address }))
      .addOperation(Operation.createAccount({ destination: address, startingBalance: "0" }))
      .addOperation(Operation.changeTrust({ source: address, asset }))
      .addOperation(Operation.endSponsoringFutureReserves({ source: address }));
  }
  const tx = builder.setTimeout(60).build();
  for (const { keypair } of [sponsor, ...accounts]) tx.sign(keypair);
  return submit(journal, label, tx);
}

/**
 * Sends a contract call signed by the account that built it, inside a
 * fee-bump transaction signed by `sponsor`, who pays the whole fee.
 */
export async function sendSponsored<T>(
  journal: Journal,
  label: string,
  tx: AssembledTransaction<T>,
  sponsor: Actor,
): Promise<Sent<T>> {
  try {
    const result = tx.result;
    await tx.sign();
    if (!tx.signed) throw new Error("the transaction was not signed");
    const bump = TransactionBuilder.buildFeeBumpTransaction(sponsor.keypair, CLASSIC_FEE, tx.signed, NETWORK.passphrase);
    bump.sign(sponsor.keypair);
    return { result, record: await submit(journal, label, bump) };
  } catch (error) {
    const message = errorText(error);
    throw new Error(`${label}: ${describeContractError(message, tx) ?? message.split("\n")[0] ?? message}`, { cause: error });
  }
}

/** The XLM balance of `address`, in stroops. */
export async function xlmBalance(address: string): Promise<bigint> {
  return (await server.getAccountEntry(address)).balance;
}
