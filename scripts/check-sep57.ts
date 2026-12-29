/**
 * The same vault contract as `npm run demo` with a standard fund share, a
 * SEP-57 token with a KYC registry, on Stellar testnet: `npm run check:sep57`.
 *
 * It also shows the second NAV source closing exits, and an exit paid to a
 * custodian's client. It needs no secret and no Rust toolchain. Each run:
 *   1. creates five throwaway accounts funded by Friendbot (a simulated fund
 *      issuer, a simulated fund administrator who runs the second NAV feed, a
 *      liquidity provider, a fund holder and a keeper);
 *   2. deploys its own copy of the simulated fund environment and of the
 *      Spillway vault, with the issuer as admin (from the Wasm already on
 *      testnet, or from `deployments/wasm` if testnet no longer has it);
 *   3. runs the full scenario: LP deposit → the second NAV source disagrees
 *      and the network refuses the holder's exit until it agrees again → holder
 *      instant exit, then a custodial exit paid to a client sub-account
 *      (muxed address) → keeper sends the shares to the issuer's desk → T+1
 *      (one minute on testnet) → issuer publishes the next NAV → keeper
 *      settles → LP withdraws with a profit (exit fees plus fund yield);
 *   4. prints an explorer link for every transaction.
 *
 * Pass `--markdown` to also print the transactions as a Markdown table.
 */
import { errorText } from "@spillway/contracts/patience";
import { Account, MuxedAccount } from "@stellar/stellar-sdk";
import { freshActor } from "./lib/accounts.ts";
import { CONTRACTS } from "./lib/artifacts.ts";
import { nextLedger, say, summary, waitUntil } from "./lib/demo.ts";
import { amount, heading, SPLP_DECIMALS } from "./lib/format.ts";
import {
  connect,
  DEFAULT_FUND_APY_BPS,
  DEFAULT_GATE_BPS,
  DEFAULT_VAULT_PARAMS,
  deployStack,
  ensureWasm,
  fundAsset,
  ONE,
} from "./lib/stack.ts";
import { expectRefusal, Journal, send, sendRefused } from "./lib/tx.ts";

/** T+1 compressed to one minute, so the whole demo runs in about 3 minutes. */
const SETTLEMENT_DELAY = 60n;

const LP_DEPOSIT = 20_000n * ONE;
const HOLDER_SUBSCRIPTION = 100_000n * ONE;
const EXIT_SHARES = 5_000n * ONE;
/** The custodial exit: 1,000 dOVN sold for the client with sub-account ID 1042. */
const CUSTODIAL_SHARES = 1_000n * ONE;
const CLIENT_ID = 1042n;
/** The wrong NAV the second source publishes to show the divergence guard: 0.5% low. */
const WRONG_NAV = (ONE * 995n) / 1_000n;
/** `VaultError::NavDivergence`. */
const NAV_DIVERGENCE = 23;

