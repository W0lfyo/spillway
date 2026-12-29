/**
 * The one-command Spillway demo on Stellar testnet: `npm run demo`.
 *
 * It runs on Spiko's own contract code: the vault buys shares of a new
 * testnet copy of SAFO, Spiko's dollar fund on Stellar mainnet (token,
 * redemption contract, permission manager), at SAFO's official price, proven
 * from the signatures of Ethereum's validators. The fund itself is ours and
 * SIMULATED: `dSOFR` has no assets, and our own throwaway account plays the
 * issuer. Not affiliated with Spiko.
 *
 * It needs no secret and no Rust toolchain. Each run:
 *   1. checks which bytecode SAFO runs on mainnet now, and proves its price;
 *   2. creates throwaway accounts, the fund, the adapter and the vault, whose
 *      admin role it then gives up;
 *   3. runs the scenario: an LP funds the vault → the issuer removes the
 *      holder and the network refuses its exit → the holder is approved
 *      again and exits at once → a company that holds no XLM pays a supplier
 *      an exact amount out of its fund shares, with one signature → the
 *      vault redeems through the token's own `redeem` → the issuer burns the
 *      shares and pays with a plain transfer → anyone passes the payment on
 *      to the vault → the LP withdraws with a profit;
 *   4. prints an explorer link for every transaction.
 *
 * When Ethereum's public servers do not answer, it says so and runs on the
 * euro fund, at a copied price (see `lib/demo-stack.ts`); `--euro` asks for
 * that one. Pass `--markdown` to also print the transactions as a Markdown
 * table. `npm run judge` checks the live vault in 20 seconds, and
 * `npm run check:sep57` and `npm run check:classic` run the same vault
 * contract against the two other kinds of fund share.
 */
import { fundPay, spillwayVault } from "@spillway/contracts";
import { invoiceReference } from "@spillway/contracts/invoice";
import { errorText } from "@spillway/contracts/patience";
import { Keypair } from "@stellar/stellar-sdk";
import { actorFromKeypair, freshActor } from "./lib/accounts.ts";
import { assetOf } from "./lib/classic.ts";
import { say, summary, waitUntil } from "./lib/demo.ts";
import { chooseStack, type DemoStack, SETTLEMENT_DELAY } from "./lib/demo-stack.ts";
import { withTimeout } from "./lib/network.ts";
import { amount, heading, SPLP_DECIMALS } from "./lib/format.ts";
import { openSponsoredAccounts, sendSponsored, xlmBalance } from "./lib/sponsor.ts";
import { ONE } from "./lib/stack.ts";
import { mainnetExplorer } from "./lib/spiko.ts";
import {
  connectOurs,
  connectSpiko,
  ensureSpikoBytecode,
  ROLE,
  runningWasmHash,
  SHARE,
  SHARE_DECIMALS,
  SPIKO_BYTECODE,
} from "./lib/spiko-stack.ts";
import { expectRefusal, Journal, send, sendRefused } from "./lib/tx.ts";

const LP_DEPOSIT = 20_000n * ONE;
const HOLDER_SHARES = 100_000n * SHARE;
const EXIT_SHARES = 5_000n * SHARE;
const COMPANY_SHARES = 10_000n * SHARE;
const INVOICE = { number: "INV-2026-1220", amount: 500n * ONE };
/** `VaultError::NotEligible`. */
const NOT_ELIGIBLE = 2;

