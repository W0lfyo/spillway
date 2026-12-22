//! The vault with a Spiko fund, through the `spiko-adapter`: the holder rule
//! is a role in the issuer's permission manager, a redemption is the token's
//! `redeem`, and the issuer pays with a plain transfer. The fund share has 5
//! decimals and the stablecoin 7.

use integration_tests::{
    default_params,
    spiko::{SpikoEnv, Token, EURSAFO_NAV, SHARE},
    DAY, ONE,
};
use proptest::prelude::*;
use soroban_sdk::{testutils::Address as _, Address, Error, InvokeError};
use spiko_adapter::{AdapterError, AdapterSettings, SpikoAdapter, MAX_SHORTFALL_BPS};
use spillway_vault::{FundStandard, SpillwayVault, VaultError};

fn err<T>(e: impl Into<Error>) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A vault with 100,000 of liquidity that bought `shares` whole shares, and
/// the holder who sold them.
fn after_exit(shares: i128) -> (SpikoEnv, Address) {
    let env = SpikoEnv::new();
    env.lp(100_000 * ONE);
    let holder = env.holder(1_000_000 * SHARE);
    env.vault.instant_exit(&holder, &(shares * SHARE), &0);
    (env, holder)
}

#[test]
fn the_vault_asks_the_adapter_about_a_token_without_identity_verifier() {
    let env = SpikoEnv::new();
    assert_eq!(env.vault.fund_standard(), FundStandard::Adapter);
}

#[test]
fn an_exit_converts_five_decimal_shares_into_seven_decimal_stablecoin() {
    let env = SpikoEnv::new();
    env.lp(10_000 * ONE);
    let holder = env.holder(1_000 * SHARE);

    let quote = env.vault.quote_exit(&(1_000 * SHARE));
    // 1,000 shares at 1.020167, minus 0.20%.
    assert_eq!(quote.gross, 1_020 * ONE + 1_670_000);
    assert_eq!(quote.fee, 2 * ONE + 403_340);
    assert_eq!(quote.payout, quote.gross - quote.fee);

    let paid = env
        .vault
        .instant_exit(&holder, &(1_000 * SHARE), &quote.payout);
    assert_eq!(env.usd.balance(&holder), paid);
    assert_eq!(env.fund.balance(&env.vault.address), 1_000 * SHARE);
    // The fee is locked, so the LPs' assets have not moved.
    assert_eq!(env.vault.total_assets(), 10_000 * ONE);
}

#[test]
fn the_smallest_share_unit_still_has_a_price() {
    let env = SpikoEnv::new();
    let quote = env.vault.quote_exit(&1);
    // 0.00001 share is worth 0.0000102 in stablecoin.
    assert_eq!((quote.gross, quote.fee, quote.payout), (102, 1, 101));
}

#[test]
fn a_full_cycle_pays_the_holder_then_the_lp() {
    let env = SpikoEnv::new();
    let lp = env.lp(20_000 * ONE);
    let holder = env.holder(5_000 * SHARE);
    let quote = env.vault.quote_exit(&(5_000 * SHARE));
    env.vault
        .instant_exit(&holder, &(5_000 * SHARE), &quote.payout);

    // The redemption needs no signature: the vault authorizes the adapter's
    // pull of its shares, and the adapter calls `redeem` for itself.
    env.e.set_auths(&[]);
    let id = env.vault.submit_redemptions();
    env.e.mock_all_auths();
    assert_eq!(
        env.fund.balance(&env.redemption.address),
        5_000 * SHARE,
        "the shares are with the issuer"
    );
    assert_eq!(env.vault.fund_exposure(), 5_000 * SHARE);

    let supply = env.fund.total_supply();
    env.execute(id);
    assert_eq!(env.fund.total_supply(), supply - 5_000 * SHARE);
    env.pay(quote.gross);
    env.advance(DAY);
    env.e.set_auths(&[]);
    assert_eq!(env.vault.settle(&id), quote.gross);
    env.e.mock_all_auths();

    assert_eq!(env.usd.balance(&env.adapter.address), 0);
    assert_eq!(env.vault.fund_exposure(), 0);
    let shares = env.vault.balance(&lp);
    let withdrawn = env.vault.redeem(&shares, &lp, &lp, &lp);
    // The LP earns the whole fee, less one unit of rounding.
    assert_eq!(withdrawn, 20_000 * ONE + quote.fee - 1);
}

