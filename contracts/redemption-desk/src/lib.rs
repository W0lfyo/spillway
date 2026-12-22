//! # Fund redemption desk (SIMULATED)
//!
//! **This contract is a simulation** of a tokenized money-market fund's
//! transfer agent: the issuer-side service that issues shares against cash
//! (subscription) and buys them back at NAV on the fund's schedule
//! (redemption). Real funds such as Spiko SAFO redeem daily at NAV, settle
//! T+1, and may defer redemptions above a share of net assets (25% for
//! SAFO, 10% for Spiko's T-bill funds); this desk reproduces those rules on
//! testnet.
//!
//! - [`RedemptionDesk::subscribe`]: an investor pays stablecoin and receives
//!   new fund shares at the latest NAV, at once (a simplification: real
//!   subscriptions also settle later).
//! - [`RedemptionDesk::request_redemption`]: a holder hands shares to the
//!   desk. The request matures after the settlement delay (T+1 by default).
//!   All requests of one UTC day may not exceed the daily gate, a share of
//!   the fund's supply at the first request of that day.
//! - [`RedemptionDesk::settle`]: once mature, anyone (a keeper) settles the
//!   request: the desk burns the shares and pays the holder at the latest
//!   NAV, which must have been published after the request (forward
//!   pricing, as in real funds).
//!
//! The desk pays from its own stablecoin balance (the fund's cash). It needs
//! the `manager` role on the fund token (to mint and burn) and must be on
//! the fund's KYC allowlist (to receive shares).
//!
//! ## Classic-asset funds
//!
//! The fund share may instead be a classic Stellar asset whose issuer sets
//! `AUTH_REQUIRED`, `AUTH_REVOCABLE` and `AUTH_CLAWBACK_ENABLED` (as Franklin
//! Templeton's BENJI does), used through its Stellar Asset Contract (SAC).
//! The issuer then makes the desk the SAC's admin, and the desk, as the
//! fund's transfer agent, keeps the holder register: a holder may hold the
//! fund once the desk has authorized its trustline
//! ([`RedemptionDesk::set_holder_authorized`], or on testnet
//! [`RedemptionDesk::self_authorize`]). The desk's own balance must be
//! authorized the same way before it takes redemptions.
//!
//! Business days, cut-off times and partial gating are not simulated: a
//! request above the remaining gate is rejected, and the caller retries a
//! smaller amount or the next day.
#![no_std]

mod fund_share;

use sep40::{Asset, PriceData, PriceFeedClient};
use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error,
    token::{StellarAssetClient, TokenClient},
    Address, Env, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_contract_utils::pausable::{self as pausable, Pausable};
use stellar_macros::{only_admin, when_not_paused};

/// Default settlement delay: one day (T+1), in seconds.
pub const DEFAULT_SETTLEMENT_DELAY: u64 = 86_400;
/// Longest settlement delay the admin may set: seven days.
pub const MAX_SETTLEMENT_DELAY: u64 = 7 * 86_400;
/// Default daily gate: 10% of the fund's supply.
pub const DEFAULT_GATE_BPS: u32 = 1_000;
/// Length of a dealing day, in seconds.
pub const DAY: u64 = 86_400;

const BPS: i128 = 10_000;
/// About 30 days of ledgers at 5 seconds per ledger.
const TTL_EXTEND: u32 = 30 * 17_280;
/// Extend an entry when fewer than about 29 days remain.
const TTL_THRESHOLD: u32 = TTL_EXTEND - 17_280;

