//! When the fund's NAV falls, on worked examples: who bears the loss, what a
//! queued withdrawal is worth, and which falls stop exits. Random falls run in
//! the property tests (`vault_props.rs`) and the fuzzer.
//!
//! The usual fall is 0.50%, the most that Spiko's prospectus allows on a day
//! of heavy redemptions (swing pricing, `docs/ECONOMICS.md`). It is more
//! than the 0.20% exit fee, and exactly the default jump guard.

use integration_tests::{default_params, SpillwayEnv, DAY, ONE};
use proptest::prelude::*;
use soroban_sdk::{testutils::Address as _, Address, Error, InvokeError};
use spillway_vault::{VaultError, VaultParams, SHORTFALL_DUST};

fn err<T>(e: VaultError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// NAV 1.0 lowered by 0.50%.
const ADJUSTED: i128 = ONE * 995 / 1_000;

/// LPs with 60,000 and 40,000 tUSD in the vault, which has just bought 50,000
/// fund shares at NAV 1.0 for 49,900. Returns the two LPs and the holder.
fn after_exit() -> (SpillwayEnv, Address, Address, Address) {
    let env = SpillwayEnv::new();
    let large = env.lp(60_000 * ONE);
    let small = env.lp(40_000 * ONE);
    let holder = env.holder(500_000 * ONE);
    assert_eq!(
        env.vault.instant_exit(&holder, &(50_000 * ONE), &0),
        49_900 * ONE
    );
    (env, large, small, holder)
}

/// The next day's NAV, on both feeds.
fn next_nav(env: &SpillwayEnv, nav: i128) {
    env.advance(DAY);
    env.publish_both(nav);
}

/// What `lp` gets for all its vault shares now.
fn leave(env: &SpillwayEnv, lp: &Address) -> i128 {
    env.vault.redeem(&env.vault.balance(lp), lp, lp, lp)
}

#[track_caller]
fn assert_close(value: i128, expected: i128) {
    assert!((value - expected).abs() <= 1, "{value}, not {expected}");
}

#[test]
fn lps_share_the_loss_in_proportion_to_their_shares() {
    let (env, large, small, _) = after_exit();
    let id = env.vault.submit_redemptions();
    next_nav(&env, ADJUSTED);
    assert_eq!(env.vault.settle(&id), 49_750 * ONE);

    // The fall costs 250 (0.50% of 50,000), the fee pays for 100 of it.
    assert_eq!(env.vault.total_assets(), 99_850 * ONE);
    // 150 of loss: 60% for one LP, 40% for the other.
    assert_close(leave(&env, &large), 59_910 * ONE);
    assert_close(leave(&env, &small), 39_940 * ONE);
}

#[test]
fn the_loss_shows_as_soon_as_the_nav_is_published() {
    let (env, large, _, _) = after_exit();
    env.vault.submit_redemptions();
    next_nav(&env, ADJUSTED);
    // Nothing is settled yet, and the LP share price has fallen already: an
    // LP who leaves now takes its part of the loss with it.
    assert_eq!(env.vault.total_assets(), 99_850 * ONE);
    let shares = env.vault.balance(&large);
    assert_close(env.vault.convert_to_assets(&shares), 59_910 * ONE);
}

#[test]
fn a_withdrawal_queued_before_the_fall_leaves_the_loss_to_the_lps_who_stay() {
    let (env, large, small, _) = after_exit();
    let request = env
        .vault
        .request_withdraw(&large, &large, &env.vault.balance(&large));
    assert_eq!(env.vault.queue_debt(), 60_000 * ONE);
    let redemption = env.vault.submit_redemptions();
    next_nav(&env, ADJUSTED);

    // The amount was fixed at the request: the debt does not follow the NAV.
    assert_eq!(env.vault.queue_debt(), 60_000 * ONE);
    assert_eq!(env.vault.total_assets(), 39_850 * ONE);
    assert_eq!(env.vault.try_claim(&request), err(VaultError::NotClaimable));

    env.vault.settle(&redemption);
    assert_eq!(env.vault.claim(&request), 60_000 * ONE);
    // The LP who stayed bears all of the 150.
    assert_close(leave(&env, &small), 39_850 * ONE);
}

#[test]
fn when_everyone_is_in_the_queue_the_last_ones_wait_and_no_newcomer_pays_the_loss() {
    let (env, large, small, _) = after_exit();
    let shares = |lp: &Address| env.vault.balance(lp);
    let first = env.vault.request_withdraw(&large, &large, &shares(&large));
    let last = env.vault.request_withdraw(&small, &small, &shares(&small));
    let redemption = env.vault.submit_redemptions();
    next_nav(&env, ADJUSTED);
    env.vault.settle(&redemption);

    // 100,000 owed, 99,850 left: nobody is there to bear the loss of 150.
    assert_eq!(env.vault.queue_debt(), 100_000 * ONE);
    assert_eq!(env.vault.total_assets(), 0);
    assert_eq!(env.vault.claim(&first), 60_000 * ONE);
    assert_eq!(env.vault.try_claim(&last), err(VaultError::NotClaimable));

    // A deposit would pay it, so the vault refuses deposits.
    let newcomer = Address::generate(&env.e);
    env.usd.faucet(&newcomer, &(2_000 * ONE));
    let amount = 1_000 * ONE;
    assert_eq!(env.vault.max_deposit(&newcomer), 0);
    assert_eq!(env.vault.max_mint(&newcomer), 0);
    assert_eq!(
        env.vault
            .try_deposit(&amount, &newcomer, &newcomer, &newcomer),
        err(VaultError::VaultShort)
    );
    assert_eq!(
        env.vault.try_mint(&amount, &newcomer, &newcomer, &newcomer),
        err(VaultError::VaultShort)
    );

    // A plain transfer of the missing 150, by anyone, pays the last one and
    // opens the vault again. The newcomer then keeps what it brings.
    env.usd.mint(&env.vault.address, &(150 * ONE), &env.issuer);
    assert_eq!(env.vault.claim(&last), 40_000 * ONE);
    env.vault.deposit(&amount, &newcomer, &newcomer, &newcomer);
    assert_close(leave(&env, &newcomer), amount);
}

/// The issuer rounds each payment down. When everyone is in the queue, one
/// missing unit must not close the vault.
#[test]
fn a_rounding_shortfall_does_not_stop_deposits() {
    for (missing, open) in [(SHORTFALL_DUST, true), (SHORTFALL_DUST + 1, false)] {
        let env = SpillwayEnv::new();
        let lp = env.lp(1_000 * ONE);
        let holder = env.holder(500_000 * ONE);
        env.vault.instant_exit(&holder, &(500 * ONE), &0);
        env.vault
            .request_withdraw(&lp, &lp, &env.vault.balance(&lp));
        let redemption = env.vault.submit_redemptions();
        env.pass_days(1);
        env.vault.settle(&redemption);
        // The vault now holds cash only: leave it what it owes, minus
        // `missing`.
        let spare = env.vault_cash() - env.vault.queue_debt() - env.vault.locked_fees();
        let out = spare + missing;
        env.usd.transfer(&env.vault.address, &env.issuer, &out);

        assert_eq!(env.vault.max_deposit(&holder) > 0, open);
        let newcomer = Address::generate(&env.e);
        env.usd.faucet(&newcomer, &ONE);
        let deposit = env.vault.try_deposit(&ONE, &newcomer, &newcomer, &newcomer);
        assert_eq!(deposit.is_ok(), open);
    }
}

#[test]
fn a_withdrawal_queued_after_the_fall_is_worth_the_new_nav() {
    let (env, large, small, _) = after_exit();
    let redemption = env.vault.submit_redemptions();
    next_nav(&env, ADJUSTED);
    let request = env
        .vault
        .request_withdraw(&large, &large, &env.vault.balance(&large));
    assert_close(env.vault.queue_debt(), 59_910 * ONE);

    env.vault.settle(&redemption);
    assert_close(env.vault.claim(&request), 59_910 * ONE);
    assert_close(leave(&env, &small), 39_940 * ONE);
}

#[test]
fn the_default_jump_guard_accepts_a_fall_of_half_a_percent_and_no_more() {
    let (env, _, _, holder) = after_exit();
    next_nav(&env, ADJUSTED);
    let quote = env.vault.quote_exit(&(1_000 * ONE));
    assert_eq!((quote.nav, quote.gross), (ADJUSTED, 995 * ONE));

    // One unit lower would have been refused.
    let (other, _, _, _) = after_exit();
    next_nav(&other, ADJUSTED - 1);
    assert_eq!(other.vault.try_quote_exit(&ONE), err(VaultError::NavJump));

    // When the adjustment ends, the NAV rises by 0.5025%: refused for that
    // day, accepted again from the next NAV.
    next_nav(&env, ONE);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavJump)
    );
    env.pass_days(1);
    assert!(env.vault.instant_exit(&holder, &ONE, &0) > 0);
}