#[test]
fn a_holder_the_issuer_no_longer_accepts_cannot_exit() {
    let (env, holder) = after_exit(1_000);
    env.revoke(&holder);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &SHARE, &0),
        err(VaultError::NotEligible)
    );
    let stranger = Address::generate(&env.e);
    assert_eq!(
        env.vault.try_instant_exit(&stranger, &SHARE, &0),
        err(VaultError::NotEligible)
    );
    env.approve(&holder);
    env.vault.instant_exit(&holder, &SHARE, &0);
}

#[test]
fn exits_and_redemptions_stop_when_the_vault_or_the_adapter_is_not_approved() {
    let (env, holder) = after_exit(1_000);
    for account in [&env.vault.address, &env.adapter.address] {
        env.revoke(account);
        assert_eq!(
            env.vault.try_instant_exit(&holder, &SHARE, &0),
            err(VaultError::VaultNotAuthorized)
        );
        assert_eq!(
            env.vault.try_submit_redemptions(),
            err(VaultError::VaultNotAuthorized)
        );
        env.approve(account);
    }
    env.vault.submit_redemptions();
}

#[test]
fn a_request_closes_only_once_the_issuer_has_paid() {
    let (env, _) = after_exit(1_000);
    let id = env.vault.submit_redemptions();
    let expected = env.adapter.expected_payment(&id);
    assert_eq!(expected, SpikoEnv::value(1_000 * SHARE, EURSAFO_NAV));
    assert_eq!(env.adapter.try_settle(&id), err(AdapterError::NotPaid));

    // Someone sends a little stablecoin: it cannot close the request.
    env.pay(1);
    assert_eq!(env.adapter.try_settle(&id), err(AdapterError::NotPaid));
    let before = env.vault.total_assets();
    assert!(env.vault.try_settle(&id).is_err());
    assert_eq!(env.vault.total_assets(), before);

    // One unit below the tolerance (0.50%), then exactly at it.
    let floor = (expected * 9_950 + 9_999) / 10_000;
    env.pay(floor - 2);
    assert_eq!(env.adapter.try_settle(&id), err(AdapterError::NotPaid));
    env.pay(1);
    assert_eq!(env.vault.settle(&id), floor);
    assert_eq!(
        env.adapter.try_settle(&id),
        err(AdapterError::AlreadySettled)
    );
}

#[test]
fn a_payment_at_the_execution_nav_settles_after_newer_navs() {
    let (env, _) = after_exit(1_000);
    let id = env.vault.submit_redemptions();
    let paid = SpikoEnv::value(1_000 * SHARE, EURSAFO_NAV);
    env.pay(paid);
    env.advance(3 * DAY);
    env.publish_both(EURSAFO_NAV + 1_700);
    assert!(env.adapter.expected_payment(&id) > paid);
    assert_eq!(env.vault.settle(&id), paid);
    let request = env.adapter.request(&id).unwrap();
    assert!(request.settled);
    assert_eq!((request.nav, request.payout), (EURSAFO_NAV + 1_700, paid));
}

