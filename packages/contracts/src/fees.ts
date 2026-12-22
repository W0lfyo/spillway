/**
 * Transactions that cost more than a transaction can pay.
 *
 * A transaction's fee is a 32-bit number of stroops: 429 XLM at most, and the
 * SDK refuses to build one above it. Testnet can ask for more. Since
 * 2026-12-22 it stores more contract data than its target size, and rent is
 * then hundreds of times the usual price, rising with every byte.
 *
 * Neither the resource fee inside a transaction nor the fee of a fee-bump
 * transaction has that limit. So the account that acts still signs its own
 * transaction, at the real price, and a throwaway account funded by Friendbot
 * wraps it in a fee-bump and pays. The wrapper cannot change what was signed.
 * Written by hand, unlike the clients next to it. Testnet only: nobody pays
 * for others on mainnet, where the network is far below its target.
 */
import { BASE_FEE, FeeBumpTransaction, Keypair, rpc, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk";

const STROOPS_PER_XLM = 10_000_000n;
/**
 * Above this many stroops (100 XLM) the throwaway account pays. Friendbot
 * gives an account 10,000 XLM: at up to 100 XLM each, the ones that act can
 * pay for every transaction of a run themselves.
 */
export const OWN_FEE_LIMIT = 100n * STROOPS_PER_XLM;
/** What a transaction above the limit carries until it is signed, because its real price may not fit. */
const STAND_IN = 400n * STROOPS_PER_XLM;
/** Inclusion fee per operation of the fee-bump, in stroops: above the minimum in case testnet is busy. */
const BUMP_FEE = "10000";
/** What the throwaway account keeps, for its minimum balance. */
const RESERVE = 2n * STROOPS_PER_XLM;

export interface PricedServerOptions extends rpc.Server.Options {
  networkPassphrase: string;
  /** Has Friendbot fund an account, or refill one that already exists. */
  fund: (address: string) => Promise<void>;
  /** Told when the throwaway account pays, and how much at most, in XLM. */
  onPaid?: (xlm: bigint) => void;
}

/**
 * An RPC client for transactions at any price. Give it to a contract client
 * as `server`, and sign what `atRealPrice` returns.
 */
export class PricedServer extends rpc.Server {
  /** Real resource fees above the limit, by the resources they pay for. */
  private readonly prices = new Map<string, bigint>();
  private readonly payer = Keypair.random();
  private readonly settings: PricedServerOptions;

  constructor(url: string, settings: PricedServerOptions) {
    super(url, settings);
    this.settings = settings;
  }

  /** Simulates `tx`. A price above the limit is kept aside, and one that fits stands in for it. */
  override async simulateTransaction(
    ...args: Parameters<rpc.Server["simulateTransaction"]>
  ): Promise<rpc.Api.SimulateTransactionResponse> {
    const simulation = await super.simulateTransaction(...args);
    if (!rpc.Api.isSimulationSuccess(simulation)) return simulation;
    const price = BigInt(simulation.minResourceFee);
    if (price > OWN_FEE_LIMIT) {
      this.prices.set(resourcesKey(simulation.transactionData.build()), price);
      simulation.transactionData.setResourceFee(STAND_IN);
      simulation.minResourceFee = STAND_IN.toString();
    }
    return simulation;
  }

  /** The resource fee of a simulation made by this server, in stroops. */
  priceOf({ minResourceFee, transactionData }: rpc.Api.SimulateTransactionSuccessResponse): bigint {
    return this.prices.get(resourcesKey(transactionData.build())) ?? BigInt(minResourceFee);
  }

  /** The unsigned transaction `tx` (XDR) with its real price: what its source must sign. */
  atRealPrice(tx: string): string {
    const envelope = xdr.TransactionEnvelope.fromXdr(tx, "base64");
    if (envelope.type !== "envelopeTypeTx") return tx;
    const { ext, sourceAccount, seqNum, cond, memo, operations } = envelope.value.tx;
    if (ext.type !== "sorobanData" || ext.value.resourceFee !== STAND_IN) return tx;
    const resourceFee = this.prices.get(resourcesKey(ext.value));
    if (resourceFee === undefined) return tx;
    const { ext: footprint, resources } = ext.value;
    const priced = new xdr.Transaction({
      sourceAccount,
      // The fee-bump pays: this field only has to be a fee the network takes.
      fee: Number(BASE_FEE),
      seqNum,
      cond,
      memo,
      operations,
      ext: xdr.TransactionExt.sorobanData(new xdr.SorobanTransactionData({ ext: footprint, resources, resourceFee })),
    });
    return xdr.TransactionEnvelope.envelopeTypeTx(new xdr.TransactionV1Envelope({ tx: priced, signatures: [] })).toXdr("base64");
  }

  /** Sends a signed transaction. Above the limit, the throwaway account wraps it and pays. */
  override async sendTransaction(tx: Transaction | FeeBumpTransaction): Promise<rpc.Api.SendTransactionResponse> {
    return super.sendTransaction(tx instanceof FeeBumpTransaction || resourceFeeOf(tx) <= OWN_FEE_LIMIT ? tx : await this.paidByOther(tx));
  }

  private async paidByOther(tx: Transaction): Promise<FeeBumpTransaction> {
    const { networkPassphrase, fund, onPaid } = this.settings;
    const bump = TransactionBuilder.buildFeeBumpTransaction(this.payer, BUMP_FEE, tx, networkPassphrase);
    const fee = BigInt(bump.fee);
    if ((await this.payerBalance()) < fee + RESERVE) await fund(this.payer.publicKey());
    if ((await this.payerBalance()) < fee + RESERVE) {
      throw new Error(
        `testnet asks ${fee / STROOPS_PER_XLM} XLM for this transaction, more than a test account can hold: it stores too much data now`,
      );
    }
    onPaid?.(fee / STROOPS_PER_XLM);
    bump.sign(this.payer);
    return bump;
  }

  /** What the throwaway account holds, in stroops: 0 until it exists. */
  private async payerBalance(): Promise<bigint> {
    const accountId = this.payer.xdrAccountId();
    const { entries } = await this.getLedgerEntries(xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })));
    const value = entries[0]?.val;
    return value?.type === "account" ? value.value.balance : 0n;
  }
}

const resourcesKey = ({ resources }: xdr.SorobanTransactionData): string => resources.toXdr("base64");

/** The resource fee a transaction carries: 0 for one made of classic operations. */
function resourceFeeOf(tx: Transaction): bigint {
  const envelope = tx.toEnvelope();
  if (envelope.type !== "envelopeTypeTx") return 0n;
  const { ext } = envelope.value.tx;
  return ext.type === "sorobanData" ? ext.value.resourceFee : 0n;
}
