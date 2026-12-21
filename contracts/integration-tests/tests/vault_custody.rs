//! Custodial exits: a custodian holding fund shares for many clients in one
//! omnibus account passes a muxed address as the holder (`M…` for a Stellar
//! account, `W…` for a contract, CAP-84). The payout goes to that muxed
//! address, so both the stablecoin's transfer event and the vault's
//! `InstantExit` event carry the client's sub-account ID, while every guard
//! applies to the custodian's own account.

use integration_tests::{default_params, SpillwayEnv, ONE};
use soroban_sdk::{
    testutils::{Address as _, Events as _, MuxedAddress as _},
    Address, Error, Event, InvokeError, MuxedAddress,
};
use spillway_vault::{InstantExit, VaultError, VaultParams};
use stellar_tokens::fungible::{MuxedTransfer, Transfer};

fn err<T>(e: VaultError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A vault with 200,000 tUSD of liquidity and a custodian (a contract
/// address, as `Address::generate` makes) holding 300,000 fund shares.
fn setup() -> (SpillwayEnv, Address) {
    let env = SpillwayEnv::new();
    env.lp(200_000 * ONE);
    let custodian = env.holder(300_000 * ONE);
    (env, custodian)
}

#[test]
fn contract_custodian_is_paid_on_a_muxed_contract_address() {
    let (env, custodian) = setup();
    // Muxing a contract address gives a CAP-84 muxed contract address.
    let client = MuxedAddress::new(&custodian, 42);
    assert_eq!(client.address(), custodian);

    let quote = env.vault.quote_exit(&(1_000 * ONE));
    let paid = env
        .vault
        .instant_exit(&client, &(1_000 * ONE), &quote.payout);
    // Events of the last call only: read them before any other call.
    let events = env.e.events().all();
    assert_eq!(paid, quote.payout);

    // The money lands on the custodian's own balance, the shares leave it.
    assert_eq!(env.usd.balance(&custodian), paid);
    assert_eq!(env.fund.balance(&custodian), 299_000 * ONE);
    // Both events name the client's sub-account.
    let exit = InstantExit {
        holder: custodian.clone(),
        muxed_id: Some(42),
        shares: 1_000 * ONE,
        nav: quote.nav,
        gross: quote.gross,
        fee: quote.fee,
        payout: paid,
    };
    assert_eq!(
        events.filter_by_contract(&env.vault.address),
        std::vec![exit.to_xdr(&env.e, &env.vault.address)]
    );
    let transfer = MuxedTransfer {
        from: env.vault.address.clone(),
        to: custodian,
        to_muxed_id: Some(42),
        amount: paid,
    };
    assert_eq!(
        events.filter_by_contract(&env.usd.address),
        std::vec![transfer.to_xdr(&env.e, &env.usd.address)]
    );
}

#[test]
fn account_custodian_is_paid_on_a_muxed_account_address() {
    let (env, _) = setup();
    // A muxed Stellar account (`M…`): a classic omnibus account.
    let client = MuxedAddress::new(MuxedAddress::generate(&env.e), 7);
    let custodian = client.address();
    env.kyc.set_verified(&custodian, &true);
    env.usd.faucet(&custodian, &(10_000 * ONE));
    env.desk.subscribe(&custodian, &(10_000 * ONE));

    let paid = env.vault.instant_exit(&client, &(1_000 * ONE), &0);
    let events = env.e.events().all();
    assert_eq!(env.usd.balance(&custodian), paid);
    assert_eq!(env.fund.balance(&custodian), 9_000 * ONE);
    let transfer = MuxedTransfer {
        from: env.vault.address.clone(),
        to: custodian,
        to_muxed_id: Some(7),
        amount: paid,
    };
    assert_eq!(
        events.filter_by_contract(&env.usd.address),
        std::vec![transfer.to_xdr(&env.e, &env.usd.address)]
    );
}

#[test]
fn plain_address_exit_has_no_sub_account() {
    let (env, holder) = setup();
    let paid = env.vault.instant_exit(&holder, &(1_000 * ONE), &0);
    let events = env.e.events().all();
    let exit = InstantExit {
        holder: holder.clone(),
        muxed_id: None,
        shares: 1_000 * ONE,
        nav: ONE,
        gross: 1_000 * ONE,
        fee: 2 * ONE,
        payout: paid,
    };
    assert_eq!(
        events.filter_by_contract(&env.vault.address),
        std::vec![exit.to_xdr(&env.e, &env.vault.address)]
    );
    // A plain SEP-41 transfer event, with the amount alone as data.
    let transfer = Transfer {
        from: env.vault.address.clone(),
        to: holder,
        amount: paid,
    };
    assert_eq!(
        events.filter_by_contract(&env.usd.address),
        std::vec![transfer.to_xdr(&env.e, &env.usd.address)]
    );
}

#[test]
fn only_the_custodian_account_authorizes() {
    let (env, custodian) = setup();
    env.vault
        .instant_exit(MuxedAddress::new(&custodian, 5), &ONE, &0);
    let auths = env.e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, custodian);

    env.e.set_auths(&[]);
    assert!(env
        .vault
        .try_instant_exit(MuxedAddress::new(&custodian, 5), &ONE, &0)
        .is_err());
}

#[test]
fn caps_and_eligibility_follow_the_custodian_account() {
    let (env, custodian) = setup();
    env.vault.set_params(&VaultParams {
        max_exit_per_holder_per_day: 60_000 * ONE,
        ..default_params()
    });
    // Two clients of one custodian share the custodian's daily cap: a new
    // sub-account ID is not a way around it.
    env.vault
        .instant_exit(MuxedAddress::new(&custodian, 1), &(50_000 * ONE), &0);
    assert_eq!(env.vault.exit_capacity(&custodian), 10_000 * ONE);
    assert_eq!(
        env.vault
            .try_instant_exit(MuxedAddress::new(&custodian, 2), &(10_001 * ONE), &0),
        err(VaultError::HolderCapExceeded)
    );

    // Eligibility is the custodian's: once its KYC is withdrawn, no
    // sub-account of it can exit.
    env.kyc.set_verified(&custodian, &false);
    assert_eq!(
        env.vault
            .try_instant_exit(MuxedAddress::new(&custodian, 3), &ONE, &0),
        err(VaultError::NotEligible)
    );
    let stranger = Address::generate(&env.e);
    assert_eq!(
        env.vault
            .try_instant_exit(MuxedAddress::new(&stranger, 3), &ONE, &0),
        err(VaultError::NotEligible)
    );
}