/// Errors returned by the desk.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum DeskError {
    /// The amount is zero or negative.
    InvalidAmount = 1,
    /// The oracle has no NAV for the fund.
    NoNav = 2,
    /// No NAV was published since the request (forward pricing).
    NavNotUpdated = 3,
    /// The request is above what is left of today's gate.
    GateExceeded = 4,
    /// No request has this id.
    RequestNotFound = 5,
    /// The request was already settled.
    AlreadySettled = 6,
    /// The settlement delay has not elapsed yet.
    NotReady = 7,
    /// The desk does not hold enough stablecoin to pay.
    InsufficientReserve = 8,
    /// An intermediate amount does not fit in an `i128`.
    MathOverflow = 9,
    /// A configuration value is out of bounds, or the fund and the
    /// stablecoin do not have the same decimals.
    InvalidParameter = 10,
    /// The amount is too small to produce one unit of shares or stablecoin.
    AmountTooSmall = 11,
    /// The fund share is not a classic asset: its holders are approved by
    /// its identity verifier, not by the desk.
    NotStellarAsset = 12,
    /// Self-authorization is turned off (it exists on testnet only).
    SelfAuthorizeDisabled = 13,
}

/// The desk's configuration.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeskConfig {
    /// The fund share token.
    pub fund: Address,
    /// The stablecoin the fund is bought and redeemed in.
    pub stablecoin: Address,
    /// The fund's SEP-40 NAV oracle.
    pub oracle: Address,
    /// Seconds between a request and its settlement.
    pub settlement_delay: u64,
    /// Daily redemption gate, in basis points of the fund's supply.
    pub gate_bps: u32,
}

/// Today's use of the redemption gate.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GateState {
    /// Dealing day: ledger timestamp divided by [`DAY`].
    pub day: u64,
    /// Fund supply at the first request of the day.
    pub supply_snapshot: i128,
    /// Shares requested so far today.
    pub used: i128,
}

/// One redemption request.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionRequest {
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

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// [`DeskConfig`] (instance).
    Config,
    /// [`GateState`] (instance).
    Gate,
    /// Id of the next request (instance).
    NextId,
    /// One [`RedemptionRequest`] (persistent).
    Request(u64),
    /// Shares of a classic-asset fund issued and not cancelled (instance).
    ClassicSupply,
    /// Whether [`RedemptionDesk::self_authorize`] is open (instance).
    SelfAuthorize,
}

/// Emitted when the desk approves or freezes a holder of a classic-asset
/// fund (sets its trustline or balance authorization).
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HolderAuthorizationSet {
    /// The holder.
    #[topic]
    pub account: Address,
    /// `true` when approved, `false` when frozen.
    pub authorized: bool,
}

/// Emitted when the admin opens or closes self-authorization.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SelfAuthorizeUpdated {
    /// Whether [`RedemptionDesk::self_authorize`] is open.
    pub enabled: bool,
}

/// Emitted when an investor subscribes.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Subscribed {
    /// The investor.
    #[topic]
    pub investor: Address,
    /// Stablecoin paid.
    pub amount: i128,
    /// Shares issued.
    pub shares: i128,
    /// NAV used.
    pub nav: i128,
}

/// Emitted when a holder requests a redemption.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionRequested {
    /// The request id.
    #[topic]
    pub id: u64,
    /// The holder.
    #[topic]
    pub holder: Address,
    /// Shares handed to the desk.
    pub shares: i128,
    /// Earliest settlement time.
    pub ready_at: u64,
}

/// Emitted when a redemption is settled.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionSettled {
    /// The request id.
    #[topic]
    pub id: u64,
    /// The holder paid.
    #[topic]
    pub holder: Address,
    /// Shares burned.
    pub shares: i128,
    /// NAV used.
    pub nav: i128,
    /// Stablecoin paid.
    pub payout: i128,
}

/// Emitted when the admin changes the schedule or the gate.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DeskConfigUpdated {
    /// The new settlement delay, in seconds.
    pub settlement_delay: u64,
    /// The new daily gate, in basis points.
    pub gate_bps: u32,
}

/// The privileged part of the fund token that the desk uses (OpenZeppelin
/// RWA token).
#[contractclient(name = "FundClient")]
pub trait FundInterface {
    /// Total shares in circulation.
    fn total_supply(e: Env) -> i128;
    /// Issues shares; `operator` needs the fund's `manager` role.
    fn mint(e: Env, to: Address, amount: i128, operator: Address);
    /// Cancels shares; `operator` needs the fund's `manager` role.
    fn burn(e: Env, user_address: Address, amount: i128, operator: Address);
}

