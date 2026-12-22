//! # Mock gated fund token (SIMULATED)
//!
//! **This contract is a simulation.** It stands in for the share token of a
//! tokenized money-market fund, which does not exist on testnet. It is a
//! standard OpenZeppelin RWA token (SEP-57 / ERC-3643 style); real funds may
//! use their own contract instead:
//!
//! - every mint and transfer checks the receiver (and sender) against the
//!   fund's identity verifier ([`mock_kyc`](../mock_kyc/index.html) on
//!   testnet), so only allowlisted wallets can hold shares;
//! - every operation runs the fund's compliance hooks;
//! - the issuer (role `manager`) can mint, burn, freeze and force-transfer.
//!
//! Muxed destinations are accepted (the library default): identity and
//! compliance run against the base address, and the muxed ID is recorded in
//! the transfer event, which lets custodians attribute shares to
//! sub-accounts.
#![no_std]

use soroban_sdk::{
    contract, contractimpl, symbol_short, Address, Env, MuxedAddress, String, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_contract_utils::pausable::{self as pausable, Pausable};
use stellar_macros::{only_admin, only_role};
use stellar_tokens::{
    fungible::{total_supply::FungibleTotalSupply, Base, Compose, FungibleToken},
    rwa::{RWAToken, RWA},
};

/// Role held by the (simulated) fund issuer for privileged token operations.
const MANAGER_ROLE: Symbol = symbol_short!("manager");

/// Decimals of the fund share, as on Stellar's tokenized funds.
pub const DECIMALS: u32 = 7;

/// The simulated fund share token.
#[contract]
pub struct MockFund;

#[contractimpl]
impl MockFund {
    /// Creates the fund token.
    ///
    /// - `admin` administers roles and can pause the token.
    /// - `manager` is the simulated issuer: it mints, burns and freezes.
    /// - `compliance` and `identity_verifier` are the fund's compliance and
    ///   KYC contracts, called on every token operation.
    pub fn __constructor(
        e: &Env,
        name: String,
        symbol: String,
        admin: Address,
        manager: Address,
        compliance: Address,
        identity_verifier: Address,
    ) {
        Base::set_metadata(e, DECIMALS, name, symbol);
        access_control::set_admin(e, &admin);
        access_control::grant_role_no_auth(e, &manager, &MANAGER_ROLE, &admin);
        RWA::set_compliance(e, &compliance);
        RWA::set_identity_verifier(e, &identity_verifier);
    }
}

#[contractimpl(contracttrait)]
impl Pausable for MockFund {
    /// Pauses all token transfers. Admin only.
    #[only_admin]
    fn pause(e: &Env, _caller: Address) {
        pausable::pause(e);
    }

    /// Resumes token transfers. Admin only.
    #[only_admin]
    fn unpause(e: &Env, _caller: Address) {
        pausable::unpause(e);
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for MockFund {
    type ContractType = Compose<(RWA,)>;
}

#[contractimpl(contracttrait)]
impl FungibleTotalSupply for MockFund {}

#[contractimpl(contracttrait)]
impl RWAToken for MockFund {
    /// Moves shares without the holder's consent (regulatory action).
    #[only_role(operator, "manager")]
    fn forced_transfer(e: &Env, from: Address, to: Address, amount: i128, operator: Address) {
        RWA::forced_transfer(e, &from, &to, amount);
    }

    /// Issues new shares to a verified account (subscription).
    #[only_role(operator, "manager")]
    fn mint(e: &Env, to: Address, amount: i128, operator: Address) {
        <Self as FungibleToken>::ContractType::mint(e, &to, amount);
    }

    /// Cancels shares (redemption).
    #[only_role(operator, "manager")]
    fn burn(e: &Env, user_address: Address, amount: i128, operator: Address) {
        RWA::burn(e, &user_address, amount);
    }

    /// Moves a lost account's balance to its recovery account.
    #[only_role(operator, "manager")]
    fn recover_balance(
        e: &Env,
        old_account: Address,
        new_account: Address,
        operator: Address,
    ) -> bool {
        RWA::recover_balance(e, &old_account, &new_account)
    }

    /// Freezes or unfreezes an account.
    #[only_role(operator, "manager")]
    fn set_address_frozen(e: &Env, user_address: Address, freeze: bool, operator: Address) {
        RWA::set_address_frozen(e, &user_address, freeze);
    }

    /// Freezes part of an account's balance.
    #[only_role(operator, "manager")]
    fn freeze_partial_tokens(e: &Env, user_address: Address, amount: i128, operator: Address) {
        RWA::freeze_partial_tokens(e, &user_address, amount);
    }

    /// Unfreezes part of an account's balance.
    #[only_role(operator, "manager")]
    fn unfreeze_partial_tokens(e: &Env, user_address: Address, amount: i128, operator: Address) {
        RWA::unfreeze_partial_tokens(e, &user_address, amount);
    }

    /// Batch version of [`RWAToken::forced_transfer`].
    #[only_role(operator, "manager")]
    fn batch_forced_transfer(
        e: &Env,
        from_list: Vec<Address>,
        to_list: Vec<Address>,
        amounts: Vec<i128>,
        operator: Address,
    ) {
        RWA::batch_forced_transfer(e, &from_list, &to_list, &amounts);
    }

    /// Batch version of [`RWAToken::mint`].
    #[only_role(operator, "manager")]
    fn batch_mint(e: &Env, to_list: Vec<Address>, amounts: Vec<i128>, operator: Address) {
        <Self as FungibleToken>::ContractType::batch_mint(e, &to_list, &amounts);
    }

    /// Batch version of [`RWAToken::burn`].
    #[only_role(operator, "manager")]
    fn batch_burn(e: &Env, user_addresses: Vec<Address>, amounts: Vec<i128>, operator: Address) {
        RWA::batch_burn(e, &user_addresses, &amounts);
    }

    /// Batch version of [`RWAToken::set_address_frozen`].
    #[only_role(operator, "manager")]
    fn batch_set_address_frozen(
        e: &Env,
        user_addresses: Vec<Address>,
        freeze_list: Vec<bool>,
        operator: Address,
    ) {
        RWA::batch_set_address_frozen(e, &user_addresses, &freeze_list);
    }

    /// Batch version of [`RWAToken::freeze_partial_tokens`].
    #[only_role(operator, "manager")]
    fn batch_freeze_partial_tokens(
        e: &Env,
        user_addresses: Vec<Address>,
        amounts: Vec<i128>,
        operator: Address,
    ) {
        RWA::batch_freeze_partial_tokens(e, &user_addresses, &amounts);
    }

    /// Batch version of [`RWAToken::unfreeze_partial_tokens`].
    #[only_role(operator, "manager")]
    fn batch_unfreeze_partial_tokens(
        e: &Env,
        user_addresses: Vec<Address>,
        amounts: Vec<i128>,
        operator: Address,
    ) {
        RWA::batch_unfreeze_partial_tokens(e, &user_addresses, &amounts);
    }

    /// Replaces the compliance contract.
    #[only_role(operator, "manager")]
    fn set_compliance(e: &Env, compliance: Address, operator: Address) {
        RWA::set_compliance(e, &compliance);
    }

    /// Replaces the identity verifier contract.
    #[only_role(operator, "manager")]
    fn set_identity_verifier(e: &Env, identity_verifier: Address, operator: Address) {
        RWA::set_identity_verifier(e, &identity_verifier);
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for MockFund {}

#[cfg(test)]
mod test;
