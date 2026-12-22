//! Clients for the issuer-side contracts the vault calls.
//!
//! The vault declares only the functions it uses instead of depending on the
//! simulated contracts' crates: importing a contract crate would also link
//! its exported functions into the vault's Wasm. Any real fund that exposes
//! the same functions (OpenZeppelin RWA token, SEP-57 identity verifier,
//! SEP-40 feed) works the same way. A fund with its own interface needs an
//! adapter that exposes the desk's functions, such as `spiko-adapter`.

use soroban_sdk::{contractclient, contracttype, Address, Env};

/// The part of a SEP-57 / OpenZeppelin RWA fund token the vault reads.
#[contractclient(name = "FundClient")]
pub trait FundInterface {
    /// The identity verifier (KYC registry) the fund checks on every
    /// transfer.
    fn identity_verifier(e: Env) -> Address;
}

/// The identity check of a SEP-57 identity verifier.
#[contractclient(name = "IdentityVerifierClient")]
pub trait IdentityVerifierInterface {
    /// Panics when `account` may not hold the fund.
    fn verify_identity(e: Env, account: Address);
}

/// A redemption request as the desk stores it. Field names and types match
/// the desk's `RedemptionRequest`, so the encoded values are identical.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeskRequest {
    /// The account paid at settlement.
    pub holder: Address,
    /// Shares handed to the desk.
    pub shares: i128,
    /// Ledger timestamp of the request.
    pub requested_at: u64,
    /// Earliest settlement time.
    pub ready_at: u64,
    /// `true` once settled.
    pub settled: bool,
    /// NAV used at settlement (0 before).
    pub nav: i128,
    /// Stablecoin paid at settlement (0 before).
    pub payout: i128,
}

/// The desk's configuration. Field names and types match the desk's
/// `DeskConfig`, so the encoded values are identical.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeskConfig {
    /// The fund share token.
    pub fund: Address,
    /// The stablecoin the desk pays in.
    pub stablecoin: Address,
    /// The fund's NAV feed.
    pub oracle: Address,
    /// Seconds between a request and its settlement.
    pub settlement_delay: u64,
    /// Daily redemption gate, in basis points of the fund's supply.
    pub gate_bps: u32,
}

/// The fund's redemption desk (transfer agent).
#[contractclient(name = "DeskClient")]
pub trait DeskInterface {
    /// The desk's configuration.
    fn config(e: Env) -> DeskConfig;
    /// Hands `shares` to the desk; returns the request id.
    fn request_redemption(e: Env, holder: Address, shares: i128) -> u64;
    /// Settles a mature request; returns the payout.
    fn settle(e: Env, id: u64) -> i128;
    /// Request `id`, if it exists.
    fn request(e: Env, id: u64) -> Option<DeskRequest>;
    /// Shares that can still be requested today.
    fn gate_remaining(e: Env) -> i128;
    /// Whether the fund accepts `account` as a holder. Called only when the
    /// fund token cannot answer itself ([`crate::FundStandard::Adapter`]).
    fn is_holder_approved(e: Env, account: Address) -> bool;
}
