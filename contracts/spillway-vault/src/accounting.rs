//! LP share accounting.
//!
//! The OpenZeppelin `Vault` prices its shares from its stablecoin balance
//! alone. Spillway also holds fund shares (bought from exiting holders, then
//! redeemed at the desk), so its share price must count them at NAV. This
//! module plugs that valuation into the standard `FungibleVault` (ERC-4626)
//! interface through [`SpillwayShares`], OpenZeppelin's override hook, and
//! reuses the library's low-level deposit and withdraw functions and
//! inflation-attack protection (virtual shares and assets).
//!
//! ```text
//! total_assets = cash
//!              + (fund shares held + fund shares at the desk) × NAV
//!              − LP withdrawal queue debt
//!              − exit fees not released yet
//! ```
//!
//! The fee of an exit is released to the LPs evenly over the desk's
//! settlement delay, the time the vault carries the shares it bought. An LP
//! who deposits just before a large exit and leaves right after therefore
//! earns none of it: the fee goes to the LPs who stay.

use soroban_sdk::{panic_with_error, token::TokenClient, Address, Env};
use stellar_contract_utils::{
    math::{i128_fixed_point::mul_div_with_rounding, Rounding},
    pausable,
};
use stellar_tokens::{
    fungible::{
        total_supply::{total_supply, TotalSupplyOverrides},
        Base, ContractOverrides,
    },
    vault::{emit_deposit, emit_withdraw, Vault, VaultOverrides},
};

use crate::guards::{self, add, sub};
use crate::interfaces::DeskClient;
use crate::storage;
use crate::types::{LockedFees, VaultConfig, VaultError};

/// Virtual decimals added to the LP share (OpenZeppelin's protection
/// against the first-depositor inflation attack). The LP share has the
/// stablecoin's decimals plus this offset.
pub const DECIMALS_OFFSET: u32 = 3;
/// Longest time over which an exit fee is released, whatever settlement
/// delay the desk reports: seven days.
pub const MAX_FEE_RELEASE: u64 = 7 * guards::DAY;

/// Largest shortfall, in raw stablecoin units, that does not stop deposits:
/// 0.0001 of a stablecoin with 7 decimals. The issuer rounds each redemption
/// down, by up to one unit, and such dust must not close the vault.
pub const SHORTFALL_DUST: i128 = 1_000;

/// Contract type of the LP share: an OpenZeppelin fungible token whose vault
/// math uses [`total_assets`].
pub struct SpillwayShares;

impl ContractOverrides for SpillwayShares {
    /// The stablecoin's decimals plus [`DECIMALS_OFFSET`].
    fn decimals(e: &Env) -> u32 {
        Vault::decimals(e)
    }
}

impl TotalSupplyOverrides for SpillwayShares {}

impl VaultOverrides for SpillwayShares {
    fn total_assets(e: &Env) -> i128 {
        total_assets(e)
    }

    fn convert_to_shares(e: &Env, assets: i128) -> i128 {
        to_shares(e, assets, Rounding::Floor)
    }

    fn convert_to_assets(e: &Env, shares: i128) -> i128 {
        to_assets(e, shares, Rounding::Floor)
    }

    /// No cap besides the share supply bound; 0 while deposits are paused,
    /// the NAV fails its guards or the vault is short.
    fn max_deposit(e: &Env, _receiver: Address) -> i128 {
        if pausable::paused(e) || !deposits_open(e) {
            return 0;
        }
        i128::MAX
    }

    fn preview_deposit(e: &Env, assets: i128) -> i128 {
        to_shares(e, assets, Rounding::Floor)
    }

    fn deposit(e: &Env, assets: i128, receiver: Address, from: Address, operator: Address) -> i128 {
        pausable::when_not_paused(e);
        operator.require_auth();
        if assets <= 0 {
            panic_with_error!(e, VaultError::InvalidAmount);
        }
        require_deposits_open(e);
        let shares = to_shares(e, assets, Rounding::Floor);
        if shares == 0 {
            panic_with_error!(e, VaultError::ZeroShares);
        }
        if shares > supply_room(e) {
            panic_with_error!(e, VaultError::MathOverflow);
        }
        Vault::deposit_internal(e, &receiver, assets, shares, &from, &operator);
        emit_deposit(e, &operator, &from, &receiver, assets, shares);
        storage::bump_instance(e);
        shares
    }

