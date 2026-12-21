//! The fund share's privileged operations (issue, cancel, supply) for the
//! two kinds of fund share the desk supports.
//!
//! - An OpenZeppelin RWA token (SEP-57): the desk holds the token's
//!   `manager` role and calls its `mint`, `burn` and `total_supply`.
//! - A classic Stellar asset, through its Stellar Asset Contract (SAC): the
//!   desk is the SAC's admin, so it mints, and it burns the shares it holds.
//!   A SAC has no total supply, so the desk counts the shares it has issued
//!   and not cancelled. That count is the supply as long as the desk is the
//!   only issuer, which holds once the issuer account has made the desk the
//!   SAC's admin and locked its own keys (as the deployment scripts do).

use soroban_sdk::{
    panic_with_error,
    token::{StellarAssetClient, TokenClient},
    Address, Env, Executable,
};

use crate::{DataKey, DeskConfig, DeskError, FundClient};

/// `true` when the fund share is a classic asset's Stellar Asset Contract.
pub(crate) fn is_stellar_asset(config: &DeskConfig) -> bool {
    matches!(config.fund.executable(), Some(Executable::StellarAsset))
}

/// Panics with [`DeskError::NotStellarAsset`] unless the fund share is a
/// classic asset: holder approval lives in the SAC only for those.
pub(crate) fn require_stellar_asset(e: &Env, config: &DeskConfig) {
    if !is_stellar_asset(config) {
        panic_with_error!(e, DeskError::NotStellarAsset);
    }
}

/// Issues `shares` new fund shares to `to`.
pub(crate) fn mint(e: &Env, config: &DeskConfig, to: &Address, shares: i128) {
    if is_stellar_asset(config) {
        set_classic_supply(e, classic_supply(e).checked_add(shares));
        StellarAssetClient::new(e, &config.fund).mint(to, &shares);
    } else {
        FundClient::new(e, &config.fund).mint(to, &shares, &e.current_contract_address());
    }
}

/// Cancels `shares` fund shares held by the desk.
pub(crate) fn burn_held(e: &Env, config: &DeskConfig, shares: i128) {
    let desk = e.current_contract_address();
    if is_stellar_asset(config) {
        set_classic_supply(e, classic_supply(e).checked_sub(shares));
        TokenClient::new(e, &config.fund).burn(&desk, &shares);
    } else {
        FundClient::new(e, &config.fund).burn(&desk, &shares, &desk);
    }
}

/// Fund shares in circulation.
pub(crate) fn supply(e: &Env, config: &DeskConfig) -> i128 {
    if is_stellar_asset(config) {
        classic_supply(e)
    } else {
        FundClient::new(e, &config.fund).total_supply()
    }
}

/// Shares of a classic-asset fund the desk has issued and not cancelled.
fn classic_supply(e: &Env) -> i128 {
    e.storage()
        .instance()
        .get(&DataKey::ClassicSupply)
        .unwrap_or(0)
}

fn set_classic_supply(e: &Env, supply: Option<i128>) {
    let supply = supply
        .filter(|s| *s >= 0)
        .unwrap_or_else(|| panic_with_error!(e, DeskError::MathOverflow));
    e.storage().instance().set(&DataKey::ClassicSupply, &supply);
}