#[test]
fn a_tighter_jump_guard_stops_exits_at_an_adjusted_nav() {
    let (env, _, _, holder) = after_exit();
    env.vault.set_params(&VaultParams {
        max_nav_jump_bps: 10,
        ..default_params()
    });
    // A normal day of a money-market fund, about 0.01%, passes.
    env.pass_days(1);
    env.vault.instant_exit(&holder, &ONE, &0);
    let nav = env.nav();
    next_nav(&env, nav * 995 / 1_000);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavJump)
    );
}

#[test]
fn a_large_fall_stops_exits_and_lp_pricing_until_the_shares_are_redeemed() {
    let (env, large, small, holder) = after_exit();
    let queued = env
        .vault
        .request_withdraw(&small, &small, &env.vault.balance(&small));
    let redemption = env.vault.submit_redemptions();
    next_nav(&env, ONE * 98 / 100);

    // Nobody trades on a NAV that fell by 2% in one day...
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavJump)
    );
    env.usd.faucet(&holder, &ONE);
    assert_eq!(
        env.vault.try_deposit(&ONE, &holder, &holder, &holder),
        err(VaultError::NavJump)
    );
    let shares = env.vault.balance(&large);
    assert_eq!(
        env.vault.try_redeem(&shares, &large, &large, &large),
        err(VaultError::NavJump)
    );
    assert_eq!(
        env.vault.try_request_withdraw(&large, &large, &shares),
        err(VaultError::NavJump)
    );
    assert_eq!(env.vault.max_redeem(&large), 0);

    // ...but a withdrawal queued before is paid, and the redemption settles.
    assert_eq!(env.vault.claim(&queued), 40_000 * ONE);
    assert_eq!(env.vault.settle(&redemption), 49_000 * ONE);
    // With cash only in the vault, the LP share price no longer needs a NAV.
    assert_close(leave(&env, &large), 59_100 * ONE);
}

