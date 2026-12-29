//! LP side: the ERC-4626 interface priced with Spillway's accounting,
//! liquidity limits, the NAV guard on LP pricing, pause and admin.

use integration_tests::{default_params, SpillwayEnv, DAY, ONE};
use soroban_sdk::{testutils::Address as _, Address, Error, InvokeError};
use spillway_vault::{VaultError, VaultParams, DECIMALS_OFFSET};

fn err<T>(e: VaultError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// One whole spLP share: the stablecoin's 7 decimals plus the offset.
const SHARE: i128 = ONE * 10_i128.pow(DECIMALS_OFFSET);

#[test]
fn metadata() {
    let env = SpillwayEnv::new();
    assert_eq!(env.vault.decimals(), 7 + DECIMALS_OFFSET);
    assert_eq!(
        env.vault.symbol(),
        soroban_sdk::String::from_str(&env.e, "spLP")
    );
    assert_eq!(env.vault.query_asset(), env.usd.address);
    assert_eq!(env.vault.config().desk, env.desk.address);
    assert_eq!(env.vault.params(), default_params());
}

#[test]
fn first_deposit_mints_at_one_to_one() {
    let env = SpillwayEnv::new();
    assert_eq!(env.vault.preview_deposit(&(1_000 * ONE)), 1_000 * SHARE);
    let lp = env.lp(1_000 * ONE);
    assert_eq!(env.vault.balance(&lp), 1_000 * SHARE);
    assert_eq!(env.vault.total_assets(), 1_000 * ONE);
    assert_eq!(env.vault.convert_to_assets(&SHARE), ONE);
    assert_eq!(env.vault.convert_to_shares(&ONE), SHARE);
}

#[test]
fn mint_charges_rounded_up_assets() {
    let env = SpillwayEnv::new();
    env.lp(1_000 * ONE);
    let lp = Address::generate(&env.e);
    env.usd.faucet(&lp, &(100 * ONE));
    let preview = env.vault.preview_mint(&(10 * SHARE));
    let paid = env.vault.mint(&(10 * SHARE), &lp, &lp, &lp);
    assert_eq!(paid, preview);
    assert_eq!(env.vault.balance(&lp), 10 * SHARE);
    assert_eq!(env.usd.balance(&lp), 100 * ONE - paid);
}

#[test]
fn zero_amounts_are_rejected() {
    let env = SpillwayEnv::new();
    let lp = env.lp(1_000 * ONE);
    assert_eq!(
        env.vault.try_deposit(&0, &lp, &lp, &lp),
        err(VaultError::InvalidAmount)
    );
    assert_eq!(
        env.vault.try_mint(&0, &lp, &lp, &lp),
        err(VaultError::InvalidAmount)
    );
    assert_eq!(
        env.vault.try_withdraw(&0, &lp, &lp, &lp),
        err(VaultError::InvalidAmount)
    );
    assert_eq!(
        env.vault.try_redeem(&0, &lp, &lp, &lp),
        err(VaultError::InvalidAmount)
    );
}

#[test]
fn exit_fees_raise_the_share_price() {
    let env = SpillwayEnv::new();
    env.lp(100_000 * ONE);
    let before = env.vault.convert_to_assets(&SHARE);
    let holder = env.holder(100_000 * ONE);
    env.vault.instant_exit(&holder, &(10_000 * ONE), &0);
    // The fee (20 tUSD) is locked at first, then released evenly over the
    // desk's settlement delay, one day here.
    assert_eq!(env.vault.locked_fees(), 20 * ONE);
    assert_eq!(env.vault.convert_to_assets(&SHARE), before);
    env.advance(DAY / 4);
    assert_eq!(env.vault.locked_fees(), 15 * ONE);
    assert_eq!(env.vault.total_assets(), 100_005 * ONE);
    env.advance(DAY * 3 / 4);
    assert_eq!(env.vault.locked_fees(), 0);
    assert_eq!(env.vault.total_assets(), 100_020 * ONE);
    let after = env.vault.convert_to_assets(&SHARE);
    assert!(after > before, "{before} -> {after}");
    // A later LP pays the higher price: fewer shares for the same cash.
    assert!(env.vault.preview_deposit(&(1_000 * ONE)) < 1_000 * SHARE);
}

/// A large deposit just before an exit, withdrawn right after it, used to
/// take most of that exit's fee from the LPs who stay.
#[test]
fn a_last_second_lp_earns_no_fee() {
    let env = SpillwayEnv::new();
    let lp = env.lp(100_000 * ONE);
    let holder = env.holder(500_000 * ONE);

    let tourist = env.lp(900_000 * ONE);
    env.vault.instant_exit(&holder, &(50_000 * ONE), &0);
    let shares = env.vault.balance(&tourist);
    let out = env.vault.redeem(&shares, &tourist, &tourist, &tourist);
    assert_eq!(out, 900_000 * ONE);

    // The LP who stayed gets the whole fee: 0.20% of 50,000.
    env.pass_days(1);
    let value = env.vault.convert_to_assets(&env.vault.balance(&lp));
    assert!(value >= 100_100 * ONE - 1, "{value}");
}

#[test]
fn a_tiny_exit_does_not_hold_back_earlier_fees() {
    let env = SpillwayEnv::new();
    env.lp(100_000 * ONE);
    let holder = env.holder(100_000 * ONE);
    env.vault.instant_exit(&holder, &(10_000 * ONE), &0);
    env.advance(DAY / 2);
    assert_eq!(env.vault.locked_fees(), 10 * ONE);
    // A dust exit must not restart the day for the 10 tUSD still locked.
    env.vault.instant_exit(&holder, &1_000, &0);
    env.advance(DAY / 2);
    assert!(env.vault.locked_fees() < ONE / 100);
    // Two equal amounts, one half released, share the time left: 3/4 day.
    let env = SpillwayEnv::new();
    env.lp(100_000 * ONE);
    let holder = env.holder(100_000 * ONE);
    env.vault.instant_exit(&holder, &(10_000 * ONE), &0);
    env.advance(DAY / 2);
    env.vault.instant_exit(&holder, &(5_000 * ONE), &0);
    assert_eq!(env.vault.locked_fees(), 20 * ONE);
    env.advance(DAY * 3 / 4);
    assert_eq!(env.vault.locked_fees(), 0);
}

#[test]
fn withdraw_and_redeem_round_for_the_vault() {
    let env = SpillwayEnv::new();
    let lp = env.lp(1_000 * ONE);
    let holder = env.holder(1_000 * ONE);
    env.vault.instant_exit(&holder, &(100 * ONE), &0);

    let shares_for_10 = env.vault.preview_withdraw(&(10 * ONE));
    let burned = env.vault.withdraw(&(10 * ONE), &lp, &lp, &lp);
    assert_eq!(burned, shares_for_10);
    // Burned shares are worth at least the assets paid.
    assert!(env.vault.convert_to_assets(&burned) >= 10 * ONE - 1);

    let preview = env.vault.preview_redeem(&SHARE);
    assert_eq!(env.vault.redeem(&SHARE, &lp, &lp, &lp), preview);
}

#[test]
fn instant_lp_exits_are_capped_by_free_liquidity() {
    let env = SpillwayEnv::new();
    let lp = env.lp(10_000 * ONE);
    let holder = env.holder(10_000 * ONE);
    env.vault.instant_exit(&holder, &(6_000 * ONE), &0);
    let free = env.vault.free_liquidity();
    assert_eq!(free, 10_000 * ONE - 5_988 * ONE);
    assert_eq!(env.vault.max_withdraw(&lp), free);
    assert!(env.vault.max_redeem(&lp) < env.vault.balance(&lp));
    assert_eq!(
        env.vault.try_withdraw(&(free + 1), &lp, &lp, &lp),
        err(VaultError::InsufficientLiquidity)
    );
    let all = env.vault.balance(&lp);
    assert_eq!(
        env.vault.try_redeem(&all, &lp, &lp, &lp),
        err(VaultError::InsufficientLiquidity)
    );
    assert!(env.vault.try_withdraw(&free, &lp, &lp, &lp).is_ok());
}

#[test]
fn cannot_take_more_shares_than_owned() {
    let env = SpillwayEnv::new();
    let lp = env.lp(1_000 * ONE);
    env.lp(1_000 * ONE);
    let all = env.vault.balance(&lp);
    assert_eq!(
        env.vault.try_redeem(&(all + 1), &lp, &lp, &lp),
        err(VaultError::InsufficientShares)
    );
    assert_eq!(
        env.vault.try_withdraw(&(1_001 * ONE), &lp, &lp, &lp),
        err(VaultError::InsufficientShares)
    );
}

#[test]
fn deposit_needs_the_operators_auth() {
    let env = SpillwayEnv::new();
    let lp = Address::generate(&env.e);
    env.usd.faucet(&lp, &(10 * ONE));
    env.e.set_auths(&[]);
    assert!(env.vault.try_deposit(&(10 * ONE), &lp, &lp, &lp).is_err());
}

#[test]
fn stale_nav_freezes_lp_pricing_only_with_fund_exposure() {
    let env = SpillwayEnv::new();
    let lp = env.lp(10_000 * ONE);
    // No fund shares held: a stale NAV does not matter.
    env.advance(3 * 86_400);
    env.usd.faucet(&lp, &(10 * ONE));
    assert!(env.vault.try_deposit(&ONE, &lp, &lp, &lp).is_ok());

    // With fund shares held, LP pricing needs a valid NAV.
    env.pass_days(1);
    let holder = env.holder(1_000 * ONE);
    env.vault.instant_exit(&holder, &(100 * ONE), &0);
    // Friday's NAV: the weekend does not age it, Monday and Tuesday do.
    env.advance(4 * DAY);
    assert_eq!(env.vault.max_deposit(&lp), 0);
    assert_eq!(env.vault.max_withdraw(&lp), 0);
    assert_eq!(env.vault.max_redeem(&lp), 0);
    assert_eq!(env.vault.max_mint(&lp), 0);
    assert_eq!(
        env.vault.try_deposit(&ONE, &lp, &lp, &lp),
        err(VaultError::NavStale)
    );
    assert_eq!(
        env.vault.try_withdraw(&ONE, &lp, &lp, &lp),
        err(VaultError::NavStale)
    );
}

#[test]
fn leaving_with_cash_alone_takes_the_owner_and_cash_nobody_waits_for() {
    let env = SpillwayEnv::new();
    let small = env.lp(50 * ONE);
    let large = env.lp(9_950 * ONE);
    env.pass_days(1);
    let holder = env.holder(1_000 * ONE);
    env.vault.instant_exit(&holder, &(100 * ONE), &0);
    let shares = env.vault.balance(&large);
    let id = env.vault.request_withdraw(&large, &large, &shares);
    env.advance(4 * DAY);

    // All the cash is owed to the queue.
    let rest = env.vault.balance(&small);
    let leave = || env.vault.try_redeem_cash_only(&small, &small, &rest);
    assert_eq!(leave(), err(VaultError::ZeroAssets));
    env.usd.mint(&env.vault.address, &(200 * ONE), &env.issuer);
    env.vault.claim(&id);
    env.e.set_auths(&[]);
    assert!(leave().is_err());
    env.e.mock_all_auths();
    assert!(leave().is_ok());
    assert_eq!(env.vault.total_supply(), 0);
}

#[test]
fn pause_stops_deposits_but_not_withdrawals() {
    let env = SpillwayEnv::new();
    let lp = env.lp(1_000 * ONE);
    env.usd.faucet(&lp, &(10 * ONE));
    env.vault.pause(&env.guardian);
    assert_eq!(env.vault.max_deposit(&lp), 0);
    assert_eq!(env.vault.max_mint(&lp), 0);
    assert!(env.vault.try_deposit(&(10 * ONE), &lp, &lp, &lp).is_err());
    assert!(env.vault.try_mint(&SHARE, &lp, &lp, &lp).is_err());
    // LPs can always leave.
    assert_eq!(env.vault.withdraw(&(500 * ONE), &lp, &lp, &lp), 500 * SHARE);
}

#[test]
fn set_params_checks_bounds_and_admin() {
    let env = SpillwayEnv::new();
    let bad = [
        VaultParams {
            fee_bps: 201,
            ..default_params()
        },
        VaultParams {
            max_nav_age: 3_599,
            ..default_params()
        },
        VaultParams {
            max_nav_age: 7 * 86_400 + 1,
            ..default_params()
        },
        VaultParams {
            max_nav_jump_bps: 0,
            ..default_params()
        },
        VaultParams {
            max_nav_jump_bps: 501,
            ..default_params()
        },
        VaultParams {
            max_nav_divergence_bps: 0,
            ..default_params()
        },
        VaultParams {
            max_nav_divergence_bps: 501,
            ..default_params()
        },
        VaultParams {
            max_exit_per_tx: 0,
            ..default_params()
        },
        VaultParams {
            max_exit_per_tx: 300_000 * ONE,
            ..default_params()
        },
        VaultParams {
            max_exit_per_holder_per_day: 300_000 * ONE,
            ..default_params()
        },
        VaultParams {
            max_exit_per_day: -1,
            ..default_params()
        },
    ];
    for params in bad {
        assert_eq!(
            env.vault.try_set_params(&params),
            err(VaultError::InvalidParameter),
            "{params:?}"
        );
    }
    let good = VaultParams {
        fee_bps: 50,
        ..default_params()
    };
    env.vault.set_params(&good);
    assert_eq!(env.vault.params(), good);

    env.e.set_auths(&[]);
    assert!(env.vault.try_set_params(&default_params()).is_err());
}
