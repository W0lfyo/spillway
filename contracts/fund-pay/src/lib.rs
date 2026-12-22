//! # Pay from the fund
//!
//! Pays a supplier an **exact** stablecoin amount out of the payer's shares
//! of a gated fund, in one call and with one signature. The supplier needs
//! no approval from the fund and never touches a share.
//!
//! [`FundPay::pay`] computes the smallest number of shares that covers the
//! invoice, sells them to a Spillway vault in the payer's name
//! (`instant_exit`), then moves exactly the invoice's amount from the payer
//! to the supplier. Either all of it happens or none of it.
//!
//! What protects the payer:
//!
//! - **The signature covers the whole tree:** the call to `pay`, the exact
//!   number of shares sold and the exact transfer to the supplier. If the NAV
//!   changes between the signature and the transaction, the number of shares
//!   changes too: nothing happens, and the payer signs again.
//! - **`max_shares`** is the most the payer accepts to sell.
//! - **An invoice reference is paid once** per payer.
//!
//! The contract is bound to one vault for life. It has no admin, cannot be
//! upgraded and never holds money: shares go from the payer to the vault,
//! cash from the vault to the payer, then to the supplier. The rules of the
//! fund and of the vault (approved holders, NAV guards, caps, pause) apply
//! unchanged, because the sale is an ordinary exit of the payer.
//!
//! It does not extend its own time to live, which would charge a payer the rent
//! of the contract's code: whoever runs the service does it, with the network's
//! `ExtendFootprintTTL` operation, which is open to anyone.
//!
//! See `docs/decisions/0012-pay-from-the-fund.md`.
#![no_std]

pub mod interfaces;

use sep40::PriceFeedClient;
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, xdr::ScErrorType, Address, BytesN, Env, Error, InvokeError, MuxedAddress,
};
use stellar_contract_utils::math::{i128_fixed_point::mul_div_with_rounding, Rounding};

use crate::interfaces::VaultClient;

/// One basis point is 1/10,000.
const BPS: i128 = 10_000;

/// Errors of this contract. They start at 101 because an error of the vault
/// (1 to 26, see its `VaultError`) comes through `pay` and `quote_pay` with
/// its own code.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PayError {
    /// The amount is zero or negative.
    InvalidAmount = 101,
    /// The supplier is the payer, the vault or this contract.
    InvalidSupplier = 102,
    /// The payer has already paid an invoice with this reference.
    InvoiceAlreadyPaid = 103,
    /// Paying the amount takes more shares than the payer accepts to sell.
    TooManyShares = 104,
    /// The supplier cannot hold the stablecoin: its account does not exist
    /// or has no trustline.
    SupplierCannotReceive = 105,
    /// The vault failed without an error code of its own, for example
    /// because the payer does not hold enough shares.
    SaleFailed = 106,
    /// The decimals of the fund, the stablecoin and the NAV feed do not work
    /// together, or the contract was not set up.
    InvalidConfig = 107,
}

/// What the contract is bound to, fixed at construction.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayConfig {
    /// The Spillway vault that buys the shares.
    pub vault: Address,
    /// The fund share the payer sells.
    pub fund: Address,
    /// The stablecoin the supplier receives.
    pub asset: Address,
    /// `10^(NAV decimals + fund decimals - stablecoin decimals)`: divides
    /// `shares × NAV` into stablecoin units, as in the vault.
    pub scale: i128,
}

/// The price of a payment, as [`FundPay::quote_pay`] returns it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaymentQuote {
    /// Stablecoin the supplier receives.
    pub amount: i128,
    /// Fund shares the payer sells.
    pub shares: i128,
    /// NAV used, scaled by the oracle's decimals.
    pub nav: i128,
    /// Ledger timestamp at which that NAV was published.
    pub nav_timestamp: u64,
    /// The vault's exit fee, included in the shares sold.
    pub fee: i128,
    /// Stablecoin left to the payer, because shares cannot be split further:
    /// less than the value of one unit of the fund share, rounded up.
    pub change: i128,
}

