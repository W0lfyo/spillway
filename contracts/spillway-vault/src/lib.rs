//! # Spillway vault
//!
//! Instant exits for gated tokenized funds. Holders of a tokenized
//! money-market fund (an allowlisted SEP-57 / RWA token, or a classic asset
//! whose issuer approves every trustline) can only leave
//! through the issuer's redemption desk, which pays T+1 on business days and
//! may gate large redemptions. Spillway is a liquidity vault that is itself
//! an approved holder:
//!
//! - **Liquidity providers** deposit a stablecoin and receive LP shares
//!   (`spLP`) through the standard [`FungibleVault`] (ERC-4626) interface.
//! - **An eligible holder** sells fund shares to the vault at once with
//!   [`SpillwayVault::instant_exit`], at a guarded NAV minus a small fee.
//! - **A keeper** (anyone) sends the vault's fund shares to the desk with
//!   [`SpillwayVault::submit_redemptions`] and collects the cash with
//!   [`SpillwayVault::settle`].
//! - LPs earn the exit fees plus the fund's yield while the shares wait for
//!   redemption. Each fee is released to them over the desk's settlement
//!   delay, so nobody can deposit just before an exit, take its fee and
//!   leave. An LP withdraws at once up to the free cash, or queues with
//!   [`SpillwayVault::request_withdraw`] and is paid in order by
//!   [`SpillwayVault::claim`].
//!
//! ## Guards on every instant exit
//!
//! 1. Eligibility: the fund must accept the holder, by its own rule (the
//!    identity verifier of a SEP-57 token, the issuer's trustline
//!    authorization of a classic asset, or the fund's adapter).
//! 2. NAV: fresh (`max_nav_age`, not counting weekends) and no jump above `max_nav_jump_bps` from
//!    the previous NAV. While a reference feed is set
//!    ([`SpillwayVault::set_reference_feed`]), a second, independent NAV
//!    must also be fresh and within `max_nav_divergence_bps`, so one wrong
//!    or compromised feed cannot price exits on its own.
//! 3. Caps: per transaction, per holder per day, per vault per day.
//! 4. Liquidity: only cash not owed to queued LPs pays exits.
//!
//! ## Custodial (omnibus) holders
//!
//! A custodian often holds fund shares for many clients in one account. It
//! can pass a muxed address as the holder of an instant exit (`M…` for a
//! Stellar account, `W…` for a contract, CAP-84): the guards and the caps
//! apply to the underlying account, and the payout goes to the muxed
//! address, so the stablecoin's transfer event and the vault's
//! [`InstantExit`] event both carry the client's sub-account ID.
//!
//! ## Classic Stellar assets
//!
//! The fund share may be a SEP-57 token (a Wasm contract with an identity
//! verifier) or a classic Stellar asset whose issuer approves every
//! trustline (`AUTH_REQUIRED`, as Franklin Templeton's BENJI does), used
//! through its Stellar Asset Contract. The vault reads which from the fund's
//! address and checks eligibility the fund's own way; see
//! [`SpillwayVault::fund_standard`]. When the stablecoin is a classic asset,
//! the exit opens the holder's trustline for it first (CAP-73), so a holder
//! who has never held the stablecoin is paid in the same transaction.
//!
//! ## Funds with their own interface
//!
//! A fund token that is neither of the two has its holder rule and its
//! redemption behind an adapter, a contract that exposes the desk's
//! functions (`spiko-adapter` for Spiko's funds). The fund share and the
//! stablecoin may have different decimals.
//!
//! ## Roles
//!
//! - `admin` (OpenZeppelin access control): parameters, roles, unpause.
//! - `guardian` role: may pause. A pause stops deposits and instant exits
//!   only; LP withdrawals, claims and the keeper functions stay open. A NAV
//!   that fails the guards does stop withdrawals while the vault holds shares:
//!   LPs may then leave with their part of the cash alone
//!   ([`SpillwayVault::redeem_cash_only`]).
#![no_std]

