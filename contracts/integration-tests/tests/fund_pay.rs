//! `fund-pay` on a fund with Spiko's interface: a payer pays a supplier an
//! exact amount out of fund shares. What it refuses, what it records, and
//! property tests of the number of shares it sells. The signature itself is
//! tested in `pay_signature.rs`.

use fund_pay::{
    interfaces::VaultConfig, FundPay, FundPayClient, InvoicePaid, PayConfig, PayError, Payment,
};
use integration_tests::{
    classic::ClassicEnv,
    default_params,
    spiko::{SpikoEnv, Token, EURSAFO_NAV, SHARE},
    DAY, ONE, START,
};
use proptest::prelude::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Events as _, MuxedAddress as _},
    token::StellarAssetClient,
    Address, BytesN, Env, Error, Event, InvokeError, MuxedAddress,
};
use spillway_vault::{VaultError, VaultParams};

fn err<T>(e: impl Into<Error>) -> Result<T, Result<Error, InvokeError>> {
    Err(Ok(e.into()))
}

/// A vault with 200,000 of liquidity, a payer with 100,000 shares and a
/// supplier who is not a holder of the fund.
struct Scene {
    env: SpikoEnv,
    pay: FundPayClient<'static>,
    payer: Address,
    supplier: Address,
}

impl Scene {
    fn new() -> Self {
        let env = SpikoEnv::new();
        env.lp(200_000 * ONE);
        let payer = env.holder(100_000 * SHARE);
        let supplier = Address::generate(&env.e);
        Self {
            pay: env.fund_pay(),
            payer,
            supplier,
            env,
        }
    }

    fn invoice(&self, n: u8) -> BytesN<32> {
        BytesN::from_array(&self.env.e, &[n; 32])
    }

    /// Pays the supplier `amount` for invoice `n`, whatever it takes.
    fn try_pay(&self, amount: i128, n: u8) -> Result<i128, Result<Error, InvokeError>> {
        self.pay
            .try_pay(
                &self.payer,
                &self.supplier,
                &amount,
                &i128::MAX,
                &self.invoice(n),
            )
            .map(|shares| shares.expect("an i128"))
    }

    /// Shares of the payer, cash of the payer, cash of the supplier.
    fn balances(&self) -> (i128, i128, i128) {
        (
            self.env.fund.balance(&self.payer),
            self.env.usd.balance(&self.payer),
            self.env.usd.balance(&self.supplier),
        )
    }

    fn holds_nothing(&self) {
        assert_eq!(self.env.usd.balance(&self.pay.address), 0);
        assert_eq!(self.env.fund.balance(&self.pay.address), 0);
    }
}

#[test]
fn the_supplier_receives_exactly_the_invoice() {
    let s = Scene::new();
    let amount = 500 * ONE;
    let quote = s.pay.quote_pay(&amount);
    // 500 / 0.998 = 501.0020041 at NAV 1.020167, rounded up to 5 decimals.
    assert_eq!(quote.shares, 49_109_804);
    assert_eq!((quote.amount, quote.nav), (amount, EURSAFO_NAV));
    assert_eq!(quote.nav_timestamp, START);

    let sold = s
        .pay
        .pay(&s.payer, &s.supplier, &amount, &quote.shares, &s.invoice(1));
    let paid = InvoicePaid {
        payer: s.payer.clone(),
        to: s.supplier.clone(),
        reference: s.invoice(1),
        muxed_id: None,
        amount,
        shares: quote.shares,
        change: quote.change,
    };
    assert_eq!(
        s.env.e.events().all().filter_by_contract(&s.pay.address),
        [paid.to_xdr(&s.env.e, &s.pay.address)]
    );

    assert_eq!(sold, quote.shares);
    assert_eq!(
        s.balances(),
        (100_000 * SHARE - quote.shares, quote.change, amount)
    );
    // The vault bought the shares and kept its fee: an ordinary exit.
    assert_eq!(s.env.fund.balance(&s.env.vault.address), quote.shares);
    assert_eq!(s.env.vault.locked_fees(), quote.fee);
    s.holds_nothing();

    assert_eq!(
        s.pay.payment(&s.payer, &s.invoice(1)),
        Some(Payment {
            to: s.supplier.clone(),
            muxed_id: None,
            amount,
            shares: quote.shares,
            paid_at: START,
        })
    );
    assert_eq!(s.pay.payment(&s.payer, &s.invoice(2)), None);
}

#[test]
fn the_contract_is_bound_to_one_vault() {
    let s = Scene::new();
    assert_eq!(
        s.pay.config(),
        PayConfig {
            vault: s.env.vault.address.clone(),
            fund: s.env.fund.address.clone(),
            asset: s.env.usd.address.clone(),
            // 7 NAV decimals, 5 share decimals, 7 stablecoin decimals.
            scale: 100_000,
        }
    );
}

