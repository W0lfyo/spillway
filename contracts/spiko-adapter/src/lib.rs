//! # Spiko adapter
//!
//! Lets a Spillway vault work with the fund tokens Spiko issues on Stellar
//! (eurSAFO, SAFO, EUTBL and others), whose holder rule and redemption are
//! Spiko's own. **Not affiliated with Spiko.** See
//! `docs/decisions/0011-spiko-adapter.md`.
//!
//! The adapter is the vault's redemption desk: it answers the same calls as
//! any desk ([`SpikoAdapter::request_redemption`], [`SpikoAdapter::settle`],
//! [`SpikoAdapter::request`], [`SpikoAdapter::gate_remaining`],
//! [`SpikoAdapter::config`]) and turns them into what Spiko's contracts
//! expect:
//!
//! - **Who may hold the fund:** [`SpikoAdapter::is_holder_approved`] reads
//!   the `WLISTED` role in Spiko's permission manager.
//! - **Redemption:** the adapter calls the token's `redeem`, which moves the
//!   shares to Spiko's redemption contract. Spiko's operator burns them on
//!   the next execution.
//! - **Payment:** the operator pays the adapter with a plain stablecoin
//!   transfer that names no request, and no function reports it. So
//!   [`SpikoAdapter::settle`] recognises a payment by its amount: at least
//!   the value of the shares at the latest NAV, minus a small tolerance.
//! - **Cancellation:** the operator can cancel a redemption, which sends the
//!   shares back to the adapter. [`SpikoAdapter::release`] returns them to
//!   the vault, which sends them again with its next redemption.
//!
//! One adapter serves one vault, so everything it receives belongs to that
//! vault. The adapter and the vault must both be approved holders.
#![no_std]

pub mod interfaces;

pub use interfaces::HOLDER_ROLE;

use sep40::{Asset, PriceData, PriceFeedClient};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, xdr::ToXdr, Address, Env, String, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_contract_utils::math::{i128_fixed_point::mul_div_with_rounding, Rounding};
use stellar_macros::only_admin;

use crate::interfaces::{FundClient, PermissionManagerClient};

/// Longest settlement delay the admin may set: seven days.
pub const MAX_SETTLEMENT_DELAY: u64 = 7 * 86_400;
/// Highest tolerance the admin may set for a payment below the shares'
/// value: 10%.
pub const MAX_SHORTFALL_BPS: u32 = 1_000;
/// One basis point is 1/10,000. Also the gate the adapter reports: 100%.
const BPS: u32 = 10_000;
/// About 30 days of ledgers at 5 seconds per ledger.
const TTL_EXTEND: u32 = 30 * 17_280;
/// Extend an entry when fewer than about 29 days remain.
const TTL_THRESHOLD: u32 = TTL_EXTEND - 17_280;

/// Errors returned by the adapter.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AdapterError {
    /// The amount is zero or negative.
    InvalidAmount = 1,
    /// Only the vault this adapter serves can redeem through it.
    NotTheVault = 2,
    /// The adapter already serves a vault.
    VaultAlreadySet = 3,
    /// No request has this id.
    RequestNotFound = 4,
    /// The request is already closed.
    AlreadySettled = 5,
    /// An older request must be settled first.
    NotNext = 6,
    /// The issuer has not paid this request yet.
    NotPaid = 7,
    /// The issuer has not given this request's shares back.
    NotCancelled = 8,
    /// The oracle has no NAV for the fund.
    NoNav = 9,
    /// A setting is out of bounds, or missing.
    InvalidParameter = 10,
    /// An intermediate amount does not fit in an `i128`.
    MathOverflow = 11,
}

/// What the vault reads from any redemption desk. Field names and types are
/// those of the vault's `DeskConfig`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeskConfig {
    /// The fund share token.
    pub fund: Address,
    /// The stablecoin the issuer pays redemptions in.
    pub stablecoin: Address,
    /// The fund's SEP-40 NAV feed.
    pub oracle: Address,
    /// Usual time between a request and its payment, in seconds.
    pub settlement_delay: u64,
    /// Always 10,000 (no gate): Spiko's threshold is not on chain.
    pub gate_bps: u32,
}

