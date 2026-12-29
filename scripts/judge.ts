/**
 * Checks the main claims of the README on the live dollar vault, in under a
 * minute: `npm run judge`.
 *
 * It needs no key, no wallet and no setup, and deploys nothing. It reads the
 * contracts on testnet and SAFO's on mainnet, makes one real payment from a
 * new demo company, then tries four attacks. The first three are simulated:
 * testnet's RPC runs the contracts' code on the live state. The last one is
 * sent, and the network refuses it.
 *
 * A claim that cannot be checked, because a public server does not answer,
 * counts as failed. The whole life of a sale, down to the redemption by the
 * issuer, is in `npm run demo`.
 */
import { fundPay, mockOperator, provenNav, spikoAdapter, spillwayVault } from "@spillway/contracts";
import { provePrice } from "@spillway/contracts/ethereum";
import { invoiceReference } from "@spillway/contracts/invoice";
import { errorText } from "@spillway/contracts/patience";
import { BAD_SIGNATURE, signatureRefusal, withOtherAccount, withPrice } from "@spillway/contracts/tampering";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { type Order, payInvoice } from "../examples/pay-invoice.ts";
import { type Actor, actorFromKeypair, freshActor } from "./lib/accounts.ts";
import { DOLLAR_CONTRACTS, readWasm } from "./lib/artifacts.ts";
import { assetOf } from "./lib/classic.ts";
import { say } from "./lib/demo.ts";
import { type DollarRecord, requireDeployment } from "./lib/deployment.ts";
import { amount, heading } from "./lib/format.ts";
import { explorer, NETWORK, server } from "./lib/network.ts";
import { SAFO_FEED } from "./lib/proven-nav.ts";
import { mainnetExplorer, SAFO } from "./lib/spiko.ts";
import { connectOurs, NAV_DECIMALS, runningWasmHash, SHARE, SHARE_DECIMALS } from "./lib/spiko-stack.ts";
import { openSponsoredAccounts, sendSponsored, xlmBalance } from "./lib/sponsor.ts";
import { ONE } from "./lib/stack.ts";
import { CLASSIC_FEE, expectRefusal, Journal } from "./lib/tx.ts";

const INVOICE = 500n * ONE;
/** What the price is replaced with: a share worth 10% more would drain the vault. */
const LIE_BPS = 11_000n;

/** The contracts' error codes for the attacks: `VaultError`, `ProvenNavError` and `PayError`. */
const NOT_ELIGIBLE = 2;
const NOT_IN_STATE = 10;
const INVOICE_ALREADY_PAID = 103;

type Ids = DollarRecord["contracts"];

/** Client options to simulate calls: no account is needed. */
const reading = (contractId: string) => ({ contractId, server, rpcUrl: NETWORK.rpcUrl, networkPassphrase: NETWORK.passphrase });

/** Checks one claim. Returns the lines that show it, and throws when it is not true. */
type Check = () => Promise<string[]>;

/** Throws unless `actual` is `expected`. */
function same(what: string, actual: unknown, expected: unknown): void {
  if (actual !== expected) throw new Error(`${what}: found ${String(actual)}, expected ${String(expected)}`);
}

/** Throws unless a contract refused with `code`. */
function refusedWith(refusal: string, code: number): string {
  if (!refusal.startsWith(`Error(Contract, #${code})`)) throw new Error(`expected error #${code}, got: ${refusal}`);
  return `    refused: ${refusal}`;
}

async function sameBytecodeAsSafo(ids: Ids): Promise<string[]> {
  const [ours, theirs] = await Promise.all([runningWasmHash(ids.fund, server), runningWasmHash(SAFO)]);
  if (ours === undefined) throw new Error("testnet does not have the fund any more");
  same("bytecode of the fund", ours, theirs);
  return [`    ${ours}`, `    mainnet ${mainnetExplorer.contract(SAFO)}`, `    testnet ${explorer.contract(ids.fund)}`];
}

