extern crate std;

use mock_compliance::{MockCompliance, MockComplianceClient};
use mock_fund::{MockFund, MockFundClient};
use mock_kyc::{MockKyc, MockKycClient};
use nav_oracle::{NavOracle, NavOracleClient};
use sep40::Asset;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Events as _, Ledger as _},
    Address, Env, Event, String,
};
use test_usd::{TestUsd, TestUsdClient};

use crate::{
    DeskConfigUpdated, DeskError, RedemptionDesk, RedemptionDeskClient, RedemptionRequest,
    RedemptionRequested, RedemptionSettled, Subscribed, DAY, DEFAULT_GATE_BPS,
    DEFAULT_SETTLEMENT_DELAY, MAX_SETTLEMENT_DELAY,
};

/// One whole unit (7 decimals) of shares, tUSD or NAV.
const ONE: i128 = 10_000_000;
/// Start on a day boundary to keep gate days easy to reason about.
const START: u64 = 1_000 * DAY;

struct Setup {
    e: Env,
    admin: Address,
    kyc: MockKycClient<'static>,
    fund: MockFundClient<'static>,
    usd: TestUsdClient<'static>,
    oracle: NavOracleClient<'static>,
    desk: RedemptionDeskClient<'static>,
}

impl Setup {
    fn fund_asset(&self) -> Asset {
        Asset::Stellar(self.fund.address.clone())
    }

    fn publish_nav(&self, price: i128) {
        self.oracle.publish(&self.fund_asset(), &price, &self.admin);
    }

    fn advance(&self, seconds: u64) {
        self.e.ledger().with_mut(|l| l.timestamp += seconds);
    }

    /// A KYC-verified investor holding `usd` tUSD.
    fn investor(&self, usd: i128) -> Address {
        let investor = Address::generate(&self.e);
        self.kyc.set_verified(&investor, &true);
        if usd > 0 {
            self.usd.faucet(&investor, &usd);
        }
        investor
    }

    /// A verified holder who bought shares with `usd` tUSD at the current NAV.
    fn holder(&self, usd: i128) -> Address {
        let holder = self.investor(usd);
        self.desk.subscribe(&holder, &usd);
        holder
    }
}

fn setup() -> Setup {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(START);
    let admin = Address::generate(&e);

    let kyc_id = e.register(MockKyc, (&admin,));
    let compliance_id = e.register(MockCompliance, (&admin, &admin));
    let fund_id = e.register(
        MockFund,
        (
            String::from_str(&e, "Demo Overnight Fund"),
            String::from_str(&e, "dOVN"),
            &admin,
            &admin,
            &compliance_id,
            &kyc_id,
        ),
    );
    MockComplianceClient::new(&e, &compliance_id).bind_token(&fund_id, &admin);
    let usd_id = e.register(TestUsd, (&admin,));
    let oracle_id = e.register(
        NavOracle,
        (&admin, &admin, Asset::Other(symbol_short!("USD"))),
    );
    let desk_id = e.register(
        RedemptionDesk,
        (
            &admin,
            &fund_id,
            &usd_id,
            &oracle_id,
            DEFAULT_SETTLEMENT_DELAY,
            DEFAULT_GATE_BPS,
        ),
    );

    let kyc = MockKycClient::new(&e, &kyc_id);
    let fund = MockFundClient::new(&e, &fund_id);
    // The desk is the fund's transfer agent: it mints, burns and holds shares.
    kyc.set_verified(&desk_id, &true);
    fund.grant_role(&desk_id, &symbol_short!("manager"), &admin);

    let s = Setup {
        kyc,
        fund,
        usd: TestUsdClient::new(&e, &usd_id),
        oracle: NavOracleClient::new(&e, &oracle_id),
        desk: RedemptionDeskClient::new(&e, &desk_id),
        e,
        admin,
    };
    s.publish_nav(ONE);
    s
}

// ---------------------------------------------------------------- constructor

#[test]
fn constructor_stores_config() {
    let s = setup();
    let config = s.desk.config();
    assert_eq!(config.fund, s.fund.address);
    assert_eq!(config.stablecoin, s.usd.address);
    assert_eq!(config.oracle, s.oracle.address);
    assert_eq!(config.settlement_delay, DEFAULT_SETTLEMENT_DELAY);
    assert_eq!(config.gate_bps, DEFAULT_GATE_BPS);
    assert_eq!(s.desk.next_request_id(), 1);
    assert_eq!(s.desk.reserve(), 0);
}