/// The adapter's settings.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdapterSettings {
    /// The Spiko fund token.
    pub fund: Address,
    /// The stablecoin the issuer pays redemptions in.
    pub stablecoin: Address,
    /// The fund's SEP-40 NAV feed.
    pub oracle: Address,
    /// Spiko's permission manager. The token does not publish it.
    pub permission_manager: Address,
    /// Usual time between a request and its payment, in seconds.
    pub settlement_delay: u64,
    /// How far below the shares' value a payment may be, in basis points.
    pub max_shortfall_bps: u32,
}

/// One redemption request. Field names and types are those of the vault's
/// `DeskRequest`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionRequest {
    /// The vault.
    pub holder: Address,
    /// Shares sent to the issuer.
    pub shares: i128,
    /// Ledger timestamp of the request.
    pub requested_at: u64,
    /// When the payment is usually there. Informative: an earlier payment
    /// can be settled at once.
    pub ready_at: u64,
    /// `true` once paid, or once the shares were returned to the vault.
    pub settled: bool,
    /// Latest NAV at settlement (0 before, and for returned shares).
    pub nav: i128,
    /// Stablecoin passed on to the vault (0 before, and for returned
    /// shares).
    pub payout: i128,
}

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// [`AdapterSettings`] (instance).
    Settings,
    /// The vault's `Address`, once set (instance).
    Vault,
    /// Id of the next request (instance).
    NextId,
    /// `Vec<u64>`: ids of the open requests, oldest first (instance). The
    /// vault keeps at most 16 open.
    Open,
    /// One [`RedemptionRequest`] (persistent).
    Request(u64),
}

/// Emitted when the vault redeems shares.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionRequested {
    /// The request id.
    #[topic]
    pub id: u64,
    /// Shares sent to the issuer.
    pub shares: i128,
    /// The idempotency key of the token's `redeem`: with the token, the
    /// adapter's address and the shares, it names the redemption at Spiko.
    pub key: String,
}

/// Emitted when the issuer's payment for a request is passed to the vault.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionSettled {
    /// The request id.
    #[topic]
    pub id: u64,
    /// Shares redeemed.
    pub shares: i128,
    /// Value of the shares at the latest NAV.
    pub expected: i128,
    /// Stablecoin passed on.
    pub payout: i128,
}

/// Emitted when the shares of a cancelled redemption go back to the vault.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionReleased {
    /// The request id.
    #[topic]
    pub id: u64,
    /// Shares returned.
    pub shares: i128,
}

/// Emitted when the adapter is bound to its vault.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultSet {
    /// The vault.
    pub vault: Address,
}

/// Emitted when the admin changes a setting.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SettingsUpdated {
    /// The new settings.
    pub settings: AdapterSettings,
}

/// The adapter between a Spillway vault and a Spiko fund.
#[contract]
pub struct SpikoAdapter;

#[contractimpl]
impl SpikoAdapter {
    /// Creates the adapter. `settings.permission_manager` is the contract
    /// that holds the roles of `settings.fund`.
    ///
    /// The admin then binds the vault ([`SpikoAdapter::set_vault`]), and the
    /// issuer approves both the adapter and the vault as holders.
    ///
    /// # Errors
    ///
    /// [`AdapterError::InvalidParameter`] when a setting is out of bounds.
    pub fn __constructor(e: &Env, admin: Address, settings: AdapterSettings) {
        access_control::set_admin(e, &admin);
        store_settings(e, &settings);
        // Fails now rather than at the first settlement if the decimals of
        // the fund, the stablecoin and the feed do not work together.
        value_scale(e, &settings);
    }

    /// Binds the adapter to `vault`, once. Admin only. Emits [`VaultSet`].
    ///
    /// # Errors
    ///
    /// [`AdapterError::VaultAlreadySet`] when it already serves a vault.
    #[only_admin]
    pub fn set_vault(e: &Env, vault: Address) {
        if Self::vault(e).is_some() {
            panic_with_error!(e, AdapterError::VaultAlreadySet);
        }
        e.storage().instance().set(&DataKey::Vault, &vault);
        VaultSet { vault }.publish(e);
    }

