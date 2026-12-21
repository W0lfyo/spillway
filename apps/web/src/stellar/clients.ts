/** Typed clients for the deployed contracts, from `@spillway/contracts`. */
import { mockFund, mockKyc, navOracle, redemptionDesk, spillwayVault, testUsd } from "@spillway/contracts";
import { rpc } from "@stellar/stellar-sdk";
import { CONTRACTS, NETWORK } from "../config.ts";
import type { Signer } from "./signer.ts";

export const server = new rpc.Server(NETWORK.rpcUrl);

/**
 * Clients acting as `signer`, or read-only clients (simulation only, no
 * source account needed) when `signer` is undefined.
 */
export function contracts(signer?: Signer) {
  const base = {
    rpcUrl: NETWORK.rpcUrl,
    networkPassphrase: NETWORK.passphrase,
    publicKey: signer?.address,
    signTransaction: signer?.signTransaction,
  };
  return {
    kyc: new mockKyc.Client({ ...base, contractId: CONTRACTS.kyc }),
    fund: new mockFund.Client({ ...base, contractId: CONTRACTS.fund }),
    oracle: new navOracle.Client({ ...base, contractId: CONTRACTS.oracle }),
    reference: new navOracle.Client({ ...base, contractId: CONTRACTS.reference }),
    usd: new testUsd.Client({ ...base, contractId: CONTRACTS.usd }),
    desk: new redemptionDesk.Client({ ...base, contractId: CONTRACTS.desk }),
    vault: new spillwayVault.Client({ ...base, contractId: CONTRACTS.vault }),
  };
}

export type Contracts = ReturnType<typeof contracts>;

/** Read-only clients, shared by every read. */
export const reader = contracts();

/** The fund share as a SEP-40 asset: the key of its NAV in both NAV feeds. */
export const FUND_ASSET: navOracle.Asset = { tag: "Stellar", values: [CONTRACTS.fund] };