/// The record of one paid invoice.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payment {
    /// The supplier (the underlying account of a muxed address).
    pub to: Address,
    /// The supplier's sub-account ID, or `None` for a plain address.
    pub muxed_id: Option<u64>,
    /// Stablecoin the supplier received.
    pub amount: i128,
    /// Fund shares the payer sold.
    pub shares: i128,
    /// Ledger timestamp of the payment.
    pub paid_at: u64,
}

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// [`PayConfig`] (instance).
    Config,
    /// One [`Payment`], by payer and invoice reference (persistent).
    Payment(Address, BytesN<32>),
}

/// Emitted when an invoice is paid.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InvoicePaid {
    /// Who paid.
    #[topic]
    pub payer: Address,
    /// Who was paid (the underlying account of a muxed address).
    #[topic]
    pub to: Address,
    /// The invoice's reference.
    #[topic]
    pub reference: BytesN<32>,
    /// The supplier's sub-account ID, or `None` for a plain address.
    pub muxed_id: Option<u64>,
    /// Stablecoin the supplier received.
    pub amount: i128,
    /// Fund shares the payer sold.
    pub shares: i128,
    /// Stablecoin left to the payer.
    pub change: i128,
}

/// Pays suppliers out of fund shares, through one Spillway vault.
#[contract]
pub struct FundPay;

#[contractimpl]
impl FundPay {
    /// Binds the contract to `vault`, and to the fund and the stablecoin of
    /// that vault, for life.
    ///
    /// # Errors
    ///
    /// [`PayError::InvalidConfig`] when the decimals of the fund, the
    /// stablecoin and the NAV feed do not work together.
    pub fn __constructor(e: &Env, vault: Address) {
        let terms = VaultClient::new(e, &vault).config();
        let nav_decimals = PriceFeedClient::new(e, &terms.oracle).decimals();
        let share_decimals = TokenClient::new(e, &terms.fund).decimals();
        let scale = nav_decimals
            .checked_add(share_decimals)
            .and_then(|sum| sum.checked_sub(TokenClient::new(e, &terms.asset).decimals()))
            .and_then(|decimals| 10_i128.checked_pow(decimals))
            .unwrap_or_else(|| panic_with_error!(e, PayError::InvalidConfig));
        let config = PayConfig {
            vault,
            fund: terms.fund,
            asset: terms.asset,
            scale,
        };
        e.storage().instance().set(&DataKey::Config, &config);
    }

    /// Prices a payment of `amount` stablecoin units at the vault's guarded
    /// NAV. Changes nothing.
    ///
    /// # Errors
    ///
    /// - [`PayError::InvalidAmount`] when `amount <= 0`.
    /// - The vault's NAV guard errors, with their own codes.
    pub fn quote_pay(e: &Env, amount: i128) -> PaymentQuote {
        let config = Self::config(e);
        let shares = shares_for(e, &config, amount);
        let vault = VaultClient::new(e, &config.vault);
        let exit = unwrap_sale(e, vault.try_quote_exit(&shares));
        PaymentQuote {
            amount,
            shares,
            nav: exit.nav,
            nav_timestamp: exit.nav_timestamp,
            fee: exit.fee,
            change: exit.payout - amount,
        }
    }