/// The simulated redemption desk.
#[contract]
pub struct RedemptionDesk;

#[contractimpl]
impl RedemptionDesk {
    /// Creates the desk.
    ///
    /// - `admin` can pause the desk and change the schedule and the gate.
    /// - `fund`, `stablecoin` and `oracle` are the fund share token (an RWA
    ///   token, or a classic asset's Stellar Asset Contract whose admin role
    ///   the issuer then hands to the desk), the settlement stablecoin and
    ///   the fund's NAV oracle.
    /// - `settlement_delay` is in seconds (at most [`MAX_SETTLEMENT_DELAY`]);
    ///   `gate_bps` is the daily gate (1 to 10,000).
    ///
    /// # Errors
    ///
    /// [`DeskError::InvalidParameter`] when a value is out of bounds or when
    /// the fund and the stablecoin do not have the same decimals.
    pub fn __constructor(
        e: &Env,
        admin: Address,
        fund: Address,
        stablecoin: Address,
        oracle: Address,
        settlement_delay: u64,
        gate_bps: u32,
    ) {
        check_params(e, settlement_delay, gate_bps);
        if TokenClient::new(e, &fund).decimals() != TokenClient::new(e, &stablecoin).decimals() {
            panic_with_error!(e, DeskError::InvalidParameter);
        }
        access_control::set_admin(e, &admin);
        e.storage().instance().set(
            &DataKey::Config,
            &DeskConfig {
                fund,
                stablecoin,
                oracle,
                settlement_delay,
                gate_bps,
            },
        );
        e.storage().instance().set(&DataKey::NextId, &1u64);
    }

    /// Buys new fund shares with `amount` stablecoin at the latest NAV.
    /// Returns the shares issued, rounded down.
    ///
    /// Requires `investor`'s authorization; `investor` must be an approved
    /// holder (on the fund's KYC allowlist, or with an authorized trustline
    /// for a classic-asset fund). Emits [`Subscribed`].
    ///
    /// # Errors
    ///
    /// - [`DeskError::InvalidAmount`] when `amount <= 0`.
    /// - [`DeskError::NoNav`] when the oracle has no NAV.
    /// - [`DeskError::AmountTooSmall`] when `amount` buys no share unit.
    /// - Pausable `EnforcedPause` when the desk is paused.
    #[when_not_paused]
    pub fn subscribe(e: &Env, investor: Address, amount: i128) -> i128 {
        investor.require_auth();
        if amount <= 0 {
            panic_with_error!(e, DeskError::InvalidAmount);
        }
        let config = Self::config(e);
        let nav = latest_nav(e, &config);
        let scale = nav_scale(e, &config);
        let shares = mul_div(e, amount, scale, nav.price);
        if shares == 0 {
            panic_with_error!(e, DeskError::AmountTooSmall);
        }

        let desk = e.current_contract_address();
        TokenClient::new(e, &config.stablecoin).transfer(&investor, &desk, &amount);
        fund_share::mint(e, &config, &investor, shares);

        Subscribed {
            investor,
            amount,
            shares,
            nav: nav.price,
        }
        .publish(e);
        shares
    }

