//! Second NAV source: while a reference feed is set, the vault prices exits
//! at the fund's own NAV only if a second, independent feed confirms it
//! (fresh, and within `max_nav_divergence_bps`).

use integration_tests::{SpillwayEnv, FUND_APY_BPS, ONE};
use nav_oracle::NavOracle;
use sep40::Asset;
use soroban_sdk::{symbol_short, testutils::Events as _, Address, Error, Event, InvokeError};
use spillway_vault::{ReferenceFeedUpdated, VaultError};

fn err<T>(e: VaultError) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A vault with 200,000 tUSD of liquidity from one LP, and a holder of
/// 300,000 fund shares. Returns the LP and the holder.
fn setup() -> (SpillwayEnv, Address, Address) {
    let env = SpillwayEnv::new();
    let lp = env.lp(200_000 * ONE);
    let holder = env.holder(300_000 * ONE);
    (env, lp, holder)
}

/// A new simulated NAV feed quoting in `base`, with no price yet.
fn feed(env: &SpillwayEnv, base: Asset) -> Address {
    env.e.register(NavOracle, (&env.issuer, &env.issuer, base))
}

#[test]
fn reference_feed_is_admin_only_and_must_match_the_fund_feed() {
    let (env, _, _) = setup();
    assert_eq!(
        env.vault.reference_feed(),
        Some(env.reference.address.clone())
    );

    // The fund's own feed is no second opinion.
    assert_eq!(
        env.vault
            .try_set_reference_feed(&Some(env.oracle.address.clone())),
        err(VaultError::InvalidParameter)
    );
    // A feed quoting in another currency cannot be compared.
    let euro = feed(&env, Asset::Other(symbol_short!("EUR")));
    assert_eq!(
        env.vault.try_set_reference_feed(&Some(euro)),
        err(VaultError::InvalidParameter)
    );
    // Neither can a contract that is not a price feed (here a token).
    assert_eq!(
        env.vault
            .try_set_reference_feed(&Some(env.usd.address.clone())),
        err(VaultError::InvalidParameter)
    );

    let other = feed(&env, Asset::Other(symbol_short!("USD")));
    env.vault.set_reference_feed(&Some(other.clone()));
    assert_eq!(
        env.e.events().all().filter_by_contract(&env.vault.address),
        std::vec![ReferenceFeedUpdated {
            feed: Some(other.clone())
        }
        .to_xdr(&env.e, &env.vault.address)]
    );
    assert_eq!(env.vault.reference_feed(), Some(other));
    env.vault.set_reference_feed(&None);
    assert_eq!(env.vault.reference_feed(), None);

    env.e.set_auths(&[]);
    assert!(env
        .vault
        .try_set_reference_feed(&Some(env.reference.address.clone()))
        .is_err());
}

#[test]
fn divergence_blocks_exits_until_the_sources_agree() {
    let (env, _, holder) = setup();
    env.advance(60);
    // The second source sees a NAV 0.2% lower: above the 0.10% limit.
    env.reference
        .publish(&env.fund_asset(), &(ONE * 998 / 1_000), &env.issuer);
    assert_eq!(
        env.vault.try_quote_exit(&ONE),
        err(VaultError::NavDivergence)
    );
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::NavDivergence)
    );

    // 0.05% apart is within the limit, and the exit is still priced at the
    // fund's own NAV, the one the desk redeems at.
    env.advance(60);
    env.reference
        .publish(&env.fund_asset(), &(ONE * 9_995 / 10_000), &env.issuer);
    let quote = env.vault.quote_exit(&(1_000 * ONE));
    assert_eq!(quote.nav, ONE);
    assert_eq!(
        env.vault
            .instant_exit(&holder, &(1_000 * ONE), &quote.payout),
        quote.payout
    );
}

#[test]
fn divergence_limit_is_inclusive() {
    let (env, _, _) = setup();
    // The fund's NAV exactly 0.10% above the reference: accepted.
    env.advance(60);
    let nav = ONE + ONE / 1_000;
    env.oracle.publish(&env.fund_asset(), &nav, &env.issuer);
    assert_eq!(env.vault.quote_exit(&ONE).nav, nav);
    // One unit more: refused.
    env.advance(60);
    env.oracle
        .publish(&env.fund_asset(), &(nav + 1), &env.issuer);
    assert_eq!(
        env.vault.try_quote_exit(&ONE),
        err(VaultError::NavDivergence)
    );
}

#[test]
fn stale_or_missing_reference_blocks_exits() {
    let (env, _, holder) = setup();
    // The fund's feed keeps publishing, the second source stops.
    env.advance(26 * 3_600 + 1);
    env.oracle
        .publish_accrued(&env.fund_asset(), &FUND_APY_BPS, &env.issuer);
    assert_eq!(
        env.vault.try_instant_exit(&holder, &ONE, &0),
        err(VaultError::ReferenceNavStale)
    );

    // A feed with no NAV for this fund counts as stale.
    let empty = feed(&env, Asset::Other(symbol_short!("USD")));
    env.vault.set_reference_feed(&Some(empty));
    assert_eq!(
        env.vault.try_quote_exit(&ONE),
        err(VaultError::ReferenceNavStale)
    );

    // Without a reference feed, the fund's own feed is enough again.
    env.vault.set_reference_feed(&None);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
}

#[test]
fn feeds_one_day_apart_still_agree() {
    let (env, _, holder) = setup();
    // The second source publishes a day late: a money-market fund's NAV
    // moves about 0.01% a day, far within the limit.
    env.pass_days(1);
    env.advance(3_600);
    env.oracle
        .publish_accrued(&env.fund_asset(), &FUND_APY_BPS, &env.issuer);
    env.advance(20 * 3_600);
    env.oracle
        .publish_accrued(&env.fund_asset(), &FUND_APY_BPS, &env.issuer);
    assert!(env.vault.try_instant_exit(&holder, &ONE, &0).is_ok());
}

#[test]
fn divergence_also_stops_lp_pricing_while_the_vault_holds_fund_shares() {
    let (env, lp, holder) = setup();
    env.vault.instant_exit(&holder, &(1_000 * ONE), &0);
    env.advance(60);
    env.reference
        .publish(&env.fund_asset(), &(ONE * 98 / 100), &env.issuer);

    // LP shares cannot be priced while the NAV is in doubt.
    assert_eq!(env.vault.max_deposit(&lp), 0);
    assert_eq!(env.vault.max_withdraw(&lp), 0);
    env.usd.faucet(&lp, &(10 * ONE));
    assert_eq!(
        env.vault.try_deposit(&(10 * ONE), &lp, &lp, &lp),
        err(VaultError::NavDivergence)
    );
    assert_eq!(
        env.vault.try_redeem(&ONE, &lp, &lp, &lp),
        err(VaultError::NavDivergence)
    );

    // Once the sources agree again, LPs are priced as before.
    env.advance(60);
    env.reference.publish(&env.fund_asset(), &ONE, &env.issuer);
    assert!(env.vault.max_withdraw(&lp) > 0);
}
