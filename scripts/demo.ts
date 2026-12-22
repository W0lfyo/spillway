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
 *      again and exits at once → the vault redeems through the token's own
 *      `redeem` → the issuer burns the shares and pays with a plain transfer
 *      → anyone passes the payment on to the vault → the LP withdraws with a
 *      profit;
 *   4. prints an explorer link for every transaction.
 *
 * When a mainnet or NAV source does not answer, it says so and goes on (see
 * `readOfficialNavs`). Pass `--markdown` to also print the transactions as a
 * Markdown table. `npm run check:sep57` and `npm run check:classic` run the
 * same vault contract against the two other kinds of fund share.
 */
import { freshActor } from "./lib/accounts.ts";
import { SPIKO_CONTRACTS } from "./lib/artifacts.ts";
import { say, summary, waitUntil } from "./lib/demo.ts";
import { withTimeout } from "./lib/network.ts";
import { errorText } from "./lib/errors.ts";
import { amount, heading, SPLP_DECIMALS } from "./lib/format.ts";
import { DEFAULT_VAULT_PARAMS, ensureWasm, ONE } from "./lib/stack.ts";
import { mainnetExplorer } from "./lib/spiko.ts";
import {
  connectOurs,
  connectSpiko,
  DEFAULT_SHORTFALL_BPS,
  deploySpikoStack,
  ensureSpikoBytecode,
  FUND_CODE,
  mainnetWasmHash,
  readOfficialNavs,
  ROLE,
  SHARE,
  SHARE_DECIMALS,
  SPIKO_BYTECODE,
  STABLECOIN_CODE,
} from "./lib/spiko-stack.ts";
import { expectRefusal, Journal, send, sendRefused } from "./lib/tx.ts";

/** Usual payment delay the adapter reports: T+1 compressed to one minute. */
const SETTLEMENT_DELAY = 60n;

const LP_DEPOSIT = 20_000n * ONE;
const HOLDER_SHARES = 100_000n * SHARE;
const EXIT_SHARES = 5_000n * SHARE;
/** `VaultError::NotEligible`. */
const NOT_ELIGIBLE = 2;

const shares = (value: bigint) => `${amount(value, 2, SHARE_DECIMALS)} ${FUND_CODE}`;
const euros = (value: bigint, minFraction = 2) => `${amount(value, minFraction)} ${STABLECOIN_CODE}`;

/** Compares the bytecode the demo deploys with the one eurSAFO runs on mainnet at this moment. */
async function compareWithMainnet(): Promise<void> {
  for (const { label, hash, mainnet } of Object.values(SPIKO_BYTECODE)) {
    const running = await withTimeout(mainnetWasmHash(mainnet), 10_000).catch(() => undefined);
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
  say(heading("1/8  What eurSAFO runs, and what it is worth"));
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
  say(heading("2/8  Five throwaway accounts, funded by Friendbot"));
  const [issuer, administrator, lp, holder, keeper] = await Promise.all([
    freshActor("issuer"),
    freshActor("administrator"),
    freshActor("lp"),
    freshActor("holder"),
    freshActor("keeper"),
  ]);
  for (const [actor, role] of [
    [issuer, "plays the issuer: approves holders, executes and pays redemptions"],
    [administrator, "runs the second NAV feed"],
    [lp, "liquidity provider"],
    [holder, "fund holder, has never held the stablecoin"],
    [keeper, "keeper: anyone can run the vault's keeper calls"],
  ] as const) {
    say(`  ${actor.name.padEnd(13)} ${actor.address}  (${role})`);
  }

  // 3. Contracts -----------------------------------------------------------
  say(heading("3/8  A fund on Spiko's bytecode, the adapter and the vault"));
  await ensureSpikoBytecode(journal, issuer);
  const wasm = await ensureWasm(journal, issuer, SPIKO_CONTRACTS);
  const ids = await deploySpikoStack(journal, issuer, wasm, {
    settlementDelay: SETTLEMENT_DELAY,
    maxShortfallBps: DEFAULT_SHORTFALL_BPS,
    vaultParams: DEFAULT_VAULT_PARAMS,
    administrator,
    navs,
  });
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
  say(heading("4/8  Only accounts the issuer approved can hold the fund"));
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
  say(heading("5/8  An LP funds the vault, and the issuer keeps control of who exits"));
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
  say(heading("6/8  The holder exits instantly, at the official NAV"));
  const quote = (await asHolder.vault.quote_exit({ shares: EXIT_SHARES })).result;
  say(`  Quote for ${shares(EXIT_SHARES)} at NAV ${amount(quote.nav, 6)}:`);
  say(`    value ${euros(quote.gross)} − fee ${euros(quote.fee)} (0.20%) = payout ${euros(quote.payout)}`);
  const { result: payout } = await send(
    journal,
    `holder sells ${shares(EXIT_SHARES)} to the vault (instant_exit)`,
    await asHolder.vault.instant_exit({ holder: holder.address, shares: EXIT_SHARES, min_out: quote.payout }),
  );
  say(`  The holder received ${euros(payout)} in one transaction, which also opened its ${STABLECOIN_CODE} trustline.`);

  // 7. Redemption at the issuer ---------------------------------------------
  say(heading("7/8  The vault redeems through the fund's own redeem function"));
  const { result: requestId } = await send(
    journal,
    `keeper sends the vault's ${FUND_CODE} to the issuer (submit_redemptions → token.redeem)`,
    await asKeeper.vault.submit_redemptions(),
  );
  const request = (await asKeeper.adapter.request({ id: requestId })).result;
  if (!request) throw new Error(`redemption ${requestId} not found`);
  const key = (await asKeeper.adapter.redemption_key({ id: requestId })).result;
  say("  The shares are with the redemption contract, which emitted its own REDEEM / INIT event.");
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
    await issuerEur.eur.transfer({ from: issuer.address, to: ids.adapter, amount: due }),
  );
  const { result: received } = await send(
    journal,
    "keeper passes the payment on to the vault (settle)",
    await asKeeper.vault.settle({ id: requestId }),
  );
  say(`  The vault received ${euros(received, 7)} for ${shares(request.shares)}.`);

  // 8. LP withdrawal -------------------------------------------------------
  say(heading("8/8  The LP withdraws with a profit"));
  const allShares = (await asLp.vault.balance({ account: lp.address })).result;
  const { result: withdrawn } = await send(
    journal,
    "LP redeems all its spLP",
    await asLp.vault.redeem({ shares: allShares, receiver: lp.address, owner: lp.address, operator: lp.address }),
  );
  const profit = withdrawn - LP_DEPOSIT;
  if (profit <= 0n) throw new Error(`the LP made no profit: withdrew ${withdrawn}`);
  say(`  Deposited ${euros(LP_DEPOSIT)}, withdrew ${euros(withdrawn, 7)}: profit ${euros(profit, 7)},`);
  say(`  the exit fee of ${euros(quote.fee, 7)} less rounding in the vault's favour. The NAV did not change here;`);
  say("  on a real fund the LP also earns the fund's yield until the payment.");

  summary(
    [
      ...Object.entries(SPIKO_BYTECODE).map(([key_, { label }]) => ({
        label: `Spiko's ${label}`,
        id: ids[key_ as keyof typeof SPIKO_BYTECODE],
        simulated: true,
      })),
      { label: `${STABLECOIN_CODE} (SAC)`, id: ids.eur, simulated: true },
      ...SPIKO_CONTRACTS.map(({ key: key_, label, simulated }) => ({ label, id: ids[key_], simulated })),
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