proptest! {
    #![proptest_config(ProptestConfig { cases: 32, ..ProptestConfig::default() })]

    /// Whatever the deposits, the exit and the fall: the vault loses the fall
    /// of the shares it bought minus the fee, no more, and the LPs share that
    /// in proportion to what they put in.
    #[test]
    fn the_loss_is_the_fall_minus_the_fee(
        first in ONE..=200_000 * ONE,
        second in ONE..=200_000 * ONE,
        sold in 1_000..=50_000 * ONE,
        fall_bps in 1..=50_i128,
    ) {
        let env = SpillwayEnv::new();
        let lps = [(env.lp(first), first), (env.lp(second), second)];
        let deposits = first + second;
        let holder = env.holder(500_000 * ONE);
        prop_assume!(sold < deposits);
        let paid = env.vault.instant_exit(&holder, &sold, &0);

        let redemption = env.vault.submit_redemptions();
        let nav = ONE * (10_000 - fall_bps) / 10_000;
        next_nav(&env, nav);
        let received = env.vault.settle(&redemption);
        prop_assert_eq!(received, sold * nav / ONE);
        let assets = deposits - paid + received;
        prop_assert_eq!(env.vault.total_assets(), assets);

        let mut left = 0;
        for (lp, deposit) in &lps {
            let value = leave(&env, lp);
            let expected = assets * deposit / deposits;
            prop_assert!((value - expected).abs() <= 2, "{} instead of {}", value, expected);
            left += value;
        }
        prop_assert!(left <= assets);
    }
}
