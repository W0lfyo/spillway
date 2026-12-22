//! # Fund operator (SIMULATED)
//!
//! **This contract is a simulation** of the people and servers that run a
//! fund at its issuer: they approve holders after KYC, issue shares, and on
//! each execution burn the redeemed shares and pay for them. For the
//! long-lived testnet fund that runs Spiko's bytecode, this contract does it
//! instead, so that a visitor of the web app needs nobody's key:
//!
//! - [`MockOperator::join`]: approves the caller as a holder and gives it
//!   test shares (stands for KYC and a subscription).
//! - [`MockOperator::pay`]: executes a redemption of the vault once it is
//!   due, then pays it with a plain stablecoin transfer to the adapter, as
//!   the issuer would. Anyone can call it.
//!
//! It holds the `WLISTER`, `MINTER` and `REXECUTOR` roles of the fund's
//! permission manager. Its money comes from the test stablecoin's faucet.
//! `npm run demo` does without it: an ordinary account plays the
//! issuer there.
#![no_std]

pub mod interfaces;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    symbol_short, token::TokenClient, vec, Address, Env, Symbol,
};

use crate::interfaces::{
    AdapterClient, FaucetClient, FundClient, Operation, PermissionManagerClient, RedemptionClient,
};

/// Test shares given at each [`MockOperator::join`]: 10,000, with 5 decimals.
pub const JOIN_SHARES: i128 = 10_000 * 100_000;
/// The role of approved holders.
const HOLDER_ROLE: Symbol = symbol_short!("WLISTED");
/// Largest amount the stablecoin faucet mints per call.
const FAUCET_MAX: i128 = 1_000_000 * 10_000_000;
/// About 30 days of ledgers at 5 seconds per ledger.
const TTL_EXTEND: u32 = 30 * 17_280;
/// Extend an entry when fewer than about 29 days remain.
const TTL_THRESHOLD: u32 = TTL_EXTEND - 17_280;

/// Errors returned by the operator.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum OperatorError {
    /// The adapter has no request with this id.
    RequestNotFound = 1,
    /// The redemption is not due yet, or an older one is open.
    NotReady = 2,
    /// The redemption was already paid, or its shares were given back.
    AlreadyPaid = 3,
    /// The operator is not configured.
    NotConfigured = 4,
}

/// The contracts the operator works with.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OperatorConfig {
    /// The fund token.
    pub fund: Address,
    /// The fund's permission manager.
    pub permission_manager: Address,
    /// The fund's redemption contract.
    pub redemption: Address,
    /// The vault's adapter, whose redemptions are paid.
    pub adapter: Address,
    /// The stablecoin redemptions are paid in.
    pub stablecoin: Address,
    /// The stablecoin's faucet.
    pub faucet: Address,
}

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// [`OperatorConfig`] (instance).
    Config,
    /// Present once the redemption with this id was paid (persistent).
    Paid(u64),
}

/// Emitted when an account is approved and receives test shares.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HolderJoined {
    /// The new holder.
    #[topic]
    pub account: Address,
    /// Test shares issued.
    pub shares: i128,
}

/// Emitted when a redemption is executed and paid.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionPaid {
    /// The adapter's request id.
    #[topic]
    pub id: u64,
    /// Shares burned.
    pub shares: i128,
    /// Stablecoin sent to the adapter.
    pub amount: i128,
}

/// The simulated operator.
#[contract]
pub struct MockOperator;

#[contractimpl]
impl MockOperator {
    /// Creates the operator. It works once the issuer has given it the
    /// `WLISTER`, `MINTER` and `REXECUTOR` roles.
    pub fn __constructor(e: &Env, config: OperatorConfig) {
        e.storage().instance().set(&DataKey::Config, &config);
    }

    /// **Testnet only.** Approves `account` as a holder of the fund and
    /// gives it [`JOIN_SHARES`]. Requires `account`'s authorization. Returns
    /// the shares issued. Emits [`HolderJoined`].
    pub fn join(e: &Env, account: Address) -> i128 {
        account.require_auth();
        let config = Self::config(e);
        let this = e.current_contract_address();
        let roles = PermissionManagerClient::new(e, &config.permission_manager);
        if roles.has_role(&account, &HOLDER_ROLE).is_none() {
            roles.grant_role(&this, &account, &HOLDER_ROLE);
        }
        FundClient::new(e, &config.fund).mint(&account, &JOIN_SHARES, &this);
        bump_instance(e);
        HolderJoined {
            account,
            shares: JOIN_SHARES,
        }
        .publish(e);
        JOIN_SHARES
    }

    /// Executes the adapter's redemption `id` (burns its shares), then pays
    /// its value at the latest NAV to the adapter. Returns the amount.
    /// Anyone can call it once the redemption is due, oldest first: the money
    /// of a newer one would close the older one, which could then no longer be
    /// paid. Emits [`RedemptionPaid`].
    ///
    /// # Errors
    ///
    /// - [`OperatorError::RequestNotFound`] when `id` is unknown.
    /// - [`OperatorError::AlreadyPaid`] when it was paid before or closed.
    /// - [`OperatorError::NotReady`] before its `ready_at`, or while an
    ///   older redemption is open.
    pub fn pay(e: &Env, id: u64) -> i128 {
        let config = Self::config(e);
        let adapter = AdapterClient::new(e, &config.adapter);
        let request = adapter
            .request(&id)
            .unwrap_or_else(|| panic_with_error!(e, OperatorError::RequestNotFound));
        if request.settled || Self::is_paid(e, id) {
            panic_with_error!(e, OperatorError::AlreadyPaid);
        }
        if e.ledger().timestamp() < request.ready_at || adapter.open_requests().first() != Some(id)
        {
            panic_with_error!(e, OperatorError::NotReady);
        }
        let key = DataKey::Paid(id);
        e.storage().persistent().set(&key, &true);
        e.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        bump_instance(e);

        let this = e.current_contract_address();
        let operation = Operation(
            config.fund,
            config.adapter.clone(),
            request.shares,
            adapter.redemption_key(&id),
        );
        RedemptionClient::new(e, &config.redemption)
            .execute_redemptions(&this, &vec![e, operation]);

        let amount = adapter.expected_payment(&id);
        let faucet = FaucetClient::new(e, &config.faucet);
        let mut missing = amount;
        while missing > 0 {
            let part = missing.min(FAUCET_MAX);
            faucet.faucet(&this, &part);
            missing -= part;
        }
        TokenClient::new(e, &config.stablecoin).transfer(&this, &config.adapter, &amount);

        RedemptionPaid {
            id,
            shares: request.shares,
            amount,
        }
        .publish(e);
        amount
    }

    /// Whether the operator has paid redemption `id`.
    pub fn is_paid(e: &Env, id: u64) -> bool {
        e.storage().persistent().has(&DataKey::Paid(id))
    }

    /// The contracts the operator works with.
    pub fn config(e: &Env) -> OperatorConfig {
        e.storage()
            .instance()
            .get(&DataKey::Config)
            .unwrap_or_else(|| panic_with_error!(e, OperatorError::NotConfigured))
    }
}

fn bump_instance(e: &Env) {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}