    fn max_mint(e: &Env, _receiver: Address) -> i128 {
        if pausable::paused(e) || !deposits_open(e) {
            return 0;
        }
        supply_room(e)
    }

    fn preview_mint(e: &Env, shares: i128) -> i128 {
        to_assets(e, shares, Rounding::Ceil)
    }

    fn mint(e: &Env, shares: i128, receiver: Address, from: Address, operator: Address) -> i128 {
        pausable::when_not_paused(e);
        operator.require_auth();
        if shares <= 0 {
            panic_with_error!(e, VaultError::InvalidAmount);
        }
        require_deposits_open(e);
        if shares > supply_room(e) {
            panic_with_error!(e, VaultError::MathOverflow);
        }
        let assets = to_assets(e, shares, Rounding::Ceil);
        Vault::deposit_internal(e, &receiver, assets, shares, &from, &operator);
        emit_deposit(e, &operator, &from, &receiver, assets, shares);
        storage::bump_instance(e);
        assets
    }

    /// The owner's LP value, capped by the vault's free liquidity.
    fn max_withdraw(e: &Env, owner: Address) -> i128 {
        if !lp_pricing_ok(e) {
            return 0;
        }
        to_assets(e, Base::balance(e, &owner), Rounding::Floor).min(free_liquidity(e))
    }

    fn preview_withdraw(e: &Env, assets: i128) -> i128 {
        to_shares(e, assets, Rounding::Ceil)
    }

    fn withdraw(
        e: &Env,
        assets: i128,
        receiver: Address,
        owner: Address,
        operator: Address,
    ) -> i128 {
        operator.require_auth();
        if assets <= 0 {
            panic_with_error!(e, VaultError::InvalidAmount);
        }
        require_lp_pricing(e);
        if assets > free_liquidity(e) {
            panic_with_error!(e, VaultError::InsufficientLiquidity);
        }
        let shares = to_shares(e, assets, Rounding::Ceil);
        if shares > Base::balance(e, &owner) {
            panic_with_error!(e, VaultError::InsufficientShares);
        }
        Vault::withdraw_internal(e, &receiver, &owner, assets, shares, &operator);
        emit_withdraw(e, &operator, &receiver, &owner, assets, shares);
        storage::bump_instance(e);
        shares
    }

    /// The owner's LP shares, capped by what the free liquidity can pay.
    fn max_redeem(e: &Env, owner: Address) -> i128 {
        if !lp_pricing_ok(e) {
            return 0;
        }
        let shares = Base::balance(e, &owner);
        if to_assets(e, shares, Rounding::Floor) == 0 {
            return 0;
        }
        shares.min(to_shares(e, free_liquidity(e), Rounding::Floor))
    }

    fn preview_redeem(e: &Env, shares: i128) -> i128 {
        to_assets(e, shares, Rounding::Floor)
    }

    fn redeem(e: &Env, shares: i128, receiver: Address, owner: Address, operator: Address) -> i128 {
        operator.require_auth();
        if shares <= 0 {
            panic_with_error!(e, VaultError::InvalidAmount);
        }
        require_lp_pricing(e);
        if shares > Base::balance(e, &owner) {
            panic_with_error!(e, VaultError::InsufficientShares);
        }
        let assets = to_assets(e, shares, Rounding::Floor);
        if assets == 0 {
            panic_with_error!(e, VaultError::ZeroAssets);
        }
        if assets > free_liquidity(e) {
            panic_with_error!(e, VaultError::InsufficientLiquidity);
        }
        Vault::withdraw_internal(e, &receiver, &owner, assets, shares, &operator);
        emit_withdraw(e, &operator, &receiver, &owner, assets, shares);
        storage::bump_instance(e);
        assets
    }
}

