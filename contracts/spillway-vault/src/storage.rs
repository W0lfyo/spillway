//! Storage keys and typed accessors.

use soroban_sdk::{contracttype, panic_with_error, Address, Env, Vec};

use crate::types::{
    DailyUsage, LockedFees, OpenRedemption, QueueTotals, VaultConfig, VaultError, VaultParams,
    WithdrawRequest,
};

/// About 30 days of ledgers at 5 seconds per ledger.
pub(crate) const TTL_EXTEND: u32 = 30 * 17_280;
/// Extend an entry when fewer than about 29 days remain.
pub(crate) const TTL_THRESHOLD: u32 = TTL_EXTEND - 17_280;
/// A holder's daily usage lives two days (temporary storage).
const USAGE_TTL: u32 = 2 * 17_280;

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// [`VaultConfig`] (instance).
    Config,
    /// [`VaultParams`] (instance).
    Params,
    /// The vault's [`DailyUsage`] (instance).
    VaultUsage,
    /// One holder's [`DailyUsage`] (temporary: it expires by itself).
    HolderUsage(Address),
    /// `Vec<OpenRedemption>`: desk requests not settled yet (instance).
    OpenRedemptions,
    /// [`QueueTotals`] of the LP withdrawal queue (instance).
    Queue,
    /// Id of the next LP withdrawal request (instance).
    NextWithdrawId,
    /// One [`WithdrawRequest`] (persistent).
    Withdraw(u64),
    /// The reference NAV feed's `Address`, when one is set (instance).
    ReferenceFeed,
    /// [`LockedFees`] of the latest exits (instance).
    LockedFees,
    /// `i32`: the fund share's decimals minus the stablecoin's (instance).
    DecimalsGap,
}

/// Keeps the contract instance (config, params, counters) alive.
pub(crate) fn bump_instance(e: &Env) {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

pub(crate) fn config(e: &Env) -> VaultConfig {
    e.storage()
        .instance()
        .get(&DataKey::Config)
        .unwrap_or_else(|| panic_with_error!(e, VaultError::InvalidParameter))
}

pub(crate) fn set_config(e: &Env, config: &VaultConfig) {
    e.storage().instance().set(&DataKey::Config, config);
}

/// The fund share's decimals minus the stablecoin's.
pub(crate) fn decimals_gap(e: &Env) -> i32 {
    e.storage()
        .instance()
        .get(&DataKey::DecimalsGap)
        .unwrap_or(0)
}

pub(crate) fn set_decimals_gap(e: &Env, gap: i32) {
    e.storage().instance().set(&DataKey::DecimalsGap, &gap);
}

pub(crate) fn params(e: &Env) -> VaultParams {
    e.storage()
        .instance()
        .get(&DataKey::Params)
        .unwrap_or_else(|| panic_with_error!(e, VaultError::InvalidParameter))
}

pub(crate) fn set_params(e: &Env, params: &VaultParams) {
    e.storage().instance().set(&DataKey::Params, params);
}

pub(crate) fn reference_feed(e: &Env) -> Option<Address> {
    e.storage().instance().get(&DataKey::ReferenceFeed)
}

pub(crate) fn set_reference_feed(e: &Env, feed: Option<&Address>) {
    match feed {
        Some(feed) => e.storage().instance().set(&DataKey::ReferenceFeed, feed),
        None => e.storage().instance().remove(&DataKey::ReferenceFeed),
    }
}

pub(crate) fn vault_usage(e: &Env) -> Option<DailyUsage> {
    e.storage().instance().get(&DataKey::VaultUsage)
}

pub(crate) fn set_vault_usage(e: &Env, usage: &DailyUsage) {
    e.storage().instance().set(&DataKey::VaultUsage, usage);
}

pub(crate) fn holder_usage(e: &Env, holder: &Address) -> Option<DailyUsage> {
    e.storage()
        .temporary()
        .get(&DataKey::HolderUsage(holder.clone()))
}

pub(crate) fn set_holder_usage(e: &Env, holder: &Address, usage: &DailyUsage) {
    let key = DataKey::HolderUsage(holder.clone());
    e.storage().temporary().set(&key, usage);
    e.storage()
        .temporary()
        .extend_ttl(&key, USAGE_TTL, USAGE_TTL);
}

pub(crate) fn open_redemptions(e: &Env) -> Vec<OpenRedemption> {
    e.storage()
        .instance()
        .get(&DataKey::OpenRedemptions)
        .unwrap_or_else(|| Vec::new(e))
}

pub(crate) fn set_open_redemptions(e: &Env, open: &Vec<OpenRedemption>) {
    e.storage().instance().set(&DataKey::OpenRedemptions, open);
}

pub(crate) fn queue(e: &Env) -> QueueTotals {
    e.storage()
        .instance()
        .get(&DataKey::Queue)
        .unwrap_or_default()
}

pub(crate) fn set_queue(e: &Env, queue: &QueueTotals) {
    e.storage().instance().set(&DataKey::Queue, queue);
}

pub(crate) fn locked_fees(e: &Env) -> LockedFees {
    e.storage()
        .instance()
        .get(&DataKey::LockedFees)
        .unwrap_or_default()
}

pub(crate) fn set_locked_fees(e: &Env, fees: &LockedFees) {
    e.storage().instance().set(&DataKey::LockedFees, fees);
}

/// Takes the next LP withdrawal id.
pub(crate) fn take_withdraw_id(e: &Env) -> u64 {
    let id: u64 = e
        .storage()
        .instance()
        .get(&DataKey::NextWithdrawId)
        .unwrap_or(1);
    e.storage()
        .instance()
        .set(&DataKey::NextWithdrawId, &(id + 1));
    id
}

pub(crate) fn next_withdraw_id(e: &Env) -> u64 {
    e.storage()
        .instance()
        .get(&DataKey::NextWithdrawId)
        .unwrap_or(1)
}

pub(crate) fn withdraw_request(e: &Env, id: u64) -> Option<WithdrawRequest> {
    let key = DataKey::Withdraw(id);
    let request: Option<WithdrawRequest> = e.storage().persistent().get(&key);
    if request.is_some() {
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
    }
    request
}

pub(crate) fn set_withdraw_request(e: &Env, id: u64, request: &WithdrawRequest) {
    let key = DataKey::Withdraw(id);
    e.storage().persistent().set(&key, request);
    e.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}