#[test]
fn an_invoice_is_paid_once_per_payer() {
    let s = Scene::new();
    s.try_pay(500 * ONE, 1).expect("paid");
    let before = s.balances();
    // The same reference is refused, even for another amount or a month later.
    assert_eq!(s.try_pay(500 * ONE, 1), err(PayError::InvoiceAlreadyPaid));
    assert_eq!(s.try_pay(ONE, 1), err(PayError::InvoiceAlreadyPaid));
    s.env.advance(40 * DAY);
    s.env.publish_both(EURSAFO_NAV);
    assert_eq!(s.try_pay(500 * ONE, 1), err(PayError::InvoiceAlreadyPaid));
    assert_eq!(s.balances(), before);

    // Another reference, or the same one from another payer, goes through.
    s.try_pay(500 * ONE, 2).expect("paid");
    let other = s.env.holder(1_000 * SHARE);
    s.pay
        .pay(&other, &s.supplier, &(500 * ONE), &i128::MAX, &s.invoice(1));
    assert_eq!(s.balances().2, 1_500 * ONE);
}

#[test]
fn a_refused_payment_leaves_the_invoice_unpaid() {
    let s = Scene::new();
    s.env.vault.pause(&s.env.operator);
    // The vault's own code comes through (OpenZeppelin's `EnforcedPause`).
    assert_eq!(
        s.try_pay(500 * ONE, 1),
        err(Error::from_contract_error(1000))
    );
    assert_eq!(s.pay.payment(&s.payer, &s.invoice(1)), None);
    s.env.vault.unpause(&s.env.operator);
    s.try_pay(500 * ONE, 1).expect("paid");
}

#[test]
fn the_payer_sets_the_most_it_sells() {
    let s = Scene::new();
    let amount = 500 * ONE;
    let needed = s.pay.quote_pay(&amount).shares;
    let pay = |max: i128| {
        s.pay
            .try_pay(&s.payer, &s.supplier, &amount, &max, &s.invoice(1))
    };
    assert_eq!(pay(needed - 1), err(PayError::TooManyShares));
    assert_eq!(pay(0), err(PayError::TooManyShares));
    assert_eq!(pay(needed), Ok(Ok(needed)));
}

#[test]
fn an_amount_must_be_positive() {
    let s = Scene::new();
    for amount in [0, -1, i128::MIN] {
        assert_eq!(s.try_pay(amount, 1), err(PayError::InvalidAmount));
        assert_eq!(
            s.pay.try_quote_pay(&amount).map(|_| ()),
            err(PayError::InvalidAmount)
        );
    }
}

#[test]
fn the_payer_the_vault_and_the_contract_are_not_suppliers() {
    let s = Scene::new();
    for to in [&s.payer, &s.env.vault.address, &s.pay.address] {
        assert_eq!(
            s.pay.try_pay(&s.payer, to, &ONE, &i128::MAX, &s.invoice(1)),
            err(PayError::InvalidSupplier)
        );
    }
    // Hiding the payer behind a sub-account does not help.
    let own_sub_account = MuxedAddress::new(s.payer.clone(), 7);
    assert_eq!(
        s.pay
            .try_pay(&s.payer, own_sub_account, &ONE, &i128::MAX, &s.invoice(1)),
        err(PayError::InvalidSupplier)
    );
}

#[test]
fn a_supplier_can_be_a_sub_account() {
    let s = Scene::new();
    let to = MuxedAddress::new(s.supplier.clone(), 42);
    s.pay.pay(&s.payer, &to, &ONE, &i128::MAX, &s.invoice(1));
    assert_eq!(s.env.usd.balance(&s.supplier), ONE);
    let payment = s.pay.payment(&s.payer, &s.invoice(1)).expect("recorded");
    assert_eq!(
        (payment.to, payment.muxed_id),
        (s.supplier.clone(), Some(42))
    );
}

#[test]
fn a_supplier_without_a_trustline_is_refused_with_a_clear_error() {
    let env = ClassicEnv::new();
    env.lp(200_000 * ONE);
    let payer = env.holder(10_000 * ONE);
    let id = env.e.register(FundPay, (&env.vault.address,));
    let pay = FundPayClient::new(&env.e, &id);
    let reference = BytesN::from_array(&env.e, &[1; 32]);
    let supplier = env.account();
    assert_eq!(
        pay.try_pay(&payer, &supplier, &ONE, &i128::MAX, &reference),
        err(PayError::SupplierCannotReceive)
    );
    // It opens one, and the same invoice goes through.
    StellarAssetClient::new(&env.e, &env.usd.address).trust(&supplier);
    pay.pay(&payer, &supplier, &ONE, &i128::MAX, &reference);
    assert_eq!(env.usd.balance(&supplier), ONE);
}

