extern crate std;

use mock_compliance::{MockCompliance, MockComplianceClient};
use mock_kyc::{MockKyc, MockKycClient};
use soroban_sdk::{testutils::Address as _, Address, Env, String};

use crate::{MockFund, MockFundClient};

/// One whole share (7 decimals).
const ONE: i128 = 10_000_000;

struct Setup {
    e: Env,
    fund: MockFundClient<'static>,
    kyc: MockKycClient<'static>,
    admin: Address,
    manager: Address,
}

fn setup() -> Setup {
    let e = Env::default();
    e.mock_all_auths();
    let admin = Address::generate(&e);
    let manager = Address::generate(&e);

    let kyc_id = e.register(MockKyc, (&admin,));
    let compliance_id = e.register(MockCompliance, (&admin, &manager));
    let fund_id = e.register(
        MockFund,
        (
            String::from_str(&e, "Demo Overnight Fund"),
            String::from_str(&e, "dOVN"),
            &admin,
            &manager,
            &compliance_id,
            &kyc_id,
        ),
    );
    MockComplianceClient::new(&e, &compliance_id).bind_token(&fund_id, &manager);

    Setup {
        fund: MockFundClient::new(&e, &fund_id),
        kyc: MockKycClient::new(&e, &kyc_id),
        e,
        admin,
        manager,
    }
}

#[test]
fn metadata() {
    let s = setup();
    assert_eq!(s.fund.decimals(), 7);
    assert_eq!(s.fund.symbol(), String::from_str(&s.e, "dOVN"));
}

#[test]
fn mint_to_verified_holder() {
    let s = setup();
    let holder = Address::generate(&s.e);
    s.kyc.set_verified(&holder, &true);

    s.fund.mint(&holder, &(1_000 * ONE), &s.manager);
    assert_eq!(s.fund.balance(&holder), 1_000 * ONE);
    assert_eq!(s.fund.total_supply(), 1_000 * ONE);
}

#[test]
fn mint_to_unverified_holder_fails() {
    let s = setup();
    let stranger = Address::generate(&s.e);
    assert!(s.fund.try_mint(&stranger, &1, &s.manager).is_err());
}

#[test]
fn transfer_only_between_verified_holders() {
    let s = setup();
    let alice = Address::generate(&s.e);
    let bob = Address::generate(&s.e);
    let stranger = Address::generate(&s.e);
    s.kyc.set_verified(&alice, &true);
    s.kyc.set_verified(&bob, &true);
    s.fund.mint(&alice, &100, &s.manager);

    s.fund.transfer(&alice, &bob, &40);
    assert_eq!(s.fund.balance(&alice), 60);
    assert_eq!(s.fund.balance(&bob), 40);

    assert!(s.fund.try_transfer(&alice, &stranger, &1).is_err());
}

#[test]
fn non_manager_cannot_mint() {
    let s = setup();
    let holder = Address::generate(&s.e);
    s.kyc.set_verified(&holder, &true);
    assert!(s.fund.try_mint(&holder, &1, &holder).is_err());
}

#[test]
fn admin_pause_blocks_transfers() {
    let s = setup();
    let alice = Address::generate(&s.e);
    let bob = Address::generate(&s.e);
    s.kyc.set_verified(&alice, &true);
    s.kyc.set_verified(&bob, &true);
    s.fund.mint(&alice, &100, &s.manager);

    s.fund.pause(&s.admin);
    assert!(s.fund.try_transfer(&alice, &bob, &1).is_err());

    s.fund.unpause(&s.admin);
    s.fund.transfer(&alice, &bob, &1);
    assert_eq!(s.fund.balance(&bob), 1);
}
