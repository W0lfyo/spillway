//! Client for the Spillway vault. Only the functions this contract calls are
//! declared: importing the vault's crate would also link its exported
//! functions into this contract's Wasm. Field names and types are those of
//! the vault's own types, so the encoded values are identical.

use soroban_sdk::{contractclient, contracttype, Address, Env, MuxedAddress};

/// The contracts the vault works with.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultConfig {
    /// The gated fund share.
    pub fund: Address,
    /// The stablecoin the vault pays in.
    pub asset: Address,
    /// The fund's SEP-40 NAV feed.
    pub oracle: Address,
    /// The fund's redemption desk, or the adapter that stands for it.
    pub desk: Address,
}

/// The vault's risk parameters. Only `fee_bps` is used here.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultParams {
    /// Instant exit fee, in basis points of the NAV value.
    pub fee_bps: u32,
    /// Oldest NAV accepted, in seconds.
    pub max_nav_age: u64,
    /// Largest move accepted between the two latest NAVs.
    pub max_nav_jump_bps: u32,
    /// Largest gap accepted with the reference feed.
    pub max_nav_divergence_bps: u32,
    /// Largest single exit.
    pub max_exit_per_tx: i128,
    /// Largest total exit per holder per day.
    pub max_exit_per_holder_per_day: i128,
    /// Largest total exit for the whole vault per day.
    pub max_exit_per_day: i128,
}

/// The price of an instant exit.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExitQuote {
    /// Fund shares sold.
    pub shares: i128,
    /// NAV used, scaled by the oracle's decimals.
    pub nav: i128,
    /// Ledger timestamp at which that NAV was published.
    pub nav_timestamp: u64,
    /// Value of the shares at NAV, rounded down.
    pub gross: i128,
    /// Exit fee kept by the vault, rounded up.
    pub fee: i128,
    /// Stablecoin paid to the holder: `gross - fee`.
    pub payout: i128,
}

/// The part of the vault this contract calls.
#[contractclient(name = "VaultClient")]
pub trait VaultInterface {
    /// The contracts the vault works with, fixed at its construction.
    fn config(e: Env) -> VaultConfig;
    /// The vault's current risk parameters.
    fn params(e: Env) -> VaultParams;
    /// Prices an exit at the guarded NAV.
    fn quote_exit(e: Env, shares: i128) -> ExitQuote;
    /// Sells `shares` of `holder` to the vault; returns what it paid.
    fn instant_exit(e: Env, holder: MuxedAddress, shares: i128, min_out: i128) -> i128;
}
