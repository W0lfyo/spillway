//! The dollar vault: a fund with Spiko's interface, a NAV proven from
//! Ethereum, a fee of 0.05% and no admin.

use integration_tests::{
    spiko::{ProvenEnv, SHARE},
    DAY, ONE,
};
use proven_nav::ProvenNavError;
use soroban_sdk::{testutils::Address as _, Address, Error, InvokeError};
use spillway_vault::VaultError;

fn err<T>(e: impl Into<Error>) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

#[test]
fn the_vault_buys_at_the_price_ethereum_proves() {
    let env = ProvenEnv::new();
    env.lp(1_000_000 * ONE);
    let holder = env.holder(10_000 * SHARE);
    // 10,000 shares at 1.033611 are worth 10,336.11. The fee is 0.05% of it.
    let quote = env.vault.quote_exit(&(10_000 * SHARE));
    assert_eq!((quote.nav, quote.gross), (10_336_110, 103_361_100_000));
    assert_eq!((quote.fee, quote.payout), (51_680_550, 103_309_419_450));
    let paid = env
        .vault
        .instant_exit(&holder, &(10_000 * SHARE), &quote.payout);
    assert_eq!(paid, quote.payout);
    assert_eq!(env.usd.balance(&holder), quote.payout);
}

/// A holder who could raise the price by 1% would take 1% out of the vault.
#[test]
fn a_lie_never_reaches_the_vault() {
    let env = ProvenEnv::new();
    env.lp(1_000_000 * ONE);
    let before = env.vault.quote_exit(&SHARE);
    env.advance(DAY);

    let honest = env.proof(1_033_711);
    let lie = env.proof(1_043_947);
    // The lie's own storage behind the honest signature, then the reverse.
    let mixed = env.feed.try_update(&honest.block, &lie.price);
    assert_eq!(mixed, err(ProvenNavError::NotInBlock));
    let mut forged = honest.price.clone();
    forged.nodes = lie.price.nodes;
    let forged = env.feed.try_update(&honest.block, &forged);
    assert_eq!(forged, err(ProvenNavError::NotInState));
    assert_eq!(env.vault.quote_exit(&SHARE), before);

    env.feed.update(&honest.block, &honest.price);
    assert_eq!(env.vault.quote_exit(&SHARE).nav, 10_337_110);
}

#[test]
fn exits_close_when_nobody_brings_a_price_and_open_again_with_one() {
    let env = ProvenEnv::new();
    env.lp(1_000_000 * ONE);
    // Seven days without the weekend in between: nine on the calendar.
    env.advance(9 * DAY);
    assert!(env.vault.try_quote_exit(&SHARE).is_ok());
    env.advance(DAY);
    assert_eq!(env.vault.try_quote_exit(&SHARE), err(VaultError::NavStale));
    env.bring(1_034_600);
    assert_eq!(env.vault.quote_exit(&SHARE).nav, 10_346_000);
}

#[test]
fn a_company_pays_a_supplier_at_the_proven_price() {
    let env = ProvenEnv::new();
    env.lp(1_000_000 * ONE);
    let pay = env.fund_pay();
    let company = env.holder(10_000 * SHARE);
    let supplier = Address::generate(&env.e);
    let bill = pay.quote_pay(&(500 * ONE));
    assert_eq!(bill.nav, 10_336_110);
    let reference = soroban_sdk::BytesN::from_array(&env.e, &[7; 32]);
    pay.pay(&company, &supplier, &bill.amount, &bill.shares, &reference);
    assert_eq!(env.usd.balance(&supplier), 500 * ONE);
}

/// Without an admin nobody can change the vault, and everything it holds
/// still comes back.
#[test]
fn with_no_admin_left_everyone_is_still_paid() {
    let env = ProvenEnv::new();
    let lp = env.lp(1_000_000 * ONE);
    let params = env.vault.params();
    env.vault.renounce_admin();
    env.adapter.renounce_admin();
    assert_eq!(env.vault.get_admin(), None);
    assert!(env.vault.try_set_params(&params).is_err());
    assert!(env.vault.try_set_reference_feed(&None).is_err());
    assert_eq!(
        env.vault.try_pause(&env.operator),
        err(VaultError::Unauthorized)
    );
    assert!(env.adapter.try_set_terms(&DAY, &1_000).is_err());

    let holder = env.holder(50_000 * SHARE);
    env.vault.instant_exit(&holder, &(50_000 * SHARE), &0);
    let id = env.vault.submit_redemptions();
    env.advance(DAY);
    env.bring(1_033_711);
    env.execute(id);
    env.pay(env.adapter.expected_payment(&id));
    env.vault.settle(&id);
    let paid = env.vault.redeem(&env.vault.balance(&lp), &lp, &lp, &lp);
    // The fee (0.05% of 51,680.55) and one day of the fund's yield (0.0001
    // on 50,000 shares).
    let profit = paid - 1_000_000 * ONE;
    let expected = 258_402_750 + 50_000_000;
    assert!((expected - 2..=expected).contains(&profit), "{profit}");
}
