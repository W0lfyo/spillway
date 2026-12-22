//! Risk guards: NAV checks, exit caps and parameter bounds.

use sep40::{Asset, PriceData, PriceFeedClient};
use soroban_sdk::{panic_with_error, Address, Env};

use crate::storage;
use crate::types::{DailyUsage, VaultConfig, VaultError, VaultParams};

/// One basis point is 1/10,000.
pub(crate) const BPS: i128 = 10_000;
/// Highest exit fee: 2%.
pub const MAX_FEE_BPS: u32 = 200;
/// Shortest accepted `max_nav_age`: one hour.
pub const MIN_NAV_AGE: u64 = 3_600;
/// Longest accepted `max_nav_age`: seven days.
pub const MAX_NAV_AGE: u64 = 7 * DAY;
/// Highest accepted `max_nav_jump_bps`: 5%.
pub const MAX_NAV_JUMP_BPS: u32 = 500;
/// Highest accepted `max_nav_divergence_bps`: 5%.
pub const MAX_NAV_DIVERGENCE_BPS: u32 = 500;
/// Length of a cap day, in seconds.
pub const DAY: u64 = 86_400;
const WEEK: u64 = 7 * DAY;
const WEEKEND: u64 = 2 * DAY;
/// Seconds from the Unix epoch, a Thursday, to its first Saturday.
const FIRST_SATURDAY: u64 = 2 * DAY;

/// Checks the bounds of every risk parameter.
///
/// # Errors
///
/// [`VaultError::InvalidParameter`] when a value is out of bounds, or when a
/// per-transaction or per-holder cap is above the vault's daily cap.
pub(crate) fn check_params(e: &Env, p: &VaultParams) {
    let ok = p.fee_bps <= MAX_FEE_BPS
        && (MIN_NAV_AGE..=MAX_NAV_AGE).contains(&p.max_nav_age)
        && (1..=MAX_NAV_JUMP_BPS).contains(&p.max_nav_jump_bps)
        && (1..=MAX_NAV_DIVERGENCE_BPS).contains(&p.max_nav_divergence_bps)
        && p.max_exit_per_tx > 0
        && p.max_exit_per_holder_per_day > 0
        && p.max_exit_per_day > 0
        && p.max_exit_per_tx <= p.max_exit_per_day
        && p.max_exit_per_holder_per_day <= p.max_exit_per_day;
    if !ok {
        panic_with_error!(e, VaultError::InvalidParameter);
    }
}

/// `10^(NAV decimals + fund decimals - stablecoin decimals)`: divides
/// `shares × NAV` into stablecoin units.
///
/// # Errors
///
/// [`VaultError::InvalidParameter`] when the exponent is negative or too
/// large; the constructor calls this once, so a vault cannot be created with
/// decimals that do not work together.
pub(crate) fn value_scale(e: &Env, config: &VaultConfig) -> i128 {
    PriceFeedClient::new(e, &config.oracle)
        .decimals()
        .checked_add_signed(storage::decimals_gap(e))
        .and_then(|decimals| 10_i128.checked_pow(decimals))
        .unwrap_or_else(|| panic_with_error!(e, VaultError::InvalidParameter))
}

/// The latest NAV, without the freshness and jump checks. Used to value the
/// fund shares the vault holds.
///
/// # Errors
///
/// [`VaultError::NoNav`] when the oracle has no positive NAV.
pub(crate) fn last_nav(e: &Env, config: &VaultConfig) -> PriceData {
    let nav = PriceFeedClient::new(e, &config.oracle)
        .lastprice(&fund_asset(config))
        .unwrap_or_else(|| panic_with_error!(e, VaultError::NoNav));
    if nav.price <= 0 {
        panic_with_error!(e, VaultError::NoNav);
    }
    nav
}

