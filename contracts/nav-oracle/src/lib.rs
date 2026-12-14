//! # Fund NAV oracle (SIMULATED)
//!
//! **This contract is a simulation.** A real tokenized fund publishes its net
//! asset value (NAV) per share once per business day; no such feed exists on
//! Stellar testnet, so this contract plays the issuer's NAV publisher.
//!
//! - It exposes the read side of SEP-40 ([`sep40::PriceFeedTrait`]): the
//!   price of one fund share (for example `Asset::Stellar(dOVN)`) in the base
//!   asset `USD`, with 7 decimals, and the ledger timestamp of each update.
//! - Only accounts with the `publisher` role can publish. Timestamps come from
//!   the ledger and must strictly increase, so a consumer can always judge
//!   how fresh a NAV is.
//! - [`NavOracle::publish_accrued`] simulates the daily NAV growth of a
//!   money-market fund: it grows the last NAV by a yearly yield, pro rata of
//!   the time elapsed since the last publication.
//!
//! The oracle keeps the last [`MAX_HISTORY`] prices of every asset.
#![no_std]

use sep40::{Asset, PriceData, PriceFeedTrait};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    symbol_short, Address, Env, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_macros::only_role;

/// Number of decimals of every price.
pub const DECIMALS: u32 = 7;
/// Expected interval between two NAV publications: one day, in seconds.
pub const RESOLUTION: u32 = 86_400;
/// Number of price records kept per asset.
pub const MAX_HISTORY: u32 = 30;
/// Highest yearly yield accepted by [`NavOracle::publish_accrued`]: 20%.
pub const MAX_APY_BPS: u32 = 2_000;

const SECONDS_PER_YEAR: i128 = 365 * 86_400;
const BPS: i128 = 10_000;

/// About 30 days of ledgers at 5 seconds per ledger.
const TTL_EXTEND: u32 = 30 * 17_280;
/// Extend an entry when fewer than about 29 days remain.
const TTL_THRESHOLD: u32 = TTL_EXTEND - 17_280;

/// Role allowed to publish prices.
const PUBLISHER_ROLE: Symbol = symbol_short!("publisher");

/// Errors returned by the oracle.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum NavOracleError {
    /// The price is zero or negative.
    InvalidPrice = 1,
    /// A price was already published at this ledger timestamp or later.
    TimestampNotIncreasing = 2,
    /// The asset has no price yet.
    NoPrice = 3,
    /// The yearly yield is above [`MAX_APY_BPS`].
    InvalidYield = 4,
    /// An intermediate amount does not fit in an `i128`.
    MathOverflow = 5,
}

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// The base asset (instance storage).
    Base,
    /// Every asset with at least one price (instance storage).
    Assets,
    /// Price history of one asset, oldest first (persistent storage).
    History(Asset),
}

/// Emitted for every new price.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavPublished {
    /// The asset priced.
    #[topic]
    pub asset: Asset,
    /// The new price, with [`DECIMALS`] decimals.
    pub price: i128,
    /// The ledger timestamp of the price.
    pub timestamp: u64,
}

/// The simulated NAV oracle.
#[contract]
pub struct NavOracle;

#[contractimpl]
impl NavOracle {
    /// Creates the oracle.
    ///
    /// - `admin` manages roles.
    /// - `publisher` receives the `publisher` role (the simulated issuer).
    /// - `base` is the asset prices are quoted in, for example
    ///   `Asset::Other("USD")`.
    pub fn __constructor(e: &Env, admin: Address, publisher: Address, base: Asset) {
        access_control::set_admin(e, &admin);
        access_control::grant_role_no_auth(e, &publisher, &PUBLISHER_ROLE, &admin);
        e.storage().instance().set(&DataKey::Base, &base);
        e.storage()
            .instance()
            .set(&DataKey::Assets, &Vec::<Asset>::new(e));
    }

    /// Publishes `price` for `asset` at the current ledger timestamp.
    ///
    /// Requires the `publisher` role and its authorization.
    /// Emits [`NavPublished`].
    ///
    /// # Errors
    ///
    /// - [`NavOracleError::InvalidPrice`] when `price <= 0`.
    /// - [`NavOracleError::TimestampNotIncreasing`] when a price was already
    ///   published for `asset` at this ledger timestamp.
    #[only_role(publisher, "publisher")]
    pub fn publish(e: &Env, asset: Asset, price: i128, publisher: Address) {
        Self::record(e, asset, price);
    }

