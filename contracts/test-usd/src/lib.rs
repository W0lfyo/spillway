//! # Test USD faucet stablecoin (SIMULATED)
//!
//! **This contract is a simulation**: a testnet-only stablecoin with no
//! value, so that the one-command demo and the web app's demo mode can fund
//! fresh accounts without any manual faucet (see
//! `docs/decisions/0002-demo-stablecoin.md`).
//!
//! - A standard OpenZeppelin fungible token (SEP-41), 7 decimals, with total
//!   supply tracking.
//! - [`TestUsd::faucet`]: any account can mint up to [`FAUCET_MAX`] to itself
//!   per call.
//! - [`TestUsd::mint`]: accounts with the `minter` role can mint any amount
//!   (used to fund the simulated issuer's cash reserve).
//!
//! The Spillway vault does not depend on this token: it accepts any SEP-41
//! stablecoin, including a Stellar Asset Contract such as Circle's USDC.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, panic_with_error, symbol_short, Address, Env,
    MuxedAddress, String, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_macros::only_role;
use stellar_tokens::fungible::{
    total_supply::{FungibleTotalSupply, TotalSupply},
    Base, Compose, FungibleToken,
};

/// Decimals of tUSD, as USDC on Stellar.
pub const DECIMALS: u32 = 7;
/// Largest amount one [`TestUsd::faucet`] call may mint: 1,000,000 tUSD.
pub const FAUCET_MAX: i128 = 1_000_000 * 10_i128.pow(DECIMALS);

/// Role allowed to mint without the faucet limit.
const MINTER_ROLE: Symbol = symbol_short!("minter");

/// Errors returned by the faucet.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum TestUsdError {
    /// The amount is zero, negative or above [`FAUCET_MAX`].
    InvalidAmount = 1,
}

/// The simulated stablecoin.
#[contract]
pub struct TestUsd;

#[contractimpl]
impl TestUsd {
    /// Creates the token. `admin` manages roles and receives the `minter`
    /// role.
    pub fn __constructor(e: &Env, admin: Address) {
        Base::set_metadata(
            e,
            DECIMALS,
            String::from_str(e, "Test USD (simulated)"),
            String::from_str(e, "tUSD"),
        );
        access_control::set_admin(e, &admin);
        access_control::grant_role_no_auth(e, &admin, &MINTER_ROLE, &admin);
    }

    /// Mints `amount` tUSD to `to`, which must authorize the call. Open to
    /// anyone on testnet, capped at [`FAUCET_MAX`] per call.
    ///
    /// Emits the standard SEP-41 `mint` event.
    ///
    /// # Errors
    ///
    /// [`TestUsdError::InvalidAmount`] when `amount <= 0` or
    /// `amount > FAUCET_MAX`.
    pub fn faucet(e: &Env, to: Address, amount: i128) {
        to.require_auth();
        if amount <= 0 || amount > FAUCET_MAX {
            panic_with_error!(e, TestUsdError::InvalidAmount);
        }
        <Self as FungibleToken>::ContractType::mint(e, &to, amount);
    }

    /// Mints `amount` tUSD to `to` with no limit. Requires the `minter` role
    /// and the minter's authorization.
    ///
    /// Emits the standard SEP-41 `mint` event.
    ///
    /// # Errors
    ///
    /// [`TestUsdError::InvalidAmount`] when `amount <= 0`.
    #[only_role(minter, "minter")]
    pub fn mint(e: &Env, to: Address, amount: i128, minter: Address) {
        if amount <= 0 {
            panic_with_error!(e, TestUsdError::InvalidAmount);
        }
        <Self as FungibleToken>::ContractType::mint(e, &to, amount);
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for TestUsd {
    type ContractType = Compose<(TotalSupply,)>;
}

#[contractimpl(contracttrait)]
impl FungibleTotalSupply for TestUsd {}

#[contractimpl(contracttrait)]
impl AccessControl for TestUsd {}

#[cfg(test)]
mod test;