mod accounting;
mod guards;
pub mod interfaces;
mod standard;
mod storage;
mod types;

pub use accounting::{SpillwayShares, DECIMALS_OFFSET, MAX_FEE_RELEASE, SHORTFALL_DUST};
pub use guards::{MAX_FEE_BPS, MAX_NAV_AGE, MAX_NAV_DIVERGENCE_BPS, MAX_NAV_JUMP_BPS, MIN_NAV_AGE};
pub use interfaces::DeskRequest;
pub use standard::FundStandard;
pub use types::{
    DailyUsage, ExitQuote, OpenRedemption, QueueTotals, VaultConfig, VaultError, VaultParams,
    WithdrawRequest,
};

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contractevent, contractimpl, panic_with_error, symbol_short,
    token::TokenClient,
    vec, Address, Env, IntoVal, MuxedAddress, String, Symbol, Vec,
};
use stellar_access::access_control::{self as access_control, AccessControl};
use stellar_contract_utils::{
    math::{i128_fixed_point::mul_div_with_rounding, Rounding},
    pausable::{self as pausable, Pausable},
};
use stellar_macros::{only_admin, when_not_paused};
use stellar_tokens::{
    fungible::{
        total_supply::{decrease_total_supply, FungibleTotalSupply},
        Base, FungibleToken,
    },
    vault::{emit_withdraw, FungibleVault, Vault},
};

use crate::guards::{add, BPS};
use crate::interfaces::DeskClient;

/// Role allowed to pause the vault (next to the admin).
pub const GUARDIAN_ROLE: Symbol = symbol_short!("guardian");
/// Most desk redemptions the vault waits for at once.
pub const MAX_OPEN_REDEMPTIONS: u32 = 16;

/// Emitted for every instant exit.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InstantExit {
    /// The holder who sold (the underlying account of a muxed address).
    #[topic]
    pub holder: Address,
    /// The sub-account ID the payout was sent to (the ID of a muxed holder
    /// address), or `None` for a plain address.
    pub muxed_id: Option<u64>,
    /// Fund shares bought by the vault.
    pub shares: i128,
    /// NAV used.
    pub nav: i128,
    /// Value of the shares at NAV.
    pub gross: i128,
    /// Fee kept for the LPs.
    pub fee: i128,
    /// Stablecoin paid to the holder.
    pub payout: i128,
}

/// Emitted when the vault sends fund shares to the desk.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionSubmitted {
    /// The desk's request id.
    #[topic]
    pub id: u64,
    /// Fund shares sent.
    pub shares: i128,
}

/// Emitted when a desk redemption of the vault is settled.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedemptionSettled {
    /// The desk's request id.
    #[topic]
    pub id: u64,
    /// Fund shares redeemed.
    pub shares: i128,
    /// Stablecoin received.
    pub payout: i128,
}

/// Emitted when an LP queues a withdrawal.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WithdrawRequested {
    /// The request id.
    #[topic]
    pub id: u64,
    /// The LP whose shares were burned.
    #[topic]
    pub owner: Address,
    /// The account paid at claim.
    pub receiver: Address,
    /// LP shares burned.
    pub shares: i128,
    /// Stablecoin owed.
    pub assets: i128,
}

/// Emitted when a queued withdrawal is paid.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WithdrawClaimed {
    /// The request id.
    #[topic]
    pub id: u64,
    /// The account paid.
    #[topic]
    pub receiver: Address,
    /// Stablecoin paid.
    pub assets: i128,
}

/// Emitted when the admin changes the risk parameters.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ParamsUpdated {
    /// The new parameters.
    pub params: VaultParams,
}

/// Emitted when the admin sets or removes the reference NAV feed.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReferenceFeedUpdated {
    /// The new reference feed, or `None` when it was removed.
    pub feed: Option<Address>,
}

/// The Spillway liquidity vault.
#[contract]
pub struct SpillwayVault;

