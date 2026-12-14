//! # Mock fund compliance (SIMULATED)
//!
//! **This contract is a simulation** of the compliance contract that a
//! regulated fund binds to its OpenZeppelin RWA token. It is the standard
//! OpenZeppelin compliance contract: the token calls its hooks on every
//! mint, burn and transfer, and each registered module may reject the
//! operation. With no module registered, every operation is allowed (the
//! identity check still applies, through the identity verifier).
#![no_std]

use soroban_sdk::{contract, contractimpl, symbol_short, Address, Env, Symbol, Vec};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_macros::only_role;
use stellar_tokens::rwa::{
    compliance::{self as compliance, AccountSnapshot, Compliance, ComplianceHook, TransferKind},
    utils::token_binder::{self as binder, TokenBinder},
};

/// Role allowed to bind tokens and manage compliance modules.
const MANAGER_ROLE: Symbol = symbol_short!("manager");

/// The simulated compliance contract.
#[contract]
pub struct MockCompliance;

#[contractimpl]
impl MockCompliance {
    /// Creates the contract, makes `admin` its administrator and grants the
    /// `manager` role to `manager`.
    pub fn __constructor(e: &Env, admin: Address, manager: Address) {
        access_control::set_admin(e, &admin);
        access_control::grant_role_no_auth(e, &manager, &MANAGER_ROLE, &admin);
    }
}

#[contractimpl(contracttrait)]
impl TokenBinder for MockCompliance {
    /// Binds `token` so that it may call the compliance hooks.
    #[only_role(operator, "manager")]
    fn bind_token(e: &Env, token: Address, operator: Address) {
        binder::bind_token(e, &token);
    }

    /// Unbinds `token`.
    #[only_role(operator, "manager")]
    fn unbind_token(e: &Env, token: Address, operator: Address) {
        binder::unbind_token(e, &token);
    }
}

#[contractimpl(contracttrait)]
impl Compliance for MockCompliance {
    /// Registers a compliance `module` on `hook`.
    #[only_role(operator, "manager")]
    fn add_module_to(e: &Env, hook: ComplianceHook, module: Address, operator: Address) {
        compliance::storage::add_module_to(e, hook, module);
    }

    /// Removes a compliance `module` from `hook`.
    #[only_role(operator, "manager")]
    fn remove_module_from(e: &Env, hook: ComplianceHook, module: Address, operator: Address) {
        compliance::storage::remove_module_from(e, hook, module);
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for MockCompliance {}