#[test]
fn constructor_rejects_out_of_bounds_values() {
    let s = setup();
    let args = |delay: u64, gate: u32| {
        (
            s.admin.clone(),
            s.fund.address.clone(),
            s.usd.address.clone(),
            s.oracle.address.clone(),
            delay,
            gate,
        )
    };
    for (delay, gate) in [(MAX_SETTLEMENT_DELAY + 1, 1_000), (DAY, 0), (DAY, 10_001)] {
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            s.e.register(RedemptionDesk, args(delay, gate));
        }));
        assert!(result.is_err(), "delay {delay} gate {gate} was accepted");
    }
    // The bounds themselves are accepted.
    s.e.register(RedemptionDesk, args(MAX_SETTLEMENT_DELAY, 10_000));
    s.e.register(RedemptionDesk, args(0, 1));
}

// ---------------------------------------------------------------- subscribe

#[test]
fn subscribe_issues_shares_at_nav() {
    let s = setup();
    let investor = s.investor(1_000 * ONE);

    let shares = s.desk.subscribe(&investor, &(1_000 * ONE));
    let event = Subscribed {
        investor: investor.clone(),
        amount: 1_000 * ONE,
        shares: 1_000 * ONE,
        nav: ONE,
    };
    assert_eq!(
        s.e.events().all().filter_by_contract(&s.desk.address),
        std::vec![event.to_xdr(&s.e, &s.desk.address)]
    );
    assert_eq!(shares, 1_000 * ONE);
    assert_eq!(s.fund.balance(&investor), 1_000 * ONE);
    assert_eq!(s.usd.balance(&investor), 0);
    assert_eq!(s.desk.reserve(), 1_000 * ONE);
}

#[test]
fn subscribe_rounds_shares_down() {
    let s = setup();
    s.advance(60);
    s.publish_nav(12_500_000); // 1.25
    let investor = s.investor(ONE);
    // 1 tUSD / 1.25 = 0.8 shares.
    assert_eq!(s.desk.subscribe(&investor, &ONE), 8_000_000);
    // 3 units / 1.25 = 2.4 units, rounded down to 2.
    let small = s.investor(3);
    assert_eq!(s.desk.subscribe(&small, &3), 2);
}

#[test]
fn subscribe_rejects_bad_amounts() {
    let s = setup();
    let investor = s.investor(ONE);
    assert_eq!(
        s.desk.try_subscribe(&investor, &0),
        Err(Ok(DeskError::InvalidAmount.into()))
    );
    s.advance(60);
    s.publish_nav(2 * ONE);
    // 1 unit at NAV 2.0 buys nothing.
    assert_eq!(
        s.desk.try_subscribe(&investor, &1),
        Err(Ok(DeskError::AmountTooSmall.into()))
    );
}

#[test]
fn subscribe_requires_kyc() {
    let s = setup();
    let stranger = Address::generate(&s.e);
    s.usd.faucet(&stranger, &ONE);
    assert!(s.desk.try_subscribe(&stranger, &ONE).is_err());
    // Nothing moved.
    assert_eq!(s.usd.balance(&stranger), ONE);
}

#[test]
fn subscribe_requires_auth() {
    let s = setup();
    let investor = s.investor(ONE);
    s.e.set_auths(&[]);
    assert!(s.desk.try_subscribe(&investor, &ONE).is_err());
}

#[test]
fn subscribe_needs_a_nav() {
    let s = setup();
    let desk_id = s.e.register(
        RedemptionDesk,
        (
            &s.admin,
            &s.fund.address,
            &s.usd.address,
            // An oracle with no price for the fund.
            &s.e.register(
                NavOracle,
                (&s.admin, &s.admin, Asset::Other(symbol_short!("USD"))),
            ),
            DAY,
            1_000u32,
        ),
    );
    let desk = RedemptionDeskClient::new(&s.e, &desk_id);
    let investor = s.investor(ONE);
    assert_eq!(
        desk.try_subscribe(&investor, &ONE),
        Err(Ok(DeskError::NoNav.into()))
    );
}

// ---------------------------------------------------------------- request

#[test]
fn request_takes_shares_and_records_request() {
    let s = setup();
    let holder = s.holder(10_000 * ONE);

    let id = s.desk.request_redemption(&holder, &(500 * ONE));
    let event = RedemptionRequested {
        id: 1,
        holder: holder.clone(),
        shares: 500 * ONE,
        ready_at: START + DAY,
    };
    assert_eq!(
        s.e.events().all().filter_by_contract(&s.desk.address),
        std::vec![event.to_xdr(&s.e, &s.desk.address)]
    );
    assert_eq!(id, 1);
    assert_eq!(s.fund.balance(&holder), 9_500 * ONE);
    assert_eq!(s.fund.balance(&s.desk.address), 500 * ONE);
    assert_eq!(
        s.desk.request(&1),
        Some(RedemptionRequest {
            holder,
            shares: 500 * ONE,
            requested_at: START,
            ready_at: START + DAY,
            settled: false,
            nav: 0,
            payout: 0,
        })
    );
    assert_eq!(s.desk.next_request_id(), 2);
    assert_eq!(s.desk.request(&2), None);
}

