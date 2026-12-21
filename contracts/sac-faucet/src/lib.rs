//! # Classic stablecoin faucet (SIMULATED)
//!
//! **This contract is a simulation**: the testnet faucet of `ctUSD`, a
//! test stablecoin with no value issued as a classic Stellar asset, as USDC
//! is on Stellar. The classic-asset demo pays fund holders in it, so it can
//! show a payout to an account that has never held the stablecoin, and fresh
//! accounts still need no manual faucet.
//!
//! The issuer account creates the asset, deploys its Stellar Asset Contract
//! (SAC), makes this contract the SAC's admin and locks its own keys. From
//! then on only this contract can mint.
//!
//! - [`SacFaucet::faucet`]: any account gets up to [`FAUCET_MAX`] per call.
//!   The faucet first opens the account's trustline with the SAC's `trust`
//!   (CAP-73), so a fresh account receives the asset in one transaction.
//! - [`SacFaucet::set_asset_admin`]: the admin may hand the SAC's admin role
//!   to another address; without it the role would stay here for good.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::StellarAssetClient, Address, Env, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_macros::only_admin;

/// Decimals of every classic Stellar asset.
pub const DECIMALS: u32 = 7;
/// Largest amount one [`SacFaucet::faucet`] call may mint: 1,000,000 units.
pub const FAUCET_MAX: i128 = 1_000_000 * 10_i128.pow(DECIMALS);

/// Errors returned by the faucet.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum SacFaucetError {
    /// The amount is zero, negative or above [`FAUCET_MAX`].
    InvalidAmount = 1,
    /// The faucet has no asset configured.
    NotConfigured = 2,
}

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// The Stellar Asset Contract the faucet administers (instance).
    Asset,
}

/// Emitted when the admin hands the asset's admin role to another address.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AssetAdminChanged {
    /// The asset's new admin.
    #[topic]
    pub new_admin: Address,
}

/// The simulated stablecoin faucet.
#[contract]
pub struct SacFaucet;

#[contractimpl]
impl SacFaucet {
    /// Creates the faucet for `asset`, a classic asset's Stellar Asset
    /// Contract. `admin` may later hand the asset's admin role elsewhere.
    ///
    /// The faucet can mint only once the asset's admin role is its own.
    pub fn __constructor(e: &Env, admin: Address, asset: Address) {
        access_control::set_admin(e, &admin);
        e.storage().instance().set(&DataKey::Asset, &asset);
    }

    /// Mints `amount` of the asset to `to`, which must authorize the call.
    /// Open to anyone on testnet, capped at [`FAUCET_MAX`] per call.
    ///
    /// When `to` is an account (`G…`) with no trustline for the asset, the
    /// faucet opens one first (CAP-73) under the same authorization; the
    /// account needs the XLM reserve of one more ledger entry. The asset's
    /// contract emits the standard `mint` event.
    ///
    /// # Errors
    ///
    /// - [`SacFaucetError::InvalidAmount`] when `amount <= 0` or
    ///   `amount > FAUCET_MAX`.
    /// - The Stellar Asset Contract's errors, for example when the faucet is
    ///   not (or no longer) the asset's admin.
    pub fn faucet(e: &Env, to: Address, amount: i128) {
        to.require_auth();
        if amount <= 0 || amount > FAUCET_MAX {
            panic_with_error!(e, SacFaucetError::InvalidAmount);
        }
        let asset = StellarAssetClient::new(e, &Self::asset(e));
        asset.trust(&to);
        asset.mint(&to, &amount);
    }

    /// Makes `new_admin` the asset's admin, so the faucet can no longer
    /// mint. Admin only. Emits [`AssetAdminChanged`].
    #[only_admin]
    pub fn set_asset_admin(e: &Env, new_admin: Address) {
        StellarAssetClient::new(e, &Self::asset(e)).set_admin(&new_admin);
        AssetAdminChanged { new_admin }.publish(e);
    }

    /// The Stellar Asset Contract the faucet administers.
    pub fn asset(e: &Env) -> Address {
        e.storage()
            .instance()
            .get(&DataKey::Asset)
            .unwrap_or_else(|| panic_with_error!(e, SacFaucetError::NotConfigured))
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for SacFaucet {}

#[cfg(test)]
mod test;