    /// Hands `shares` to the desk for redemption. Returns the request id.
    ///
    /// Requires `holder`'s authorization. The request can be settled from
    /// `now + settlement_delay`. Emits [`RedemptionRequested`].
    ///
    /// # Errors
    ///
    /// - [`DeskError::InvalidAmount`] when `shares <= 0`.
    /// - [`DeskError::GateExceeded`] when `shares` is above what is left of
    ///   today's gate (see [`RedemptionDesk::gate_remaining`]).
    /// - Pausable `EnforcedPause` when the desk is paused.
    #[when_not_paused]
    pub fn request_redemption(e: &Env, holder: Address, shares: i128) -> u64 {
        holder.require_auth();
        if shares <= 0 {
            panic_with_error!(e, DeskError::InvalidAmount);
        }
        let config = Self::config(e);
        let now = e.ledger().timestamp();

        // Effects: gate, then the request.
        let mut gate = Self::current_gate(e, &config);
        let used = gate
            .used
            .checked_add(shares)
            .unwrap_or_else(|| panic_with_error!(e, DeskError::MathOverflow));
        if used > gate_limit(e, &gate, config.gate_bps) {
            panic_with_error!(e, DeskError::GateExceeded);
        }
        gate.used = used;
        e.storage().instance().set(&DataKey::Gate, &gate);

        let id: u64 = e.storage().instance().get(&DataKey::NextId).unwrap_or(1);
        e.storage().instance().set(&DataKey::NextId, &(id + 1));
        let ready_at = now.saturating_add(config.settlement_delay);
        let request = RedemptionRequest {
            holder: holder.clone(),
            shares,
            requested_at: now,
            ready_at,
            settled: false,
            nav: 0,
            payout: 0,
        };
        store_request(e, id, &request);
        e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);

        // Interaction: take the shares.
        TokenClient::new(e, &config.fund).transfer(&holder, e.current_contract_address(), &shares);

