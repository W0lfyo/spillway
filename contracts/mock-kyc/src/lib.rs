//! # Mock KYC registry (SIMULATED)
//!
//! **This contract is a simulation.** On testnet there is no real fund issuer
//! and no real KYC provider, so this contract stands in for the identity
//! verifier that a regulated fund (for example a tokenized money-market fund)
//! plugs into its OpenZeppelin RWA token.
//!
//! It keeps a plain allowlist of verified accounts. The RWA token calls
//! [`MockKyc::verify_identity`] on every mint and transfer; the call panics
//! with [`RWAError::IdentityVerificationFailed`] when the account is not on
//! the allowlist, which reverts the whole token operation.
//!
//! **Testnet only:** when the admin turns it on, any account can add itself
//! with [`MockKyc::self_verify`], so that the demo can use fresh throwaway
//! accounts. This stands for "the investor completed the issuer's KYC" and
//! must not exist in a real registry.
//!
//! A real deployment would use OpenZeppelin's claim-based identity verifier
//! (identity registry storage plus claim topics and issuers) instead.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Env, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_macros::only_admin;
use stellar_tokens::rwa::RWAError;

/// About 30 days of ledgers at 5 seconds per ledger.
const VERIFIED_TTL_EXTEND: u32 = 30 * 17_280;
/// Extend the entry when fewer than about 29 days remain.
const VERIFIED_TTL_THRESHOLD: u32 = VERIFIED_TTL_EXTEND - 17_280;

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// `true` when the account has passed (simulated) KYC.
    Verified(Address),
    /// `true` when [`MockKyc::self_verify`] is open (instance storage).
    SelfVerifyEnabled,
}

/// Errors returned by the registry.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum MockKycError {
    /// [`MockKyc::self_verify`] is turned off.
    SelfVerifyDisabled = 1,
}

/// Emitted when an account is added to or removed from the allowlist.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VerificationSet {
    /// The account whose status changed.
    #[topic]
    pub account: Address,
    /// The new status.
    pub verified: bool,
}

/// Emitted when the admin opens or closes [`MockKyc::self_verify`].
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SelfVerifySet {
    /// The new setting.
    pub enabled: bool,
}

/// The simulated KYC registry contract.
#[contract]
pub struct MockKyc;

#[contractimpl]
impl MockKyc {
    /// Creates the registry and makes `admin` its administrator.
    pub fn __constructor(e: &Env, admin: Address) {
        access_control::set_admin(e, &admin);
    }

    /// Adds `account` to the allowlist (`verified = true`) or removes it.
    ///
    /// Requires the admin's authorization.
    /// Emits [`VerificationSet`].
    #[only_admin]
    pub fn set_verified(e: &Env, account: Address, verified: bool) {
        let key = DataKey::Verified(account.clone());
        if verified {
            e.storage().persistent().set(&key, &true);
            e.storage()
                .persistent()
                .extend_ttl(&key, VERIFIED_TTL_THRESHOLD, VERIFIED_TTL_EXTEND);
        } else {
            e.storage().persistent().remove(&key);
        }
        VerificationSet { account, verified }.publish(e);
    }

    /// Opens (`enabled = true`) or closes [`MockKyc::self_verify`].
    ///
    /// Requires the admin's authorization. Closed by default.
    /// Emits [`SelfVerifySet`].
    #[only_admin]
    pub fn set_self_verify_enabled(e: &Env, enabled: bool) {
        e.storage()
            .instance()
            .set(&DataKey::SelfVerifyEnabled, &enabled);
        e.storage()
            .instance()
            .extend_ttl(VERIFIED_TTL_THRESHOLD, VERIFIED_TTL_EXTEND);
        SelfVerifySet { enabled }.publish(e);
    }

    /// Returns `true` when [`MockKyc::self_verify`] is open.
    pub fn self_verify_enabled(e: &Env) -> bool {
        e.storage()
            .instance()
            .get(&DataKey::SelfVerifyEnabled)
            .unwrap_or(false)
    }

    /// **Testnet only (SIMULATED KYC).** Adds `account` to the allowlist.
    /// Stands for "this investor completed the issuer's KYC", so that the
    /// demo can use fresh accounts.
    ///
    /// Requires `account`'s authorization.
    /// Emits [`VerificationSet`].
    ///
    /// # Errors
    ///
    /// [`MockKycError::SelfVerifyDisabled`] when the admin has not opened it.
    pub fn self_verify(e: &Env, account: Address) {
        account.require_auth();
        if !Self::self_verify_enabled(e) {
            panic_with_error!(e, MockKycError::SelfVerifyDisabled);
        }
        let key = DataKey::Verified(account.clone());
        e.storage().persistent().set(&key, &true);
        e.storage()
            .persistent()
            .extend_ttl(&key, VERIFIED_TTL_THRESHOLD, VERIFIED_TTL_EXTEND);
        VerificationSet {
            account,
            verified: true,
        }
        .publish(e);
    }

    /// Returns `true` when `account` is on the allowlist.
    pub fn is_verified(e: &Env, account: Address) -> bool {
        let key = DataKey::Verified(account);
        let verified = e.storage().persistent().get(&key).unwrap_or(false);
        if verified {
            e.storage()
                .persistent()
                .extend_ttl(&key, VERIFIED_TTL_THRESHOLD, VERIFIED_TTL_EXTEND);
        }
        verified
    }

    /// Identity check called by the RWA token on every mint and transfer.
    ///
    /// # Errors
    ///
    /// Panics with [`RWAError::IdentityVerificationFailed`] when `account` is
    /// not on the allowlist.
    pub fn verify_identity(e: &Env, account: Address) {
        if !Self::is_verified(e, account) {
            panic_with_error!(e, RWAError::IdentityVerificationFailed);
        }
    }

    /// Account recovery is not simulated: always returns `None`.
    pub fn recovery_target(_e: &Env, _old_account: Address) -> Option<Address> {
        None
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for MockKyc {}

#[cfg(test)]
mod test;