    /// Changes the usual settlement delay and the tolerance for a payment
    /// below the shares' value. Admin only. Emits [`SettingsUpdated`].
    ///
    /// # Errors
    ///
    /// [`AdapterError::InvalidParameter`] when a value is out of bounds.
    #[only_admin]
    pub fn set_terms(e: &Env, settlement_delay: u64, max_shortfall_bps: u32) {
        let settings = AdapterSettings {
            settlement_delay,
            max_shortfall_bps,
            ..Self::settings(e)
        };
        store_settings(e, &settings);
        SettingsUpdated { settings }.publish(e);
    }

    /// Follows the fund to a new permission manager. Admin only. Emits
    /// [`SettingsUpdated`].
    ///
    /// A wrong address cannot let anyone through: the token itself checks
    /// both sides of every transfer with its own permission manager.
    #[only_admin]
    pub fn set_permission_manager(e: &Env, permission_manager: Address) {
        let settings = AdapterSettings {
            permission_manager,
            ..Self::settings(e)
        };
        store_settings(e, &settings);
        SettingsUpdated { settings }.publish(e);
    }

    // ------------------------------------------------------- desk interface

    /// `true` when the issuer has approved `account` as a holder of the
    /// fund.
    pub fn is_holder_approved(e: &Env, account: Address) -> bool {
        let manager = Self::settings(e).permission_manager;
        matches!(
            PermissionManagerClient::new(e, &manager).try_has_role(&account, &HOLDER_ROLE),
            Ok(Ok(Some(_)))
        )
    }

    /// Redeems `shares` of the vault with the issuer. Returns the request
    /// id.
    ///
    /// `holder` must be the vault and authorize the call. The adapter takes
    /// the shares, then calls the token's `redeem`. Emits
    /// [`RedemptionRequested`].
    ///
    /// # Errors
    ///
    /// - [`AdapterError::NotTheVault`] for any other holder.
    /// - [`AdapterError::InvalidAmount`] when `shares <= 0`.
    /// - The token's own failures, for example when the adapter is no longer
    ///   an approved holder.
    pub fn request_redemption(e: &Env, holder: Address, shares: i128) -> u64 {
        holder.require_auth();
        if Self::vault(e).as_ref() != Some(&holder) {
            panic_with_error!(e, AdapterError::NotTheVault);
        }
        if shares <= 0 {
            panic_with_error!(e, AdapterError::InvalidAmount);
        }
        let settings = Self::settings(e);

        // Effects.
        let id = Self::next_request_id(e);
        e.storage().instance().set(&DataKey::NextId, &(id + 1));
        let mut open = Self::open_requests(e);
        open.push_back(id);
        store_open(e, &open);
        let now = e.ledger().timestamp();
        store_request(
            e,
            id,
            &RedemptionRequest {
                holder: holder.clone(),
                shares,
                requested_at: now,
                ready_at: now.saturating_add(settings.settlement_delay),
                settled: false,
                nav: 0,
                payout: 0,
            },
        );

        // Interactions.
        let adapter = e.current_contract_address();
        let key = redemption_key(e, id, shares);
        TokenClient::new(e, &settings.fund).transfer(&holder, &adapter, &shares);
        FundClient::new(e, &settings.fund).redeem(&shares, &adapter, &key);

        RedemptionRequested { id, shares, key }.publish(e);
        id
    }

    /// Passes the issuer's payment for request `id` to the vault. Returns
    /// the amount. Anyone can call it.
    ///
    /// Payments carry no reference, so requests are settled oldest first,
    /// and a request counts as paid when the adapter holds at least its
    /// value at the latest NAV minus `max_shortfall_bps`. While other
    /// requests are open it takes at most that value; the last one takes
    /// everything the adapter holds. Emits [`RedemptionSettled`].
    ///
    /// # Errors
    ///
    /// - [`AdapterError::RequestNotFound`], [`AdapterError::AlreadySettled`].
    /// - [`AdapterError::NotNext`] when an older request is open.
    /// - [`AdapterError::NoNav`] when the oracle has no NAV.
    /// - [`AdapterError::NotPaid`] when the adapter holds less than that.
    pub fn settle(e: &Env, id: u64) -> i128 {
        let mut request = open_request(e, id);
        let mut open = Self::open_requests(e);
        if open.first() != Some(id) {
            panic_with_error!(e, AdapterError::NotNext);
        }
        let settings = Self::settings(e);
        let nav = latest_nav(e, &settings);
        let expected = value(e, &settings, request.shares, nav.price);
        let floor = mul_div_with_rounding(
            e,
            expected,
            i128::from(BPS - settings.max_shortfall_bps),
            i128::from(BPS),
            Rounding::Ceil,
        );
        let adapter = e.current_contract_address();
        let stablecoin = TokenClient::new(e, &settings.stablecoin);
        let cash = stablecoin.balance(&adapter);
        if cash < floor {
            panic_with_error!(e, AdapterError::NotPaid);
        }

        // Effects.
        open.pop_front();
        store_open(e, &open);
        let payout = if open.is_empty() {
            cash
        } else {
            cash.min(expected)
        };
        request.settled = true;
        request.nav = nav.price;
        request.payout = payout;
        store_request(e, id, &request);

        // Interaction.
        if payout > 0 {
            stablecoin.transfer(&adapter, &request.holder, &payout);
        }
        RedemptionSettled {
            id,
            shares: request.shares,
            expected,
            payout,
        }
        .publish(e);
        payout
    }