#[test]
fn the_rules_of_the_fund_and_the_vault_still_apply() {
    let s = Scene::new();
    let p = default_params();

    // A payer the issuer no longer accepts.
    s.env.revoke(&s.payer);
    assert_eq!(s.try_pay(ONE, 1), err(VaultError::NotEligible));
    s.env.approve(&s.payer);

    // The cap per transaction counts the value sold, fee included.
    assert_eq!(
        s.try_pay(p.max_exit_per_tx, 1),
        err(VaultError::TxCapExceeded)
    );

    // An old NAV, for the quote as for the payment.
    s.env.advance(3 * DAY);
    assert_eq!(s.try_pay(ONE, 1), err(VaultError::NavStale));
    assert_eq!(
        s.pay.try_quote_pay(&ONE).map(|_| ()),
        err(VaultError::NavStale)
    );
    s.env.publish_both(EURSAFO_NAV);

    // A payer without enough shares: the token fails without a code.
    let poor = s.env.holder(SHARE);
    assert_eq!(
        s.pay
            .try_pay(&poor, &s.supplier, &(2 * ONE), &i128::MAX, &s.invoice(1)),
        err(PayError::SaleFailed)
    );
    assert_eq!(s.balances(), (100_000 * SHARE, 0, 0));
}

#[test]
fn a_vault_without_enough_cash_pays_nobody() {
    let env = SpikoEnv::new();
    env.lp(100 * ONE);
    let payer = env.holder(1_000 * SHARE);
    let supplier = Address::generate(&env.e);
    let pay = env.fund_pay();
    let reference = BytesN::from_array(&env.e, &[1; 32]);
    assert_eq!(
        pay.try_pay(&payer, &supplier, &(100 * ONE), &i128::MAX, &reference),
        err(VaultError::InsufficientLiquidity),
        "the change left to the payer is cash too"
    );
    pay.pay(&payer, &supplier, &(99 * ONE), &i128::MAX, &reference);
    assert_eq!(env.usd.balance(&supplier), 99 * ONE);
}

/// A vault whose stablecoin has more decimals than its NAV and shares
/// together: the real vault cannot be created like that.
#[contract]
struct OddVault;

#[contractimpl]
impl OddVault {
    pub fn __constructor(e: &Env, config: VaultConfig) {
        e.storage()
            .instance()
            .set(&symbol_short!("config"), &config);
    }

    pub fn config(e: &Env) -> VaultConfig {
        e.storage()
            .instance()
            .get(&symbol_short!("config"))
            .expect("set at construction")
    }
}

#[test]
#[should_panic(expected = "Error(Contract, #107)")]
fn decimals_that_do_not_work_together_are_refused() {
    let env = SpikoEnv::new();
    let asset = env.e.register(Token, (&env.roles.address, 18_u32));
    let config = VaultConfig {
        fund: env.fund.address.clone(),
        asset,
        oracle: env.oracle.address.clone(),
        desk: env.adapter.address.clone(),
    };
    let vault = env.e.register(OddVault, (config,));
    env.e.register(FundPay, (&vault,));
}

proptest! {
    #![proptest_config(ProptestConfig {
        cases: std::env::var("PROPTEST_CASES").ok().and_then(|c| c.parse().ok()).unwrap_or(48),
        ..ProptestConfig::default()
    })]

    /// Whatever the amount, the NAV and the fee: the supplier receives
    /// exactly the amount, the payer sells the smallest number of shares that
    /// covers it and never more than its limit, nothing stays in the
    /// contract, and the invoice cannot be paid again.
    #[test]
    fn any_invoice_is_paid_to_the_unit_with_the_fewest_shares(
        amount in prop_oneof![1_i128..1_000, ONE..40_000 * ONE],
        nav in ONE / 2..5 * ONE,
        fee_bps in 0_u32..=200,
        margin in -2_i128..=2,
    ) {
        let s = Scene::new();
        s.env.vault.set_params(&VaultParams { fee_bps, ..default_params() });
        // Twice, so that the last two NAVs do not jump.
        for _ in 0..2 {
            s.env.advance(60);
            s.env.publish_both(nav);
        }

        let quote = s.pay.quote_pay(&amount);
        let one_unit = SpikoEnv::value(1, nav + SHARE - 1);
        prop_assert!((0..one_unit).contains(&quote.change));
        if quote.shares > 1 {
            let fewer = s.env.vault.quote_exit(&(quote.shares - 1));
            prop_assert!(fewer.payout < amount, "fewer shares were enough");
        }

        let max_shares = quote.shares + margin;
        let before = s.balances();
        let result = s.pay.try_pay(&s.payer, &s.supplier, &amount, &max_shares, &s.invoice(1));
        if margin < 0 {
            prop_assert_eq!(result, err(PayError::TooManyShares));
            prop_assert_eq!(s.balances(), before);
            return Ok(());
        }
        prop_assert_eq!(result, Ok(Ok(quote.shares)));
        let after = (before.0 - quote.shares, quote.change, amount);
        prop_assert_eq!(s.balances(), after);
        s.holds_nothing();

        prop_assert_eq!(s.try_pay(amount, 1), err(PayError::InvoiceAlreadyPaid));
        prop_assert_eq!(s.balances(), after);
    }
}