/// The vault's stablecoin balance.
pub(crate) fn cash(e: &Env, config: &VaultConfig) -> i128 {
    TokenClient::new(e, &config.asset).balance(&e.current_contract_address())
}

/// Stablecoin owed to queued LP withdrawals and not paid yet.
pub(crate) fn queue_debt(e: &Env) -> i128 {
    let queue = storage::queue(e);
    sub(e, queue.requested, queue.claimed)
}

/// Cash that is not owed to the LP withdrawal queue: what instant exits and
/// instant LP withdrawals may spend.
pub(crate) fn free_liquidity(e: &Env) -> i128 {
    let config = storage::config(e);
    (cash(e, &config) - queue_debt(e)).max(0)
}

/// Fund shares the vault is exposed to: held, plus sent to the desk and not
/// settled yet. The desk's own record decides whether a request is settled,
/// so a settlement made directly at the desk is never counted twice.
pub(crate) fn fund_exposure(e: &Env, config: &VaultConfig) -> i128 {
    let vault = e.current_contract_address();
    let mut exposure = TokenClient::new(e, &config.fund).balance(&vault);
    let open = storage::open_redemptions(e);
    if !open.is_empty() {
        let desk = DeskClient::new(e, &config.desk);
        for redemption in open.iter() {
            let pending = desk
                .request(&redemption.id)
                .map(|r| !r.settled)
                .unwrap_or(false);
            if pending {
                exposure = add(e, exposure, redemption.shares);
            }
        }
    }
    exposure
}

/// Value of `shares` fund shares at `nav`, rounded down.
pub(crate) fn fund_value(e: &Env, config: &VaultConfig, shares: i128, nav: i128) -> i128 {
    if shares == 0 {
        return 0;
    }
    mul_div_with_rounding(
        e,
        shares,
        nav,
        guards::value_scale(e, config),
        Rounding::Floor,
    )
}

/// Everything the vault holds, in stablecoin: cash, plus fund exposure at
/// the latest NAV.
pub(crate) fn holdings(e: &Env, config: &VaultConfig) -> i128 {
    let exposure = fund_exposure(e, config);
    let held_value = if exposure > 0 {
        let nav = guards::last_nav(e, config);
        fund_value(e, config, exposure, nav.price)
    } else {
        0
    };
    add(e, cash(e, config), held_value)
}

/// The vault's holdings, minus the queue debt and the exit fees not released
/// yet. Negative when the vault is short.
fn net_assets(e: &Env) -> i128 {
    let owned = sub(e, holdings(e, &storage::config(e)), queue_debt(e));
    sub(e, owned, locked_fees(e))
}

/// Everything the LPs own, in stablecoin. Never negative.
pub(crate) fn total_assets(e: &Env) -> i128 {
    net_assets(e).max(0)
}

/// Exit fees not released to the LPs yet, rounded up.
pub(crate) fn locked_fees(e: &Env) -> i128 {
    let LockedFees {
        amount,
        from,
        until,
    } = storage::locked_fees(e);
    let left = until.saturating_sub(e.ledger().timestamp());
    if left == 0 {
        return 0;
    }
    // `from` is a past ledger, so `left <= until - from` and the result is
    // at most `amount`.
    mul_div_with_rounding(
        e,
        amount,
        i128::from(left),
        i128::from(until - from),
        Rounding::Ceil,
    )
}

/// Locks the `fee` of an exit, released evenly over the desk's settlement
/// delay. Fees still locked are merged with it: the new release time is the
/// average of both, weighted by amount, so a tiny exit cannot hold back the
/// fees of a large one.
pub(crate) fn lock_fee(e: &Env, config: &VaultConfig, fee: i128) {
    let period = DeskClient::new(e, &config.desk)
        .config()
        .settlement_delay
        .min(MAX_FEE_RELEASE);
    let now = e.ledger().timestamp();
    let pending = locked_fees(e);
    let left = storage::locked_fees(e).until.saturating_sub(now);
    let amount = add(e, pending, fee);
    let release = if amount == 0 {
        0
    } else {
        let weighted = add(e, weight(e, pending, left), weight(e, fee, period));
        // An average of `left` and `period`, so it fits in a `u64`.
        u64::try_from(weighted / amount)
            .unwrap_or_else(|_| panic_with_error!(e, VaultError::MathOverflow))
    };
    storage::set_locked_fees(
        e,
        &LockedFees {
            amount,
            from: now,
            until: now.saturating_add(release),
        },
    );
}

