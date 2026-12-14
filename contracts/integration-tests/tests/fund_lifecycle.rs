//! Cross-contract scenarios of the simulated fund environment:
//! subscribe → redeem → settle, KYC gating, and the daily redemption gate
//! that makes a holder wait (the problem Spillway solves).

use integration_tests::{FundEnv, DAY, ONE};
use redemption_desk::DeskError;
use soroban_sdk::{testutils::Address as _, Address};

#[test]
fn subscribe_redeem_settle() {
    let env = FundEnv::new();

    // A fresh testnet account self-verifies (simulated KYC) and uses the faucet.
    env.kyc.set_self_verify_enabled(&true);
    let alice = Address::generate(&env.e);
    env.kyc.self_verify(&alice);
    env.usd.faucet(&alice, &(10_000 * ONE));

    // Subscribe at NAV 1.0.
    let shares = env.desk.subscribe(&alice, &(10_000 * ONE));
    assert_eq!(shares, 10_000 * ONE);
    assert_eq!(env.fund.total_supply(), 10_000 * ONE);

    // A month of daily NAVs at 4% a year.
    let nav = env.pass_days(30);
    assert!(nav > ONE && nav < 10_040_000, "nav after 30 days: {nav}");
    // The fund earns the yield on its cash.
    env.top_up_reserve(100 * ONE);

    // Redeem 500 shares: the shares leave the wallet at once, the cash comes
    // T+1.
    let id = env.desk.request_redemption(&alice, &(500 * ONE));
    assert_eq!(env.fund.balance(&alice), 9_500 * ONE);
    assert_eq!(env.usd.balance(&alice), 0);
    assert_eq!(
        env.desk.try_settle(&id),
        Err(Ok(DeskError::NotReady.into()))
    );

    // T+1: the issuer publishes the new NAV and a keeper settles.
    let settle_nav = env.pass_days(1);
    assert!(settle_nav > nav);
    let payout = env.desk.settle(&id);

    assert_eq!(payout, 500 * settle_nav);
    assert_eq!(env.usd.balance(&alice), payout);
    assert!(payout > 500 * ONE, "the holder earned the fund's yield");
    assert_eq!(env.fund.total_supply(), 9_500 * ONE);
    assert_eq!(env.fund.balance(&env.desk.address), 0);
    assert!(env.desk.request(&id).unwrap().settled);
}

#[test]
fn shares_only_move_between_verified_accounts() {
    let env = FundEnv::new();
    let alice = env.verified_investor(1_000 * ONE);
    env.desk.subscribe(&alice, &(1_000 * ONE));

    // There is no market: an unverified buyer cannot receive the shares...
    let buyer = Address::generate(&env.e);
    assert!(env.fund.try_transfer(&alice, &buyer, &ONE).is_err());
    // ...nor subscribe.
    env.usd.faucet(&buyer, &ONE);
    assert!(env.desk.try_subscribe(&buyer, &ONE).is_err());

    // Between two verified accounts the transfer works.
    let bob = env.verified_investor(0);
    env.fund.transfer(&alice, &bob, &ONE);
    assert_eq!(env.fund.balance(&bob), ONE);

    // Revoking KYC freezes the way out through a transfer as well.
    env.kyc.set_verified(&bob, &false);
    let carol = env.verified_investor(0);
    assert!(env.fund.try_transfer(&bob, &carol, &ONE).is_err());
}

#[test]
fn daily_gate_makes_a_large_holder_wait_days() {
    let env = FundEnv::new();
    // A whale holds 80% of the fund; the rest is spread.
    let whale = env.verified_investor(8_000 * ONE);
    let others = env.verified_investor(2_000 * ONE);
    env.desk.subscribe(&whale, &(8_000 * ONE));
    env.desk.subscribe(&others, &(2_000 * ONE));

    // The whale wants out of everything. The gate lets 10% of the supply
    // through per day, so the issuer's own window takes many days.
    let mut days = 0;
    let mut requested = 0;
    let mut ids = std::vec::Vec::new();
    while requested < 8_000 * ONE {
        let room = env.desk.gate_remaining();
        let ask = room.min(8_000 * ONE - requested);
        if ask > 0 {
            ids.push(env.desk.request_redemption(&whale, &ask));
            requested += ask;
        }
        if requested < 8_000 * ONE {
            // The gate is closed for today.
            assert_eq!(
                env.desk.try_request_redemption(&whale, &ONE),
                Err(Ok(DeskError::GateExceeded.into()))
            );
        }
        days += 1;
        env.pass_days(1);
        // Settle whatever matured.
        for id in &ids {
            if !env.desk.request(id).unwrap().settled {
                let _ = env.desk.try_settle(id);
            }
        }
        env.top_up_reserve(10 * ONE);
        assert!(days < 60, "gate never let the whale out");
    }
    assert!(days >= 8, "a 10% gate cannot release 80% in {days} days");
}

#[test]
fn settlement_waits_for_issuer_nav() {
    let env = FundEnv::new();
    let alice = env.verified_investor(100 * ONE);
    env.desk.subscribe(&alice, &(100 * ONE));
    let id = env.desk.request_redemption(&alice, &(5 * ONE));

    // A day passes but the issuer publishes no NAV: no settlement at a stale
    // price.
    env.advance(DAY);
    assert_eq!(
        env.desk.try_settle(&id),
        Err(Ok(DeskError::NavNotUpdated.into()))
    );
    env.oracle.publish(&env.fund_asset(), &ONE, &env.issuer);
    assert_eq!(env.desk.settle(&id), 5 * ONE);
}
