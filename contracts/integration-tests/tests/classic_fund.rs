//! The simulated issuer side of a classic-asset fund: the desk as the
//! fund's transfer agent (admin of its Stellar Asset Contract) and the
//! faucet of the classic stablecoin. Holders are Stellar accounts, which
//! hold classic assets in trustlines.

use integration_tests::{
    classic::{new_account, ClassicEnv},
    FundEnv, DAY, ONE,
};
use redemption_desk::DeskError;
use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation, IssuerFlags},
    token::StellarAssetClient,
    Address, Error, IntoVal, InvokeError, Symbol,
};

fn err<T>(e: DeskError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// The Stellar Asset Contract's error when a balance is not authorized.
fn deauthorized() -> Error {
    Error::from_contract_error(11)
}

#[test]
fn the_fund_issuer_uses_the_flags_of_a_regulated_asset() {
    let env = ClassicEnv::new();
    // AUTH_REQUIRED | AUTH_REVOCABLE | AUTH_CLAWBACK_ENABLED, set before any
    // holder exists, as for BENJI.
    assert_eq!(
        env.fund_issuer.flags(),
        IssuerFlags::RequiredFlag as u32
            | IssuerFlags::RevocableFlag as u32
            | IssuerFlags::ClawbackEnabledFlag as u32
    );
    // The desk is the transfer agent: admin of the fund's SAC, and it
    // approved its own balance and the vault's.
    assert_eq!(env.fund.admin(), env.desk.address);
    assert!(env.fund.authorized(&env.desk.address));
    assert!(env.fund.authorized(&env.vault.address));
    // The stablecoin's admin is the faucet.
    assert_eq!(
        StellarAssetClient::new(&env.e, &env.usd.address).admin(),
        env.faucet.address
    );
}

#[test]
fn self_authorize_opens_and_approves_the_trustline_in_one_call() {
    let env = ClassicEnv::new();
    let account = env.account();
    assert!(!env.has_trustline(&env.fund_token, &account));

    env.desk.self_authorize(&account);
    // The account authorized the desk call and, under it, the trustline
    // the SAC created (CAP-73).
    assert_eq!(
        env.e.auths(),
        std::vec![(
            account.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    env.desk.address.clone(),
                    Symbol::new(&env.e, "self_authorize"),
                    (account.clone(),).into_val(&env.e),
                )),
                sub_invocations: std::vec![AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        env.fund.address.clone(),
                        Symbol::new(&env.e, "trust"),
                        (account.clone(),).into_val(&env.e),
                    )),
                    sub_invocations: std::vec![],
                }],
            }
        )]
    );
    assert!(env.has_trustline(&env.fund_token, &account));
    assert!(env.fund.authorized(&account));
}

#[test]
fn a_new_trustline_is_not_authorized_until_the_transfer_agent_approves_it() {
    let env = ClassicEnv::new();
    let holder = env.holder(1_000 * ONE);
    let account = env.account();
    // The account opens the trustline itself (a classic operation, or the
    // SAC's `trust`), but AUTH_REQUIRED keeps it unauthorized.
    env.fund.trust(&account);
    assert!(!env.fund.authorized(&account));
    assert_eq!(
        env.fund_token.try_transfer(&holder, &account, &ONE),
        Err(Ok(deauthorized()))
    );

    env.desk.set_holder_authorized(&account, &true);
    env.fund_token.transfer(&holder, &account, &ONE);
    assert_eq!(env.fund_token.balance(&account), ONE);
}

#[test]
fn self_authorize_is_closed_unless_the_admin_opens_it() {
    let env = ClassicEnv::new();
    env.desk.set_self_authorize_enabled(&false);
    assert!(!env.desk.self_authorize_enabled());
    let account = env.account();
    assert_eq!(
        env.desk.try_self_authorize(&account),
        err(DeskError::SelfAuthorizeDisabled)
    );
}

#[test]
fn holder_approval_is_admin_only() {
    let env = ClassicEnv::new();
    let account = env.account();
    env.fund.trust(&account);
    env.e.set_auths(&[]);
    assert!(env.desk.try_set_holder_authorized(&account, &true).is_err());
    assert!(env.desk.try_set_self_authorize_enabled(&true).is_err());
}

#[test]
fn a_frozen_holder_cannot_move_its_shares() {
    let env = ClassicEnv::new();
    let holder = env.holder(1_000 * ONE);
    let other = env.approved_account();

    env.desk.set_holder_authorized(&holder, &false);
    assert!(!env.fund.authorized(&holder));
    assert_eq!(
        env.fund_token.try_transfer(&holder, &other, &ONE),
        Err(Ok(deauthorized()))
    );
    assert_eq!(
        env.desk.try_request_redemption(&holder, &ONE),
        Err(Ok(deauthorized()))
    );
    // Unfrozen, it moves them again.
    env.desk.set_holder_authorized(&holder, &true);
    env.fund_token.transfer(&holder, &other, &ONE);
}