/// The latest NAV if it passes every guard, or the error of the first guard
/// it fails:
///
/// - [`VaultError::NoNav`]: no positive NAV;
/// - [`VaultError::NavStale`]: older than `max_nav_age`, weekends excluded;
/// - [`VaultError::NavJump`]: more than `max_nav_jump_bps` away from the
///   previous NAV;
/// - while a reference feed is set (see [`check_reference`]):
///   [`VaultError::ReferenceNavStale`] and [`VaultError::NavDivergence`].
///
/// The NAV returned always comes from the fund's own feed (`config.oracle`):
/// the desk redeems at that NAV, so the vault prices exits at it too. The
/// reference feed only confirms it.
pub(crate) fn check_nav(
    e: &Env,
    config: &VaultConfig,
    params: &VaultParams,
) -> Result<PriceData, VaultError> {
    let history = PriceFeedClient::new(e, &config.oracle)
        .prices(&fund_asset(config), &2)
        .ok_or(VaultError::NoNav)?;
    let latest = history.get(0).ok_or(VaultError::NoNav)?;
    if latest.price <= 0 {
        return Err(VaultError::NoNav);
    }
    if age(e, &latest) > params.max_nav_age {
        return Err(VaultError::NavStale);
    }
    if let Some(previous) = history.get(1) {
        if previous.price > 0 && gap_above(latest.price, previous.price, params.max_nav_jump_bps)? {
            return Err(VaultError::NavJump);
        }
    }
    if let Some(feed) = storage::reference_feed(e) {
        check_reference(e, config, params, &feed, latest.price)?;
    }
    Ok(latest)
}

/// Checks the fund's NAV `nav` against a second, independent feed: the
/// feed's latest NAV must be positive and at most `max_nav_age` old
/// ([`VaultError::ReferenceNavStale`] otherwise), and `nav` must be within
/// `max_nav_divergence_bps` of it ([`VaultError::NavDivergence`] otherwise).
///
/// A feed that cannot be read (for example a contract that traps) counts as
/// stale, so a broken reference closes exits instead of failing the vault's
/// views.
fn check_reference(
    e: &Env,
    config: &VaultConfig,
    params: &VaultParams,
    feed: &Address,
    nav: i128,
) -> Result<(), VaultError> {
    let reference = match PriceFeedClient::new(e, feed).try_lastprice(&fund_asset(config)) {
        Ok(Ok(Some(price))) if price.price > 0 => price,
        _ => return Err(VaultError::ReferenceNavStale),
    };
    if age(e, &reference) > params.max_nav_age {
        return Err(VaultError::ReferenceNavStale);
    }
    if gap_above(nav, reference.price, params.max_nav_divergence_bps)? {
        return Err(VaultError::NavDivergence);
    }
    Ok(())
}

/// The fund share as a SEP-40 asset: the key of its NAV in every feed.
fn fund_asset(config: &VaultConfig) -> Asset {
    Asset::Stellar(config.fund.clone())
}

/// Seconds since `price` was published (0 if it is in the future), without
/// Saturdays and Sundays (UTC). Funds publish no NAV on weekends, so Friday's
/// NAV is still the latest one on Sunday; counting the weekend would close
/// the vault exactly when the issuer's own desk is closed too.
fn age(e: &Env, price: &PriceData) -> u64 {
    let now = e.ledger().timestamp();
    let elapsed = now.saturating_sub(price.timestamp);
    let weekends = weekend_time(now).saturating_sub(weekend_time(price.timestamp));
    elapsed.saturating_sub(weekends)
}

/// Seconds of Saturdays and Sundays (UTC) between the Unix epoch and `t`.
fn weekend_time(t: u64) -> u64 {
    let this_week = (t % WEEK).saturating_sub(FIRST_SATURDAY).min(WEEKEND);
    t / WEEK * WEEKEND + this_week
}