async function builtFromThisRepository(ids: Ids): Promise<string[]> {
  return Promise.all(
    DOLLAR_CONTRACTS.map(async ({ key, label, wasm }) => {
      const { hash } = readWasm(wasm);
      same(label, await runningWasmHash(ids[key], server), hash);
      return `    ${label.padEnd(16)} ${hash.slice(0, 12)}…  ${explorer.contract(ids[key])}`;
    }),
  );
}

async function nobodyInCharge(ids: Ids): Promise<string[]> {
  const contracts = { vault: new spillwayVault.Client(reading(ids.vault)), adapter: new spikoAdapter.Client(reading(ids.adapter)) };
  for (const [name, client] of Object.entries(contracts)) {
    const [admin, roles] = await Promise.all([client.get_admin(), client.get_existing_roles()]);
    same(`admin of the ${name}`, admin.result ?? "none", "none");
    // A guardian could still pause the vault.
    same(`roles given on the ${name}`, roles.result.join(", ") || "none", "none");
  }
  return ["    no admin and no other role, on the vault and on its adapter"];
}

async function priceOnlyFromEthereum(ids: Ids): Promise<string[]> {
  const nav = new provenNav.Client(reading(ids.oracle));
  const [price, vault] = await Promise.all([provePrice(SAFO_FEED.address), new spillwayVault.Client(reading(ids.vault)).config()]);
  same("the vault's price feed", vault.result.oracle, ids.oracle);
  const lie = (price.answer * LIE_BPS) / 10_000n;
  const [truth, refusal] = await Promise.all([
    nav.check({ block: price.block, proof: price.proof }).then(({ result }) => result),
    expectRefusal(() => nav.check(withPrice(price, lie))),
  ]);
  same("the price the contract accepts", truth.price, price.answer * 10n ** BigInt(NAV_DECIMALS - SAFO_FEED.decimals));
  const dollars = (answer: bigint) => amount(answer, 6, SAFO_FEED.decimals);
  return [
    `    ${dollars(price.answer)}: accepted, ${truth.signers} of 512 validators signed https://beaconcha.in/slot/${price.slot}`,
    `    ${dollars(lie)} in the same proof:`,
    refusedWith(refusal, NOT_IN_STATE),
  ];
}

interface Paid {
  platform: Actor;
  pay: fundPay.Client;
  order: Order;
  /** What the contract recorded of the payment. */
  record: fundPay.Payment;
  hash: string;
}

/** A new company, approved by the simulated issuer, pays an invoice with the code of `examples/pay-invoice.ts`. */
async function firstPayment(ids: Ids): Promise<Paid> {
  const quiet = new Journal(() => undefined);
  const [company, supplier] = ["company", "supplier"].map((name) => actorFromKeypair(name, Keypair.random())) as [Actor, Actor];
  const platform = await freshActor("platform");
  const { cash } = await connectOurs(ids, platform);
  await openSponsoredAccounts(quiet, "open the accounts", platform, [company, supplier], await assetOf(cash));
  const issuer = new mockOperator.Client(company.clientOptions(ids.operator));
  await sendSponsored(quiet, "the issuer approves the company", await issuer.join({ account: company.address }), platform);
  const pay = new fundPay.Client(company.clientOptions(ids.pay));
  const order = { payer: company.address, supplier: supplier.address, amount: INVOICE, invoiceNumber: "2026-001" };
  const hash = await payInvoice(pay, server, platform.keypair, order);
  const [{ result: record }, received, xlm] = await Promise.all([
    pay.payment({ payer: order.payer, reference: referenceOf(order) }),
    cash.balance({ id: supplier.address }),
    xlmBalance(company.address),
  ]);
  if (!record) throw new Error("the contract has no record of the payment");
  same("the supplier's balance", received.result, INVOICE);
  same("the company's XLM", xlm, 0n);
  return { platform, pay, order, record, hash };
}

const referenceOf = ({ supplier, invoiceNumber }: Order): Uint8Array => invoiceReference(supplier, invoiceNumber);

const PAY_ERRORS = { ...spillwayVault.VaultError, ...fundPay.PayError };

