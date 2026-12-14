//! # SEP-40 price feed interface
//!
//! Types and a client for the consumer side of
//! [SEP-40](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0040.md),
//! the Stellar oracle interface. The simulated `nav-oracle` implements
//! [`PriceFeedTrait`]; the redemption desk and the Spillway vault read it
//! through [`PriceFeedClient`].
//!
//! This crate holds no contract: it only shares the wire types, so that every
//! contract encodes `Asset` and `PriceData` the same way.
#![no_std]

use soroban_sdk::{contractclient, contracttype, Address, Env, Symbol, Vec};

/// An asset quoted by a price feed.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    /// A Stellar asset or token, identified by its contract address.
    Stellar(Address),
    /// Anything else, identified by a symbol (for example `USD`).
    Other(Symbol),
}

/// One price record.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    /// The price of one unit of the asset in the feed's base asset, scaled by
    /// `10^decimals()`.
    pub price: i128,
    /// Ledger timestamp (seconds) at which the price was published.
    pub timestamp: u64,
}

/// The SEP-40 consumer interface.
#[contractclient(name = "PriceFeedClient")]
pub trait PriceFeedTrait {
    /// The asset all prices are quoted in.
    fn base(env: Env) -> Asset;
    /// Every asset the feed quotes.
    fn assets(env: Env) -> Vec<Asset>;
    /// Number of decimals of every price.
    fn decimals(env: Env) -> u32;
    /// Expected interval between two prices, in seconds.
    fn resolution(env: Env) -> u32;
    /// The price published exactly at `timestamp`, if any.
    fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData>;
    /// The last `records` prices, most recent first.
    fn prices(env: Env, asset: Asset, records: u32) -> Option<Vec<PriceData>>;
    /// The most recent price.
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}
