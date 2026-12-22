//! Keeper functions (desk redemptions) and the LP withdrawal queue.

use integration_tests::{SpillwayEnv, DAY, ONE};
use redemption_desk::DeskError;
use soroban_sdk::{Error, InvokeError};
use spillway_vault::{VaultError, MAX_OPEN_REDEMPTIONS};

fn err<T>(e: VaultError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A vault with `lp_usd` of liquidity that bought `exit` fund shares from a
/// holder of `fund_usd` shares (so the desk gate is 10% of `fund_usd`).
fn after_exit(lp_usd: i128, fund_usd: i128, exit: i128) -> SpillwayEnv {
    let env = SpillwayEnv::new();
    env.lp(lp_usd);
    let holder = env.holder(fund_usd);
    env.vault.instant_exit(&holder, &exit, &0);
    env
}

#[test]
fn nothing_to_submit() {
    let env = SpillwayEnv::new();
    env.holder(1_000 * ONE);
    assert_eq!(
        env.vault.try_submit_redemptions(),
        err(VaultError::NothingToSubmit)
    );
}

#[test]
fn submit_needs_no_signature_and_keeps_the_value() {
    let env = after_exit(100_000 * ONE, 200_000 * ONE, 20_000 * ONE);
    let before = env.vault.total_assets();
    // No account signs: the vault authorizes the desk's pull of its shares.
    env.e.set_auths(&[]);
    let id = env.vault.submit_redemptions();
    assert_eq!(env.fund.balance(&env.desk.address), 20_000 * ONE);
    let open = env.vault.open_redemptions();
    assert_eq!(open.len(), 1);
    assert_eq!(open.get_unchecked(0).id, id);
    assert_eq!(env.vault.fund_exposure(), 20_000 * ONE);
    assert_eq!(env.vault.total_assets(), before);
}

#[test]
fn submit_respects_the_desk_gate() {
    // Gate: 10% of 200,000 = 20,000 shares a day; the vault holds 30,000.
    let env = after_exit(100_000 * ONE, 200_000 * ONE, 30_000 * ONE);
    env.vault.submit_redemptions();
    assert_eq!(env.fund.balance(&env.vault.address), 10_000 * ONE);
    assert_eq!(
        env.vault.try_submit_redemptions(),
        err(VaultError::NothingToSubmit)
    );
    env.pass_days(1);
    env.vault.submit_redemptions();
    assert_eq!(env.fund.balance(&env.vault.address), 0);
    assert_eq!(env.vault.open_redemptions().len(), 2);
}

#[test]
fn open_redemptions_are_bounded() {
    // A tight gate (5% of 100,000 shares a day) and nobody settling: each
    // day's redemption takes the whole gate, so its size does not matter.
    let env = after_exit(1_000_000 * ONE, 200_000 * ONE, 50_000 * ONE);
    env.desk.set_schedule(&DAY, &50);
    for _ in 0..MAX_OPEN_REDEMPTIONS {
        env.vault.submit_redemptions();
        env.pass_days(1);
    }
    assert_eq!(
        env.vault.try_submit_redemptions(),
        err(VaultError::TooManyOpenRedemptions)
    );
}

#[test]
fn dust_exits_cannot_hold_back_a_real_redemption() {
    let env = SpillwayEnv::new();
    env.lp(100_000 * ONE);
    let griefer = env.holder(1_000 * ONE);
    let holder = env.holder(1_000_000 * ONE);
    // Nothing is open yet: even dust can be sent, so the vault can always
    // empty itself.
    env.vault.instant_exit(&griefer, &1_000, &0);
    env.vault.submit_redemptions();
    // More dust is refused while that one is open: one slot used, not 16.
    for _ in 0..MAX_OPEN_REDEMPTIONS {
        env.vault.instant_exit(&griefer, &1_000, &0);
        assert_eq!(
            env.vault.try_submit_redemptions(),
            err(VaultError::RedemptionTooSmall)
        );
    }
    // A real exit goes to the desk at once, and takes the dust with it.
    env.vault.instant_exit(&holder, &(50_000 * ONE), &0);
    env.vault.submit_redemptions();
    assert_eq!(env.fund.balance(&env.vault.address), 0);
    assert_eq!(env.vault.open_redemptions().len(), 2);
}

#[test]
fn a_small_redemption_waits_for_the_open_ones_at_most() {
    // The vault holds about 100,000 tUSD: the smallest second redemption is
    // 1/16 of it, 6,250.
    let env = after_exit(100_000 * ONE, 1_000_000 * ONE, 20_000 * ONE);
    let id = env.vault.submit_redemptions();
    let holder = env.holder(10_000 * ONE);
    env.vault.instant_exit(&holder, &(6_000 * ONE), &0);
    assert_eq!(
        env.vault.try_submit_redemptions(),
        err(VaultError::RedemptionTooSmall)
    );
    // Large enough together with the next exit...
    env.vault.instant_exit(&holder, &(300 * ONE), &0);
    env.vault.submit_redemptions();
    // ...or alone, once nothing is open.
    env.vault.instant_exit(&holder, &(100 * ONE), &0);
    assert_eq!(
        env.vault.try_submit_redemptions(),
        err(VaultError::RedemptionTooSmall)
    );
    env.pass_days(1);
    env.vault.settle(&id);
    env.vault.settle(&(id + 1));
    env.vault.submit_redemptions();
    assert_eq!(env.fund.balance(&env.vault.address), 0);
}

#[test]
fn settle_waits_for_the_desk() {
    let env = after_exit(100_000 * ONE, 200_000 * ONE, 20_000 * ONE);
    let id = env.vault.submit_redemptions();
    assert_eq!(
        env.vault.try_settle(&id),
        Err(Ok(DeskError::NotReady.into()))
    );
    // Still open after the failed attempt.
    assert_eq!(env.vault.open_redemptions().len(), 1);
    assert_eq!(
        env.vault.try_settle(&(id + 1)),
        err(VaultError::UnknownRedemption)
    );

    env.pass_days(1);
    let paid = env.vault.settle(&id);
    assert!(paid > 20_000 * ONE);
    assert!(env.vault.open_redemptions().is_empty());
    assert_eq!(
        env.vault.try_settle(&id),
        err(VaultError::UnknownRedemption)
    );
}

#[test]
fn settlement_made_at_the_desk_is_not_counted_twice() {
    let env = after_exit(100_000 * ONE, 200_000 * ONE, 20_000 * ONE);
    let id = env.vault.submit_redemptions();
    env.pass_days(1);
    // Someone settles directly at the desk: the cash arrives, the vault's
    // valuation sees the request as settled at once.
    let paid = env.desk.settle(&id);
    assert_eq!(env.vault.fund_exposure(), 0);
    assert_eq!(env.vault.total_assets(), env.vault_cash());
    // The vault then only records it.
    assert_eq!(env.vault.settle(&id), paid);
    assert!(env.vault.open_redemptions().is_empty());
}

#[test]
fn queued_withdrawal_is_paid_after_settlement() {
    let env = SpillwayEnv::new();
    let lp = env.lp(100_000 * ONE);
    let holder = env.holder(500_000 * ONE);
    env.vault.instant_exit(&holder, &(50_000 * ONE), &0);

    // Not enough cash to redeem everything at once: queue it.
    let shares = env.vault.balance(&lp);
    // The exit's fee is not released yet: the LP who leaves now goes
    // without it.
    let owed = env.vault.preview_redeem(&shares);
    assert_eq!(owed, 100_000 * ONE);
    let id = env.vault.request_withdraw(&lp, &lp, &shares);
    assert_eq!(env.vault.balance(&lp), 0);
    assert_eq!(env.vault.queue_debt(), owed);
    assert_eq!(env.vault.free_liquidity(), 0);
    let request = env.vault.withdraw_request(&id).unwrap();
    assert_eq!((request.assets, request.claimed), (owed, false));

    // Queued cash has priority: exits stop, the claim waits.
    let other = env.holder(1_000 * ONE);
    assert_eq!(
        env.vault.try_instant_exit(&other, &ONE, &0),
        err(VaultError::InsufficientLiquidity)
    );
    assert!(!env.vault.is_claimable(&id));
    assert_eq!(env.vault.try_claim(&id), err(VaultError::NotClaimable));

    // The desk pays the vault, then the claim goes through.
    let desk_id = env.vault.submit_redemptions();
    env.pass_days(1);
    env.vault.settle(&desk_id);
    assert!(env.vault.is_claimable(&id));
    assert_eq!(env.vault.claim(&id), owed);
    assert_eq!(env.usd.balance(&lp), owed);
    assert_eq!(env.vault.queue_debt(), 0);
    assert_eq!(env.vault.try_claim(&id), err(VaultError::AlreadyClaimed));
    assert_eq!(env.vault.try_claim(&99), err(VaultError::RequestNotFound));
}

#[test]
fn queue_is_first_in_first_out() {
    let env = SpillwayEnv::new();
    let first = env.lp(60_000 * ONE);
    let second = env.lp(40_000 * ONE);
    let holder = env.holder(500_000 * ONE);
    env.vault.instant_exit(&holder, &(50_000 * ONE), &0);
    // Cash: 50,100. First owed about 60,060, second about 40,040.
    let id1 = env
        .vault
        .request_withdraw(&first, &first, &env.vault.balance(&first));
    let id2 = env
        .vault
        .request_withdraw(&second, &second, &env.vault.balance(&second));
    // The second request is small enough for the cash, but waits its turn.
    assert!(!env.vault.is_claimable(&id1));
    assert!(!env.vault.is_claimable(&id2));

    // New LP cash goes to the queue first.
    env.lp(10_000 * ONE);
    assert!(env.vault.is_claimable(&id1));
    assert!(!env.vault.is_claimable(&id2));
    env.vault.claim(&id1);

    let desk_id = env.vault.submit_redemptions();
    env.pass_days(1);
    env.vault.settle(&desk_id);
    env.vault.claim(&id2);
    assert_eq!(env.vault.queue_debt(), 0);
}

#[test]
fn request_withdraw_checks() {
    let env = SpillwayEnv::new();
    let lp = env.lp(1_000 * ONE);
    let shares = env.vault.balance(&lp);
    assert_eq!(
        env.vault.try_request_withdraw(&lp, &lp, &0),
        err(VaultError::InvalidAmount)
    );
    assert_eq!(
        env.vault.try_request_withdraw(&lp, &lp, &(shares + 1)),
        err(VaultError::InsufficientShares)
    );
    assert_eq!(
        env.vault.try_request_withdraw(&lp, &lp, &1),
        err(VaultError::ZeroAssets)
    );
    assert_eq!(env.vault.next_withdraw_id(), 1);
    env.e.set_auths(&[]);
    assert!(env.vault.try_request_withdraw(&lp, &lp, &shares).is_err());
}

#[test]
fn a_full_day_of_waiting_still_settles() {
    // Desk settlement waits a full day; the vault keeps the shares valued
    // at the latest NAV meanwhile.
    let env = after_exit(100_000 * ONE, 200_000 * ONE, 20_000 * ONE);
    let id = env.vault.submit_redemptions();
    env.advance(DAY / 2);
    assert_eq!(env.vault.fund_exposure(), 20_000 * ONE);
    env.pass_days(1);
    assert!(env.vault.settle(&id) > 0);
}
