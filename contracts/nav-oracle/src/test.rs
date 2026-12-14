extern crate std;

use sep40::{Asset, PriceData};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Events as _, Ledger as _},
    Address, Env, Event,
};

use crate::{NavOracle, NavOracleClient, NavOracleError, NavPublished, MAX_HISTORY};

/// 1.0000000 USD.
const ONE: i128 = 10_000_000;

struct Setup {
    e: Env,
    oracle: NavOracleClient<'static>,
    publisher: Address,
    fund: Asset,
}

fn setup() -> Setup {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(1_000_000);
    let admin = Address::generate(&e);
    let publisher = Address::generate(&e);
    let id = e.register(
        NavOracle,
        (&admin, &publisher, Asset::Other(symbol_short!("USD"))),
    );
    Setup {
        oracle: NavOracleClient::new(&e, &id),
        fund: Asset::Stellar(Address::generate(&e)),
        e,
        publisher,
    }
}

fn advance(e: &Env, seconds: u64) {
    e.ledger().with_mut(|l| l.timestamp += seconds);
}

#[test]
fn metadata() {
    let s = setup();
    assert_eq!(s.oracle.base(), Asset::Other(symbol_short!("USD")));
    assert_eq!(s.oracle.decimals(), 7);
    assert_eq!(s.oracle.resolution(), 86_400);
    assert!(s.oracle.assets().is_empty());
}

#[test]
fn no_price_before_first_publication() {
    let s = setup();
    assert_eq!(s.oracle.lastprice(&s.fund), None);
    assert_eq!(s.oracle.prices(&s.fund, &5), None);
}

#[test]
fn publish_records_price_timestamp_and_event() {
    let s = setup();
    s.oracle.publish(&s.fund, &ONE, &s.publisher);
    let event = NavPublished {
        asset: s.fund.clone(),
        price: ONE,
        timestamp: 1_000_000,
    };
    assert_eq!(
        s.e.events().all().filter_by_contract(&s.oracle.address),
        std::vec![event.to_xdr(&s.e, &s.oracle.address)]
    );

    let expected = PriceData {
        price: ONE,
        timestamp: 1_000_000,
    };
    assert_eq!(s.oracle.lastprice(&s.fund), Some(expected.clone()));
    assert_eq!(s.oracle.price(&s.fund, &1_000_000), Some(expected));
    assert_eq!(s.oracle.price(&s.fund, &999), None);
    assert_eq!(s.oracle.assets().len(), 1);
}

#[test]
fn only_publisher_can_publish() {
    let s = setup();
    let stranger = Address::generate(&s.e);
    assert!(s.oracle.try_publish(&s.fund, &ONE, &stranger).is_err());
}

#[test]
fn publish_requires_publisher_auth() {
    let s = setup();
    s.e.set_auths(&[]);
    assert!(s.oracle.try_publish(&s.fund, &ONE, &s.publisher).is_err());
}

#[test]
fn rejects_non_positive_price() {
    let s = setup();
    assert_eq!(
        s.oracle.try_publish(&s.fund, &0, &s.publisher),
        Err(Ok(NavOracleError::InvalidPrice.into()))
    );
    assert_eq!(
        s.oracle.try_publish(&s.fund, &-1, &s.publisher),
        Err(Ok(NavOracleError::InvalidPrice.into()))
    );
}

#[test]
fn rejects_second_price_in_same_second() {
    let s = setup();
    s.oracle.publish(&s.fund, &ONE, &s.publisher);
    assert_eq!(
        s.oracle.try_publish(&s.fund, &ONE, &s.publisher),
        Err(Ok(NavOracleError::TimestampNotIncreasing.into()))
    );
}

#[test]
fn prices_are_most_recent_first() {
    let s = setup();
    for i in 1..=3 {
        s.oracle.publish(&s.fund, &(ONE * i), &s.publisher);
        advance(&s.e, 86_400);
    }
    let last_two = s.oracle.prices(&s.fund, &2).unwrap();
    assert_eq!(last_two.len(), 2);
    assert_eq!(last_two.get(0).unwrap().price, 3 * ONE);
    assert_eq!(last_two.get(1).unwrap().price, 2 * ONE);
    // Asking for more records than exist returns them all.
    assert_eq!(s.oracle.prices(&s.fund, &10).unwrap().len(), 3);
    // The asset list does not repeat an asset.
    assert_eq!(s.oracle.assets().len(), 1);
}

#[test]
fn history_is_capped() {
    let s = setup();
    for i in 0..(MAX_HISTORY + 5) {
        s.oracle
            .publish(&s.fund, &(ONE + i128::from(i)), &s.publisher);
        advance(&s.e, 60);
    }
    let all = s.oracle.prices(&s.fund, &100).unwrap();
    assert_eq!(all.len(), MAX_HISTORY);
    assert_eq!(all.get(0).unwrap().price, ONE + i128::from(MAX_HISTORY + 4));
    // The oldest records are gone.
    assert_eq!(s.oracle.price(&s.fund, &1_000_000), None);
}

#[test]
fn publish_accrued_grows_nav_pro_rata() {
    let s = setup();
    s.oracle.publish(&s.fund, &ONE, &s.publisher);

    // One full year at 4% gives exactly 1.04.
    advance(&s.e, 365 * 86_400);
    let price = s.oracle.publish_accrued(&s.fund, &400, &s.publisher);
    assert_eq!(price, 10_400_000);
    assert_eq!(s.oracle.lastprice(&s.fund).unwrap().price, 10_400_000);

    // One day at 4% on 1.04: 1.04 * 0.04 / 365 = 0.000113972..., rounded down.
    advance(&s.e, 86_400);
    let price = s.oracle.publish_accrued(&s.fund, &400, &s.publisher);
    assert_eq!(price, 10_400_000 + 1_139);
}

#[test]
fn publish_accrued_needs_a_first_price() {
    let s = setup();
    assert_eq!(
        s.oracle.try_publish_accrued(&s.fund, &400, &s.publisher),
        Err(Ok(NavOracleError::NoPrice.into()))
    );
}

#[test]
fn publish_accrued_rejects_excessive_yield() {
    let s = setup();
    s.oracle.publish(&s.fund, &ONE, &s.publisher);
    advance(&s.e, 86_400);
    assert_eq!(
        s.oracle.try_publish_accrued(&s.fund, &2_001, &s.publisher),
        Err(Ok(NavOracleError::InvalidYield.into()))
    );
}

#[test]
fn publish_accrued_rejects_same_second() {
    let s = setup();
    s.oracle.publish(&s.fund, &ONE, &s.publisher);
    assert_eq!(
        s.oracle.try_publish_accrued(&s.fund, &400, &s.publisher),
        Err(Ok(NavOracleError::TimestampNotIncreasing.into()))
    );
}

#[test]
fn only_publisher_can_accrue() {
    let s = setup();
    s.oracle.publish(&s.fund, &ONE, &s.publisher);
    advance(&s.e, 86_400);
    let stranger = Address::generate(&s.e);
    assert!(s
        .oracle
        .try_publish_accrued(&s.fund, &400, &stranger)
        .is_err());
}
