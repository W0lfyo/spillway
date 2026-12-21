//! Unit tests with contract-address recipients, which hold a classic asset
//! without a trustline. Faucet payouts to accounts (`G…`), where the faucet
//! opens the trustline itself, are tested in `integration-tests`
//! (`tests/classic_fund.rs`).

extern crate std;

use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation},
    token::{StellarAssetClient, TokenClient},
    Address, Env, IntoVal, Symbol,
};

use crate::{SacFaucet, SacFaucetClient, SacFaucetError, FAUCET_MAX};

/// One whole unit (7 decimals).
const ONE: i128 = 10_000_000;

/// A faucet that is the admin of a fresh classic asset's contract.
fn setup() -> (Env, SacFaucetClient<'static>, Address, TokenClient<'static>) {
    let e = Env::default();
    e.mock_all_auths();
    let admin = Address::generate(&e);
    // The asset's first admin stands for its issuer account.
    let issuer = Address::generate(&e);
    let sac = e.register_stellar_asset_contract_v2(issuer);
    let faucet_id = e.register(SacFaucet, (&admin, &sac.address()));
    StellarAssetClient::new(&e, &sac.address()).set_admin(&faucet_id);
    (
        e.clone(),
        SacFaucetClient::new(&e, &faucet_id),
        admin,
        TokenClient::new(&e, &sac.address()),
    )
}

#[test]
fn faucet_mints_to_the_recipient_with_its_auth() {
    let (e, faucet, _, token) = setup();
    let user = Address::generate(&e);

    faucet.faucet(&user, &(500 * ONE));
    // A contract address needs no trustline: `trust` asks for nothing.
    assert_eq!(
        e.auths(),
        std::vec![(
            user.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    faucet.address.clone(),
                    Symbol::new(&e, "faucet"),
                    (user.clone(), 500 * ONE).into_val(&e),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    assert_eq!(token.balance(&user), 500 * ONE);
    assert_eq!(faucet.asset(), token.address);
}

#[test]
fn faucet_accepts_the_cap_and_rejects_more_or_nothing() {
    let (e, faucet, _, _) = setup();
    let user = Address::generate(&e);
    faucet.faucet(&user, &FAUCET_MAX);
    for amount in [FAUCET_MAX + 1, 0, -1] {
        assert_eq!(
            faucet.try_faucet(&user, &amount),
            Err(Ok(SacFaucetError::InvalidAmount.into()))
        );
    }
}

#[test]
fn faucet_requires_the_recipients_auth() {
    let (e, faucet, _, _) = setup();
    let user = Address::generate(&e);
    e.set_auths(&[]);
    assert!(faucet.try_faucet(&user, &ONE).is_err());
}

#[test]
fn admin_hands_the_asset_admin_role_away() {
    let (e, faucet, admin, token) = setup();
    let next = Address::generate(&e);

    faucet.set_asset_admin(&next);
    assert_eq!(
        e.auths()[0],
        (
            admin.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    faucet.address.clone(),
                    Symbol::new(&e, "set_asset_admin"),
                    (next.clone(),).into_val(&e),
                )),
                sub_invocations: std::vec![],
            }
        )
    );
    assert_eq!(StellarAssetClient::new(&e, &token.address).admin(), next);
    // The faucet is no longer the admin, so it can no longer mint.
    let user = Address::generate(&e);
    assert!(faucet.try_faucet(&user, &ONE).is_err());
}

#[test]
fn only_the_admin_hands_the_role_away() {
    let (e, faucet, _, _) = setup();
    let next = Address::generate(&e);
    e.set_auths(&[]);
    assert!(faucet.try_set_asset_admin(&next).is_err());
}
