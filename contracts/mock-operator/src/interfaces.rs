//! Clients for the contracts the operator calls: the fund's three contracts,
//! declared from Spiko's public interface
//! (<https://github.com/spiko-tech/stellar-contracts>), and ours.

use soroban_sdk::{contractclient, contracttype, Address, Env, String, Symbol, Vec};

/// The fund's permission manager.
#[contractclient(name = "PermissionManagerClient")]
pub trait PermissionManagerInterface {
    /// `Some` when `account` has `role`.
    fn has_role(e: Env, account: Address, role: Symbol) -> Option<u32>;
    /// Gives `role` to `account`; `caller` must administer the role.
    fn grant_role(e: Env, caller: Address, account: Address, role: Symbol);
}

/// The fund token.
#[contractclient(name = "FundClient")]
pub trait FundInterface {
    /// Issues shares to an approved holder; `caller` needs the minter role.
    fn mint(e: Env, account: Address, amount: i128, caller: Address);
}

/// One redemption: token, holder, shares and idempotency key.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Operation(pub Address, pub Address, pub i128, pub String);

/// The fund's redemption contract.
#[contractclient(name = "RedemptionClient")]
pub trait RedemptionInterface {
    /// Burns the shares of pending redemptions; `caller` needs the executor
    /// role.
    fn execute_redemptions(e: Env, caller: Address, operations: Vec<Operation>);
}

/// The adapter's request. Field names and types are those of
/// `spiko-adapter`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdapterRequest {
    /// The vault.
    pub holder: Address,
    /// Shares sent to the issuer.
    pub shares: i128,
    /// Ledger timestamp of the request.
    pub requested_at: u64,
    /// When the payment is due.
    pub ready_at: u64,
    /// `true` once closed.
    pub settled: bool,
    /// Latest NAV at settlement.
    pub nav: i128,
    /// Stablecoin passed on to the vault.
    pub payout: i128,
}

/// The vault's adapter.
#[contractclient(name = "AdapterClient")]
pub trait AdapterInterface {
    /// Request `id`, if it exists.
    fn request(e: Env, id: u64) -> Option<AdapterRequest>;
    /// Ids of the open requests, oldest first.
    fn open_requests(e: Env) -> Vec<u64>;
    /// The idempotency key of request `id`.
    fn redemption_key(e: Env, id: u64) -> String;
    /// Value of request `id` at the latest NAV.
    fn expected_payment(e: Env, id: u64) -> i128;
}

/// The test stablecoin's faucet.
#[contractclient(name = "FaucetClient")]
pub trait FaucetInterface {
    /// Mints `amount` to `to`, which must authorize the call.
    fn faucet(e: Env, to: Address, amount: i128);
}