#[test]
fn subscribing_mints_through_the_sac_and_counts_the_supply() {
    let env = ClassicEnv::new();
    assert_eq!(env.desk.fund_supply(), 0);
    let holder = env.holder(10_000 * ONE);
    assert_eq!(env.fund_token.balance(&holder), 10_000 * ONE);
    assert_eq!(env.desk.fund_supply(), 10_000 * ONE);
    assert_eq!(env.desk.reserve(), 10_000 * ONE);
    // The daily gate is 10% of that supply.
    assert_eq!(env.desk.gate_remaining(), 1_000 * ONE);
}

#[test]
fn an_unapproved_investor_cannot_subscribe() {
    let env = ClassicEnv::new();
    let investor = env.account();
    env.faucet.faucet(&investor, &(1_000 * ONE));
    // No fund trustline: the SAC cannot mint to it.
    assert!(env.desk.try_subscribe(&investor, &(1_000 * ONE)).is_err());
    assert_eq!(env.desk.fund_supply(), 0);
}

#[test]
fn a_settled_redemption_burns_the_shares_and_lowers_the_supply() {
    let env = ClassicEnv::new();
    let holder = env.holder(10_000 * ONE);
    let id = env.desk.request_redemption(&holder, &(1_000 * ONE));
    assert_eq!(env.fund_token.balance(&env.desk.address), 1_000 * ONE);

    let nav = env.pass_days(1);
    let payout = env.desk.settle(&id);
    assert_eq!(payout, 1_000 * nav);
    assert_eq!(env.fund_token.balance(&env.desk.address), 0);
    assert_eq!(env.desk.fund_supply(), 9_000 * ONE);
    assert_eq!(env.usd.balance(&holder), payout);
}

#[test]
fn the_gate_snapshots_the_counted_supply_each_day() {
    let env = ClassicEnv::new();
    let holder = env.holder(10_000 * ONE);
    env.desk.request_redemption(&holder, &(1_000 * ONE));
    assert_eq!(env.desk.gate_remaining(), 0);
    assert_eq!(
        env.desk.try_request_redemption(&holder, &ONE),
        err(DeskError::GateExceeded)
    );
    // Next day: a new snapshot of the supply (still 10,000 until settled).
    env.advance(DAY);
    assert_eq!(env.desk.gate_remaining(), 1_000 * ONE);
}

#[test]
fn classic_only_functions_refuse_an_rwa_fund() {
    let env = FundEnv::new();
    let account = Address::generate(&env.e);
    assert_eq!(
        env.desk.try_set_holder_authorized(&account, &true),
        err(DeskError::NotStellarAsset)
    );
    assert_eq!(
        env.desk.try_set_self_authorize_enabled(&true),
        err(DeskError::NotStellarAsset)
    );
    assert_eq!(
        env.desk.try_self_authorize(&account),
        err(DeskError::SelfAuthorizeDisabled)
    );
    // The RWA fund's supply is the token's own.
    assert_eq!(env.desk.fund_supply(), env.fund.total_supply());
}

#[test]
fn the_faucet_opens_the_trustline_of_a_fresh_account() {
    let env = ClassicEnv::new();
    let account = env.account();
    assert!(!env.has_trustline(&env.usd, &account));

    env.faucet.faucet(&account, &(250 * ONE));
    assert_eq!(
        env.e.auths(),
        std::vec![(
            account.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    env.faucet.address.clone(),
                    Symbol::new(&env.e, "faucet"),
                    (account.clone(), 250 * ONE).into_val(&env.e),
                )),
                sub_invocations: std::vec![AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        env.usd.address.clone(),
                        Symbol::new(&env.e, "trust"),
                        (account.clone(),).into_val(&env.e),
                    )),
                    sub_invocations: std::vec![],
                }],
            }
        )]
    );
    assert_eq!(env.usd.balance(&account), 250 * ONE);

    // A second call finds the trustline and asks for nothing more.
    env.faucet.faucet(&account, &(250 * ONE));
    assert_eq!(env.e.auths()[0].1.sub_invocations, std::vec![]);
    assert_eq!(env.usd.balance(&account), 500 * ONE);
}

#[test]
fn accounts_are_distinct_and_start_without_trustlines() {
    let env = ClassicEnv::new();
    let a = new_account(&env.e, 1_000);
    let b = new_account(&env.e, 1_001);
    assert_ne!(a, b);
    assert!(!env.has_trustline(&env.usd, &a));
    assert!(!env.has_trustline(&env.fund_token, &b));
}
