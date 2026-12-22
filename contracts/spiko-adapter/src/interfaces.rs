//! Clients for the Spiko contracts the adapter calls, declared from their
//! public interface (<https://github.com/spiko-tech/stellar-contracts>).

use soroban_sdk::{contractclient, symbol_short, Address, Env, String, Symbol};

/// The role Spiko's permission manager gives to approved holders.
pub const HOLDER_ROLE: Symbol = symbol_short!("WLISTED");

/// Spiko's permission manager: one contract holds the roles of every fund.
#[contractclient(name = "PermissionManagerClient")]
pub trait PermissionManagerInterface {
    /// `Some` when `account` has `role`.
    fn has_role(e: Env, account: Address, role: Symbol) -> Option<u32>;
}

/// The part of a Spiko fund token that a SEP-41 token does not have.
#[contractclient(name = "FundClient")]
pub trait FundInterface {
    /// Shares in circulation.
    fn total_supply(e: Env) -> i128;
    /// Moves `amount` shares of `caller` to the redemption contract and
    /// records the redemption. `idempotency_key` must be new for the token.
    fn redeem(e: Env, amount: i128, caller: Address, idempotency_key: String);
}
