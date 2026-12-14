extern crate std;

use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation},
    Address, Env, IntoVal, String, Symbol,
};

use crate::{TestUsd, TestUsdClient, TestUsdError, FAUCET_MAX};

/// One whole tUSD.
const ONE: i128 = 10_000_000;

fn setup() -> (Env, TestUsdClient<'static>, Address) {
    let e = Env::default();
    e.mock_all_auths();
    let admin = Address::generate(&e);
    let id = e.register(TestUsd, (&admin,));
    (e.clone(), TestUsdClient::new(&e, &id), admin)
}

#[test]
fn metadata() {
    let (e, token, _) = setup();
    assert_eq!(token.decimals(), 7);
    assert_eq!(token.symbol(), String::from_str(&e, "tUSD"));
    assert_eq!(token.name(), String::from_str(&e, "Test USD (simulated)"));
}

#[test]
fn faucet_mints_to_caller_with_its_auth() {
    let (e, token, _) = setup();
    let user = Address::generate(&e);

    token.faucet(&user, &(500 * ONE));
    assert_eq!(
        e.auths(),
        std::vec![(
            user.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    token.address.clone(),
                    Symbol::new(&e, "faucet"),
                    (user.clone(), 500 * ONE).into_val(&e),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    assert_eq!(token.balance(&user), 500 * ONE);
    assert_eq!(token.total_supply(), 500 * ONE);
}

#[test]
fn faucet_accepts_the_cap_and_rejects_more() {
    let (e, token, _) = setup();
    let user = Address::generate(&e);
    token.faucet(&user, &FAUCET_MAX);
    assert_eq!(
        token.try_faucet(&user, &(FAUCET_MAX + 1)),
        Err(Ok(TestUsdError::InvalidAmount.into()))
    );
}

#[test]
fn faucet_rejects_non_positive_amounts() {
    let (e, token, _) = setup();
    let user = Address::generate(&e);
    assert_eq!(
        token.try_faucet(&user, &0),
        Err(Ok(TestUsdError::InvalidAmount.into()))
    );
    assert_eq!(
        token.try_faucet(&user, &-1),
        Err(Ok(TestUsdError::InvalidAmount.into()))
    );
}

#[test]
fn faucet_requires_auth() {
    let (e, token, _) = setup();
    e.set_auths(&[]);
    assert!(token.try_faucet(&Address::generate(&e), &ONE).is_err());
}

#[test]
fn minter_mints_without_cap() {
    let (e, token, admin) = setup();
    let reserve = Address::generate(&e);
    token.mint(&reserve, &(FAUCET_MAX * 10), &admin);
    assert_eq!(token.balance(&reserve), FAUCET_MAX * 10);
}

#[test]
fn mint_rejects_non_positive_amount() {
    let (e, token, admin) = setup();
    assert_eq!(
        token.try_mint(&Address::generate(&e), &0, &admin),
        Err(Ok(TestUsdError::InvalidAmount.into()))
    );
}

#[test]
fn non_minter_cannot_mint() {
    let (e, token, _) = setup();
    let stranger = Address::generate(&e);
    assert!(token.try_mint(&stranger, &ONE, &stranger).is_err());
}

#[test]
fn transfers_like_any_sep41_token() {
    let (e, token, _) = setup();
    let alice = Address::generate(&e);
    let bob = Address::generate(&e);
    token.faucet(&alice, &(10 * ONE));
    token.transfer(&alice, &bob, &(4 * ONE));
    assert_eq!(token.balance(&alice), 6 * ONE);
    assert_eq!(token.balance(&bob), 4 * ONE);
}