async function main(): Promise<void> {
  const started = Date.now();
  const journal = new Journal();
  say(heading("Spillway: instant exits for gated tokenized funds (Stellar testnet)"));
  say("Every step below is a real testnet transaction. The fund, its KYC registry, its NAV");
  say("feed, its redemption desk and the tUSD stablecoin are SIMULATED by our own contracts,");
  say("because no tokenized money-market fund exists on testnet. The vault is the product.");

  // 1. Accounts ------------------------------------------------------------
  say(heading("1/8  Five throwaway accounts, funded by Friendbot"));
  const [issuer, administrator, lp, holder, keeper] = await Promise.all([
    freshActor("issuer"),
    freshActor("administrator"),
    freshActor("lp"),
    freshActor("holder"),
    freshActor("keeper"),
  ]);
  for (const [actor, role] of [
    [issuer, "simulated fund issuer: admin, publishes the fund's NAV"],
    [administrator, "simulated fund administrator: runs the second NAV feed"],
    [lp, "liquidity provider"],
    [holder, "fund holder who passed the (simulated) KYC"],
    [keeper, "keeper: anyone can run the vault's keeper calls"],
  ] as const) {
    say(`  ${actor.name.padEnd(13)} ${actor.address}  (${role})`);
  }

  // 2. Contracts -----------------------------------------------------------
  say(heading("2/8  A fresh simulated fund and Spillway vault"));
  const wasm = await ensureWasm(journal, issuer, CONTRACTS);
  const ids = await deployStack(journal, issuer, wasm, {
    settlementDelay: SETTLEMENT_DELAY,
    gateBps: DEFAULT_GATE_BPS,
    vaultParams: DEFAULT_VAULT_PARAMS,
    selfVerify: false,
    administrator,
  });
  const asIssuer = connect(ids, issuer);
  const asAdministrator = connect(ids, administrator);
  const asLp = connect(ids, lp);
  const asHolder = connect(ids, holder);
  const asKeeper = connect(ids, keeper);

  // 3. The fund is gated ---------------------------------------------------
  say(heading("3/8  The holder buys fund shares; the shares cannot move to just anyone"));
  await send(journal, "issuer approves the holder's KYC", await asIssuer.kyc.set_verified({ account: holder.address, verified: true }));
  await send(journal, "holder takes 100,000 tUSD from the faucet", await asHolder.usd.faucet({ to: holder.address, amount: HOLDER_SUBSCRIPTION }));
  const { result: shares } = await send(
    journal,
    "holder subscribes 100,000 tUSD at the fund's desk",
    await asHolder.desk.subscribe({ investor: holder.address, amount: HOLDER_SUBSCRIPTION }),
  );
  say(`  The holder now owns ${amount(shares)} dOVN (Demo Overnight Fund shares) at NAV 1.00.`);
  const refusal = await expectRefusal(() =>
    asHolder.fund.transfer({ from: holder.address, to: lp.address, amount: 1_000n * ONE }),
  );
  say("  Selling 1,000 dOVN to a buyer without KYC is refused by the fund's own token");
  say("  (OpenZeppelin RWA token; simulated only, nothing is sent):");
  say(`    ✖ ${refusal}`);
  say("  So there is no market: the only exit is the issuer's redemption, T+1 on business days.");

  // 4. LP deposit ----------------------------------------------------------
  say(heading("4/8  A liquidity provider funds the vault"));
  await send(journal, "LP takes 20,000 tUSD from the faucet", await asLp.usd.faucet({ to: lp.address, amount: LP_DEPOSIT }));
  const { result: lpShares } = await send(
    journal,
    "LP deposits 20,000 tUSD into the vault",
    await asLp.vault.deposit({ assets: LP_DEPOSIT, receiver: lp.address, from: lp.address, operator: lp.address }),
  );
  say(`  The LP receives ${amount(lpShares, 2, SPLP_DECIMALS)} spLP vault shares (1 spLP = 1 tUSD for now).`);

  // 5. Two NAV sources -----------------------------------------------------
  say(heading("5/8  Two NAV sources must agree before anyone can exit"));
  const asset = fundAsset(ids);
  const limit = DEFAULT_VAULT_PARAMS.max_nav_divergence_bps / 100;
  say("  The vault prices exits at the fund's own NAV, and only while a second NAV feed confirms");
  say(`  it: fresh, and at most ${limit.toFixed(2)}% away. Both feeds are simulated here, each with its own`);
  say("  account and key; the issuer cannot publish on the administrator's feed.");
  const early = await asHolder.vault.instant_exit({ holder: holder.address, shares: EXIT_SHARES, min_out: 0n });
  await early.sign();
  say("  The holder signs an exit. Before it reaches the network, the second source goes wrong:");
  await send(
    journal,
    "second source publishes a NAV 0.5% lower (a simulated fault)",
    await asAdministrator.reference.publish({ asset, price: WRONG_NAV, publisher: administrator.address }),
  );
  const divergence = await sendRefused(journal, "holder's exit, sent now: refused on chain", early, NAV_DIVERGENCE);
  say(`      ${divergence}`);
  // A feed takes one price per ledger timestamp: wait for the next ledger.
  await nextLedger();
  await send(
    journal,
    "second source publishes the right NAV again",
    await asAdministrator.reference.publish({ asset, price: ONE, publisher: administrator.address }),
  );
  say("  The two sources agree again, so exits reopen.");

  // 6. Instant exits -------------------------------------------------------
  say(heading("6/8  The holder exits instantly"));
  const quote = (await asHolder.vault.quote_exit({ shares: EXIT_SHARES })).result;
  say(`  Quote for ${amount(EXIT_SHARES)} dOVN at NAV ${amount(quote.nav, 7)}:`);
  say(`    value ${amount(quote.gross)} tUSD − fee ${amount(quote.fee)} tUSD (0.20%) = payout ${amount(quote.payout)} tUSD`);
  const { result: payout } = await send(
    journal,
    "holder sells 5,000 dOVN to the vault (instant_exit)",
    await asHolder.vault.instant_exit({ holder: holder.address, shares: EXIT_SHARES, min_out: quote.payout }),
  );
  say(`  The holder received ${amount(payout)} tUSD in one transaction, instead of waiting for T+1.`);

  say("  A custodian holding shares for many clients in one account tags the payout with the");
  say("  client's sub-account ID by passing a muxed address (M… for an account, W… for a contract):");
  const client = new MuxedAccount(new Account(holder.address, "0"), CLIENT_ID.toString()).accountId();
  const custodial = (await asHolder.vault.quote_exit({ shares: CUSTODIAL_SHARES })).result;
  const { result: custodialPayout } = await send(
    journal,
    `holder sells 1,000 dOVN for its client #${CLIENT_ID} (instant_exit to a muxed address)`,
    await asHolder.vault.instant_exit({ holder: client, shares: CUSTODIAL_SHARES, min_out: custodial.payout }),
  );
  say(`  ${amount(custodialPayout)} tUSD paid to ${client}`);
  say(`  = the holder's own account with sub-account ${CLIENT_ID}: the tUSD transfer event and the vault's`);
  say("  InstantExit event both carry that ID, so the custodian credits the right client.");
  const totalFees = quote.fee + custodial.fee;
  say(`  The ${amount(totalFees)} tUSD of fees go to the LPs gradually, over the desk's settlement delay, so nobody`);
  say(`  can deposit just before an exit, take its fee and leave (${amount((await asLp.vault.locked_fees()).result)} tUSD still to come).`);

  // 7. Redemption at the issuer ---------------------------------------------
  say(heading("7/8  The vault redeems the shares with the issuer, on the fund's own schedule"));
  const { result: requestId } = await send(
    journal,
    "keeper sends the vault's dOVN to the desk (submit_redemptions)",
    await asKeeper.vault.submit_redemptions(),
  );
  const request = (await asKeeper.desk.request({ id: requestId })).result;
  if (!request) throw new Error(`desk request ${requestId} not found`);
  say(`  The desk settles at T+${SETTLEMENT_DELAY}s (T+1 day on a real fund). Waiting for the ledger clock…`);
  await waitUntil(Number(request.ready_at));
  const { result: nav } = await send(
    journal,
    "issuer publishes the next NAV (4% a year, accrued)",
    await asIssuer.oracle.publish_accrued({ asset, apy_bps: DEFAULT_FUND_APY_BPS, publisher: issuer.address }),
  );
  say(`  New NAV: ${amount(nav, 7)} tUSD per dOVN.`);
  const { result: received } = await send(
    journal,
    "keeper collects the redemption (settle)",
    await asKeeper.vault.settle({ id: requestId }),
  );
  say(`  The desk paid ${amount(received, 7)} tUSD for ${amount(EXIT_SHARES + CUSTODIAL_SHARES)} dOVN.`);

  // 8. LP withdrawal -------------------------------------------------------
  say(heading("8/8  The LP withdraws with a profit"));
  const allShares = (await asLp.vault.balance({ account: lp.address })).result;
  const { result: withdrawn } = await send(
    journal,
    "LP redeems all its spLP",
    await asLp.vault.redeem({ shares: allShares, receiver: lp.address, owner: lp.address, operator: lp.address }),
  );
  const profit = withdrawn - LP_DEPOSIT;
  const fundYield = received - quote.gross - custodial.gross;
  const rounding = totalFees + fundYield - profit;
  say(`  Deposited ${amount(LP_DEPOSIT)} tUSD, withdrew ${amount(withdrawn, 7)} tUSD: profit ${amount(profit, 7)} tUSD`);
  say(`    = exit fees ${amount(totalFees)} tUSD`);
  say(`    + fund yield earned while the shares waited at the desk ${amount(fundYield, 7)} tUSD`);
  if (rounding !== 0n) say(`    − ${amount(rounding, 7)} tUSD of rounding, always in the vault's favour`);

  summary(
    CONTRACTS.map(({ key, label, simulated }) => ({ label, id: ids[key], simulated })),
    journal,
    started,
  );
}

main().catch((error: unknown) => {
  console.error(`\n✖ Check failed: ${errorText(error)}`);
  console.error("  Testnet can be slow or briefly unavailable: running `npm run check:sep57` again usually works.");
  process.exitCode = 1;
});
