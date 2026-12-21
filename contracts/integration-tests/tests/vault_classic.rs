//! The vault with a classic-asset fund share (BENJI-like: the issuer
//! approves every trustline) and a classic stablecoin (USDC-like). The vault
//! reads the fund's kind from its address, checks eligibility through the
//! issuer's trustline authorization, and opens the holder's stablecoin
//! trustline inside the exit (CAP-73) when it is missing.

use integration_tests::{
    classic::{native_asset_contract, ClassicEnv},
    default_params, SpillwayEnv, DAY, ONE,
};
use soroban_sdk::{
    testutils::{
        Address as _, AuthorizedFunction, AuthorizedInvocation, Events as _, MuxedAddress as _,
    },
    Address, Error, Event, IntoVal, InvokeError, MuxedAddress, Symbol,
};
use spillway_vault::{FundStandard, InstantExit, SpillwayVault, VaultError};

fn err<T>(e: VaultError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A classic stack with 200,000 ctUSD of LP liquidity.
fn setup() -> ClassicEnv {
    let env = ClassicEnv::new();
    env.lp(200_000 * ONE);
    env
}

/// A holder who received `shares` fund shares from another holder (a
/// transfer between approved wallets) and has never held the stablecoin.
fn holder_without_stablecoin(env: &ClassicEnv, shares: i128) -> Address {
    let seller = env.holder(shares);
    let holder = env.approved_account();
    env.fund_token.transfer(&seller, &holder, &shares);
    holder
}

#[test]
fn the_vault_reads_the_fund_standard_from_the_fund() {
    assert_eq!(
        ClassicEnv::new().vault.fund_standard(),
        FundStandard::StellarAsset
    );
    assert_eq!(
        SpillwayEnv::new().vault.fund_standard(),
        FundStandard::Sep57
    );
}

#[test]
fn an_approved_holder_exits_and_is_paid_in_the_classic_stablecoin() {
    let env = setup();
    let holder = env.holder(10_000 * ONE);
    let quote = env.vault.quote_exit(&(1_000 * ONE));

    let paid = env
        .vault
        .instant_exit(MuxedAddress::from(&holder), &(1_000 * ONE), &quote.payout);
    // The holder already had a stablecoin trustline: the exit asked only
    // for the share transfer. (Auths of the last call only: read them
    // before any other call.)
    assert_eq!(
        env.e.auths(),
        std::vec![(
            holder.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    env.vault.address.clone(),
                    Symbol::new(&env.e, "instant_exit"),
                    (holder.clone(), 1_000 * ONE, quote.payout).into_val(&env.e),
                )),
                sub_invocations: std::vec![AuthorizedInvocation {
                    function: AuthorizedFunction::Contract((
                        env.fund.address.clone(),
                        Symbol::new(&env.e, "transfer"),
                        (holder.clone(), env.vault.address.clone(), 1_000 * ONE).into_val(&env.e),
                    )),
                    sub_invocations: std::vec![],
                }],
            }
        )]
    );
    assert_eq!(paid, quote.payout);
    assert_eq!(env.usd.balance(&holder), paid);
    assert_eq!(env.fund_token.balance(&holder), 9_000 * ONE);
    assert_eq!(env.fund_token.balance(&env.vault.address), 1_000 * ONE);
}

#[test]
fn the_exit_opens_the_holders_payout_trustline_in_the_same_transaction() {
    let env = setup();
    let holder = holder_without_stablecoin(&env, 2_000 * ONE);
    assert!(!env.has_trustline(&env.usd, &holder));
    let quote = env.vault.quote_exit(&(2_000 * ONE));

    let paid = env
        .vault
        .instant_exit(MuxedAddress::from(&holder), &(2_000 * ONE), &quote.payout);
    // One authorization covers the exit, the share transfer and the new
    // stablecoin trustline (CAP-73).
    assert_eq!(
        env.e.auths(),
        std::vec![(
            holder.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    env.vault.address.clone(),
                    Symbol::new(&env.e, "instant_exit"),
                    (holder.clone(), 2_000 * ONE, quote.payout).into_val(&env.e),
                )),
                sub_invocations: std::vec![
                    AuthorizedInvocation {
                        function: AuthorizedFunction::Contract((
                            env.fund.address.clone(),
                            Symbol::new(&env.e, "transfer"),
                            (holder.clone(), env.vault.address.clone(), 2_000 * ONE)
                                .into_val(&env.e),
                        )),
                        sub_invocations: std::vec![],
                    },
                    AuthorizedInvocation {
                        function: AuthorizedFunction::Contract((
                            env.usd.address.clone(),
                            Symbol::new(&env.e, "trust"),
                            (holder.clone(),).into_val(&env.e),
                        )),
                        sub_invocations: std::vec![],
                    },
                ],
            }
        )]
    );
    assert!(env.has_trustline(&env.usd, &holder));
    assert_eq!(env.usd.balance(&holder), paid);
    assert_eq!(env.fund_token.balance(&holder), 0);
}

#[test]
fn an_account_without_a_fund_trustline_is_not_eligible() {
    let env = setup();
    let stranger = env.account();
    assert_eq!(
        env.vault
            .try_instant_exit(MuxedAddress::from(&stranger), &ONE, &0),
        err(VaultError::NotEligible)
    );
}

#[test]
fn an_unapproved_trustline_is_not_eligible() {
    let env = setup();
    let account = env.account();
    env.fund.trust(&account);
    assert_eq!(
        env.vault
            .try_instant_exit(MuxedAddress::from(&account), &ONE, &0),
        err(VaultError::NotEligible)
    );
}

