/**
 * What `npm run demo` runs on: a new copy of SAFO, Spiko's dollar fund, at its
 * official price proven from Ethereum. When Ethereum's public servers do not
 * answer, or with `--euro`, a new copy of eurSAFO instead, at its official
 * price copied by the demo's own account. Both funds are SIMULATED.
 */
import type { spillwayVault } from "@spillway/contracts";
import { provenNav } from "@spillway/contracts";
import { provePrice, type ProvenPrice } from "@spillway/contracts/ethereum";
import { errorText } from "@spillway/contracts/patience";
import { withPrice } from "@spillway/contracts/tampering";
import { type Actor, freshActor } from "./accounts.ts";
import { type ContractArtifact, DOLLAR_CONTRACTS, type DollarWasmKey, PAY_CONTRACT, SPIKO_CONTRACTS } from "./artifacts.ts";
import { DOLLAR_FUND, DOLLAR_VAULT_PARAMS, renounceAdmin } from "./dollar-stack.ts";
import { amount } from "./format.ts";
import { withTimeout } from "./network.ts";
import { deployPay } from "./pay.ts";
import { bringPrice, checkpoint, deployProvenNav, SAFO_FEED } from "./proven-nav.ts";
import { EURSAFO, SAFO } from "./spiko.ts";
import {
  DEFAULT_SHORTFALL_BPS,
  type DemoFund,
  deployFund,
  deploySpikoStack,
  EURO_FUND,
  type FundIds,
  readOfficialNavs,
} from "./spiko-stack.ts";
import { DEFAULT_VAULT_PARAMS, ensureWasm } from "./stack.ts";
import { expectRefusal, type Journal } from "./tx.ts";

/** Usual payment delay the adapter reports: T+1 compressed to one minute. */
export const SETTLEMENT_DELAY = 60n;
/** Longest wait for Ethereum's public servers. */
const ETHEREUM_PATIENCE_MS = 45_000;

type Log = (line: string) => void;

export interface DemoStack {
  fund: DemoFund;
  /** The real fund whose bytecode and price the demo's fund has. */
  model: { name: "SAFO" | "eurSAFO"; address: string };
  vaultParams: spillwayVault.VaultParams;
  /** Where the price comes from. */
  priceLines: readonly string[];
  /** Deploys and sets up the fund, the adapter, the vault and `fund-pay`. */
  deploy: (journal: Journal, issuer: Actor, log: Log) => Promise<Deployed>;
}

interface Deployed {
  ids: FundIds;
  payId: string;
  /** Our contracts of this run, for its summary. */
  contracts: { label: string; id: string; simulated: boolean }[];
}

const listed = ({ label, simulated }: ContractArtifact, id: string) => ({ label, id, simulated });

const FUND_CONFIG = { settlementDelay: SETTLEMENT_DELAY, maxShortfallBps: DEFAULT_SHORTFALL_BPS };

const when = (seconds: number): string => new Date(seconds * 1_000).toISOString().slice(0, 16).replace("T", " ");

/** Chooses the dollar fund when its price can be proven now, the euro one otherwise. */
export async function chooseStack(euro: boolean, log: Log): Promise<DemoStack> {
  if (euro) return euroStack();
  try {
    // The validators in office are asked again when the feed is created: this says whether they can be.
    const [price] = await withTimeout(Promise.all([provePrice(SAFO_FEED.address), checkpoint(1)]), ETHEREUM_PATIENCE_MS);
    return dollarStack(price);
  } catch (error) {
    log(`  ! Ethereum's public servers do not give a proof now (${errorText(error)}).`);
    log("    This run uses the euro fund instead, whose price our own account copies.");
    return euroStack();
  }
}

/** Our contracts next to the dollar fund. The demo's own account plays the issuer, so it needs no `mock-operator`. */
const OURS = DOLLAR_CONTRACTS.filter((artifact): artifact is ContractArtifact<Exclude<DollarWasmKey, "operator">> => artifact.key !== "operator");

function dollarStack(price: ProvenPrice): DemoStack {
  return {
    fund: DOLLAR_FUND,
    model: { name: "SAFO", address: SAFO },
    vaultParams: DOLLAR_VAULT_PARAMS,
    priceLines: [
      `  official price      ${amount(price.answer, 6, SAFO_FEED.decimals)}  written on Ethereum by Chainlink, ${when(price.timestamp)} UTC`,
      `  its proof           ${price.signers} of 512 validators signed https://beaconcha.in/slot/${price.slot}`,
    ],
    deploy: async (journal, issuer, log) => {
      const { oracle, pay: payWasm, ...wasm } = await ensureWasm(journal, issuer, OURS);
      const feed = (fund: string) => deployProvenNav(journal, issuer, oracle, fund, 1, log);
      const ids = await deployFund(journal, issuer, DOLLAR_FUND, wasm, { ...FUND_CONFIG, vaultParams: DOLLAR_VAULT_PARAMS }, feed, log);
      const payId = await deployPay(journal, issuer, ids.vault, payWasm, log);
      const { price: brought } = await bringPrice(journal, issuer, ids.oracle, log, price);
      const nav = new provenNav.Client(issuer.clientOptions(ids.oracle));
      const lie = (brought.answer * 11n) / 10n;
      const refusal = await expectRefusal(() => nav.check(withPrice(brought, lie)));
      log(`  The same proof with ${amount(lie, 6, SAFO_FEED.decimals)} written in it is refused (simulated only):`);
      log(`    ✖ ${refusal}`);
      await renounceAdmin(journal, issuer, ids, log);
      log("  From here nobody can pause the vault, or change its fee, its limits or its price feed.");
      return { ids, payId, contracts: OURS.map((artifact) => listed(artifact, artifact.key === "pay" ? payId : ids[artifact.key])) };
    },
  };
}

async function euroStack(): Promise<DemoStack> {
  const navs = await readOfficialNavs();
  const line = (feed: string, nav: typeof navs.fund) =>
    `  ${feed.padEnd(19)} ${amount(nav.price, 6, nav.decimals)}  from ${nav.from}, published ${when(nav.updatedAt)} UTC`;
  return {
    fund: EURO_FUND,
    model: { name: "eurSAFO", address: EURSAFO },
    vaultParams: DEFAULT_VAULT_PARAMS,
    priceLines: [line("fund's NAV feed", navs.fund), line("reference NAV feed", navs.reference), ...(navs.caveat ? [`  ! ${navs.caveat}`] : [])],
    deploy: async (journal, issuer, log) => {
      const { pay: payWasm, ...wasm } = await ensureWasm(journal, issuer, [...SPIKO_CONTRACTS, PAY_CONTRACT]);
      const administrator = await freshActor("administrator");
      log(`  administrator ${administrator.address}  (runs the second NAV feed)`);
      const config = { ...FUND_CONFIG, vaultParams: DEFAULT_VAULT_PARAMS, administrator, navs };
      const ids = await deploySpikoStack(journal, issuer, wasm, config, log);
      const payId = await deployPay(journal, issuer, ids.vault, payWasm, log);
      const contracts = SPIKO_CONTRACTS.map((artifact) => listed(artifact, ids[artifact.key]));
      return { ids, payId, contracts: [...contracts, listed(PAY_CONTRACT, payId)] };
    },
  };
}