#[contractimpl]
impl SpillwayVault {
    /// Creates the vault.
    ///
    /// - `admin` sets parameters, grants roles and unpauses.
    /// - `fund`, `asset`, `oracle` and `desk` are the gated fund share (a
    ///   SEP-57 token, a classic asset's Stellar Asset Contract, or a token
    ///   with an adapter), the stablecoin, the fund's SEP-40 NAV feed and
    ///   its redemption desk (or adapter).
    /// - `params` are the initial risk parameters.
    ///
    /// The vault must then be approved as a holder of the fund (added to its
    /// KYC allowlist, or its balance authorized by the issuer of a classic
    /// asset), or it cannot receive shares.
    ///
    /// # Errors
    ///
    /// [`VaultError::InvalidParameter`] when a parameter is out of bounds,
    /// when the decimals of the fund, the stablecoin and the NAV feed do not
    /// work together, or when the stablecoin is XLM.
    pub fn __constructor(
        e: &Env,
        admin: Address,
        fund: Address,
        asset: Address,
        oracle: Address,
        desk: Address,
        params: VaultParams,
    ) {
        guards::check_params(e, &params);
        standard::check_stablecoin(e, &asset);
        let gap = TokenClient::new(e, &fund)
            .decimals()
            .checked_signed_diff(TokenClient::new(e, &asset).decimals())
            .unwrap_or_else(|| panic_with_error!(e, VaultError::InvalidParameter));
        access_control::set_admin(e, &admin);
        let config = VaultConfig {
            fund,
            asset: asset.clone(),
            oracle,
            desk,
        };
        storage::set_config(e, &config);
        storage::set_decimals_gap(e, gap);
        guards::value_scale(e, &config);
        storage::set_params(e, &params);
        Vault::set_asset(e, asset);
        Vault::set_decimals_offset(e, DECIMALS_OFFSET);
        Base::set_metadata(
            e,
            Vault::decimals(e),
            String::from_str(e, "Spillway LP"),
            String::from_str(e, "spLP"),
        );
        storage::bump_instance(e);
    }

    // ---------------------------------------------------------------- exits

    /// Prices an instant exit of `shares` fund shares at the guarded NAV.
    /// Changes nothing.
    ///
    /// # Errors
    ///
    /// [`VaultError::InvalidAmount`] when `shares <= 0`, and the NAV guard
    /// errors ([`VaultError::NoNav`], [`VaultError::NavStale`],
    /// [`VaultError::NavJump`], and with a reference feed
    /// [`VaultError::ReferenceNavStale`], [`VaultError::NavDivergence`]).
    pub fn quote_exit(e: &Env, shares: i128) -> ExitQuote {
        quote(e, &storage::config(e), &storage::params(e), shares)
    }

