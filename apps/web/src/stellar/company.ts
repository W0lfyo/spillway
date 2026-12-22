/**
 * The demo company of the "Pay from the fund" screen: three throwaway testnet
 * accounts kept in this browser. The company holds fund shares and no XLM,
 * its payment platform (funded by Friendbot) pays the network fees, and the
 * supplier is paid.
 */
import { fundPay, spillwayVault } from "@spillway/contracts";
import { Asset, hash, Keypair } from "@stellar/stellar-sdk";
import { NETWORK } from "../config.ts";
import type { SpikoFund } from "../funds.ts";
import { ContractError } from "../lib/errors.ts";
import { contracts, issuerOf, reader, server } from "./clients.ts";
import { friendbot, signerOf } from "./signer.ts";
import { openAccounts, sendSponsored, type SponsoredSent } from "./sponsor.ts";
import { againIfFailed, read } from "./tx.ts";

/** The accounts of the demo, with their testnet keys. */
export interface Company {
  company: Keypair;
  platform: Keypair;
  supplier: Keypair;
}

/** What the accounts hold now. */
export interface CompanyState {
  /** Fund shares of the company. */
  shares: bigint;
  /** XLM, in stroops. */
  companyXlm: bigint;
  platformXlm: bigint;
  /** Stablecoin of the supplier. */
  supplierCash: bigint;
  /** Largest sale the vault accepts from the company now, in stablecoin at NAV. */
  capacity: bigint;
}

export interface Invoice {
  /** The supplier's address (`G…`, `C…`, or muxed `M…`). */
  to: string;
  amount: bigint;
  /** The most shares the company accepts to sell: those of the quote on screen. */
  maxShares: bigint;
  number: string;
}

const STORAGE_KEY = "spillway:testnet:demo-company";

/** The demo company kept in this browser, if any. Its keys are testnet keys with no value. */
export function loadCompany(): Company | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Record<keyof Company, string> | null;
    if (!saved) return undefined;
    return {
      company: Keypair.fromSecret(saved.company),
      platform: Keypair.fromSecret(saved.platform),
      supplier: Keypair.fromSecret(saved.supplier),
    };
  } catch {
    forgetCompany();
    return undefined;
  }
}

export function forgetCompany(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * Creates the three accounts, then has the simulated issuer approve the
 * company and issue 10,000 test shares to it. The platform pays everything.
 */
export async function createCompany(fund: SpikoFund): Promise<Company> {
  const parties: Company = { company: Keypair.random(), platform: Keypair.random(), supplier: Keypair.random() };
  const { company, platform, supplier } = parties;
  const [stablecoin] = await Promise.all([assetOf(fund), friendbot(platform.publicKey())]);
  await openAccounts(platform, [company, supplier], stablecoin);
  const asCompany = contracts(fund, signerOf(company));
  await againIfFailed(async () => sendSponsored(await issuerOf(asCompany, "spiko").join(company.publicKey()), platform));
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ company: company.secret(), platform: platform.secret(), supplier: supplier.secret() }),
  );
  return parties;
}

/** The balances of the accounts, or undefined when testnet no longer knows them (it is reset a few times a year). */
export async function readCompany(fund: SpikoFund, { company, platform, supplier }: Company): Promise<CompanyState | undefined> {
  const c = reader(fund);
  const account = company.publicKey();
  const [companyXlm, platformXlm] = await Promise.all([xlm(account), xlm(platform.publicKey())]);
  if (companyXlm === undefined || platformXlm === undefined) return undefined;
  const [shares, supplierCash, capacity] = await Promise.all([
    read(c.share.balance({ account })),
    read(c.cash.balance({ account: supplier.publicKey() })),
    read(c.vault.exit_capacity({ holder: account })),
  ]);
  return { shares, companyXlm, platformXlm, supplierCash, capacity };
}

/** What a payment of `amount` takes now, at the vault's guarded NAV. */
export function quotePayment(fund: SpikoFund, amount: bigint): Promise<fundPay.PaymentQuote> {
  return named(read(payClient(fund).quote_pay({ amount })));
}

/** The company pays an invoice with one signature; its platform pays the network fee. */
export function payInvoice(fund: SpikoFund, { company, platform }: Company, invoice: Invoice): Promise<SponsoredSent<bigint>> {
  const pay = async () => {
    const tx = await payClient(fund, company).pay({
      payer: company.publicKey(),
      to: invoice.to,
      amount: invoice.amount,
      max_shares: invoice.maxShares,
      reference: invoiceReference(invoice.number),
    });
    return sendSponsored(tx, platform);
  };
  return named(againIfFailed(pay));
}

/** What the contract knows an invoice by: the SHA-256 of its number. */
export const invoiceReference = (number: string): Uint8Array => hash(Buffer.from(number.trim(), "utf8"));

function payClient(fund: SpikoFund, payer?: Keypair): fundPay.Client {
  const signer = payer && signerOf(payer);
  return new fundPay.Client({
    contractId: fund.ids.pay,
    rpcUrl: NETWORK.rpcUrl,
    networkPassphrase: NETWORK.passphrase,
    publicKey: signer?.address,
    signTransaction: signer?.signTransaction,
  });
}

/** `fund-pay` passes the vault's errors on with the vault's codes, which its own client cannot name. */
async function named<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    const code = Number(/Error\(Contract, #(\d+)\)/.exec(String(error))?.[1]);
    const names: Record<number, { message: string } | undefined> = spillwayVault.VaultError;
    const name = names[code]?.message;
    throw name ? new ContractError(name) : error;
  }
}

/** The classic asset behind the fund's stablecoin contract, whose name is `CODE:ISSUER`. */
async function assetOf(fund: SpikoFund): Promise<Asset> {
  const [code = "", issuer] = (await read(reader(fund).cash.name())).split(":");
  return new Asset(code, issuer);
}

async function xlm(address: string): Promise<bigint | undefined> {
  try {
    return (await server.getAccountEntry(address)).balance;
  } catch (error) {
    if (/not found/i.test(String(error))) return undefined;
    throw error;
  }
}