#[test]
fn requests_settle_oldest_first_and_the_last_takes_everything() {
    let (env, holder) = after_exit(1_000);
    let first = env.vault.submit_redemptions();
    env.vault.instant_exit(&holder, &(20_000 * SHARE), &0);
    let second = env.vault.submit_redemptions();
    assert_eq!(env.adapter.open_requests().len(), 2);

    // One transfer for both, plus a little more.
    let (a, b) = (
        env.adapter.expected_payment(&first),
        env.adapter.expected_payment(&second),
    );
    env.pay(a + b + 7);
    assert_eq!(env.adapter.try_settle(&second), err(AdapterError::NotNext));
    assert_eq!(env.vault.settle(&first), a);
    assert_eq!(env.vault.settle(&second), b + 7);
    assert_eq!(env.usd.balance(&env.adapter.address), 0);
    assert!(env.adapter.open_requests().is_empty());
}

#[test]
fn a_cancelled_redemption_returns_to_the_vault_and_goes_again() {
    let (env, _) = after_exit(1_000);
    let before = env.vault.total_assets();
    let id = env.vault.submit_redemptions();
    assert_eq!(env.adapter.try_settle(&id), err(AdapterError::NotPaid));

    env.cancel(id);
    assert_eq!(env.vault.total_assets(), before);
    assert_eq!(env.adapter.settle(&id), 0);
    assert_eq!(env.vault.total_assets(), before);
    assert_eq!(env.fund.balance(&env.vault.address), 1_000 * SHARE);
    assert_eq!(
        env.adapter.try_settle(&id),
        err(AdapterError::AlreadySettled)
    );
    assert_eq!(env.vault.settle(&id), 0);
    assert_eq!(env.vault.total_assets(), before);

    let again = env.vault.submit_redemptions();
    assert_ne!(
        env.adapter.redemption_key(&id),
        env.adapter.redemption_key(&again)
    );
    env.pay(env.adapter.expected_payment(&again));
    env.vault.settle(&again);
    assert_eq!(env.vault.fund_exposure(), 0);
}

/// Two open redemptions of `first` and `second` whole shares.
fn two_open(first: i128, second: i128) -> (SpikoEnv, u64, u64) {
    let (env, holder) = after_exit(first);
    let a = env.vault.submit_redemptions();
    env.vault.instant_exit(&holder, &(second * SHARE), &0);
    let b = env.vault.submit_redemptions();
    (env, a, b)
}

/// The adapter is empty, the vault holds `shares` again, and the LPs own what
/// they owned `before`.
fn assert_nothing_left(env: &SpikoEnv, before: i128, shares: i128) {
    assert!(env.vault.open_redemptions().is_empty());
    assert_eq!(env.fund.balance(&env.adapter.address), 0);
    assert_eq!(env.usd.balance(&env.adapter.address), 0);
    assert_eq!(env.fund.balance(&env.vault.address), shares);
    assert_eq!(env.vault.total_assets(), before);
}

#[test]
fn closing_another_request_after_a_cancellation_blocks_nothing() {
    let (env, a, b) = two_open(20_000, 10_000);
    let before = env.vault.total_assets();
    env.cancel(a);
    // Nobody chooses which request the shares close.
    assert_eq!(env.adapter.try_settle(&b), err(AdapterError::NotNext));
    assert_eq!(env.adapter.settle(&a), 0);
    assert_eq!(env.vault.total_assets(), before);

    env.execute(b);
    env.pay(env.adapter.expected_payment(&b));
    env.vault.settle(&a);
    env.vault.settle(&b);
    assert_nothing_left(&env, before, 20_000 * SHARE);
}

#[test]
fn the_shares_of_a_newer_request_close_the_older_one() {
    let (env, a, b) = two_open(10_000, 20_000);
    let before = env.vault.total_assets();
    env.cancel(b);
    assert_eq!(env.vault.settle(&a), 0);
    assert_eq!(env.vault.total_assets(), before);
    assert_eq!(env.adapter.try_settle(&b), err(AdapterError::NotPaid));

    // The rest of the shares and the money of the older one close the newer.
    let owed = SpikoEnv::value(env.shares_of(a), EURSAFO_NAV);
    env.execute(a);
    env.pay(owed);
    assert_eq!(env.vault.settle(&b), owed);
    assert_nothing_left(&env, before, 20_000 * SHARE);
}