    /// Sells `shares` fund shares to the vault at once. Returns the
    /// stablecoin paid to `holder`.
    ///
    /// `holder` may be a plain address or a muxed one (`M…` or `W…`): the
    /// authorization, the eligibility check, the caps and the fund shares
    /// are those of its underlying account, and the payout goes to `holder`
    /// as given, so a custodian can credit the right client sub-account.
    ///
    /// Requires the authorization of `holder`'s underlying account. The
    /// payout is the shares' value at the guarded NAV, minus the exit fee,
    /// which stays in the vault for the LPs and is released to them over the
    /// desk's settlement delay ([`SpillwayVault::locked_fees`]). When the stablecoin is a classic
    /// asset and the account has no trustline for it, the exit opens one
    /// (CAP-73) under the same authorization. Emits [`InstantExit`].
    ///
    /// # Errors
    ///
    /// - [`VaultError::InvalidAmount`] when `shares <= 0` or the payout is 0.
    /// - [`VaultError::NotEligible`] when the fund does not accept `holder`'s
    ///   underlying account (see [`SpillwayVault::fund_standard`]).
    /// - [`VaultError::VaultNotAuthorized`] when the issuer has not
    ///   approved, or has frozen, the vault (classic-asset funds and funds
    ///   with an adapter).
    /// - NAV guard errors (see [`SpillwayVault::quote_exit`]).
    /// - [`VaultError::SlippageExceeded`] when the payout is below `min_out`.
    /// - [`VaultError::InsufficientLiquidity`] when the free cash cannot pay.
    /// - [`VaultError::TxCapExceeded`], [`VaultError::HolderCapExceeded`],
    ///   [`VaultError::DailyCapExceeded`] above a cap.
    /// - Pausable `EnforcedPause` when the vault is paused.
    #[when_not_paused]
    pub fn instant_exit(e: &Env, holder: MuxedAddress, shares: i128, min_out: i128) -> i128 {
        let account = holder.address();
        account.require_auth();
        let config = storage::config(e);
        let params = storage::params(e);

        // Checks.
        let rule = standard::holder_rule(e, &config);
        standard::check_eligible(e, &config, &rule, &account);
        standard::check_vault_authorized(e, &config, &rule);
        let q = quote(e, &config, &params, shares);
        if q.payout <= 0 {
            panic_with_error!(e, VaultError::InvalidAmount);
        }
        if q.payout < min_out {
            panic_with_error!(e, VaultError::SlippageExceeded);
        }
        if q.payout > accounting::free_liquidity(e) {
            panic_with_error!(e, VaultError::InsufficientLiquidity);
        }

        // Effects.
        guards::charge_caps(e, &account, q.gross, &params);
        accounting::lock_fee(e, &config, q.fee);
        storage::bump_instance(e);

        // Interactions.
        let vault = e.current_contract_address();
        TokenClient::new(e, &config.fund).transfer(&account, &vault, &shares);
        standard::open_payout_trustline(e, &config, &account);
        TokenClient::new(e, &config.asset).transfer(&vault, &holder, &q.payout);

        InstantExit {
            holder: account,
            muxed_id: holder.id(),
            shares,
            nav: q.nav,
            gross: q.gross,
            fee: q.fee,
            payout: q.payout,
        }
        .publish(e);
        q.payout
    }

    /// Largest value (stablecoin at NAV) `holder` can exit now: the smallest
    /// of the remaining caps and the free liquidity.
    pub fn exit_capacity(e: &Env, holder: Address) -> i128 {
        let params = storage::params(e);
        guards::cap_room(e, &holder, &params).min(accounting::free_liquidity(e))
    }

    // --------------------------------------------------------------- keeper