#[test]
fn request_rejects_non_positive_shares() {
    let s = setup();
    let holder = s.holder(100 * ONE);
    assert_eq!(
        s.desk.try_request_redemption(&holder, &0),
        Err(Ok(DeskError::InvalidAmount.into()))
    );
}

#[test]
fn request_requires_holder_auth() {
    let s = setup();
    let holder = s.holder(100 * ONE);
    s.e.set_auths(&[]);
    assert!(s.desk.try_request_redemption(&holder, &ONE).is_err());
}

#[test]
fn request_fails_without_enough_shares() {
    let s = setup();
    let holder = s.holder(100 * ONE);
    // Gate allows 10 shares; the holder has 100. Ask for more than it has
    // with a wide gate.
    s.desk.set_schedule(&DAY, &10_000);
    assert!(s
        .desk
        .try_request_redemption(&holder, &(101 * ONE))
        .is_err());
}

#[test]
fn daily_gate_caps_requests_and_resets_next_day() {
    let s = setup();
    let holder = s.holder(10_000 * ONE);
    // Supply is 10,000 shares: the 10% gate is 1,000 shares a day.
    assert_eq!(s.desk.gate_remaining(), 1_000 * ONE);

    s.desk.request_redemption(&holder, &(600 * ONE));
    assert_eq!(s.desk.gate_remaining(), 400 * ONE);
    assert_eq!(
        s.desk.try_request_redemption(&holder, &(401 * ONE)),
        Err(Ok(DeskError::GateExceeded.into()))
    );
    s.desk.request_redemption(&holder, &(400 * ONE));
    assert_eq!(s.desk.gate_remaining(), 0);

    // Next dealing day: a new gate, on the supply of that day (the 1,000
    // pending shares are still in circulation until settled).
    s.advance(DAY);
    assert_eq!(s.desk.gate_remaining(), 1_000 * ONE);
    s.desk.request_redemption(&holder, &(1_000 * ONE));
}

// ---------------------------------------------------------------- settle

#[test]
fn settle_burns_shares_and_pays_at_new_nav() {
    let s = setup();
    let holder = s.holder(10_000 * ONE);
    let id = s.desk.request_redemption(&holder, &(1_000 * ONE));

    s.advance(DAY);
    s.oracle.publish_accrued(&s.fund_asset(), &400, &s.admin); // 4% a year, one day.
    let nav = s.oracle.lastprice(&s.fund_asset()).unwrap().price;
    assert!(nav > ONE);
    // The fund's cash grew with its yield: the issuer tops up the reserve.
    s.usd.mint(&s.desk.address, &(100 * ONE), &s.admin);

    let payout = s.desk.settle(&id);
    let event = RedemptionSettled {
        id,
        holder: holder.clone(),
        shares: 1_000 * ONE,
        nav,
        payout,
    };
    assert_eq!(
        s.e.events().all().filter_by_contract(&s.desk.address),
        std::vec![event.to_xdr(&s.e, &s.desk.address)]
    );
    assert_eq!(payout, 1_000 * nav);
    assert_eq!(s.usd.balance(&holder), payout);
    assert_eq!(s.fund.balance(&s.desk.address), 0);
    assert_eq!(s.fund.total_supply(), 9_000 * ONE);

    let request = s.desk.request(&id).unwrap();
    assert!(request.settled);
    assert_eq!(request.nav, nav);
    assert_eq!(request.payout, payout);
}

#[test]
fn settle_waits_for_the_delay() {
    let s = setup();
    let holder = s.holder(1_000 * ONE);
    let id = s.desk.request_redemption(&holder, &(10 * ONE));
    s.advance(DAY - 1);
    s.publish_nav(ONE);
    assert_eq!(s.desk.try_settle(&id), Err(Ok(DeskError::NotReady.into())));
    s.advance(1);
    s.desk.settle(&id);
}

#[test]
fn settle_needs_a_nav_after_the_request() {
    let s = setup();
    let holder = s.holder(1_000 * ONE);
    let id = s.desk.request_redemption(&holder, &(10 * ONE));
    s.advance(DAY);
    assert_eq!(
        s.desk.try_settle(&id),
        Err(Ok(DeskError::NavNotUpdated.into()))
    );
}

