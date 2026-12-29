//! Errors, configuration and value types of the vault.

use soroban_sdk::{contracterror, contracttype, Address};

/// Errors returned by the vault.
///
/// Codes start at 1 and stay below the ranges used by the OpenZeppelin
/// modules the vault also embeds (fungible, vault, pausable, access control).
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    /// The amount is zero or negative.
    InvalidAmount = 1,
    /// The fund does not accept the holder: its SEP-57 identity verifier
    /// rejects it, or, for a classic asset, its trustline is missing or not
    /// authorized by the issuer, or the fund's adapter says so.
    NotEligible = 2,
    /// The oracle has no NAV for the fund.
    NoNav = 3,
    /// The latest NAV is older than `max_nav_age`.
    NavStale = 4,
    /// The latest NAV moved more than `max_nav_jump_bps` from the previous one.
    NavJump = 5,
    /// The payout is below the caller's `min_out`.
    SlippageExceeded = 6,
    /// The exit is above the per-transaction cap.
    TxCapExceeded = 7,
    /// The exit is above what is left of the holder's daily cap.
    HolderCapExceeded = 8,
    /// The exit is above what is left of the vault's daily cap.
    DailyCapExceeded = 9,
    /// The vault's free liquidity cannot pay this amount now.
    InsufficientLiquidity = 10,
    /// The owner holds fewer LP shares than needed.
    InsufficientShares = 11,
    /// The deposit is too small to mint one LP share unit.
    ZeroShares = 12,
    /// The LP shares are worth less than one asset unit.
    ZeroAssets = 13,
    /// The vault holds no fund shares to send, or today's desk gate is used up.
    NothingToSubmit = 14,
    /// The vault already tracks the maximum number of open desk redemptions.
    TooManyOpenRedemptions = 15,
    /// The desk redemption is not one the vault is waiting for.
    UnknownRedemption = 16,
    /// No LP withdrawal request has this id.
    RequestNotFound = 17,
    /// The LP withdrawal request was already paid.
    AlreadyClaimed = 18,
    /// The vault does not have the cash for this request yet.
    NotClaimable = 19,
    /// A parameter is out of bounds, or the vault is not configured.
    InvalidParameter = 20,
    /// An intermediate amount does not fit in an `i128`.
    MathOverflow = 21,
    /// The caller is neither the admin nor a guardian.
    Unauthorized = 22,
    /// The fund's NAV is more than `max_nav_divergence_bps` away from the
    /// reference feed's NAV.
    NavDivergence = 23,
    /// The reference feed has no NAV for the fund, or its latest NAV is
    /// older than `max_nav_age`.
    ReferenceNavStale = 24,
    /// The issuer has not approved the vault as a holder, or has frozen it:
    /// the vault can neither buy nor redeem shares. Reported for
    /// classic-asset funds and funds with an adapter; for the latter the
    /// adapter must be approved too.
    VaultNotAuthorized = 25,
    /// The redemption is worth less than 1/16 of what the vault holds while
    /// another one is open: it waits, and goes with the next one.
    RedemptionTooSmall = 26,
    /// The vault owes more than it holds, after a fall of the NAV that
    /// nobody outside the withdrawal queue was there to bear. A deposit made
    /// now would pay for it, so the vault refuses deposits.
    VaultShort = 27,
    /// The NAV passes its guards: LP shares have a full price, and
    /// `redeem` pays it. The way out for cash alone stays closed.
    NavAvailable = 28,
}

/// The contracts the vault works with. Fixed at construction.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultConfig {
    /// The gated fund share: a SEP-57 token (OZ RWA token), the Stellar
    /// Asset Contract of a classic asset with `AUTH_REQUIRED`, or another
    /// token whose rules an adapter knows.
    pub fund: Address,
    /// The stablecoin LPs deposit and holders are paid in.
    pub asset: Address,
    /// The fund's SEP-40 NAV feed.
    pub oracle: Address,
    /// The fund's redemption desk (transfer agent), or the adapter that
    /// stands for it.
    pub desk: Address,
}

/// Risk parameters, set by the admin within bounds (see
/// [`crate::SpillwayVault::set_params`]).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultParams {
    /// Instant exit fee, in basis points of the NAV value (at most 200).
    pub fee_bps: u32,
    /// Oldest NAV accepted, in seconds (1 hour to 7 days). Saturdays and
    /// Sundays (UTC) do not count: funds publish no NAV on weekends.
    pub max_nav_age: u64,
    /// Largest move accepted between the two latest NAVs, in basis points
    /// (1 to 500).
    pub max_nav_jump_bps: u32,
    /// Largest gap accepted between the fund's NAV and the reference feed's
    /// NAV, in basis points (1 to 500). Used only while a reference feed is
    /// set (see [`crate::SpillwayVault::set_reference_feed`]).
    pub max_nav_divergence_bps: u32,
    /// Largest single exit, in stablecoin at NAV.
    pub max_exit_per_tx: i128,
    /// Largest total exit per holder per UTC day, in stablecoin at NAV.
    pub max_exit_per_holder_per_day: i128,
    /// Largest total exit for the whole vault per UTC day, in stablecoin at
    /// NAV.
    pub max_exit_per_day: i128,
}

/// The price of an instant exit, as [`crate::SpillwayVault::quote_exit`]
/// returns it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExitQuote {
    /// Fund shares sold.
    pub shares: i128,
    /// NAV used, scaled by the oracle's decimals.
    pub nav: i128,
    /// Ledger timestamp at which that NAV was published.
    pub nav_timestamp: u64,
    /// Value of the shares at NAV, rounded down.
    pub gross: i128,
    /// Exit fee kept by the vault for its LPs, rounded up.
    pub fee: i128,
    /// Stablecoin paid to the holder: `gross - fee`.
    pub payout: i128,
}

/// Exits counted against a daily cap.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DailyUsage {
    /// UTC day: ledger timestamp divided by 86,400.
    pub day: u64,
    /// Value exited so far that day, in stablecoin at NAV.
    pub used: i128,
}

/// The vault's side of one redemption sent to the desk.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OpenRedemption {
    /// The desk's request id.
    pub id: u64,
    /// Fund shares sent.
    pub shares: i128,
}

/// Exit fees still being released to the LPs: `amount` was locked at `from`
/// and is released evenly until `until`.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct LockedFees {
    /// Stablecoin locked at `from`.
    pub amount: i128,
    /// Ledger timestamp of the last exit.
    pub from: u64,
    /// Ledger timestamp at which everything is released.
    pub until: u64,
}

/// One queued LP withdrawal.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WithdrawRequest {
    /// The LP whose shares were burned.
    pub owner: Address,
    /// The account paid at claim.
    pub receiver: Address,
    /// LP shares burned at the request.
    pub shares: i128,
    /// Stablecoin owed, fixed at the request.
    pub assets: i128,
    /// Total stablecoin queued up to and including this request: the request
    /// is claimable once `queue_end <= claimed_total + vault cash`.
    pub queue_end: i128,
    /// `true` once paid.
    pub claimed: bool,
}

/// Running totals of the LP withdrawal queue.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct QueueTotals {
    /// Stablecoin ever queued.
    pub requested: i128,
    /// Stablecoin ever paid out of the queue.
    pub claimed: i128,
}
