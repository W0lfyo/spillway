//! Instant exits: pricing, eligibility, NAV guards, caps, liquidity, pause.

use integration_tests::{default_params, SpillwayEnv, DAY, ONE};
use soroban_sdk::{testutils::Address as _, Address, Error, InvokeError};
use spillway_vault::{VaultError, VaultParams};

fn err<T>(e: VaultError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A vault with 200,000 tUSD of liquidity and a holder of 300,000 shares.
fn setup() -> (SpillwayEnv, Address) {
    let env = SpillwayEnv::new();
    env.lp(200_000 * ONE);
    let holder = env.holder(300_000 * ONE);
    (env, holder)
}

#[test]
fn quote_matches_the_exit() {
    let (env, holder) = setup();
    let quote = env.vault.quote_exit(&(1_000 * ONE));
    assert_eq!(quote.shares, 1_000 * ONE);
    assert_eq!(quote.nav, ONE);
    assert_eq!(quote.gross, 1_000 * ONE);
    assert_eq!(quote.fee, 2 * ONE);
    assert_eq!(quote.payout, 998 * ONE);
    let paid = env.vault.instant_exit(&holder, &(1_000 * ONE), &0);
    assert_eq!(paid, quote.payout);
    assert_eq!(env.fund.balance(&holder), 299_000 * ONE);
}

#[test]
fn fee_rounds_up_for_the_vault() {
    let (env, _) = setup();
    // 1 unit at 0.20% is a fraction of a unit: the fee is still 1.
    let quote = env.vault.quote_exit(&1_000);
    assert_eq!(quote.fee, 2);
    let quote = env.vault.quote_exit(&1);
    assert_eq!((quote.gross, quote.fee, quote.payout), (1, 1, 0));
}

#[test]
fn zero_or_dust_exit_is_rejected() {
    let (env, holder) = setup();
    assert_eq!(env.vault.try_quote_exit(&0), err(VaultError::InvalidAmount));
    assert_eq!(
        env.vault.try_instant_exit(&holder, &0, &0),
        err(VaultError::InvalidAmount)
    );
    // One unit pays nothing after the fee.
    assert_eq!(
        env.vault.try_instant_exit(&holder, &1, &0),
        err(VaultError::InvalidAmount)
    );
}

#[test]
fn exit_needs_the_holders_auth() {
    let (env, holder) = setup();
    env.e.set_auths(&[]);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_err());
}

#[test]
fn ineligible_holder_is_rejected() {
    let (env, holder) = setup();
    env.kyc.set_verified(&holder, &false);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NotEligible)
    );
    // An account that never passed KYC holds nothing and is rejected too.
    let stranger = Address::generate(&env.e);
    assert_eq!(
        env.vault.try_instant_exit(&stranger, &ONE, &0),
        err(VaultError::NotEligible)
    );
}

#[test]
fn slippage_guard() {
    let (env, holder) = setup();
    let quote = env.vault.quote_exit(&(1_000 * ONE));
    assert_eq!(
        env.vault
            .try_instant_exit(&holder, &(1_000 * ONE), &(quote.payout + 1)),
        err(VaultError::SlippageExceeded)
    );
}

#[test]
fn stale_nav_blocks_exits() {
    let (env, holder) = setup();
    env.advance(26 * 3_600 + 1);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavStale)
    );
    // A fresh NAV reopens exits.
    env.pass_days(1);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
}

#[test]
fn weekends_do_not_age_the_nav() {
    // Every scenario starts on a Monday; go to Friday 18:00 UTC, when the
    // issuer publishes its last NAV of the week.
    let (env, holder) = setup();
    let lp = env.lp(1_000 * ONE);
    env.pass_days(3);
    env.advance(DAY + 18 * 3_600);
    env.publish_both(env.nav());
    env.vault.instant_exit(&holder, &(1_000 * ONE), &0);

    // Sunday 23:59, 54 hours later: exits and LP withdrawals are still open.
    env.advance(53 * 3_600 + 59 * 60);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
    assert!(env.vault.max_withdraw(&lp) > 0);

    // 6 hours of Friday and 20 of Monday make 26: open until Monday 20:00.
    env.advance(60 + 20 * 3_600);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
    env.advance(1);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavStale)
    );
    assert_eq!(env.vault.max_withdraw(&lp), 0);
}