/// `true` when `|value - base| / base > bps / 10,000`, computed without
/// division. `base` must be positive.
fn gap_above(value: i128, base: i128, bps: u32) -> Result<bool, VaultError> {
    let gap = value
        .checked_sub(base)
        .and_then(i128::checked_abs)
        .and_then(|d| d.checked_mul(BPS))
        .ok_or(VaultError::MathOverflow)?;
    let allowed = base
        .checked_mul(i128::from(bps))
        .ok_or(VaultError::MathOverflow)?;
    Ok(gap > allowed)
}

/// Checks that `feed` can serve as the reference NAV feed: it is not the
/// fund's own feed, and it quotes prices in the same base asset and with the
/// same decimals, so the two NAVs compare as they are.
///
/// # Errors
///
/// [`VaultError::InvalidParameter`] otherwise.
pub(crate) fn check_reference_feed(e: &Env, config: &VaultConfig, feed: &Address) {
    let own = PriceFeedClient::new(e, &config.oracle);
    let other = PriceFeedClient::new(e, feed);
    let same_decimals = matches!(other.try_decimals(), Ok(Ok(d)) if d == own.decimals());
    let same_base = matches!(other.try_base(), Ok(Ok(base)) if base == own.base());
    if *feed == config.oracle || !same_decimals || !same_base {
        panic_with_error!(e, VaultError::InvalidParameter);
    }
}

/// Like [`check_nav`], but panics with the guard's error.
pub(crate) fn guarded_nav(e: &Env, config: &VaultConfig, params: &VaultParams) -> PriceData {
    check_nav(e, config, params).unwrap_or_else(|err| panic_with_error!(e, err))
}

/// Today's usage, reset on a new UTC day.
fn today(e: &Env, usage: Option<DailyUsage>) -> DailyUsage {
    let day = e.ledger().timestamp() / DAY;
    match usage {
        Some(u) if u.day == day => u,
        _ => DailyUsage { day, used: 0 },
    }
}

/// Value a holder can still exit now under the three caps, in stablecoin at
/// NAV (liquidity not included).
pub(crate) fn cap_room(e: &Env, holder: &Address, params: &VaultParams) -> i128 {
    let holder_left =
        params.max_exit_per_holder_per_day - today(e, storage::holder_usage(e, holder)).used;
    let vault_left = params.max_exit_per_day - today(e, storage::vault_usage(e)).used;
    params
        .max_exit_per_tx
        .min(holder_left)
        .min(vault_left)
        .max(0)
}

/// Counts an exit of `value` (stablecoin at NAV) against the caps.
///
/// # Errors
///
/// [`VaultError::TxCapExceeded`], [`VaultError::HolderCapExceeded`] or
/// [`VaultError::DailyCapExceeded`], checked in that order.
pub(crate) fn charge_caps(e: &Env, holder: &Address, value: i128, params: &VaultParams) {
    if value > params.max_exit_per_tx {
        panic_with_error!(e, VaultError::TxCapExceeded);
    }
    let mut holder_usage = today(e, storage::holder_usage(e, holder));
    holder_usage.used = add(e, holder_usage.used, value);
    if holder_usage.used > params.max_exit_per_holder_per_day {
        panic_with_error!(e, VaultError::HolderCapExceeded);
    }
    let mut vault_usage = today(e, storage::vault_usage(e));
    vault_usage.used = add(e, vault_usage.used, value);
    if vault_usage.used > params.max_exit_per_day {
        panic_with_error!(e, VaultError::DailyCapExceeded);
    }
    storage::set_holder_usage(e, holder, &holder_usage);
    storage::set_vault_usage(e, &vault_usage);
}

/// `a + b`, or [`VaultError::MathOverflow`].
pub(crate) fn add(e: &Env, a: i128, b: i128) -> i128 {
    a.checked_add(b)
        .unwrap_or_else(|| panic_with_error!(e, VaultError::MathOverflow))
}

/// `a - b`, or [`VaultError::MathOverflow`].
pub(crate) fn sub(e: &Env, a: i128, b: i128) -> i128 {
    a.checked_sub(b)
        .unwrap_or_else(|| panic_with_error!(e, VaultError::MathOverflow))
}