#[test]
fn a_payment_taken_by_a_cancelled_request_blocks_nothing() {
    // The older request closes with the money of the newer one, before or
    // after the issuer cancels it.
    for cancelled_first in [true, false] {
        let (env, a, b) = two_open(1_000, 20_000);
        let before = env.vault.total_assets();
        if cancelled_first {
            env.cancel(a);
        }
        env.execute(b);
        env.pay(env.adapter.expected_payment(&b));
        env.adapter.settle(&a);
        if !cancelled_first {
            assert_eq!(env.adapter.try_settle(&b), err(AdapterError::NotPaid));
            env.cancel(a);
        }
        env.vault.settle(&b);
        env.vault.settle(&a);
        assert_nothing_left(&env, before, 1_000 * SHARE);
    }
}

#[test]
fn shares_the_fund_refuses_to_move_do_not_hold_the_money_back() {
    let (env, holder) = after_exit(1_000);
    let id = env.vault.submit_redemptions();
    // Someone sends the adapter one unit, then the issuer removes it.
    env.fund.transfer(&holder, &env.adapter.address, &1);
    env.revoke(&env.adapter.address);
    let owed = env.adapter.expected_payment(&id);
    env.execute(id);
    env.pay(owed);
    assert_eq!(env.vault.settle(&id), owed);

    // Approved again, the next redemption takes the unit along.
    env.approve(&env.adapter.address);
    env.vault.instant_exit(&holder, &(1_000 * SHARE), &0);
    let next = env.vault.submit_redemptions();
    env.execute(next);
    env.pay(owed);
    assert_eq!(env.vault.settle(&next), owed);
    assert_eq!(env.fund.balance(&env.adapter.address), 0);
    assert_eq!(env.fund.balance(&env.vault.address), 1);
}

#[test]
fn a_used_up_key_holds_a_redemption_back_only_until_the_next_exit() {
    let (env, holder) = after_exit(1_000);
    // Another holder learns the adapter's next key and uses it first.
    let copy = {
        env.vault.submit_redemptions();
        env.adapter.redemption_key(&1)
    };
    let env2 = SpikoEnv::new();
    env2.lp(100_000 * ONE);
    let seller = env2.holder(10_000 * SHARE);
    env2.vault.instant_exit(&seller, &(1_000 * SHARE), &0);
    assert_eq!(env.adapter.address, env2.adapter.address);
    let key = soroban_sdk::String::from_str(&env2.e, &copy.to_string());
    env2.fund.redeem(&1, &seller, &key);

    assert!(env2.vault.try_submit_redemptions().is_err());
    env2.vault.instant_exit(&seller, &1, &0);
    env2.vault.submit_redemptions();
    assert_eq!(env2.vault.fund_exposure(), 1_000 * SHARE + 1);
    drop(holder);
}

#[test]
fn only_the_vault_redeems_and_it_is_set_once() {
    let env = SpikoEnv::new();
    let holder = env.holder(SHARE);
    assert_eq!(
        env.adapter.try_request_redemption(&holder, &SHARE),
        err(AdapterError::NotTheVault)
    );
    assert_eq!(
        env.adapter.try_request_redemption(&env.vault.address, &0),
        err(AdapterError::InvalidAmount)
    );
    assert_eq!(
        env.adapter.try_set_vault(&holder),
        err(AdapterError::VaultAlreadySet)
    );
    assert_eq!(env.adapter.vault(), Some(env.vault.address.clone()));
    assert_eq!(
        env.adapter.try_settle(&9),
        err(AdapterError::RequestNotFound)
    );
}

