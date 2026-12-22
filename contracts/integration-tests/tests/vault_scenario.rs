//! The full Spillway scenario across every contract:
//! LP deposit → holder instant exit → submit to the desk → T+1 → settle →
//! LP withdraws with a profit (exit fee plus fund yield).

use integration_tests::{SpillwayEnv, ONE};

#[test]
fn lp_earns_the_exit_fee_and_the_fund_yield() {
    let env = SpillwayEnv::new();

    // 1. An LP deposits 100,000 tUSD.
    let lp = env.lp(100_000 * ONE);
    assert_eq!(env.vault.total_assets(), 100_000 * ONE);

    // 2. A holder of 200,000 fund shares sells 20,000 of them at once, at
    //    NAV 1.0 minus the 0.20% fee.
    let holder = env.holder(200_000 * ONE);
    let quote = env.vault.quote_exit(&(20_000 * ONE));
    assert_eq!(quote.gross, 20_000 * ONE);
    assert_eq!(quote.fee, 40 * ONE);
    let paid = env
        .vault
        .instant_exit(&holder, &(20_000 * ONE), &quote.payout);
    assert_eq!(paid, 19_960 * ONE);
    assert_eq!(env.usd.balance(&holder), 19_960 * ONE);
    assert_eq!(env.fund.balance(&env.vault.address), 20_000 * ONE);
    // The vault holds 80,040 in cash + 20,000 at NAV. The 40 of fee is
    // released to the LPs over the settlement delay.
    assert_eq!(env.vault.locked_fees(), 40 * ONE);
    assert_eq!(env.vault.total_assets(), 100_000 * ONE);

    // 3. A keeper sends the shares to the desk (gate: 10% of 200,000).
    let id = env.vault.submit_redemptions();
    assert_eq!(env.fund.balance(&env.vault.address), 0);
    assert_eq!(env.vault.fund_exposure(), 20_000 * ONE);
    assert_eq!(env.vault.total_assets(), 100_000 * ONE);

    // 4. T+1: the issuer publishes the next NAV.
    let nav = env.pass_days(1);
    assert!(nav > ONE);

    // 5. The keeper collects the redemption at the new NAV.
    let received = env.vault.settle(&id);
    let fund_yield = received - 20_000 * ONE;
    assert!(fund_yield > 0, "the fund paid its yield: {fund_yield}");
    assert_eq!(env.vault.fund_exposure(), 0);
    assert_eq!(env.vault_cash(), 80_040 * ONE + received);

    // 6. The LP redeems every share and gets back more than it deposited.
    let shares = env.vault.balance(&lp);
    assert_eq!(env.vault.max_redeem(&lp), shares);
    let out = env.vault.redeem(&shares, &lp, &lp, &lp);
    let profit = out - 100_000 * ONE;
    let expected = 40 * ONE + fund_yield;
    assert!(
        (expected - profit).abs() <= 1,
        "profit {profit}, expected fee + yield {expected}"
    );
    assert_eq!(env.vault.total_supply(), 0);
}