    /// Publishes a NAV grown from the last one by `apy_bps` per year, pro
    /// rata of the seconds elapsed since that last price (simple interest).
    /// Simulates the daily NAV of a money-market fund. Returns the new price.
    ///
    /// Requires the `publisher` role and its authorization.
    /// Emits [`NavPublished`].
    ///
    /// # Errors
    ///
    /// - [`NavOracleError::InvalidYield`] when `apy_bps > MAX_APY_BPS`.
    /// - [`NavOracleError::NoPrice`] when `asset` has no price yet.
    /// - [`NavOracleError::TimestampNotIncreasing`] when a price was already
    ///   published for `asset` at this ledger timestamp.
    /// - [`NavOracleError::MathOverflow`] on overflow.
    #[only_role(publisher, "publisher")]
    pub fn publish_accrued(e: &Env, asset: Asset, apy_bps: u32, publisher: Address) -> i128 {
        if apy_bps > MAX_APY_BPS {
            panic_with_error!(e, NavOracleError::InvalidYield);
        }
        let Some(last) = Self::last(e, &asset) else {
            panic_with_error!(e, NavOracleError::NoPrice);
        };
        let now = e.ledger().timestamp();
        if now <= last.timestamp {
            panic_with_error!(e, NavOracleError::TimestampNotIncreasing);
        }
        let price = accrue(last.price, apy_bps, now - last.timestamp)
            .unwrap_or_else(|| panic_with_error!(e, NavOracleError::MathOverflow));
        Self::record(e, asset, price);
        price
    }

    fn history(e: &Env, asset: &Asset) -> Vec<PriceData> {
        let key = DataKey::History(asset.clone());
        let history: Option<Vec<PriceData>> = e.storage().persistent().get(&key);
        match history {
            Some(h) => {
                e.storage()
                    .persistent()
                    .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
                h
            }
            None => Vec::new(e),
        }
    }

    fn last(e: &Env, asset: &Asset) -> Option<PriceData> {
        let history = Self::history(e, asset);
        history.last()
    }

    fn record(e: &Env, asset: Asset, price: i128) {
        if price <= 0 {
            panic_with_error!(e, NavOracleError::InvalidPrice);
        }
        let timestamp = e.ledger().timestamp();
        let mut history = Self::history(e, &asset);
        if let Some(last) = history.last() {
            if timestamp <= last.timestamp {
                panic_with_error!(e, NavOracleError::TimestampNotIncreasing);
            }
        } else {
            let mut assets: Vec<Asset> = e
                .storage()
                .instance()
                .get(&DataKey::Assets)
                .unwrap_or_else(|| Vec::new(e));
            assets.push_back(asset.clone());
            e.storage().instance().set(&DataKey::Assets, &assets);
        }
        history.push_back(PriceData { price, timestamp });
        while history.len() > MAX_HISTORY {
            history.pop_front();
        }
        let key = DataKey::History(asset.clone());
        e.storage().persistent().set(&key, &history);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);

        NavPublished {
            asset,
            price,
            timestamp,
        }
        .publish(e);
    }
}

/// `price * (1 + apy_bps / 10_000 * elapsed / year)`, rounded down.
fn accrue(price: i128, apy_bps: u32, elapsed: u64) -> Option<i128> {
    let growth = price
        .checked_mul(i128::from(apy_bps))?
        .checked_mul(i128::from(elapsed))?
        / (BPS * SECONDS_PER_YEAR);
    price.checked_add(growth)
}

#[contractimpl]
impl PriceFeedTrait for NavOracle {
    /// The asset all prices are quoted in.
    fn base(env: Env) -> Asset {
        env.storage()
            .instance()
            .get(&DataKey::Base)
            .unwrap_or_else(|| Asset::Other(symbol_short!("USD")))
    }

    /// Every asset with at least one price.
    fn assets(env: Env) -> Vec<Asset> {
        env.storage()
            .instance()
            .get(&DataKey::Assets)
            .unwrap_or_else(|| Vec::new(&env))
    }

    /// Always [`DECIMALS`].
    fn decimals(_env: Env) -> u32 {
        DECIMALS
    }

    /// Always [`RESOLUTION`] (one day).
    fn resolution(_env: Env) -> u32 {
        RESOLUTION
    }

    /// The price published exactly at `timestamp`, if it is still in the
    /// history.
    fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData> {
        Self::history(&env, &asset)
            .iter()
            .find(|p| p.timestamp == timestamp)
    }

    /// The last `records` prices, most recent first. `None` when the asset
    /// has no price.
    fn prices(env: Env, asset: Asset, records: u32) -> Option<Vec<PriceData>> {
        let history = Self::history(&env, &asset);
        if history.is_empty() {
            return None;
        }
        let mut out = Vec::new(&env);
        for p in history.iter().rev().take(records as usize) {
            out.push_back(p);
        }
        Some(out)
    }

    /// The most recent price, if any.
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        Self::last(&env, &asset)
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for NavOracle {}

#[cfg(test)]
mod test;