        RedemptionRequested {
            id,
            holder,
            shares,
            ready_at,
        }
        .publish(e);
        id
    }

    /// Settles request `id`: burns its shares and pays the holder at the
    /// latest NAV, rounded down. Returns the payout. Anyone can call it.
    ///
    /// Emits [`RedemptionSettled`].
    ///
    /// # Errors
    ///
    /// - [`DeskError::RequestNotFound`] when `id` is unknown.
    /// - [`DeskError::AlreadySettled`] when it was settled before.
    /// - [`DeskError::NotReady`] before its `ready_at`.
    /// - [`DeskError::NoNav`] / [`DeskError::NavNotUpdated`] when no NAV was
    ///   published after the request.
    /// - [`DeskError::InsufficientReserve`] when the desk cannot pay.
    /// - Pausable `EnforcedPause` when the desk is paused.
    #[when_not_paused]
    pub fn settle(e: &Env, id: u64) -> i128 {
        let mut request = Self::request(e, id)
            .unwrap_or_else(|| panic_with_error!(e, DeskError::RequestNotFound));
        if request.settled {
            panic_with_error!(e, DeskError::AlreadySettled);
        }
        if e.ledger().timestamp() < request.ready_at {
            panic_with_error!(e, DeskError::NotReady);
        }
        let config = Self::config(e);
        let nav = latest_nav(e, &config);
        if nav.timestamp <= request.requested_at {
            panic_with_error!(e, DeskError::NavNotUpdated);
        }
        let payout = mul_div(e, request.shares, nav.price, nav_scale(e, &config));
        let desk = e.current_contract_address();
        let stablecoin = TokenClient::new(e, &config.stablecoin);
        if stablecoin.balance(&desk) < payout {
            panic_with_error!(e, DeskError::InsufficientReserve);
        }

        // Effects.
        request.settled = true;
        request.nav = nav.price;
        request.payout = payout;
        store_request(e, id, &request);

        // Interactions.
        fund_share::burn_held(e, &config, request.shares);
        if payout > 0 {
            stablecoin.transfer(&desk, &request.holder, &payout);
        }

        RedemptionSettled {
            id,
            holder: request.holder,
            shares: request.shares,
            nav: nav.price,
            payout,
        }
        .publish(e);
        payout
    }

    /// Changes the settlement delay and the daily gate. Admin only.
    ///
    /// Requests already made keep their `ready_at`. Emits
    /// [`DeskConfigUpdated`].
    ///
    /// # Errors
    ///
    /// [`DeskError::InvalidParameter`] when a value is out of bounds.
    #[only_admin]
    pub fn set_schedule(e: &Env, settlement_delay: u64, gate_bps: u32) {
        check_params(e, settlement_delay, gate_bps);
        let mut config = Self::config(e);
        config.settlement_delay = settlement_delay;
        config.gate_bps = gate_bps;
        e.storage().instance().set(&DataKey::Config, &config);
        DeskConfigUpdated {
            settlement_delay,
            gate_bps,
        }
        .publish(e);
    }

    // ------------------------------------------- classic-asset funds only

    /// Approves (`true`) or freezes (`false`) `account` as a holder of a
    /// classic-asset fund, the way the issuer approves a trustline after
    /// KYC. Admin only. Emits [`HolderAuthorizationSet`].
    ///
    /// An account (`G…`) must already have a trustline for the fund share;
    /// a contract address (`C…`), such as the desk itself or a Spillway
    /// vault, needs none.
    ///
    /// # Errors
    ///
    /// - [`DeskError::NotStellarAsset`] when the fund share is not a classic
    ///   asset.
    /// - The Stellar Asset Contract's errors, for example `#13` when an
    ///   account has no trustline.
    #[only_admin]
    pub fn set_holder_authorized(e: &Env, account: Address, authorized: bool) {
        let config = Self::config(e);
        fund_share::require_stellar_asset(e, &config);
        StellarAssetClient::new(e, &config.fund).set_authorized(&account, &authorized);
        HolderAuthorizationSet {
            account,
            authorized,
        }
        .publish(e);
    }

    /// Opens or closes [`RedemptionDesk::self_authorize`]. Admin only.
    /// Emits [`SelfAuthorizeUpdated`].
    ///
    /// # Errors
    ///
    /// [`DeskError::NotStellarAsset`] when the fund share is not a classic
    /// asset.
    #[only_admin]
    pub fn set_self_authorize_enabled(e: &Env, enabled: bool) {
        fund_share::require_stellar_asset(e, &Self::config(e));
        e.storage()
            .instance()
            .set(&DataKey::SelfAuthorize, &enabled);
        SelfAuthorizeUpdated { enabled }.publish(e);
    }

    /// Whether [`RedemptionDesk::self_authorize`] is open.
    pub fn self_authorize_enabled(e: &Env) -> bool {
        e.storage()
            .instance()
            .get(&DataKey::SelfAuthorize)
            .unwrap_or(false)
    }

    /// **Testnet only.** Makes `account` an approved holder of a
    /// classic-asset fund in one call, standing in for the issuer's KYC: it
    /// opens `account`'s trustline for the fund share with the Stellar
    /// Asset Contract's `trust` (CAP-73), then authorizes it. Requires
    /// `account`'s authorization. Emits [`HolderAuthorizationSet`].
    ///
    /// # Errors
    ///
    /// - [`DeskError::SelfAuthorizeDisabled`] unless the admin opened it.
    /// - [`DeskError::NotStellarAsset`] when the fund share is not a classic
    ///   asset.
    /// - The Stellar Asset Contract's errors when the trustline cannot be
    ///   created (for example `#14` when the account lacks the XLM reserve).
    pub fn self_authorize(e: &Env, account: Address) {
        if !Self::self_authorize_enabled(e) {
            panic_with_error!(e, DeskError::SelfAuthorizeDisabled);
        }
        let config = Self::config(e);
        fund_share::require_stellar_asset(e, &config);
        account.require_auth();

        let fund = StellarAssetClient::new(e, &config.fund);
        fund.trust(&account);
        fund.set_authorized(&account, &true);
        HolderAuthorizationSet {
            account,
            authorized: true,
        }
        .publish(e);
    }

    // ---------------------------------------------------------------- views

    /// Fund shares in circulation: the fund token's total supply, or for a
    /// classic-asset fund the shares the desk has issued and not cancelled.
    pub fn fund_supply(e: &Env) -> i128 {
        fund_share::supply(e, &Self::config(e))
    }

    /// The desk's configuration.
    pub fn config(e: &Env) -> DeskConfig {
        e.storage()
            .instance()
            .get(&DataKey::Config)
            .unwrap_or_else(|| panic_with_error!(e, DeskError::InvalidParameter))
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

    /// Id the next request will get.
    pub fn next_request_id(e: &Env) -> u64 {
        e.storage().instance().get(&DataKey::NextId).unwrap_or(1)
    }

    /// Shares that can still be requested today before the gate closes.
    pub fn gate_remaining(e: &Env) -> i128 {
        let config = Self::config(e);
        let gate = Self::current_gate(e, &config);
        (gate_limit(e, &gate, config.gate_bps) - gate.used).max(0)
    }

    /// Stablecoin a redemption of `shares` would pay at the latest NAV.
    /// Indicative only: settlement uses the NAV of the settlement day.
    ///
    /// # Errors
    ///
    /// [`DeskError::NoNav`] when the oracle has no NAV.
    pub fn quote_redemption(e: &Env, shares: i128) -> i128 {
        if shares <= 0 {
            panic_with_error!(e, DeskError::InvalidAmount);
        }
        let config = Self::config(e);
        let nav = latest_nav(e, &config);
        mul_div(e, shares, nav.price, nav_scale(e, &config))
    }

    /// The desk's stablecoin balance: the fund's cash available to pay
    /// redemptions.
    pub fn reserve(e: &Env) -> i128 {
        let config = Self::config(e);
        TokenClient::new(e, &config.stablecoin).balance(&e.current_contract_address())
    }

    /// Today's gate, starting a new one (with a fresh supply snapshot) on a
    /// new dealing day.
    fn current_gate(e: &Env, config: &DeskConfig) -> GateState {
        let today = e.ledger().timestamp() / DAY;
        match e.storage().instance().get::<_, GateState>(&DataKey::Gate) {
            Some(gate) if gate.day == today => gate,
            _ => GateState {
                day: today,
                supply_snapshot: fund_share::supply(e, config),
                used: 0,
            },
        }
    }
}