    /// Sends the vault's fund shares to the desk for redemption, up to what
    /// is left of the desk's daily gate. Anyone can call it. Returns the
    /// desk's request id.
    ///
    /// While another redemption is open, a new one must be worth at least
    /// 1/[`MAX_OPEN_REDEMPTIONS`] of what the vault holds, or take all that
    /// is left of the gate. So dust exits cannot use up the open slots and
    /// hold back a real redemption; a smaller amount waits at most until the
    /// open redemptions settle, then goes with everything the vault holds.
    ///
    /// Emits [`RedemptionSubmitted`].
    ///
    /// # Errors
    ///
    /// - [`VaultError::NothingToSubmit`] when the vault holds no fund shares
    ///   or the desk's gate is used up for today.
    /// - [`VaultError::TooManyOpenRedemptions`] when
    ///   [`MAX_OPEN_REDEMPTIONS`] desk requests are already open.
    /// - [`VaultError::RedemptionTooSmall`] when the redemption is too small
    ///   to be sent while another one is open.
    /// - [`VaultError::VaultNotAuthorized`] when the issuer has frozen the
    ///   vault (classic-asset funds and funds with an adapter).
    pub fn submit_redemptions(e: &Env) -> u64 {
        let config = storage::config(e);
        standard::check_vault_authorized(e, &config, &standard::holder_rule(e, &config));
        let vault = e.current_contract_address();
        let desk = DeskClient::new(e, &config.desk);
        let gate = desk.gate_remaining();
        let shares = TokenClient::new(e, &config.fund).balance(&vault).min(gate);
        if shares <= 0 {
            panic_with_error!(e, VaultError::NothingToSubmit);
        }
        let mut open = storage::open_redemptions(e);
        if open.len() >= MAX_OPEN_REDEMPTIONS {
            panic_with_error!(e, VaultError::TooManyOpenRedemptions);
        }
        if !open.is_empty() && shares < gate && !fills_a_slot(e, &config, shares) {
            panic_with_error!(e, VaultError::RedemptionTooSmall);
        }

        // The desk pulls the shares with `fund.transfer(vault, desk, shares)`.
        // That call is not made by the vault itself, so the vault authorizes
        // it explicitly.
        e.authorize_as_current_contract(vec![
            e,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: config.fund.clone(),
                    fn_name: Symbol::new(e, "transfer"),
                    args: (vault.clone(), config.desk.clone(), shares).into_val(e),
                },
                sub_invocations: Vec::new(e),
            }),
        ]);
        // The desk is the fund issuer's contract, trusted by construction;
        // the id it returns is recorded right after.
        let id = desk.request_redemption(&vault, &shares);

        open.push_back(OpenRedemption { id, shares });
        storage::set_open_redemptions(e, &open);
        storage::bump_instance(e);
        RedemptionSubmitted { id, shares }.publish(e);
        id
    }

    /// Collects desk redemption `id` once it is mature: settles it at the
    /// desk (or only records it, if someone already settled it there).
    /// Anyone can call it. Returns the stablecoin received: 0 when an
    /// adapter gave the shares of a cancelled redemption back, which then go
    /// with the next one.
    ///
    /// Emits [`RedemptionSettled`].
    ///
    /// # Errors
    ///
    /// - [`VaultError::UnknownRedemption`] when the vault is not waiting for
    ///   `id`.
    /// - The desk's errors when it cannot settle yet (for example `NotReady`
    ///   or `NavNotUpdated`).
    pub fn settle(e: &Env, id: u64) -> i128 {
        let config = storage::config(e);
        let mut open = storage::open_redemptions(e);
        let index = open
            .iter()
            .position(|r| r.id == id)
            .unwrap_or_else(|| panic_with_error!(e, VaultError::UnknownRedemption));
        let index =
            u32::try_from(index).unwrap_or_else(|_| panic_with_error!(e, VaultError::MathOverflow));
        let shares = open.get_unchecked(index).shares;
        let desk = DeskClient::new(e, &config.desk);
        let request = desk
            .request(&id)
            .unwrap_or_else(|| panic_with_error!(e, VaultError::UnknownRedemption));

        // Effects.
        open.remove(index);
        storage::set_open_redemptions(e, &open);
        storage::bump_instance(e);

        // Interaction (reverts everything if the desk cannot settle yet).
        let payout = if request.settled {
            request.payout
        } else {
            desk.settle(&id)
        };
        RedemptionSettled { id, shares, payout }.publish(e);
        payout
    }

    // ------------------------------------------------------------ LP queue

    /// Queues a withdrawal of `shares` LP shares when the free cash is not
    /// enough for [`FungibleVault::redeem`]. Returns the request id.
    ///
    /// Requires `owner`'s authorization. The shares are burned now and the
    /// stablecoin owed is fixed now, at the current share price (rounded
    /// down): the LP stops earning and stops bearing risk. Queued requests
    /// are paid first-in, first-out by [`SpillwayVault::claim`]. Emits
    /// [`WithdrawRequested`].
    ///
    /// # Errors
    ///
    /// - [`VaultError::InvalidAmount`] when `shares <= 0`.
    /// - [`VaultError::InsufficientShares`] when `owner` holds fewer shares.
    /// - [`VaultError::ZeroAssets`] when the shares are worth nothing.
    /// - NAV guard errors when the vault holds fund shares.
    pub fn request_withdraw(e: &Env, owner: Address, receiver: Address, shares: i128) -> u64 {
        owner.require_auth();
        if shares <= 0 {
            panic_with_error!(e, VaultError::InvalidAmount);
        }
        accounting::require_lp_pricing(e);
        if shares > Base::balance(e, &owner) {
            panic_with_error!(e, VaultError::InsufficientShares);
        }
        let assets = accounting::to_assets(e, shares, Rounding::Floor);
        if assets == 0 {
            panic_with_error!(e, VaultError::ZeroAssets);
        }

        Base::update(e, Some(&owner), None, shares);
        decrease_total_supply(e, shares);
        let mut queue = storage::queue(e);
        queue.requested = add(e, queue.requested, assets);
        storage::set_queue(e, &queue);
        let id = storage::take_withdraw_id(e);
        storage::set_withdraw_request(
            e,
            id,
            &WithdrawRequest {
                owner: owner.clone(),
                receiver: receiver.clone(),
                shares,
                assets,
                queue_end: queue.requested,
                claimed: false,
            },
        );
        storage::bump_instance(e);

        WithdrawRequested {
            id,
            owner,
            receiver,
            shares,
            assets,
        }
        .publish(e);
        id
    }

    /// Pays queued withdrawal `id` to its receiver once the vault has the
    /// cash for it and for every earlier request. Anyone can call it.
    /// Returns the stablecoin paid.
    ///
    /// Emits [`WithdrawClaimed`].
    ///
    /// # Errors
    ///
    /// - [`VaultError::RequestNotFound`] when `id` is unknown.
    /// - [`VaultError::AlreadyClaimed`] when it was paid before.
    /// - [`VaultError::NotClaimable`] when the vault's cash does not cover
    ///   it yet.
    pub fn claim(e: &Env, id: u64) -> i128 {
        let mut request = storage::withdraw_request(e, id)
            .unwrap_or_else(|| panic_with_error!(e, VaultError::RequestNotFound));
        if request.claimed {
            panic_with_error!(e, VaultError::AlreadyClaimed);
        }
        if !claimable(e, &request) {
            panic_with_error!(e, VaultError::NotClaimable);
        }

        request.claimed = true;
        storage::set_withdraw_request(e, id, &request);
        let mut queue = storage::queue(e);
        queue.claimed = add(e, queue.claimed, request.assets);
        storage::set_queue(e, &queue);
        storage::bump_instance(e);

        let config = storage::config(e);
        TokenClient::new(e, &config.asset).transfer(
            &e.current_contract_address(),
            &request.receiver,
            &request.assets,
        );
        WithdrawClaimed {
            id,
            receiver: request.receiver,
            assets: request.assets,
        }
        .publish(e);
        request.assets
    }

    /// The way out when the fund has no usable NAV: burns `shares` LP shares
    /// for their part of the vault's free cash, and nothing for the fund
    /// shares. Returns the stablecoin paid.
    ///
    /// While the vault holds fund shares, [`FungibleVault::redeem`] needs a
    /// NAV that passes the guards. If the feed stops for good, or the issuer
    /// never pays a redemption, that NAV may never come. Without this
    /// function, one fund share would then lock the cash of every LP.
    ///
    /// Requires `owner`'s authorization. The part in fund shares is given up
    /// to the LPs who stay, so leaving this way never costs them anything.
    /// Emits the standard `Withdraw` event.
    ///
    /// # Errors
    ///
    /// - [`VaultError::InvalidAmount`] when `shares <= 0`.
    /// - [`VaultError::NavAvailable`] when the NAV passes its guards, or the
    ///   vault holds no fund shares: `redeem` then pays the full price.
    /// - [`VaultError::InsufficientShares`] when `owner` holds fewer shares.
    /// - [`VaultError::ZeroAssets`] when the vault has no free cash.
    pub fn redeem_cash_only(e: &Env, owner: Address, receiver: Address, shares: i128) -> i128 {
        owner.require_auth();
        if shares <= 0 {
            panic_with_error!(e, VaultError::InvalidAmount);
        }
        if accounting::lp_pricing_ok(e) {
            panic_with_error!(e, VaultError::NavAvailable);
        }
        if shares > Base::balance(e, &owner) {
            panic_with_error!(e, VaultError::InsufficientShares);
        }
        let assets = accounting::to_cash(e, shares);
        if assets == 0 {
            panic_with_error!(e, VaultError::ZeroAssets);
        }
        Vault::withdraw_internal(e, &receiver, &owner, assets, shares, &owner);
        emit_withdraw(e, &owner, &receiver, &owner, assets, shares);
        storage::bump_instance(e);
        assets
    }

    // ---------------------------------------------------------------- admin

    /// Replaces the risk parameters. Admin only. Emits [`ParamsUpdated`].
    ///
    /// # Errors
    ///
    /// [`VaultError::InvalidParameter`] when a value is out of bounds (see
    /// [`VaultParams`]).
    #[only_admin]
    pub fn set_params(e: &Env, params: VaultParams) {
        guards::check_params(e, &params);
        storage::set_params(e, &params);
        storage::bump_instance(e);
        ParamsUpdated { params }.publish(e);
    }

    /// Sets the reference NAV feed, a second SEP-40 feed of the fund's NAV
    /// run by another party than the fund's own feed (for example the fund
    /// administrator, or an oracle network). `None` removes it. Admin only.
    /// Emits [`ReferenceFeedUpdated`].
    ///
    /// While a reference feed is set, every NAV check also requires its
    /// latest NAV to be at most `max_nav_age` old and within
    /// `max_nav_divergence_bps` of the fund's NAV. Exits are still priced at
    /// the fund's own NAV, the one the desk redeems at.
    ///
    /// # Errors
    ///
    /// [`VaultError::InvalidParameter`] when `feed` is the fund's own feed,
    /// or does not quote in the same base asset with the same decimals.
    #[only_admin]
    pub fn set_reference_feed(e: &Env, feed: Option<Address>) {
        if let Some(feed) = &feed {
            guards::check_reference_feed(e, &storage::config(e), feed);
        }
        storage::set_reference_feed(e, feed.as_ref());
        storage::bump_instance(e);
        ReferenceFeedUpdated { feed }.publish(e);
    }

    // ---------------------------------------------------------------- views

    /// How the fund decides who may hold its shares, read from the fund
    /// itself: [`FundStandard::StellarAsset`] for a classic asset's Stellar
    /// Asset Contract (the issuer's trustline authorization decides),
    /// [`FundStandard::Sep57`] for a token with an identity verifier, and
    /// [`FundStandard::Adapter`] for any other token (the desk, an adapter,
    /// answers for the fund).
    pub fn fund_standard(e: &Env) -> FundStandard {
        standard::holder_rule(e, &storage::config(e)).standard()
    }

    /// The reference NAV feed, if one is set.
    pub fn reference_feed(e: &Env) -> Option<Address> {
        storage::reference_feed(e)
    }

    /// The contracts the vault works with.
    pub fn config(e: &Env) -> VaultConfig {
        storage::config(e)
    }

    /// The current risk parameters.
    pub fn params(e: &Env) -> VaultParams {
        storage::params(e)
    }

    /// Cash not owed to queued LP withdrawals: what exits and instant LP
    /// withdrawals can use now.
    pub fn free_liquidity(e: &Env) -> i128 {
        accounting::free_liquidity(e)
    }

    /// Exit fees not released to the LPs yet. They are part of the vault's
    /// cash but not of `total_assets`; each fee is released evenly over the
    /// desk's settlement delay.
    pub fn locked_fees(e: &Env) -> i128 {
        accounting::locked_fees(e)
    }

    /// Fund shares held by the vault or waiting at the desk.
    pub fn fund_exposure(e: &Env) -> i128 {
        accounting::fund_exposure(e, &storage::config(e))
    }

    /// Stablecoin owed to queued LP withdrawals and not paid yet.
    pub fn queue_debt(e: &Env) -> i128 {
        accounting::queue_debt(e)
    }

    /// Running totals of the LP withdrawal queue.
    pub fn queue_totals(e: &Env) -> QueueTotals {
        storage::queue(e)
    }

    /// Desk redemptions the vault is waiting for.
    pub fn open_redemptions(e: &Env) -> Vec<OpenRedemption> {
        storage::open_redemptions(e)
    }

    /// Queued LP withdrawal `id`, if it exists.
    pub fn withdraw_request(e: &Env, id: u64) -> Option<WithdrawRequest> {
        storage::withdraw_request(e, id)
    }

    /// `true` when queued withdrawal `id` exists, is unpaid and can be
    /// claimed now.
    pub fn is_claimable(e: &Env, id: u64) -> bool {
        storage::withdraw_request(e, id).is_some_and(|r| !r.claimed && claimable(e, &r))
    }

    /// Id the next queued LP withdrawal will get.
    pub fn next_withdraw_id(e: &Env) -> u64 {
        storage::next_withdraw_id(e)
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for SpillwayVault {
    type ContractType = SpillwayShares;
}

#[contractimpl(contracttrait)]
impl FungibleTotalSupply for SpillwayVault {}

#[contractimpl(contracttrait)]
impl FungibleVault for SpillwayVault {}

#[contractimpl(contracttrait)]
impl Pausable for SpillwayVault {
    /// Stops deposits and instant exits. The admin or a `guardian`.
    ///
    /// LP withdrawals, queued claims and the keeper functions stay open.
    ///
    /// # Errors
    ///
    /// [`VaultError::Unauthorized`] when `caller` is neither the admin nor a
    /// guardian.
    fn pause(e: &Env, caller: Address) {
        caller.require_auth();
        let is_admin = access_control::get_admin(e).is_some_and(|admin| admin == caller);
        if !is_admin && access_control::has_role(e, &caller, &GUARDIAN_ROLE).is_none() {
            panic_with_error!(e, VaultError::Unauthorized);
        }
        pausable::pause(e);
    }

    /// Resumes deposits and instant exits. Admin only.
    #[only_admin]
    fn unpause(e: &Env, _caller: Address) {
        pausable::unpause(e);
    }
}

#[contractimpl(contracttrait)]
impl AccessControl for SpillwayVault {}

/// Prices an exit of `shares` at the guarded NAV.
fn quote(e: &Env, config: &VaultConfig, params: &VaultParams, shares: i128) -> ExitQuote {
    if shares <= 0 {
        panic_with_error!(e, VaultError::InvalidAmount);
    }
    let nav = guards::guarded_nav(e, config, params);
    let gross = accounting::fund_value(e, config, shares, nav.price);
    let fee = if gross == 0 {
        0
    } else {
        mul_div_with_rounding(e, gross, i128::from(params.fee_bps), BPS, Rounding::Ceil)
    };
    ExitQuote {
        shares,
        nav: nav.price,
        nav_timestamp: nav.timestamp,
        gross,
        fee,
        payout: gross - fee,
    }
}

/// `true` when `shares` are worth at least 1/[`MAX_OPEN_REDEMPTIONS`] of
/// what the vault holds: with redemptions of that size, the open slots only
/// run out when all of it is already at the desk.
fn fills_a_slot(e: &Env, config: &VaultConfig, shares: i128) -> bool {
    let nav = guards::last_nav(e, config);
    let value = accounting::fund_value(e, config, shares, nav.price);
    value
        .checked_mul(i128::from(MAX_OPEN_REDEMPTIONS))
        .is_none_or(|slots| slots >= accounting::holdings(e, config))
}

/// `true` when the vault's cash covers `request` and every earlier unpaid
/// request: `queue_end <= claimed + cash`. Paying any claimable request
/// leaves `claimed + cash` unchanged, so claims never hurt earlier requests.
fn claimable(e: &Env, request: &WithdrawRequest) -> bool {
    let cash = accounting::cash(e, &storage::config(e));
    let queue = storage::queue(e);
    queue
        .claimed
        .checked_add(cash)
        .is_some_and(|covered| request.queue_end <= covered)
}
