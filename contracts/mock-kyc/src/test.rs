extern crate std;

use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation},
    Address, Env, IntoVal, Symbol,
};

use crate::{MockKyc, MockKycClient, MockKycError};

fn setup() -> (Env, MockKycClient<'static>, Address) {
    let e = Env::default();
    e.mock_all_auths();
    let admin = Address::generate(&e);
    let id = e.register(MockKyc, (&admin,));
    let client = MockKycClient::new(&e, &id);
    (e, client, admin)
}

#[test]
fn unknown_account_is_not_verified() {
    let (e, client, _) = setup();
    assert!(!client.is_verified(&Address::generate(&e)));
}

#[test]
fn admin_can_verify_and_revoke() {
    let (e, client, _) = setup();
    let user = Address::generate(&e);

    client.set_verified(&user, &true);
    assert!(client.is_verified(&user));
    client.verify_identity(&user);

    client.set_verified(&user, &false);
    assert!(!client.is_verified(&user));
}

#[test]
fn set_verified_requires_admin_auth() {
    let (e, client, admin) = setup();
    let user = Address::generate(&e);
    client.set_verified(&user, &true);

    assert_eq!(
        e.auths(),
        std::vec![(
            admin,
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    Symbol::new(&e, "set_verified"),
                    (user, true).into_val(&e),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
}

#[test]
fn set_verified_without_auth_fails() {
    let e = Env::default();
    let admin = Address::generate(&e);
    let id = e.register(MockKyc, (&admin,));
    let client = MockKycClient::new(&e, &id);
    assert!(client
        .try_set_verified(&Address::generate(&e), &true)
        .is_err());
}

#[test]
fn verify_identity_fails_for_unverified() {
    let (e, client, _) = setup();
    assert!(client.try_verify_identity(&Address::generate(&e)).is_err());
}

#[test]
fn recovery_is_not_simulated() {
    let (e, client, _) = setup();
    assert_eq!(client.recovery_target(&Address::generate(&e)), None);
}

#[test]
fn self_verify_is_closed_by_default() {
    let (e, client, _) = setup();
    assert!(!client.self_verify_enabled());
    assert_eq!(
        client.try_self_verify(&Address::generate(&e)),
        Err(Ok(MockKycError::SelfVerifyDisabled.into()))
    );
}

#[test]
fn self_verify_adds_the_caller_when_open() {
    let (e, client, _) = setup();
    client.set_self_verify_enabled(&true);
    let user = Address::generate(&e);

    client.self_verify(&user);
    assert_eq!(
        e.auths(),
        std::vec![(
            user.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    Symbol::new(&e, "self_verify"),
                    (user.clone(),).into_val(&e),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    assert!(client.is_verified(&user));
}

#[test]
fn self_verify_can_be_closed_again() {
    let (e, client, _) = setup();
    client.set_self_verify_enabled(&true);
    client.set_self_verify_enabled(&false);
    assert!(client.try_self_verify(&Address::generate(&e)).is_err());
}

#[test]
fn set_self_verify_enabled_requires_admin_auth() {
    let e = Env::default();
    let admin = Address::generate(&e);
    let id = e.register(MockKyc, (&admin,));
    let client = MockKycClient::new(&e, &id);
    assert!(client.try_set_self_verify_enabled(&true).is_err());
}

#[test]
fn self_verify_requires_the_account_auth() {
    let (e, client, _) = setup();
    client.set_self_verify_enabled(&true);
    e.set_auths(&[]);
    assert!(client.try_self_verify(&Address::generate(&e)).is_err());
}