/// `amount × seconds`, or [`VaultError::MathOverflow`].
fn weight(e: &Env, amount: i128, seconds: u64) -> i128 {
    amount
        .checked_mul(i128::from(seconds))
        .unwrap_or_else(|| panic_with_error!(e, VaultError::MathOverflow))
}

/// `10^DECIMALS_OFFSET`: the virtual shares.
fn virtual_shares(e: &Env) -> i128 {
    10_i128
        .checked_pow(Vault::get_decimals_offset(e))
        .unwrap_or_else(|| panic_with_error!(e, VaultError::MathOverflow))
}

/// `assets × (supply + 10^offset) / (total_assets + 1)`, the OpenZeppelin
/// formula with Spillway's `total_assets`.
pub(crate) fn to_shares(e: &Env, assets: i128, rounding: Rounding) -> i128 {
    if assets < 0 {
        panic_with_error!(e, VaultError::InvalidAmount);
    }
    if assets == 0 {
        return 0;
    }
    let supply = add(e, total_supply(e), virtual_shares(e));
    let assets_total = add(e, total_assets(e), 1);
    mul_div_with_rounding(e, assets, supply, assets_total, rounding)
}

/// `shares × (total_assets + 1) / (supply + 10^offset)`.
pub(crate) fn to_assets(e: &Env, shares: i128, rounding: Rounding) -> i128 {
    if shares < 0 {
        panic_with_error!(e, VaultError::InvalidAmount);
    }
    if shares == 0 {
        return 0;
    }
    let supply = add(e, total_supply(e), virtual_shares(e));
    let assets_total = add(e, total_assets(e), 1);
    mul_div_with_rounding(e, shares, assets_total, supply, rounding)
}

/// What `shares` get from the free cash alone, rounded down: the formula of
/// [`to_assets`], with the fund shares counted as worth nothing.
pub(crate) fn to_cash(e: &Env, shares: i128) -> i128 {
    let free = sub(e, free_liquidity(e), locked_fees(e)).max(0);
    let supply = add(e, total_supply(e), virtual_shares(e));
    mul_div_with_rounding(e, shares, add(e, free, 1), supply, Rounding::Floor)
}

/// LP shares that can still be minted before `supply + 10^offset` would
/// overflow (the bound the OpenZeppelin vault enforces).
fn supply_room(e: &Env) -> i128 {
    (i128::MAX - virtual_shares(e) - total_supply(e)).max(0)
}

/// `true` when LP shares can be priced safely: the vault has no fund
/// exposure, or the NAV passes its guards.
pub(crate) fn lp_pricing_ok(e: &Env) -> bool {
    let config = storage::config(e);
    fund_exposure(e, &config) == 0 || guards::check_nav(e, &config, &storage::params(e)).is_ok()
}

/// Panics with the NAV guard's error when LP shares cannot be priced safely.
pub(crate) fn require_lp_pricing(e: &Env) {
    let config = storage::config(e);
    if fund_exposure(e, &config) > 0 {
        guards::guarded_nav(e, &config, &storage::params(e));
    }
}

/// `true` when a deposit gets shares worth what it brings: they can be priced
/// (see [`lp_pricing_ok`]), and the vault is not short.
fn deposits_open(e: &Env) -> bool {
    lp_pricing_ok(e) && net_assets(e) >= -SHORTFALL_DUST
}

/// Panics when a deposit would not get shares worth what it brings: with the
/// NAV guard's error, or [`VaultError::VaultShort`].
fn require_deposits_open(e: &Env) {
    require_lp_pricing(e);
    if net_assets(e) < -SHORTFALL_DUST {
        panic_with_error!(e, VaultError::VaultShort);
    }
}