#[contractimpl(contracttrait)]
impl Pausable for RedemptionDesk {
    /// Stops subscriptions, redemption requests and settlements. Admin only.
    #[only_admin]
    fn pause(e: &Env, _caller: Address) {
        pausable::pause(e);
    }

    /// Resumes the desk. Admin only.
    #[only_admin]
    fn unpause(e: &Env, _caller: Address) {
        pausable::unpause(e);
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for RedemptionDesk {}

fn check_params(e: &Env, settlement_delay: u64, gate_bps: u32) {
    if settlement_delay > MAX_SETTLEMENT_DELAY || gate_bps == 0 || i128::from(gate_bps) > BPS {
        panic_with_error!(e, DeskError::InvalidParameter);
    }
}

fn store_request(e: &Env, id: u64, request: &RedemptionRequest) {
    let key = DataKey::Request(id);
    e.storage().persistent().set(&key, request);
    e.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
}

fn latest_nav(e: &Env, config: &DeskConfig) -> PriceData {
    let nav = PriceFeedClient::new(e, &config.oracle)
        .lastprice(&Asset::Stellar(config.fund.clone()))
        .unwrap_or_else(|| panic_with_error!(e, DeskError::NoNav));
    if nav.price <= 0 {
        panic_with_error!(e, DeskError::NoNav);
    }
    nav
}

fn nav_scale(e: &Env, config: &DeskConfig) -> i128 {
    let decimals = PriceFeedClient::new(e, &config.oracle).decimals();
    10_i128
        .checked_pow(decimals)
        .unwrap_or_else(|| panic_with_error!(e, DeskError::MathOverflow))
}

fn gate_limit(e: &Env, gate: &GateState, gate_bps: u32) -> i128 {
    mul_div(e, gate.supply_snapshot, i128::from(gate_bps), BPS)
}

/// `a * b / c`, rounded down. All inputs are non-negative here.
fn mul_div(e: &Env, a: i128, b: i128, c: i128) -> i128 {
    a.checked_mul(b)
        .and_then(|x| x.checked_div(c))
        .unwrap_or_else(|| panic_with_error!(e, DeskError::MathOverflow))
}

#[cfg(test)]
mod test;
