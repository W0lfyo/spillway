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
/// Length of a cap day, in seconds.
pub const DAY: u64 = 86_400;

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
        && p.max_exit_per_tx > 0
        && p.max_exit_per_holder_per_day > 0
        && p.max_exit_per_day > 0
        && p.max_exit_per_tx <= p.max_exit_per_day
        && p.max_exit_per_holder_per_day <= p.max_exit_per_day;
    if !ok {
        panic_with_error!(e, VaultError::InvalidParameter);
    }
}

/// `10^decimals` of the oracle's prices.
pub(crate) fn nav_scale(e: &Env, config: &VaultConfig) -> i128 {
    let decimals = PriceFeedClient::new(e, &config.oracle).decimals();
    10_i128
        .checked_pow(decimals)
        .unwrap_or_else(|| panic_with_error!(e, VaultError::MathOverflow))
}

/// The latest NAV, without the freshness and jump checks. Used to value the
/// fund shares the vault holds.
///
/// # Errors
///
/// [`VaultError::NoNav`] when the oracle has no positive NAV.
pub(crate) fn last_nav(e: &Env, config: &VaultConfig) -> PriceData {
    let nav = PriceFeedClient::new(e, &config.oracle)
        .lastprice(&Asset::Stellar(config.fund.clone()))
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
/// - [`VaultError::NavStale`]: older than `max_nav_age`;
/// - [`VaultError::NavJump`]: more than `max_nav_jump_bps` away from the
///   previous NAV.
pub(crate) fn check_nav(
    e: &Env,
    config: &VaultConfig,
    params: &VaultParams,
) -> Result<PriceData, VaultError> {
    let history = PriceFeedClient::new(e, &config.oracle)
        .prices(&Asset::Stellar(config.fund.clone()), &2)
        .ok_or(VaultError::NoNav)?;
    let latest = history.get(0).ok_or(VaultError::NoNav)?;
    if latest.price <= 0 {
        return Err(VaultError::NoNav);
    }
    let age = e.ledger().timestamp().saturating_sub(latest.timestamp);
    if age > params.max_nav_age {
        return Err(VaultError::NavStale);
    }
    if let Some(previous) = history.get(1) {
        if previous.price > 0 {
            // |latest - previous| / previous > jump / 10,000, without division.
            let moved = (latest.price - previous.price)
                .checked_abs()
                .and_then(|d| d.checked_mul(BPS))
                .ok_or(VaultError::MathOverflow)?;
            let allowed = previous
                .price
                .checked_mul(i128::from(params.max_nav_jump_bps))
                .ok_or(VaultError::MathOverflow)?;
            if moved > allowed {
                return Err(VaultError::NavJump);
            }
        }
    }
    Ok(latest)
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