#[test]
fn a_frozen_holder_is_not_eligible_until_unfrozen() {
    let env = setup();
    let holder = env.holder(1_000 * ONE);
    env.desk.set_holder_authorized(&holder, &false);
    assert_eq!(
        env.vault
            .try_instant_exit(MuxedAddress::from(&holder), &(100 * ONE), &0),
        err(VaultError::NotEligible)
    );

    env.desk.set_holder_authorized(&holder, &true);
    env.vault
        .instant_exit(MuxedAddress::from(&holder), &(100 * ONE), &0);
    assert_eq!(env.fund_token.balance(&holder), 900 * ONE);
}

#[test]
fn a_frozen_vault_refuses_exits_and_submissions_with_a_typed_error() {
    let env = setup();
    let holder = env.holder(1_000 * ONE);
    env.vault
        .instant_exit(MuxedAddress::from(&holder), &(100 * ONE), &0);

    env.desk.set_holder_authorized(&env.vault.address, &false);
    assert_eq!(
        env.vault
            .try_instant_exit(MuxedAddress::from(&holder), &(100 * ONE), &0),
        err(VaultError::VaultNotAuthorized)
    );
    assert_eq!(
        env.vault.try_submit_redemptions(),
        err(VaultError::VaultNotAuthorized)
    );
    // LPs can still take out the cash: only the fund shares are frozen.
    assert!(env.vault.free_liquidity() > 0);
}

#[test]
fn a_custodian_account_is_paid_on_a_muxed_address_with_a_new_trustline() {
    let env = setup();
    let custodian = holder_without_stablecoin(&env, 3_000 * ONE);
    let client = MuxedAddress::new(&custodian, 7);
    let quote = env.vault.quote_exit(&(1_000 * ONE));

    let paid = env
        .vault
        .instant_exit(client, &(1_000 * ONE), &quote.payout);
    let events = env.e.events().all();
    // The trustline is the custodian's own; the money lands on it.
    assert!(env.has_trustline(&env.usd, &custodian));
    assert_eq!(env.usd.balance(&custodian), paid);
    let exit = InstantExit {
        holder: custodian.clone(),
        muxed_id: Some(7),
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
}

#[test]
fn an_approved_contract_holder_exits_without_any_trustline() {
    let env = setup();
    let seller = env.holder(1_000 * ONE);
    let contract = Address::generate(&env.e);
    env.desk.set_holder_authorized(&contract, &true);
    env.fund_token.transfer(&seller, &contract, &(1_000 * ONE));

    let paid = env
        .vault
        .instant_exit(MuxedAddress::from(&contract), &(1_000 * ONE), &0);
    // `trust` does nothing for a contract address, so it needs no auth:
    // only the share transfer sits under the exit.
    assert_eq!(env.e.auths()[0].1.sub_invocations.len(), 1);
    assert_eq!(env.usd.balance(&contract), paid);
}

#[test]
fn the_full_classic_scenario_pays_lps_the_fee_and_the_yield() {
    let env = ClassicEnv::new();
    let lp = env.lp(100_000 * ONE);
    let lp_shares = env.vault.balance(&lp);
    // Enough fund supply that the 10% gate takes the whole exit at once.
    let holder = env.holder(50_000 * ONE);

    // 1. Instant exit.
    let quote = env.vault.quote_exit(&(4_000 * ONE));
    env.vault
        .instant_exit(MuxedAddress::from(&holder), &(4_000 * ONE), &quote.payout);
    // 2. Keeper sends the shares to the desk.
    let id = env.vault.submit_redemptions();
    assert_eq!(env.fund_token.balance(&env.vault.address), 0);
    assert_eq!(env.vault.fund_exposure(), 4_000 * ONE);
    // 3. T+1, a new NAV, settlement: the desk burns the shares.
    env.pass_days(1);
    let supply_before = env.desk.fund_supply();
    let payout = env.vault.settle(&id);
    assert_eq!(env.desk.fund_supply(), supply_before - 4_000 * ONE);
    assert_eq!(env.vault.fund_exposure(), 0);
    assert!(payout > quote.payout);

    // 4. The LP leaves with the fee and one day of yield, less at most one
    //    unit of rounding (LP share conversions round in the vault's favour).
    let assets = env.vault.redeem(&lp_shares, &lp, &lp, &lp);
    let gain = assets - 100_000 * ONE;
    let earned = payout - quote.payout;
    assert!(gain > 0);
    assert!(
        gain <= earned && earned - gain <= 1,
        "gain {gain}, earned {earned}"
    );
    assert_eq!(env.usd.balance(&lp), assets);
}

#[test]
fn the_redemption_gate_follows_the_counted_supply() {
    let env = setup();
    let holder = env.holder(20_000 * ONE);
    env.vault
        .instant_exit(MuxedAddress::from(&holder), &(5_000 * ONE), &0);
    // 10% of 20,000 shares a day: two submissions over two days.
    env.vault.submit_redemptions();
    assert_eq!(env.fund_token.balance(&env.vault.address), 3_000 * ONE);
    assert_eq!(
        env.vault.try_submit_redemptions(),
        err(VaultError::NothingToSubmit)
    );
    env.advance(DAY);
    env.vault.submit_redemptions();
    assert_eq!(env.fund_token.balance(&env.vault.address), 1_000 * ONE);
}

#[test]
#[should_panic(expected = "Error(Contract, #20)")]
fn xlm_cannot_be_the_stablecoin() {
    let env = ClassicEnv::new();
    let xlm = native_asset_contract(&env.e);
    env.e.register(
        SpillwayVault,
        (
            &env.issuer,
            &env.fund.address,
            &xlm,
            &env.oracle.address,
            &env.desk.address,
            default_params(),
        ),
    );
}