#[test]
fn settings_are_bounded_and_admin_only() {
    let env = SpikoEnv::new();
    assert_eq!(
        env.adapter.try_set_terms(&(7 * DAY + 1), &50),
        err(AdapterError::InvalidParameter)
    );
    assert_eq!(
        env.adapter.try_set_terms(&DAY, &(MAX_SHORTFALL_BPS + 1)),
        err(AdapterError::InvalidParameter)
    );
    env.adapter.set_terms(&(2 * DAY), &100);
    let settings = env.adapter.settings();
    assert_eq!(
        (settings.settlement_delay, settings.max_shortfall_bps),
        (2 * DAY, 100)
    );
    let config = env.adapter.config();
    assert_eq!(
        (config.settlement_delay, config.gate_bps),
        (2 * DAY, 10_000)
    );

    env.e.set_auths(&[]);
    assert!(env.adapter.try_set_terms(&DAY, &50).is_err());
    assert!(env.adapter.try_set_vault(&env.operator).is_err());
    assert!(env
        .adapter
        .try_set_permission_manager(&env.operator)
        .is_err());
}

#[test]
fn a_wrong_permission_manager_only_closes_exits() {
    let (env, holder) = after_exit(1_000);
    let right = env.adapter.settings().permission_manager;
    // A contract without `has_role`: nobody is approved.
    env.adapter.set_permission_manager(&env.oracle.address);
    assert!(!env.adapter.is_holder_approved(&holder));
    assert_eq!(
        env.vault.try_instant_exit(&holder, &SHARE, &0),
        err(VaultError::NotEligible)
    );
    env.adapter.set_permission_manager(&right);
    env.vault.instant_exit(&holder, &SHARE, &0);
}

#[test]
fn decimals_that_do_not_work_together_are_refused() {
    let env = SpikoEnv::new();
    // An 18-decimal stablecoin would need more than the NAV's 7 decimals.
    let coin = env.e.register(Token, (&env.roles.address, 18_u32));
    let vault = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.e.register(
            SpillwayVault,
            (
                &env.operator,
                &env.fund.address,
                &coin,
                &env.oracle.address,
                &env.adapter.address,
                default_params(),
            ),
        )
    }));
    assert!(vault.is_err());
    let adapter = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.e.register(
            SpikoAdapter,
            (
                &env.operator,
                AdapterSettings {
                    stablecoin: coin.clone(),
                    ..env.adapter.settings()
                },
            ),
        )
    }));
    assert!(adapter.is_err());
}

/// One step of a random life of the vault and its adapter.
#[derive(Clone, Debug)]
enum Step {
    Exit(i128),
    Submit,
    /// The issuer executes and pays the n-th request it still has.
    Pay(usize),
    /// The issuer cancels the n-th request it still has.
    Cancel(usize),
    /// Anyone tries to close the n-th open request, whatever the issuer did
    /// with it: directly at the adapter, or through the vault.
    Settle(usize, bool),
    /// Someone sends a few shares and a little stablecoin to the adapter.
    Gift(i128, i128),
    NextDay(i128),
}

fn step() -> impl Strategy<Value = Step> {
    prop_oneof![
        4 => prop_oneof![1_i128..1_000, SHARE..20_000 * SHARE].prop_map(Step::Exit),
        3 => Just(Step::Submit),
        3 => (0_usize..16).prop_map(Step::Pay),
        2 => (0_usize..16).prop_map(Step::Cancel),
        4 => (0_usize..4, any::<bool>()).prop_map(|(n, direct)| Step::Settle(n, direct)),
        1 => (1..2 * SHARE, 1..2 * ONE).prop_map(|(shares, cash)| Step::Gift(shares, cash)),
        2 => (0_i128..2_000).prop_map(Step::NextDay),
    ]
}

/// Tries to close request `id`. The LPs may lose the tolerance for a short
/// payment, and gain nothing while other requests are open: no share is
/// counted twice.
fn try_close(env: &SpikoEnv, id: u64, direct: bool) {
    let before = env.vault.total_assets();
    let last = env.adapter.open_requests().len() == 1;
    let closed = if direct {
        matches!(env.adapter.try_settle(&id), Ok(Ok(_)))
    } else {
        matches!(env.vault.try_settle(&id), Ok(Ok(_)))
    };
    let change = env.vault.total_assets() - before;
    let tolerance = env.adapter.expected_payment(&id) * 50 / 10_000;
    assert!(change >= -tolerance - 2, "lost {change}");
    assert!((closed && last) || change <= 2, "gained {change}");
}