/** Compares the bytecode the demo deploys with the one the real fund runs on mainnet at this moment. */
async function compareWithMainnet({ model }: DemoStack): Promise<void> {
  const contracts = { ...SPIKO_BYTECODE, fund: { ...SPIKO_BYTECODE.fund, mainnet: model.address } };
  for (const { label, hash, mainnet } of Object.values(contracts)) {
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
  say(heading("Spillway: instant exits on the contract code of Spiko's funds (Stellar testnet)"));
  const stack = await chooseStack(process.argv.includes("--euro"), say);
  const { model } = stack;
  const { code: FUND_CODE, stablecoin: STABLECOIN_CODE } = stack.fund;
  const shares = (value: bigint) => `${amount(value, 2, SHARE_DECIMALS)} ${FUND_CODE}`;
  const cash = (value: bigint, minFraction = 2) => `${amount(value, minFraction)} ${STABLECOIN_CODE}`;
  say(`${model.name} is a tokenized money-market fund issued by Spiko, with contracts of its own. This demo`);
  say(`runs the vault against new testnet copies of that exact bytecode, at ${model.name}'s official price.`);
  say(`The fund here is ${FUND_CODE}, SIMULATED: no assets, no value, and our own account plays the`);
  say("issuer. We are not affiliated with Spiko. The vault and its adapter are the product.");

  // 1. Mainnet facts -------------------------------------------------------
  say(heading(`1/9  What ${model.name} runs, and what it is worth`));
  await compareWithMainnet(stack);
  for (const line of stack.priceLines) say(line);

  // 2. Accounts ------------------------------------------------------------
  say(heading("2/9  Five throwaway accounts, funded by Friendbot"));
  const [issuer, lp, holder, keeper, platform] = await Promise.all([
    freshActor("issuer"),
    freshActor("lp"),
    freshActor("holder"),
    freshActor("keeper"),
    freshActor("platform"),
  ]);
  for (const [actor, role] of [
    [issuer, "plays the issuer: approves holders, executes and pays redemptions"],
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
  const { ids, payId, contracts } = await stack.deploy(journal, issuer, say);
  const [asIssuer, issuerCash, asLp, asHolder, holderFund, asKeeper] = await Promise.all([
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
  await send(journal, `LP takes ${cash(LP_DEPOSIT)} from the faucet`, await asLp.faucet.faucet({ to: lp.address, amount: LP_DEPOSIT }));
  const { result: lpShares } = await send(
    journal,
    `LP deposits ${cash(LP_DEPOSIT)} into the vault`,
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
  say(`    value ${cash(quote.gross)} − fee ${cash(quote.fee)} (${stack.vaultParams.fee_bps / 100}%) = payout ${cash(quote.payout)}`);
  const { result: payout } = await send(
    journal,
    `holder sells ${shares(EXIT_SHARES)} to the vault (instant_exit)`,
    await asHolder.vault.instant_exit({ holder: holder.address, shares: EXIT_SHARES, min_out: quote.payout }),
  );
  say(`  The holder received ${cash(payout)} in one transaction, which also opened its ${STABLECOIN_CODE} trustline.`);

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
    await assetOf(issuerCash.cash),
  );
  await send(journal, "issuer approves the company", await asIssuer.roles.grant_role({ ...approval, account: company.address }));
  await send(
    journal,
    `issuer issues ${shares(COMPANY_SHARES)} to the company`,
    await asIssuer.fund.mint({ account: company.address, amount: COMPANY_SHARES, caller: issuer.address }),
  );
  const pay = new fundPay.Client(company.clientOptions(payId));
  const bill = (await pay.quote_pay({ amount: INVOICE.amount })).result;
  say(`  Invoice ${INVOICE.number}: ${cash(bill.amount)}. It takes ${amount(bill.shares, 5, SHARE_DECIMALS)} ${FUND_CODE}, fee ${cash(bill.fee, 7)} included.`);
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
  const [paid, companyXlm] = await Promise.all([issuerCash.cash.balance({ id: supplier.address }), xlmBalance(company.address)]);
  if (paid.result !== bill.amount) throw new Error(`the supplier holds ${paid.result}, expected ${bill.amount}`);
  if (companyXlm !== 0n) throw new Error(`the company holds ${companyXlm} stroops, expected 0`);
  say(`  The supplier received exactly ${cash(paid.result)}. The company signed once and still holds 0 XLM.`);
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
  await send(journal, `issuer takes ${cash(due)} from the faucet`, await issuerCash.faucet.faucet({ to: issuer.address, amount: due }));
  await send(
    journal,
    `issuer pays the redemption: a plain transfer of ${cash(due)} to the adapter`,
    await issuerCash.cash.transfer({ from: issuer.address, to: ids.adapter, amount: due }),
  );
  const { result: received } = await send(
    journal,
    "keeper passes the payment on to the vault (settle)",
    await asKeeper.vault.settle({ id: requestId }),
  );
  say(`  The vault received ${cash(received, 7)} for ${shares(request.shares)}.`);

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
  say(`  Deposited ${cash(LP_DEPOSIT)}, withdrew ${cash(withdrawn, 7)}: profit ${cash(profit, 7)},`);
  say(`  the two fees of ${cash(quote.fee + bill.fee, 7)} less rounding in the vault's favour. The NAV did not change here;`);
  say("  on a real fund the LP also earns the fund's yield until the payment.");

  summary(
    [
      ...Object.entries(SPIKO_BYTECODE).map(([key_, { label }]) => ({
        label: `Spiko's ${label}`,
        id: ids[key_ as keyof typeof SPIKO_BYTECODE],
        simulated: true,
      })),
      { label: `${STABLECOIN_CODE} (SAC)`, id: ids.cash, simulated: true },
      ...contracts,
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
