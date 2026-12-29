/**
 * The one-command Spillway demo on Stellar testnet: `npm run demo`.
 *
 * It runs on Spiko's own contract code. eurSAFO is the largest tokenized fund
 * on Stellar mainnet. The demo runs a Spillway vault against new testnet
 * instances of the bytecode eurSAFO runs (token, redemption contract,
 * permission manager), priced at eurSAFO's official NAV. The fund itself is
 * ours and SIMULATED: `dEON` has no assets, and our own throwaway account
 * plays the issuer. Not affiliated with Spiko.
 *
 * It needs no secret and no Rust toolchain. Each run:
 *   1. checks which bytecode eurSAFO runs on mainnet now, and reads its NAV
 *      from Spiko's feed (Arbitrum One) and Chainlink's (Ethereum);
 *   2. creates throwaway accounts, the fund, the adapter and the vault;
 *   3. runs the scenario: an LP funds the vault → the issuer removes the
 *      holder and the network refuses its exit → the holder is approved
 *      again and exits at once → a company that holds no XLM pays a supplier
 *      an exact amount out of its fund shares, with one signature → the
 *      vault redeems through the token's own `redeem` → the issuer burns the
 *      shares and pays with a plain transfer → anyone passes the payment on
 *      to the vault → the LP withdraws with a profit;
 *   4. prints an explorer link for every transaction.
 *
 * When a mainnet or NAV source does not answer, it says so and goes on (see
 * `readOfficialNavs`). Pass `--markdown` to also print the transactions as a
 * Markdown table. `npm run check:sep57` and `npm run check:classic` run the
 * same vault contract against the two other kinds of fund share.
 */
import { errorText } from "@spillway/contracts/patience";
import { fundPay, spillwayVault } from "@spillway/contracts";
import { invoiceReference } from "@spillway/contracts/invoice";
import { Keypair } from "@stellar/stellar-sdk";
import { actorFromKeypair, freshActor } from "./lib/accounts.ts";
import { PAY_CONTRACT, SPIKO_CONTRACTS } from "./lib/artifacts.ts";
import { assetOf } from "./lib/classic.ts";
import { say, summary, waitUntil } from "./lib/demo.ts";
import { withTimeout } from "./lib/network.ts";
import { amount, heading, SPLP_DECIMALS } from "./lib/format.ts";
import { deployPay } from "./lib/pay.ts";
import { openSponsoredAccounts, sendSponsored, xlmBalance } from "./lib/sponsor.ts";
import { DEFAULT_VAULT_PARAMS, ensureWasm, ONE } from "./lib/stack.ts";
import { mainnetExplorer } from "./lib/spiko.ts";
import {
  connectOurs,
  connectSpiko,
  DEFAULT_SHORTFALL_BPS,
  deploySpikoStack,
  ensureSpikoBytecode,
  EURO_FUND,
  runningWasmHash,
  readOfficialNavs,
  ROLE,
  SHARE,
  SHARE_DECIMALS,
  SPIKO_BYTECODE,
} from "./lib/spiko-stack.ts";
import { expectRefusal, Journal, send, sendRefused } from "./lib/tx.ts";

const { code: FUND_CODE, stablecoin: STABLECOIN_CODE } = EURO_FUND;

/** Usual payment delay the adapter reports: T+1 compressed to one minute. */
const SETTLEMENT_DELAY = 60n;

const LP_DEPOSIT = 20_000n * ONE;
const HOLDER_SHARES = 100_000n * SHARE;
const EXIT_SHARES = 5_000n * SHARE;
const COMPANY_SHARES = 10_000n * SHARE;
const INVOICE = { number: "INV-2026-1220", amount: 500n * ONE };
/** `VaultError::NotEligible`. */
const NOT_ELIGIBLE = 2;

const shares = (value: bigint) => `${amount(value, 2, SHARE_DECIMALS)} ${FUND_CODE}`;
const euros = (value: bigint, minFraction = 2) => `${amount(value, minFraction)} ${STABLECOIN_CODE}`;

/** Compares the bytecode the demo deploys with the one eurSAFO runs on mainnet at this moment. */
async function compareWithMainnet(): Promise<void> {
  for (const { label, hash, mainnet } of Object.values(SPIKO_BYTECODE)) {
    const running = await withTimeout(runningWasmHash(mainnet), 10_000).catch(() => undefined);
    const verdict =
      running === undefined ? "mainnet could not be read" : running === hash ? "same on mainnet now" : `mainnet now runs ${running.slice(0, 12)}…`;
    say(`  ${label.padEnd(19)} ${hash.slice(0, 12)}…  ${verdict}`);
    say(`  ${"".padEnd(19)} ${mainnetExplorer.contract(mainnet)}`);
  }
}