proptest! {
    #![proptest_config(ProptestConfig {
        cases: std::env::var("PROPTEST_CASES").ok().and_then(|c| c.parse().ok()).unwrap_or(48),
        ..ProptestConfig::default()
    })]

    /// Whatever the order of payments, cancellations and settlements, and
    /// whichever request each of them concerns, once the issuer has paid or
    /// cancelled everything every request closes, and every unit it paid and
    /// every share it gave back reaches the vault.
    #[test]
    fn every_payment_reaches_the_vault(steps in prop::collection::vec(step(), 1..40)) {
        let env = SpikoEnv::new();
        env.lp(900_000 * ONE);
        let holder = env.holder(10_000_000 * SHARE);
        let supply = env.fund.total_supply();
        let mut nav = EURSAFO_NAV;
        // Requests the issuer has neither paid nor cancelled.
        let mut at_issuer = Vec::<u64>::new();
        // Stablecoin sent to the adapter, and paid out by the vault.
        let (mut received, mut exits) = (0_i128, 0_i128);
        let pay = |id: u64, nav: i128| {
            env.execute(id);
            let amount = SpikoEnv::value(env.shares_of(id), nav);
            env.pay(amount);
            amount
        };

        for step in &steps {
            match *step {
                Step::Exit(shares) => {
                    if let Ok(Ok(payout)) = env.vault.try_instant_exit(&holder, &shares, &0) {
                        exits += payout;
                    }
                }
                Step::Submit => {
                    if let Ok(Ok(id)) = env.vault.try_submit_redemptions() {
                        at_issuer.push(id);
                    }
                }
                Step::Pay(n) if !at_issuer.is_empty() => {
                    let id = at_issuer.remove(n % at_issuer.len());
                    received += pay(id, nav);
                }
                Step::Cancel(n) if !at_issuer.is_empty() => {
                    let id = at_issuer.remove(n % at_issuer.len());
                    env.cancel(id);
                }
                Step::Settle(n, direct) => {
                    let open = env.vault.open_redemptions();
                    if let Some(redemption) = open.get(n as u32) {
                        try_close(&env, redemption.id, direct);
                    }
                }
                Step::Gift(shares, cash) => {
                    env.fund.transfer(&holder, &env.adapter.address, &shares);
                    env.pay(cash);
                    received += cash;
                }
                Step::NextDay(growth) => {
                    env.advance(DAY);
                    nav += growth;
                    env.publish_both(nav);
                }
                Step::Pay(_) | Step::Cancel(_) => {}
            }
        }

        // The issuer pays everything it still has: nothing is blocked.
        for id in at_issuer.drain(..) {
            received += pay(id, nav);
        }
        for redemption in env.vault.open_redemptions() {
            env.vault.settle(&redemption.id);
        }
        prop_assert!(env.adapter.open_requests().is_empty());

        // One more exit, then the vault redeems all it holds. What reached the
        // adapter after its request had closed comes along.
        env.advance(DAY);
        env.publish_both(nav);
        exits += env.vault.instant_exit(&holder, &SHARE, &0);
        while env.fund.balance(&env.vault.address) > 0 {
            let id = env.vault.submit_redemptions();
            received += pay(id, nav);
            env.vault.settle(&id);
        }
        prop_assert_eq!(env.fund.balance(&env.adapter.address), 0);
        prop_assert_eq!(env.usd.balance(&env.adapter.address), 0);
        prop_assert_eq!(
            env.usd.balance(&env.vault.address),
            900_000 * ONE - exits + received
        );
        // Every share that left the holder was burned against a payment.
        prop_assert_eq!(env.fund.total_supply(), env.fund.balance(&holder));
        prop_assert!(env.fund.total_supply() < supply);
    }
}