    /// Returns the shares of request `id` to the vault after the issuer
    /// cancelled the redemption, and closes the request with no payout. The
    /// vault redeems them again with its next redemption. Anyone can call
    /// it. Emits [`RedemptionReleased`].
    ///
    /// # Errors
    ///
    /// - [`AdapterError::RequestNotFound`], [`AdapterError::AlreadySettled`].
    /// - [`AdapterError::NotCancelled`] when the adapter does not hold the
    ///   shares: they are still with the issuer.
    pub fn release(e: &Env, id: u64) {
        let mut request = open_request(e, id);
        let settings = Self::settings(e);
        let adapter = e.current_contract_address();
        let fund = TokenClient::new(e, &settings.fund);
        if fund.balance(&adapter) < request.shares {
            panic_with_error!(e, AdapterError::NotCancelled);
        }

        // Effects.
        let mut open = Self::open_requests(e);
        if let Some(index) = open.first_index_of(id) {
            open.remove(index);
        }
        store_open(e, &open);
        request.settled = true;
        store_request(e, id, &request);

        // Interaction.
        fund.transfer(&adapter, &request.holder, &request.shares);
        RedemptionReleased {
            id,
            shares: request.shares,
        }
        .publish(e);
    }

    /// Request `id`, if it exists.
    pub fn request(e: &Env, id: u64) -> Option<RedemptionRequest> {
        let key = DataKey::Request(id);
        let request: Option<RedemptionRequest> = e.storage().persistent().get(&key);
        if request.is_some() {
            e.storage()
                .persistent()
                .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
        }
        request
    }

    /// Shares that can be redeemed now: the whole fund. Spiko may defer
    /// redemptions above a threshold, but nothing on chain says so; a
    /// deferred redemption is paid later.
    pub fn gate_remaining(e: &Env) -> i128 {
        FundClient::new(e, &Self::settings(e).fund).total_supply()
    }

    /// The configuration the vault reads from any desk.
    pub fn config(e: &Env) -> DeskConfig {
        let settings = Self::settings(e);
        DeskConfig {
            fund: settings.fund,
            stablecoin: settings.stablecoin,
            oracle: settings.oracle,
            settlement_delay: settings.settlement_delay,
            gate_bps: BPS,
        }
    }

    // ---------------------------------------------------------------- views

    /// The adapter's settings.
    pub fn settings(e: &Env) -> AdapterSettings {
        e.storage()
            .instance()
            .get(&DataKey::Settings)
            .unwrap_or_else(|| panic_with_error!(e, AdapterError::InvalidParameter))
    }

    /// The vault this adapter serves, once set.
    pub fn vault(e: &Env) -> Option<Address> {
        e.storage().instance().get(&DataKey::Vault)
    }

    /// Ids of the open requests, oldest first.
    pub fn open_requests(e: &Env) -> Vec<u64> {
        e.storage()
            .instance()
            .get(&DataKey::Open)
            .unwrap_or_else(|| Vec::new(e))
    }

    /// Id the next request will get.
    pub fn next_request_id(e: &Env) -> u64 {
        e.storage().instance().get(&DataKey::NextId).unwrap_or(1)
    }

