/** Typed clients for a fund's contracts, from `@spillway/contracts`, with one shape for every fund. */
import {
  mockFund,
  mockKyc,
  mockOperator,
  navOracle,
  provenNav,
  redemptionDesk,
  sacFaucet,
  spikoAdapter,
  spillwayVault,
  testUsd,
} from "@spillway/contracts";
import { PricedServer } from "@spillway/contracts/fees";
import { withPatience } from "@spillway/contracts/patience";
import { Keypair, xdr } from "@stellar/stellar-sdk";
import type { AssembledTransaction, ClientOptions } from "@stellar/stellar-sdk/contract";
import { NETWORK } from "../config.ts";
import type { Fund } from "../funds.ts";
import { friendbot, type Signer } from "./signer.ts";

/** Sends transactions whatever testnet asks for them (`@spillway/contracts/fees`), and asks a busy server again for about 4 seconds. */
export const server = withPatience(new PricedServer(NETWORK.rpcUrl, { networkPassphrase: NETWORK.passphrase, fund: friendbot }), {
  attempts: 4,
  waitMs: 600,
});

/**
 * The XLM of an account, in stroops, or undefined when testnet does not know it.
 * A request that fails is an error here: the SDK's own `getAccount` and
 * `getAccountEntry` say "Account not found" for that too.
 */
export async function xlmOf(address: string): Promise<bigint | undefined> {
  const accountId = Keypair.fromPublicKey(address).xdrAccountId();
  const { entries } = await server.getLedgerEntries(xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })));
  const entry = entries[0]?.val;
  return entry?.type === "account" ? entry.value.balance : undefined;
}

/** The options of a contract client acting as `signer`, or read-only without one. */
export const clientOptions = (contractId: string, signer?: Signer): ClientOptions => ({
  contractId,
  rpcUrl: NETWORK.rpcUrl,
  server,
  networkPassphrase: NETWORK.passphrase,
  publicKey: signer?.address,
  signTransaction: signer && ((tx, options) => signer.signTransaction(server.atRealPrice(tx), options)),
});

type Call<T> = Promise<AssembledTransaction<T>>;

/** What the app needs from the contract the vault redeems through: a desk, or an adapter. */
type Desk = Pick<redemptionDesk.Client | spikoAdapter.Client, "request" | "gate_remaining">;

/** What the app needs from a fund share or a stablecoin. */
type Token = Pick<mockFund.Client, "balance" | "name">;

export interface Contracts {
  vault: spillwayVault.Client;
  share: Token;
  cash: Token;
  /** The fund's own NAV feed. */
  oracle: navOracle.Client;
  /** The feed the vault checks it against, if any. */
  reference?: navOracle.Client;
  /** The same contract as `oracle`, when it takes proofs instead of a publisher. */
  proven?: provenNav.Client;
  desk: Desk;
  /** Whether the issuer approved `account` as a holder, as the vault checks it. */
  isApproved: (account: string) => Call<boolean>;
  /** Test stablecoin for `to`. */
  faucet: (to: string, amount: bigint) => Call<void>;
  /** The simulated issuer's side, which any visitor may call. */
  issuer: SpikoIssuer | Sep57Issuer;
}

/** The contract that plays the issuer's operator of the fund on Spiko's bytecode. */
export interface SpikoIssuer {
  kind: "spiko";
  /** Approves `account` as a holder and issues 10,000 test shares to it. */
  join: (account: string) => Call<bigint>;
  /** Burns the shares of a redemption that is due and pays the adapter. */
  pay: (id: bigint) => Call<bigint>;
  isPaid: (id: bigint) => Call<boolean>;
}

/** The KYC registry and the desk of the SEP-57 fund. */
export interface Sep57Issuer {
  kind: "sep57";
  selfVerify: (account: string) => Call<void>;
  subscribe: (investor: string, amount: bigint) => Call<bigint>;
}

/**
 * Clients for `fund` acting as `signer`, or read-only clients (simulation
 * only, no source account needed) when `signer` is undefined.
 */
export function contracts(fund: Fund, signer?: Signer): Contracts {
  const at = (contractId: string) => clientOptions(contractId, signer);
  const common = {
    vault: new spillwayVault.Client(at(fund.ids.vault)),
    // `balance(account)` and `name()` are the same calls on every token.
    share: new mockFund.Client(at(fund.ids.fund)),
    cash: new mockFund.Client(at(fund.ids.cash)),
    oracle: new navOracle.Client(at(fund.ids.oracle)),
    reference: fund.ids.reference === undefined ? undefined : new navOracle.Client(at(fund.ids.reference)),
  };
  if (fund.kind === "spiko") {
    const adapter = new spikoAdapter.Client(at(fund.ids.desk));
    const operator = new mockOperator.Client(at(fund.ids.operator));
    const faucet = new sacFaucet.Client(at(fund.ids.faucet));
    return {
      ...common,
      proven: fund.nav === "proven" ? new provenNav.Client(at(fund.ids.oracle)) : undefined,
      desk: adapter,
      isApproved: (account) => adapter.is_holder_approved({ account }),
      faucet: (to, amount) => faucet.faucet({ to, amount }),
      issuer: {
        kind: "spiko",
        join: (account) => operator.join({ account }),
        pay: (id) => operator.pay({ id }),
        isPaid: (id) => operator.is_paid({ id }),
      },
    };
  }
  const desk = new redemptionDesk.Client(at(fund.ids.desk));
  const kyc = new mockKyc.Client(at(fund.ids.kyc));
  const usd = new testUsd.Client(at(fund.ids.cash));
  return {
    ...common,
    desk,
    isApproved: (account) => kyc.is_verified({ account }),
    faucet: (to, amount) => usd.faucet({ to, amount }),
    issuer: {
      kind: "sep57",
      selfVerify: (account) => kyc.self_verify({ account }),
      subscribe: (investor, amount) => desk.subscribe({ investor, amount }),
    },
  };
}

/** The simulated issuer of `c`'s fund, for calls that only one kind of issuer has. */
export function issuerOf<K extends Contracts["issuer"]["kind"]>({ issuer }: Contracts, kind: K): Extract<Contracts["issuer"], { kind: K }> {
  if (issuer.kind !== kind) throw new Error(`This fund's issuer is not of the kind ${kind}.`);
  return issuer as Extract<Contracts["issuer"], { kind: K }>;
}

const readers = new Map<Fund, Contracts>();

/** Read-only clients of `fund`, shared by every read. */
export function reader(fund: Fund): Contracts {
  let clients = readers.get(fund);
  if (!clients) readers.set(fund, (clients = contracts(fund)));
  return clients;
}

/** The fund share as a SEP-40 asset: the key of its NAV in both NAV feeds. */
export const navAsset = (fund: Fund): navOracle.Asset => ({ tag: "Stellar", values: [fund.ids.fund] });