#[test]
fn settle_only_once() {
    let s = setup();
    let holder = s.holder(1_000 * ONE);
    let id = s.desk.request_redemption(&holder, &(10 * ONE));
    s.advance(DAY);
    s.publish_nav(ONE);
    s.desk.settle(&id);
    assert_eq!(
        s.desk.try_settle(&id),
        Err(Ok(DeskError::AlreadySettled.into()))
    );
}

#[test]
fn settle_unknown_request() {
    let s = setup();
    assert_eq!(
        s.desk.try_settle(&42),
        Err(Ok(DeskError::RequestNotFound.into()))
    );
}

#[test]
fn settle_fails_when_reserve_is_short() {
    let s = setup();
    let holder = s.holder(100 * ONE);
    let id = s.desk.request_redemption(&holder, &(10 * ONE));
    s.advance(DAY);
    s.publish_nav(20 * ONE); // NAV x20: the desk holds 100 tUSD, owes 200.
    assert_eq!(
        s.desk.try_settle(&id),
        Err(Ok(DeskError::InsufficientReserve.into()))
    );
    s.usd.mint(&s.desk.address, &(100 * ONE), &s.admin);
    assert_eq!(s.desk.settle(&id), 200 * ONE);
}

#[test]
fn anyone_can_settle() {
    let s = setup();
    let holder = s.holder(100 * ONE);
    let id = s.desk.request_redemption(&holder, &(10 * ONE));
    s.advance(DAY);
    s.publish_nav(ONE);
    s.e.set_auths(&[]);
    assert_eq!(s.desk.settle(&id), 10 * ONE);
}

// ---------------------------------------------------------------- views

#[test]
fn quote_uses_latest_nav() {
    let s = setup();
    s.advance(60);
    s.publish_nav(10_500_000);
    assert_eq!(s.desk.quote_redemption(&(2 * ONE)), 21_000_000);
    assert_eq!(
        s.desk.try_quote_redemption(&0),
        Err(Ok(DeskError::InvalidAmount.into()))
    );
}

// ---------------------------------------------------------------- admin

#[test]
fn pause_blocks_the_desk() {
    let s = setup();
    let holder = s.holder(1_000 * ONE);
    let id = s.desk.request_redemption(&holder, &(10 * ONE));
    s.advance(DAY);
    s.publish_nav(ONE);

    s.desk.pause(&s.admin);
    assert!(s.desk.try_subscribe(&holder, &ONE).is_err());
    assert!(s.desk.try_request_redemption(&holder, &ONE).is_err());
    assert!(s.desk.try_settle(&id).is_err());

    s.desk.unpause(&s.admin);
    s.desk.settle(&id);
}

#[test]
fn pause_requires_admin_auth() {
    let s = setup();
    s.e.set_auths(&[]);
    assert!(s.desk.try_pause(&s.admin).is_err());
}

#[test]
fn set_schedule_updates_config() {
    let s = setup();
    s.desk.set_schedule(&60, &500);
    let event = DeskConfigUpdated {
        settlement_delay: 60,
        gate_bps: 500,
    };
    assert_eq!(
        s.e.events().all().filter_by_contract(&s.desk.address),
        std::vec![event.to_xdr(&s.e, &s.desk.address)]
    );
    let config = s.desk.config();
    assert_eq!(config.settlement_delay, 60);
    assert_eq!(config.gate_bps, 500);

    // New requests use the new delay.
    let holder = s.holder(1_000 * ONE);
    let id = s.desk.request_redemption(&holder, &ONE);
    assert_eq!(s.desk.request(&id).unwrap().ready_at, START + 60);
}

#[test]
fn set_schedule_checks_bounds() {
    let s = setup();
    assert_eq!(
        s.desk.try_set_schedule(&(MAX_SETTLEMENT_DELAY + 1), &1_000),
        Err(Ok(DeskError::InvalidParameter.into()))
    );
    assert_eq!(
        s.desk.try_set_schedule(&DAY, &0),
        Err(Ok(DeskError::InvalidParameter.into()))
    );
    assert_eq!(
        s.desk.try_set_schedule(&DAY, &10_001),
        Err(Ok(DeskError::InvalidParameter.into()))
    );
}

#[test]
fn set_schedule_requires_admin_auth() {
    let s = setup();
    s.e.set_auths(&[]);
    assert!(s.desk.try_set_schedule(&60, &500).is_err());
}