    /// The idempotency key of request `id`, which names its redemption in
    /// Spiko's events.
    ///
    /// # Errors
    ///
    /// [`AdapterError::RequestNotFound`] when `id` is unknown.
    pub fn redemption_key(e: &Env, id: u64) -> String {
        let request = Self::request(e, id)
            .unwrap_or_else(|| panic_with_error!(e, AdapterError::RequestNotFound));
        redemption_key(e, id, request.shares)
    }

    /// Value of request `id` at the latest NAV: what the issuer's payment is
    /// compared with.
    ///
    /// # Errors
    ///
    /// [`AdapterError::RequestNotFound`] and [`AdapterError::NoNav`].
    pub fn expected_payment(e: &Env, id: u64) -> i128 {
        let request = Self::request(e, id)
            .unwrap_or_else(|| panic_with_error!(e, AdapterError::RequestNotFound));
        let settings = Self::settings(e);
        let nav = latest_nav(e, &settings);
        value(e, &settings, request.shares, nav.price)
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for SpikoAdapter {}

/// The key of request `id`, unique to this adapter, request and amount.
///
/// The token refuses a key that any holder has used in the last days, so a
/// holder could try to use up the adapter's next key first. The shares are
/// part of the key: one more exit at the vault changes it. It cannot be
/// random, because a transaction must declare the entries it touches before
/// it runs, and the token stores the key.
fn redemption_key(e: &Env, id: u64, shares: i128) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let hash = e
        .crypto()
        .sha256(&(e.current_contract_address(), id, shares).to_xdr(e))
        .to_array();
    let mut key = [0_u8; 64];
    for (pair, byte) in key.as_chunks_mut::<2>().0.iter_mut().zip(hash) {
        pair[0] = HEX[usize::from(byte >> 4)];
        pair[1] = HEX[usize::from(byte & 0x0f)];
    }
    String::from_bytes(e, &key)
}

/// Request `id` if it is open, or panics with the reason it is not.
fn open_request(e: &Env, id: u64) -> RedemptionRequest {
    let request = SpikoAdapter::request(e, id)
        .unwrap_or_else(|| panic_with_error!(e, AdapterError::RequestNotFound));
    if request.settled {
        panic_with_error!(e, AdapterError::AlreadySettled);
    }
    request
}

fn store_settings(e: &Env, settings: &AdapterSettings) {
    if settings.settlement_delay > MAX_SETTLEMENT_DELAY
        || settings.max_shortfall_bps > MAX_SHORTFALL_BPS
    {
        panic_with_error!(e, AdapterError::InvalidParameter);
    }
    e.storage().instance().set(&DataKey::Settings, settings);
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn store_open(e: &Env, open: &Vec<u64>) {
    e.storage().instance().set(&DataKey::Open, open);
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn store_request(e: &Env, id: u64, request: &RedemptionRequest) {
    let key = DataKey::Request(id);
    e.storage().persistent().set(&key, request);
    e.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

fn latest_nav(e: &Env, settings: &AdapterSettings) -> PriceData {
    PriceFeedClient::new(e, &settings.oracle)
        .lastprice(&Asset::Stellar(settings.fund.clone()))
        .filter(|nav| nav.price > 0)
        .unwrap_or_else(|| panic_with_error!(e, AdapterError::NoNav))
}

/// Value of `shares` at `nav` in stablecoin, rounded down: the same
/// computation as the vault's.
fn value(e: &Env, settings: &AdapterSettings, shares: i128, nav: i128) -> i128 {
    mul_div_with_rounding(e, shares, nav, value_scale(e, settings), Rounding::Floor)
}

/// `10^(NAV decimals + share decimals - stablecoin decimals)`: divides
/// `shares × NAV` into stablecoin units.
fn value_scale(e: &Env, settings: &AdapterSettings) -> i128 {
    let nav = PriceFeedClient::new(e, &settings.oracle).decimals();
    let fund = TokenClient::new(e, &settings.fund).decimals();
    let stablecoin = TokenClient::new(e, &settings.stablecoin).decimals();
    nav.checked_add(fund)
        .and_then(|decimals| decimals.checked_sub(stablecoin))
        .and_then(|decimals| 10_i128.checked_pow(decimals))
        .unwrap_or_else(|| panic_with_error!(e, AdapterError::InvalidParameter))
}
