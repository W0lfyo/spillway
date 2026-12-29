/**
 * The same vault contract as `npm run demo` with a classic Stellar asset as
 * the fund share, on Stellar testnet: `npm run check:classic`.
 *
 * This is the other kind of regulated fund on Stellar: a classic asset whose issuer approves every holder's
 * trustline, paid out in a classic stablecoin. Like the main demo it needs
 * no secret and no Rust toolchain. Each run:
 *   1. creates six throwaway accounts funded by Friendbot;
 *   2. issues its own regulated fund share (`dGOV`) and stablecoin (`ctUSD`),
 *      both SIMULATED, and deploys a vault for them;
 *   3. runs the scenario: Alice is approved by the issuer and subscribes →
 *      Bob is approved and receives fund shares, but has never held the
 *      stablecoin → an LP funds the vault → Bob exits in ONE transaction,
 *      which also opens his stablecoin trustline (CAP-73) → the issuer
 *      freezes Bob and the network refuses his next exit → the vault redeems at the
 *      issuer's desk at T+1 (one minute on testnet) → the LP withdraws with
 *      a profit;
 *   4. prints an explorer link for every transaction.
 *
 * Pass `--markdown` to also print the transactions as a Markdown table.
 */
import { errorText } from "@spillway/contracts/patience";
import { Asset, Operation } from "@stellar/stellar-sdk";
import { freshActor } from "./lib/accounts.ts";
import { CLASSIC_CONTRACTS } from "./lib/artifacts.ts";
import {
  connectClassic,
  deployClassicStack,
  FUND_CODE,
  SAC_ERRORS,
  STABLECOIN_CODE,
  trustlineBalance,
} from "./lib/classic.ts";
import { say, summary, waitUntil } from "./lib/demo.ts";
import { amount, heading, SPLP_DECIMALS } from "./lib/format.ts";
import { DEFAULT_FUND_APY_BPS, DEFAULT_GATE_BPS, DEFAULT_VAULT_PARAMS, ensureWasm, fundAsset, ONE } from "./lib/stack.ts";
import { expectRefusal, Journal, send, sendClassic, sendRefused } from "./lib/tx.ts";

/** T+1 compressed to one minute, so the whole demo runs in a few minutes. */
const SETTLEMENT_DELAY = 60n;

/** The LP keeps 1,000 of it, to show that a plain ctUSD payment to Bob fails. */
const LP_FAUCET = 21_000n * ONE;
const LP_DEPOSIT = 20_000n * ONE;
const SUBSCRIPTION = 100_000n * ONE;
/** The shares Alice transfers to Bob; Bob sells `EXIT_SHARES` of them and is frozen with the rest. */
const TRANSFER_SHARES = 6_000n * ONE;
const EXIT_SHARES = 5_000n * ONE;
/** `VaultError::NotEligible`. */
const NOT_ELIGIBLE = 2;