#[test]
fn a_nav_published_on_a_weekend_ages_from_monday() {
    let (env, holder) = setup();
    env.pass_days(5);
    env.advance(12 * 3_600);
    env.publish_both(env.nav()); // Saturday, noon
    env.advance(36 * 3_600 + 26 * 3_600); // Tuesday, 02:00
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
    env.advance(1);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavStale)
    );
}

#[test]
fn nav_jump_blocks_exits() {
    let (env, holder) = setup();
    env.advance(60);
    // Both feeds agree on the new NAV: only the jump guard objects.
    env.publish_both(ONE * 101 / 100);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavJump)
    );
    // Daily accrual (about 0.01%) is well within the 0.5% guard.
    env.pass_days(1);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
}

#[test]
fn caps_per_tx_holder_and_day() {
    let (env, holder) = setup();
    assert_eq!(
        env.vault.try_instant_exit(&holder, &(50_000 * ONE + 1), &0),
        err(VaultError::TxCapExceeded)
    );

    env.vault.set_params(&VaultParams {
        max_exit_per_holder_per_day: 60_000 * ONE,
        max_exit_per_day: 70_000 * ONE,
        ..default_params()
    });
    env.vault.instant_exit(&holder, &(50_000 * ONE), &0);
    assert_eq!(env.vault.exit_capacity(&holder), 10_000 * ONE);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &(10_001 * ONE), &0),
        err(VaultError::HolderCapExceeded)
    );

    let other = env.holder(50_000 * ONE);
    assert_eq!(
        env.vault.try_instant_exit(&other, &(20_001 * ONE), &0),
        err(VaultError::DailyCapExceeded)
    );
    env.vault.instant_exit(&other, &(20_000 * ONE), &0);

    // Caps reset on the next UTC day.
    env.pass_days(1);
    assert_eq!(env.vault.exit_capacity(&holder), 50_000 * ONE);
    assert!(env
        .vault
        .try_instant_exit(&holder, &(40_000 * ONE), &0)
        .is_ok());
}

#[test]
fn exits_only_use_free_liquidity() {
    let env = SpillwayEnv::new();
    env.lp(1_000 * ONE);
    let holder = env.holder(10_000 * ONE);
    assert_eq!(env.vault.exit_capacity(&holder), 1_000 * ONE);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &(1_010 * ONE), &0),
        err(VaultError::InsufficientLiquidity)
    );
    assert!(env
        .vault
        .try_instant_exit(&holder, &(1_002 * ONE), &0)
        .is_ok());
}

#[test]
fn pause_stops_exits_and_unpause_resumes() {
    let (env, holder) = setup();
    env.vault.pause(&env.guardian);
    assert!(env.vault.paused());
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_err());
    env.vault.unpause(&env.issuer);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
}

#[test]
fn only_admin_or_guardian_can_pause() {
    let (env, _) = setup();
    let stranger = Address::generate(&env.e);
    assert_eq!(
        env.vault.try_pause(&stranger),
        Err(Ok(VaultError::Unauthorized.into()))
    );
    env.vault.pause(&env.issuer);
    assert!(env.vault.paused());
}

#[test]
fn exit_moves_shares_in_and_cash_out() {
    let (env, holder) = setup();
    let cash = env.vault_cash();
    env.vault.instant_exit(&holder, &(10_000 * ONE), &0);
    assert_eq!(env.vault_cash(), cash - 9_980 * ONE);
    assert_eq!(env.fund.balance(&env.vault.address), 10_000 * ONE);
    assert_eq!(env.vault.fund_exposure(), 10_000 * ONE);
}