async function main(): Promise<void> {
  const started = Date.now();
  const journal = new Journal();
  say(heading("Spillway: instant exits on the contract code of eurSAFO (Stellar testnet)"));
  say("eurSAFO, the largest tokenized fund on Stellar, uses contracts of its own. This demo runs");
  say("the vault against new testnet copies of that exact bytecode, at eurSAFO's official NAV.");
  say(`The fund here is ${FUND_CODE}, SIMULATED: no assets, no value, and our own account plays the`);
  say("issuer. We are not affiliated with Spiko. The vault and its adapter are the product.");

  // 1. Mainnet facts -------------------------------------------------------
  say(heading("1/9  What eurSAFO runs, and what it is worth"));
  await compareWithMainnet();
  const navs = await readOfficialNavs();
  for (const [feed, nav] of [
    ["fund's NAV feed", navs.fund],
    ["reference NAV feed", navs.reference],
  ] as const) {
    const published = new Date(nav.updatedAt * 1_000).toISOString().slice(0, 16).replace("T", " ");
    say(`  ${feed.padEnd(19)} ${amount(nav.price, 6, nav.decimals)}  from ${nav.from}, published ${published} UTC`);
  }
  if (navs.caveat) say(`  ! ${navs.caveat}`);

  // 2. Accounts ------------------------------------------------------------
  say(heading("2/9  Six throwaway accounts, funded by Friendbot"));
  const [issuer, administrator, lp, holder, keeper, platform] = await Promise.all([
    freshActor("issuer"),
    freshActor("administrator"),
    freshActor("lp"),
    freshActor("holder"),
    freshActor("keeper"),
    freshActor("platform"),
  ]);
  for (const [actor, role] of [
    [issuer, "plays the issuer: approves holders, executes and pays redemptions"],
    [administrator, "runs the second NAV feed"],
    [lp, "liquidity provider"],
    [holder, "fund holder, has never held the stablecoin"],
    [keeper, "keeper: anyone can run the vault's keeper calls"],
    [platform, "payment platform: pays the network fees of its client, a company"],
  ] as const) {
    say(`  ${actor.name.padEnd(13)} ${actor.address}  (${role})`);
  }

  // 3. Contracts -----------------------------------------------------------
  say(heading("3/9  A fund on Spiko's bytecode, the adapter, the vault and fund-pay"));
  await ensureSpikoBytecode(journal, issuer);
  const { pay: payWasm, ...wasm } = await ensureWasm(journal, issuer, [...SPIKO_CONTRACTS, PAY_CONTRACT]);
  const ids = await deploySpikoStack(journal, issuer, wasm, {
    settlementDelay: SETTLEMENT_DELAY,
    maxShortfallBps: DEFAULT_SHORTFALL_BPS,
    vaultParams: DEFAULT_VAULT_PARAMS,
    administrator,
    navs,
  });
  const payId = await deployPay(journal, issuer, ids.vault, payWasm);
  const [asIssuer, issuerEur, asLp, asHolder, holderFund, asKeeper] = await Promise.all([
    connectSpiko(ids, issuer),
    connectOurs(ids, issuer),
    connectOurs(ids, lp),
    connectOurs(ids, holder),
    connectSpiko(ids, holder),
    connectOurs(ids, keeper),
  ]);
  const standard = (await asKeeper.vault.fund_standard()).result;
  say(`  The token names no identity verifier, so the vault asks its desk about holders: ${standard.tag}.`);

  // 4. The fund is gated ---------------------------------------------------
  say(heading("4/9  Only accounts the issuer approved can hold the fund"));
  const approval = { caller: issuer.address, account: holder.address, role: ROLE.holder };
  await send(journal, `issuer approves the holder (role ${ROLE.holder})`, await asIssuer.roles.grant_role(approval));
  await send(
    journal,
    `issuer issues ${shares(HOLDER_SHARES)} to the holder`,
    await asIssuer.fund.mint({ account: holder.address, amount: HOLDER_SHARES, caller: issuer.address }),
  );
  await expectRefusal(() => holderFund.fund.transfer({ from: holder.address, to: lp.address, amount: SHARE }));
  say("  A transfer to an account the issuer has not approved is refused by the token itself");
  say("  (simulated only, nothing is sent). So there is no market: the way out is a redemption.");

  // 5. LP deposit and a refused exit -----------------------------------------
  say(heading("5/9  An LP funds the vault, and the issuer keeps control of who exits"));
  await send(journal, `LP takes ${euros(LP_DEPOSIT)} from the faucet`, await asLp.faucet.faucet({ to: lp.address, amount: LP_DEPOSIT }));
  const { result: lpShares } = await send(
    journal,
    `LP deposits ${euros(LP_DEPOSIT)} into the vault`,
    await asLp.vault.deposit({ assets: LP_DEPOSIT, receiver: lp.address, from: lp.address, operator: lp.address }),
  );
  say(`  The LP receives ${amount(lpShares, 2, SPLP_DECIMALS)} spLP vault shares.`);
  const early = await asHolder.vault.instant_exit({ holder: holder.address, shares: EXIT_SHARES, min_out: 0n });
  await early.sign();
  say("  The holder signs an exit. Before it reaches the network, the issuer removes the holder:");
  await send(journal, `issuer revokes the holder's ${ROLE.holder} role`, await asIssuer.roles.revoke_role(approval));
  say(`      ${await sendRefused(journal, "holder's exit, sent now: refused on chain", early, NOT_ELIGIBLE)}`);
  await send(journal, "issuer approves the holder again", await asIssuer.roles.grant_role(approval));

  // 6. The exit ------------------------------------------------------------
  say(heading("6/9  The holder exits instantly, at the official NAV"));
  const quote = (await asHolder.vault.quote_exit({ shares: EXIT_SHARES })).result;
  say(`  Quote for ${shares(EXIT_SHARES)} at NAV ${amount(quote.nav, 6)}:`);
  say(`    value ${euros(quote.gross)} − fee ${euros(quote.fee)} (0.20%) = payout ${euros(quote.payout)}`);
  const { result: payout } = await send(
    journal,
    `holder sells ${shares(EXIT_SHARES)} to the vault (instant_exit)`,
    await asHolder.vault.instant_exit({ holder: holder.address, shares: EXIT_SHARES, min_out: quote.payout }),
  );
  say(`  The holder received ${euros(payout)} in one transaction, which also opened its ${STABLECOIN_CODE} trustline.`);

  // 7. Pay from the fund ---------------------------------------------------
  say(heading("7/9  A company pays a supplier out of its fund shares, with one signature"));
  const company = actorFromKeypair("company", Keypair.random());
  const supplier = actorFromKeypair("supplier", Keypair.random());
  say(`  company   ${company.address}  (fund holder, client of the platform, 0 XLM)`);
  say(`  supplier  ${supplier.address}  (unknown to the fund)`);
  await openSponsoredAccounts(
    journal,
    `platform opens both accounts with 0 XLM and a ${STABLECOIN_CODE} trustline`,
    platform,
    [company, supplier],
    await assetOf(issuerEur.cash),
  );
  await send(journal, "issuer approves the company", await asIssuer.roles.grant_role({ ...approval, account: company.address }));
  await send(
    journal,
    `issuer issues ${shares(COMPANY_SHARES)} to the company`,
    await asIssuer.fund.mint({ account: company.address, amount: COMPANY_SHARES, caller: issuer.address }),
  );
  const pay = new fundPay.Client(company.clientOptions(payId));
  const bill = (await pay.quote_pay({ amount: INVOICE.amount })).result;
  say(`  Invoice ${INVOICE.number}: ${euros(bill.amount)}. It takes ${amount(bill.shares, 5, SHARE_DECIMALS)} ${FUND_CODE}, fee ${euros(bill.fee, 7)} included.`);
  const payment = {
    payer: company.address,
    to: supplier.address,
    amount: bill.amount,
    max_shares: bill.shares,
    reference: invoiceReference(supplier.address, INVOICE.number),
  };
  await sendSponsored(
    journal,
    "company sells the shares and pays the supplier (fund-pay), fee paid by the platform",
    await pay.pay(payment),
    platform,
  );
  const [paid, companyXlm] = await Promise.all([issuerEur.cash.balance({ id: supplier.address }), xlmBalance(company.address)]);
  if (paid.result !== bill.amount) throw new Error(`the supplier holds ${paid.result}, expected ${bill.amount}`);
  if (companyXlm !== 0n) throw new Error(`the company holds ${companyXlm} stroops, expected 0`);
  say(`  The supplier received exactly ${euros(paid.result)}. The company signed once and still holds 0 XLM.`);
  const twice = await expectRefusal(() => pay.pay(payment), { ...spillwayVault.VaultError, ...fundPay.PayError });
  if (!twice.includes("#103")) throw new Error(`expected a refusal of the second payment, got ${twice}`);
  say("  The same invoice cannot be paid twice (simulated only):");
  say(`    ✖ ${twice}`);
  // The holder can receive the stablecoin since its exit: it stands in for a second supplier.
  const namesake = { ...payment, to: holder.address, reference: invoiceReference(holder.address, INVOICE.number) };
  const other = await pay.pay(namesake);
  if (other.result !== bill.shares) throw new Error(`expected another supplier's invoice ${INVOICE.number} to pass`);
  say(`  Another supplier's invoice ${INVOICE.number} is a different invoice, so it can be paid (simulated only).`);

  // 8. Redemption at the issuer ---------------------------------------------
  say(heading("8/9  The vault redeems through the fund's own redeem function"));
  const { result: requestId } = await send(
    journal,
    `keeper sends the vault's ${FUND_CODE} to the issuer (submit_redemptions → token.redeem)`,
    await asKeeper.vault.submit_redemptions(),
  );
  const request = (await asKeeper.adapter.request({ id: requestId })).result;
  if (!request) throw new Error(`redemption ${requestId} not found`);
  const key = (await asKeeper.adapter.redemption_key({ id: requestId })).result;
  say(`  Both sales go together, ${shares(request.shares)}: the shares are with the redemption contract, which emitted its own REDEEM / INIT event.`);
  const unpaid = await expectRefusal(() => asKeeper.adapter.settle({ id: requestId }));
  if (!unpaid.includes("#7")) throw new Error(`expected an unpaid redemption, got ${unpaid}`);
  say("  Until the issuer pays, the request stays open (simulated only):");
  say(`    ✖ ${unpaid}`);
  say(`  The issuer pays at T+${SETTLEMENT_DELAY}s here (the next business day on the real fund).`);
  await waitUntil(Number(request.ready_at));
  await send(
    journal,
    "issuer executes the redemption: the shares are burned (REDEEM / EXEC)",
    await asIssuer.redemption.execute_redemptions({
      caller: issuer.address,
      operations: [[ids.fund, ids.adapter, request.shares, key]],
    }),
  );
  const due = (await asKeeper.adapter.expected_payment({ id: requestId })).result;
  await send(journal, `issuer takes ${euros(due)} from the faucet`, await issuerEur.faucet.faucet({ to: issuer.address, amount: due }));
  await send(
    journal,
    `issuer pays the redemption: a plain transfer of ${euros(due)} to the adapter`,
    await issuerEur.cash.transfer({ from: issuer.address, to: ids.adapter, amount: due }),
  );
  const { result: received } = await send(
    journal,
    "keeper passes the payment on to the vault (settle)",
    await asKeeper.vault.settle({ id: requestId }),
  );
  say(`  The vault received ${euros(received, 7)} for ${shares(request.shares)}.`);

  // 9. LP withdrawal -------------------------------------------------------
  say(heading("9/9  The LP withdraws with a profit"));
  const allShares = (await asLp.vault.balance({ account: lp.address })).result;
  const { result: withdrawn } = await send(
    journal,
    "LP redeems all its spLP",
    await asLp.vault.redeem({ shares: allShares, receiver: lp.address, owner: lp.address, operator: lp.address }),
  );
  const profit = withdrawn - LP_DEPOSIT;
  if (profit <= 0n) throw new Error(`the LP made no profit: withdrew ${withdrawn}`);
  say(`  Deposited ${euros(LP_DEPOSIT)}, withdrew ${euros(withdrawn, 7)}: profit ${euros(profit, 7)},`);
  say(`  the two fees of ${euros(quote.fee + bill.fee, 7)} less rounding in the vault's favour. The NAV did not change here;`);
  say("  on a real fund the LP also earns the fund's yield until the payment.");

  summary(
    [
      ...Object.entries(SPIKO_BYTECODE).map(([key_, { label }]) => ({
        label: `Spiko's ${label}`,
        id: ids[key_ as keyof typeof SPIKO_BYTECODE],
        simulated: true,
      })),
      { label: `${STABLECOIN_CODE} (SAC)`, id: ids.cash, simulated: true },
      ...SPIKO_CONTRACTS.map(({ key: key_, label, simulated }) => ({ label, id: ids[key_], simulated })),
      { label: PAY_CONTRACT.label, id: payId, simulated: false },
    ],
    journal,
    started,
  );
}

main().catch((error: unknown) => {
  console.error(`\n✖ Demo failed: ${errorText(error)}`);
  console.error("  Testnet can be slow or briefly unavailable: running `npm run demo` again usually works.");
  process.exitCode = 1;
});