async function main(): Promise<void> {
  const started = Date.now();
  const journal = new Journal();
  say(heading("Spillway: instant exits for classic regulated assets (Stellar testnet)"));
  say("Some tokenized funds on Stellar are not contract tokens but classic assets: the issuer");
  say("approves each holder's trustline and can freeze it. This check runs the same vault on one.");
  say("Every step is a real testnet transaction. The fund share dGOV, its issuer and redemption");
  say("desk, its NAV feeds and the ctUSD stablecoin are SIMULATED. The vault is the product.");

  // 1. Accounts ------------------------------------------------------------
  say(heading("1/8  Six throwaway accounts, funded by Friendbot"));
  const [issuer, administrator, lp, alice, bob, keeper] = await Promise.all([
    freshActor("admin"),
    freshActor("administrator"),
    freshActor("lp"),
    freshActor("alice"),
    freshActor("bob"),
    freshActor("keeper"),
  ]);
  for (const [actor, role] of [
    [issuer, "simulated fund issuer's operator, publishes the fund's NAV"],
    [administrator, "simulated fund administrator: runs the second NAV feed"],
    [lp, "liquidity provider"],
    [alice, "fund investor"],
    [bob, "receives fund shares, has never held the stablecoin"],
    [keeper, "keeper: anyone can run the vault's keeper calls"],
  ] as const) {
    say(`  ${actor.name.padEnd(13)} ${actor.address}  (${role})`);
  }

  // 2. Assets and contracts --------------------------------------------------
  say(heading("2/8  A regulated classic asset, a classic stablecoin and a Spillway vault"));
  const wasm = await ensureWasm(journal, issuer, CLASSIC_CONTRACTS);
  const { contracts: ids, issuers } = await deployClassicStack(journal, issuer, wasm, {
    settlementDelay: SETTLEMENT_DELAY,
    gateBps: DEFAULT_GATE_BPS,
    vaultParams: DEFAULT_VAULT_PARAMS,
    selfAuthorize: true,
    administrator,
  });
  const [asIssuer, asLp, asAlice, asBob, asKeeper] = await Promise.all([
    connectClassic(ids, issuer),
    connectClassic(ids, lp),
    connectClassic(ids, alice),
    connectClassic(ids, bob),
    connectClassic(ids, keeper),
  ]);
  const stablecoin = new Asset(STABLECOIN_CODE, issuers.usd);
  const standard = (await asKeeper.vault.fund_standard()).result;
  say(`  The vault reads the fund's kind from its address: ${standard.tag}. No setting to get wrong.`);

  // 3. The fund is gated ---------------------------------------------------
  say(heading("3/8  Only accounts the issuer approved can hold the fund"));
  await send(
    journal,
    "Alice takes 100,000 ctUSD from the faucet (which opens her trustline)",
    await asAlice.faucet.faucet({ to: alice.address, amount: SUBSCRIPTION }),
  );
  await send(
    journal,
    "Alice is approved as a dGOV holder (simulated KYC)",
    await asAlice.desk.self_authorize({ account: alice.address }),
  );
  const { result: shares } = await send(
    journal,
    "Alice subscribes 100,000 ctUSD at the fund's desk",
    await asAlice.desk.subscribe({ investor: alice.address, amount: SUBSCRIPTION }),
  );
  say(`  Alice owns ${amount(shares)} ${FUND_CODE}. Bob opens a ${FUND_CODE} trustline, which the issuer has not approved:`);
  await sendClassic(
    journal,
    "Bob opens a dGOV trustline (not approved yet)",
    bob,
    Operation.changeTrust({ asset: new Asset(FUND_CODE, issuers.fund) }),
  );
  say("  Alice cannot send him any: the asset itself refuses (simulated only, nothing is sent):");
  const toBob = { from: alice.address, to: bob.address, amount: TRANSFER_SHARES };
  const notApproved = await expectRefusal(() => asAlice.fund.transfer(toBob), SAC_ERRORS);
  if (!notApproved.includes("#11")) throw new Error(`expected an unapproved holder, got ${notApproved}`);
  say(`    ✖ ${notApproved}`);
  await send(journal, "Bob is approved as a dGOV holder (simulated KYC)", await asBob.desk.self_authorize({ account: bob.address }));
  await send(journal, `Alice transfers ${amount(TRANSFER_SHARES)} dGOV to Bob`, await asAlice.fund.transfer(toBob));

  // 4. LP deposit ----------------------------------------------------------
  say(heading("4/8  A liquidity provider funds the vault"));
  await send(journal, "LP takes 21,000 ctUSD from the faucet", await asLp.faucet.faucet({ to: lp.address, amount: LP_FAUCET }));
  const { result: lpShares } = await send(
    journal,
    "LP deposits 20,000 ctUSD into the vault",
    await asLp.vault.deposit({ assets: LP_DEPOSIT, receiver: lp.address, from: lp.address, operator: lp.address }),
  );
  say(`  The LP receives ${amount(lpShares, 2, SPLP_DECIMALS)} spLP vault shares.`);

  // 5. The exit opens the trustline ------------------------------------------
  say(heading("5/8  Bob exits, in a stablecoin he has never held, in one transaction"));
  if ((await trustlineBalance(bob.address, stablecoin)) !== undefined) throw new Error("Bob already has a ctUSD trustline");
  say("  Bob has no ctUSD trustline: the LP, who holds ctUSD, cannot send him any (simulated only):");
  const payBob = { from: lp.address, to: bob.address, amount: ONE };
  const noTrustline = await expectRefusal(() => asLp.usd.transfer(payBob), SAC_ERRORS);
  if (!noTrustline.includes("#13")) throw new Error(`expected a missing trustline, got ${noTrustline}`);
  say(`    ✖ ${noTrustline}`);
  const quote = (await asBob.vault.quote_exit({ shares: EXIT_SHARES })).result;
  say(`  Quote for ${amount(EXIT_SHARES)} dGOV at NAV ${amount(quote.nav, 7)}:`);
  say(`    value ${amount(quote.gross)} ctUSD − fee ${amount(quote.fee)} ctUSD (0.20%) = payout ${amount(quote.payout)} ctUSD`);
  await send(
    journal,
    "Bob sells 5,000 dGOV to the vault (instant_exit, opens his ctUSD trustline)",
    await asBob.vault.instant_exit({ holder: bob.address, shares: EXIT_SHARES, min_out: quote.payout }),
  );
  const received = await trustlineBalance(bob.address, stablecoin);
  if (received !== quote.payout) throw new Error(`Bob's ctUSD trustline holds ${String(received)}, expected ${quote.payout}`);
  say(`  That one transaction, with one signature from Bob, took the shares, opened his ctUSD`);
  say(`  trustline (CAP-73 trust) and paid ${amount(received)} ctUSD into it. Open the link above to see it.`);

  // 6. Freeze --------------------------------------------------------------
  say(heading("6/8  The issuer keeps control: a frozen holder cannot exit"));
  const left = TRANSFER_SHARES - EXIT_SHARES;
  const late = await asBob.vault.instant_exit({ holder: bob.address, shares: left, min_out: 0n });
  await late.sign();
  say(`  Bob signs an exit for his last ${amount(left)} dGOV. Before it reaches the network:`);
  await send(
    journal,
    "the issuer freezes Bob (desk.set_holder_authorized false)",
    await asIssuer.desk.set_holder_authorized({ account: bob.address, authorized: false }),
  );
  say(`      ${await sendRefused(journal, "Bob's exit, sent now: refused on chain", late, NOT_ELIGIBLE)}`);

  // 7. Redemption at the issuer ---------------------------------------------
  say(heading("7/8  The vault redeems the shares with the issuer, on the fund's own schedule"));
  const { result: requestId } = await send(
    journal,
    "keeper sends the vault's dGOV to the desk (submit_redemptions)",
    await asKeeper.vault.submit_redemptions(),
  );
  const request = (await asKeeper.desk.request({ id: requestId })).result;
  if (!request) throw new Error(`desk request ${requestId} not found`);
  say(`  The desk settles at T+${SETTLEMENT_DELAY}s (T+1 day on a real fund). Waiting for the ledger clock…`);
  await waitUntil(Number(request.ready_at));
  const { result: nav } = await send(
    journal,
    "issuer publishes the next NAV (4% a year, accrued)",
    await asIssuer.oracle.publish_accrued({ asset: fundAsset(ids), apy_bps: DEFAULT_FUND_APY_BPS, publisher: issuer.address }),
  );
  const { result: paid } = await send(
    journal,
    "keeper collects the redemption (settle)",
    await asKeeper.vault.settle({ id: requestId }),
  );
  say(`  The desk paid ${amount(paid, 7)} ctUSD for ${amount(EXIT_SHARES)} dGOV at NAV ${amount(nav, 7)}.`);

  // 8. LP withdrawal -------------------------------------------------------
  say(heading("8/8  The LP withdraws with a profit"));
  const allShares = (await asLp.vault.balance({ account: lp.address })).result;
  const { result: withdrawn } = await send(
    journal,
    "LP redeems all its spLP",
    await asLp.vault.redeem({ shares: allShares, receiver: lp.address, owner: lp.address, operator: lp.address }),
  );
  const profit = withdrawn - LP_DEPOSIT;
  const fundYield = paid - quote.gross;
  if (profit <= 0n) throw new Error(`the LP made no profit: withdrew ${withdrawn}`);
  say(`  Deposited ${amount(LP_DEPOSIT)} ctUSD, withdrew ${amount(withdrawn, 7)} ctUSD: profit ${amount(profit, 7)} ctUSD`);
  say(`    = exit fee ${amount(quote.fee)} ctUSD + fund yield ${amount(fundYield, 7)} ctUSD, less rounding in the vault's favour`);

  summary(
    [
      { label: `${FUND_CODE} (SAC)`, id: ids.fund, simulated: true },
      { label: `${STABLECOIN_CODE} (SAC)`, id: ids.usd, simulated: true },
      ...CLASSIC_CONTRACTS.map(({ key, label, simulated }) => ({ label, id: ids[key], simulated })),
    ],
    journal,
    started,
  );
}

main().catch((error: unknown) => {
  console.error(`\n✖ Check failed: ${errorText(error)}`);
  console.error("  Testnet can be slow or briefly unavailable: running `npm run check:classic` again usually works.");
  process.exitCode = 1;
});