    /// Pays `to` exactly `amount` stablecoin units out of `payer`'s fund
    /// shares. Returns the number of shares sold.
    ///
    /// Sells the smallest number of shares that covers `amount` and the
    /// vault's fee; what the rounding leaves stays with the payer. `to` may
    /// be a muxed address, so an exchange or a custodian can credit the right
    /// client. `reference` names the invoice, for example the SHA-256 of its
    /// number: everyone can read it.
    ///
    /// Requires the authorization of `payer` over the whole call tree. The
    /// supplier signs nothing. Emits [`InvoicePaid`].
    ///
    /// # Errors
    ///
    /// - [`PayError::InvalidAmount`] when `amount <= 0`.
    /// - [`PayError::InvalidSupplier`] when `to` is the payer, the vault or
    ///   this contract.
    /// - [`PayError::InvoiceAlreadyPaid`] when `payer` has already paid `reference`.
    /// - [`PayError::TooManyShares`] when it takes more than `max_shares`.
    /// - [`PayError::SupplierCannotReceive`] when `to` has no trustline for
    ///   the stablecoin.
    /// - The errors of the vault's `instant_exit`, with their own codes:
    ///   payer not approved, NAV guards, caps, liquidity, pause.
    /// - [`PayError::SaleFailed`] when the sale fails without a code.
    pub fn pay(
        e: &Env,
        payer: Address,
        to: MuxedAddress,
        amount: i128,
        max_shares: i128,
        reference: BytesN<32>,
    ) -> i128 {
        payer.require_auth();
        let config = Self::config(e);
        let supplier = to.address();

        // Checks.
        if supplier == payer || supplier == config.vault || supplier == e.current_contract_address()
        {
            panic_with_error!(e, PayError::InvalidSupplier);
        }
        let key = DataKey::Payment(payer.clone(), reference.clone());
        if e.storage().persistent().has(&key) {
            panic_with_error!(e, PayError::InvoiceAlreadyPaid);
        }
        let shares = shares_for(e, &config, amount);
        if shares > max_shares {
            panic_with_error!(e, PayError::TooManyShares);
        }
        let stablecoin = TokenClient::new(e, &config.asset);
        if !matches!(stablecoin.try_balance(&supplier), Ok(Ok(_))) {
            panic_with_error!(e, PayError::SupplierCannotReceive);
        }

        // Effects.
        let payment = Payment {
            to: supplier.clone(),
            muxed_id: to.id(),
            amount,
            shares,
            paid_at: e.ledger().timestamp(),
        };
        e.storage().persistent().set(&key, &payment);

        // Interactions. `min_out` makes the vault refuse a sale that would
        // not cover the invoice.
        let sale = VaultClient::new(e, &config.vault).try_instant_exit(
            MuxedAddress::from(&payer),
            &shares,
            &amount,
        );
        let payout = unwrap_sale(e, sale);
        stablecoin.transfer(&payer, &to, &amount);

        InvoicePaid {
            payer,
            to: supplier,
            reference,
            muxed_id: payment.muxed_id,
            amount,
            shares,
            change: payout - amount,
        }
        .publish(e);
        shares
    }

    // ---------------------------------------------------------------- views

    /// The payment `payer` made for `reference`, if any.
    ///
    /// The network archives a record nobody extends, but does not delete it: it
    /// restores the record before its key can be used again, so an old
    /// reference stays paid.
    pub fn payment(e: &Env, payer: Address, reference: BytesN<32>) -> Option<Payment> {
        let key = DataKey::Payment(payer, reference);
        e.storage().persistent().get(&key)
    }

    /// What the contract is bound to.
    pub fn config(e: &Env) -> PayConfig {
        e.storage()
            .instance()
            .get(&DataKey::Config)
            .unwrap_or_else(|| panic_with_error!(e, PayError::InvalidConfig))
    }
}

/// The smallest number of shares whose sale pays at least `amount`.
///
/// The vault pays `gross - fee`, with `gross = floor(shares × NAV / scale)`
/// and `fee = ceil(gross × fee_bps / 10,000)`, that is
/// `floor(gross × (10,000 - fee_bps) / 10,000)`. Both roundings invert to a
/// ceiling, so no search is needed:
///
/// ```text
/// gross  = ceil(amount × 10,000 / (10,000 - fee_bps))
/// shares = ceil(gross × scale / NAV)
/// ```
fn shares_for(e: &Env, config: &PayConfig, amount: i128) -> i128 {
    if amount <= 0 {
        panic_with_error!(e, PayError::InvalidAmount);
    }
    let vault = VaultClient::new(e, &config.vault);
    // One unit, only to read the NAV through the vault's guards.
    let nav = unwrap_sale(e, vault.try_quote_exit(&1)).nav;
    let kept = BPS - i128::from(vault.params().fee_bps);
    let gross = mul_div_with_rounding(e, amount, BPS, kept, Rounding::Ceil);
    mul_div_with_rounding(e, gross, config.scale, nav, Rounding::Ceil)
}

/// The result of a call to the vault, or a failure with the vault's own
/// error code: a plain call would hide it.
fn unwrap_sale<T, C>(e: &Env, result: Result<Result<T, C>, Result<Error, InvokeError>>) -> T {
    match result {
        Ok(Ok(value)) => value,
        Err(Ok(error)) if error.is_type(ScErrorType::Contract) => {
            panic_with_error!(e, error)
        }
        _ => panic_with_error!(e, PayError::SaleFailed),
    }
}