/** The call that pays `order` once more, for the shares it took the first time. */
const payAgain = ({ pay, record }: Paid, order: Order) =>
  pay.pay({ payer: order.payer, to: order.supplier, amount: order.amount, max_shares: record.shares, reference: referenceOf(order) });

async function platformCannotDivert(paid: Paid): Promise<string[]> {
  const { platform, order } = paid;
  const tx = await payAgain(paid, { ...order, invoiceNumber: "2026-002" });
  await tx.sign();
  if (!tx.signed) throw new Error("the payment was not signed");
  const stolen = withOtherAccount(tx.signed, order.supplier, Keypair.random().publicKey());
  const bump = TransactionBuilder.buildFeeBumpTransaction(platform.keypair, CLASSIC_FEE, stolen, NETWORK.passphrase);
  bump.sign(platform.keypair);
  same("the network's answer", signatureRefusal(await server.sendTransaction(bump)), BAD_SIGNATURE);
  return ["    refused by the network: txBadAuth, the company's signature is not for this payment"];
}

async function main(): Promise<void> {
  const started = Date.now();
  const { dollar } = requireDeployment();
  if (!dollar) throw new Error("deployments/testnet.json has no dollar vault");
  const ids = dollar.contracts;
  const payment = firstPayment(ids);
  const checks: [claim: string, check: Check][] = [
    ["The fund runs the bytecode of SAFO, Spiko's dollar fund on Stellar mainnet", () => sameBytecodeAsSafo(ids)],
    ["The live contracts are the builds of this repository", () => builtFromThisRepository(ids)],
    ["Nobody can pause the vault, or change its fee, its limits or its price feed", () => nobodyInCharge(ids)],
    ["The vault's price feed takes SAFO's official price, signed by Ethereum's validators, and refuses a false one", () => priceOnlyFromEthereum(ids)],
    [
      "A company without XLM pays an exact amount out of its fund shares, with one signature",
      async () => {
        const { record, hash } = await payment;
        return [`    ${amount(record.amount)} ctUSD out of ${amount(record.shares, 5, SHARE_DECIMALS)} dSOFR`, `    ${explorer.tx(hash)}`];
      },
    ],
    [
      "The same invoice cannot be paid twice",
      async () => {
        const paid = await payment;
        return [refusedWith(await expectRefusal(() => payAgain(paid, paid.order), PAY_ERRORS), INVOICE_ALREADY_PAID)];
      },
    ],
    ["The platform that sends a payment cannot change who receives it", async () => platformCannotDivert(await payment)],
    [
      "An account the issuer did not approve cannot sell",
      async () => {
        const vault = new spillwayVault.Client(reading(ids.vault));
        const exit = () => vault.instant_exit({ holder: Keypair.random().publicKey(), shares: 1_000n * SHARE, min_out: 0n });
        return [refusedWith(await expectRefusal(exit), NOT_ELIGIBLE)];
      },
    ],
  ];

  say(heading("Spillway: eight claims, checked now on the live contracts"));
  // All at once, shown in order.
  const results = checks.map(([, check]) => check().then((lines) => ({ ok: true, lines }), failure));
  let passed = 0;
  for (const [i, [claim]] of checks.entries()) {
    const { ok, lines } = (await results[i]) ?? failure("not run");
    if (ok) passed += 1;
    say(`\n${ok ? "✔" : "✖"} ${claim}`);
    for (const line of lines) say(line);
  }
  say(`\n${passed} of ${checks.length} claims hold, checked in ${Math.round((Date.now() - started) / 1_000)} s.`);
  say("Simulated: the fund has no assets, a contract of ours plays its issuer, and ctUSD is a test stablecoin.");
  say("Next: `npm run demo` deploys everything again and follows a sale until the issuer has paid (about 5 minutes).");
  if (passed < checks.length) process.exitCode = 1;
}

const failure = (error: unknown) => ({ ok: false, lines: [`    ${errorText(error)}`] });

main().catch((error: unknown) => {
  console.error(`\n✖ ${errorText(error)}`);
  process.exitCode = 1;
});
