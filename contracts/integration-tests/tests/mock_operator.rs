//! The simulated operator of the testnet fund: it approves holders, issues
//! test shares and pays the vault's redemptions, with nobody's key.

use integration_tests::{
    spiko::{SpikoEnv, APPROVER_ROLE, EXECUTOR_ROLE, MINTER_ROLE, SHARE},
    DAY, ONE,
};
use mock_operator::{MockOperator, MockOperatorClient, OperatorConfig, OperatorError, JOIN_SHARES};
use soroban_sdk::{testutils::Address as _, Address, Error, InvokeError};

fn err<T>(e: OperatorError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A Spiko-like stack whose operator is the contract.
fn setup() -> (SpikoEnv, MockOperatorClient<'static>) {
    let env = SpikoEnv::new();
    let id = env.e.register(
        MockOperator,
        (OperatorConfig {
            fund: env.fund.address.clone(),
            permission_manager: env.roles.address.clone(),
            redemption: env.redemption.address.clone(),
            adapter: env.adapter.address.clone(),
            stablecoin: env.usd.address.clone(),
            faucet: env.usd.address.clone(),
        },),
    );
    for role in [APPROVER_ROLE, MINTER_ROLE, EXECUTOR_ROLE] {
        env.grant(&id, &role);
    }
    let operator = MockOperatorClient::new(&env.e, &id);
    (env, operator)
}

#[test]
fn a_visitor_joins_exits_and_the_redemption_is_paid_without_any_key() {
    let (env, operator) = setup();
    env.lp(100_000 * ONE);
    let visitor = Address::generate(&env.e);
    assert_eq!(operator.join(&visitor), JOIN_SHARES);
    assert_eq!(env.fund.balance(&visitor), 10_000 * SHARE);
    env.vault.instant_exit(&visitor, &(4_000 * SHARE), &0);

    // From here on nobody signs anything.
    env.e.set_auths(&[]);
    let id = env.vault.submit_redemptions();
    assert_eq!(operator.try_pay(&id), err(OperatorError::NotReady));
    env.advance(DAY);
    let paid = operator.pay(&id);
    assert!(operator.is_paid(&id));
    assert_eq!(operator.try_pay(&id), err(OperatorError::AlreadyPaid));
    assert_eq!(env.vault.settle(&id), paid);
    assert_eq!(env.fund.total_supply(), 6_000 * SHARE);
    assert_eq!(env.usd.balance(&operator.address), 0);
}

#[test]
fn joining_needs_the_accounts_signature_and_can_be_repeated() {
    let (env, operator) = setup();
    let visitor = Address::generate(&env.e);
    operator.join(&visitor);
    operator.join(&visitor);
    assert_eq!(env.fund.balance(&visitor), 2 * JOIN_SHARES);
    env.e.set_auths(&[]);
    assert!(operator.try_join(&visitor).is_err());
}

#[test]
fn a_redemption_above_the_faucets_limit_is_paid_in_full() {
    let (env, operator) = setup();
    env.lp(900_000 * ONE);
    env.lp(900_000 * ONE);
    // Six days of exits, 250,000 a day at most, in one redemption.
    for _ in 0..6 {
        for _ in 0..5 {
            let holder = env.holder(48_000 * SHARE);
            env.vault.instant_exit(&holder, &(48_000 * SHARE), &0);
        }
        env.advance(DAY);
        env.publish_both(integration_tests::spiko::EURSAFO_NAV);
    }
    let id = env.vault.submit_redemptions();
    env.advance(DAY);
    let paid = operator.pay(&id);
    assert!(paid > 1_000_000 * ONE);
    assert_eq!(env.vault.settle(&id), paid);
}

#[test]
fn unknown_and_returned_redemptions_are_not_paid() {
    let (env, operator) = setup();
    assert_eq!(operator.try_pay(&1), err(OperatorError::RequestNotFound));
    env.lp(100_000 * ONE);
    let holder = env.holder(1_000 * SHARE);
    env.vault.instant_exit(&holder, &(1_000 * SHARE), &0);
    let id = env.vault.submit_redemptions();
    env.cancel(id);
    env.adapter.settle(&id);
    env.advance(DAY);
    assert_eq!(operator.try_pay(&id), err(OperatorError::AlreadyPaid));
}

#[test]
fn redemptions_are_paid_oldest_first() {
    let (env, operator) = setup();
    env.lp(100_000 * ONE);
    let holder = env.holder(30_000 * SHARE);
    env.vault.instant_exit(&holder, &(10_000 * SHARE), &0);
    let first = env.vault.submit_redemptions();
    env.vault.instant_exit(&holder, &(20_000 * SHARE), &0);
    let second = env.vault.submit_redemptions();
    env.advance(DAY);

    // The money of the newer one would close the older one.
    assert_eq!(operator.try_pay(&second), err(OperatorError::NotReady));
    for id in [first, second] {
        let paid = operator.pay(&id);
        assert_eq!(env.vault.settle(&id), paid);
    }
    assert!(env.vault.open_redemptions().is_empty());
    assert_eq!(env.usd.balance(&env.adapter.address), 0);
}
