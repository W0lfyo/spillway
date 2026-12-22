//! Can one signature sell fund shares to the vault *and* pay a supplier with
//! the proceeds? A minimal contract does both on behalf of the payer, who
//! signs once, with a real ed25519 key, the exact calls made in its name.

use integration_tests::{
    classic::ClassicEnv,
    signer::Signer,
    spiko::{SpikoEnv, SHARE},
    ONE,
};
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, MockAuthInvoke},
    token::TokenClient,
    Address, Env, IntoVal, MuxedAddress,
};
use spillway_vault::SpillwayVaultClient;

/// The smallest contract that sells, then pays.
#[contract]
pub struct SellAndPay;

#[contractimpl]
impl SellAndPay {
    pub fn pay(
        e: &Env,
        vault: Address,
        payer: Address,
        to: MuxedAddress,
        shares: i128,
        amount: i128,
    ) {
        payer.require_auth();
        let vault = SpillwayVaultClient::new(e, &vault);
        vault.instant_exit(MuxedAddress::from(&payer), &shares, &amount);
        TokenClient::new(e, &vault.config().asset).transfer(&payer, &to, &amount);
    }
}

/// The addresses of one payment.
struct Payment<'a> {
    contract: &'a Address,
    vault: &'a Address,
    fund: &'a Address,
    asset: &'a Address,
    payer: &'a Signer,
    supplier: &'a Address,
    shares: i128,
    amount: i128,
    opens_trustline: bool,
}

/// What the payer signs.
#[derive(Clone, Copy, PartialEq)]
enum Signed {
    /// `pay`, the sale and the transfer to the supplier.
    Everything,
    /// `pay` and the sale only.
    SaleOnly,
    /// `pay` and the transfer to the supplier only.
    TransferOnly,
    /// Everything, but for one share less than the contract sells.
    AnotherSale,
}

impl Payment<'_> {
    /// Signs `signed` and calls the contract. `true` when it went through.
    fn run(&self, e: &Env, signed: Signed, nonce: i64) -> bool {
        let payer = &self.payer.address;
        let sold = if signed == Signed::AnotherSale {
            self.shares - 1
        } else {
            self.shares
        };
        let trust = MockAuthInvoke {
            contract: self.asset,
            fn_name: "trust",
            args: (payer,).into_val(e),
            sub_invokes: &[],
        };
        let shares_move = MockAuthInvoke {
            contract: self.fund,
            fn_name: "transfer",
            args: (payer, self.vault, sold).into_val(e),
            sub_invokes: &[],
        };
        let with_trust = [shares_move.clone(), trust];
        let sale = MockAuthInvoke {
            contract: self.vault,
            fn_name: "instant_exit",
            args: (payer, sold, self.amount).into_val(e),
            sub_invokes: if self.opens_trustline {
                &with_trust
            } else {
                &with_trust[..1]
            },
        };
        let transfer = MockAuthInvoke {
            contract: self.asset,
            fn_name: "transfer",
            args: (payer, self.supplier, self.amount).into_val(e),
            sub_invokes: &[],
        };
        let both = [sale, transfer];
        let root = MockAuthInvoke {
            contract: self.contract,
            fn_name: "pay",
            args: (self.vault, payer, self.supplier, self.shares, self.amount).into_val(e),
            sub_invokes: match signed {
                Signed::Everything | Signed::AnotherSale => &both,
                Signed::SaleOnly => &both[..1],
                Signed::TransferOnly => &both[1..],
            },
        };
        e.set_auths(&[self.payer.sign(e, &root, nonce)]);
        let paid = SellAndPayClient::new(e, self.contract)
            .try_pay(self.vault, payer, self.supplier, &self.shares, &self.amount)
            .is_ok();
        e.mock_all_auths();
        paid
    }

    /// Only a signature over the whole tree goes through.
    fn check(&self, e: &Env) {
        for (nonce, signed) in [Signed::SaleOnly, Signed::TransferOnly, Signed::AnotherSale]
            .into_iter()
            .enumerate()
        {
            assert!(!self.run(e, signed, nonce as i64));
        }
        assert!(self.run(e, Signed::Everything, 10));
    }
}

#[test]
fn one_signature_covers_the_sale_and_the_payment_on_a_spiko_fund() {
    let env = SpikoEnv::new();
    env.lp(200_000 * ONE);
    let payer = Signer::new(&env.e);
    env.approve(&payer.address);
    env.fund
        .mint(&payer.address, &(10_000 * SHARE), &env.operator);
    let supplier = Address::generate(&env.e);
    let contract = env.e.register(SellAndPay, ());

    let shares = 1_000 * SHARE;
    let amount = 1_000 * ONE;
    let payout = env.vault.quote_exit(&shares).payout;
    Payment {
        contract: &contract,
        vault: &env.vault.address,
        fund: &env.fund.address,
        asset: &env.usd.address,
        payer: &payer,
        supplier: &supplier,
        shares,
        amount,
        opens_trustline: false,
    }
    .check(&env.e);

    assert_eq!(env.usd.balance(&supplier), amount);
    assert_eq!(env.usd.balance(&payer.address), payout - amount);
    assert_eq!(env.fund.balance(&payer.address), 9_000 * SHARE);
    assert_eq!(env.usd.balance(&contract), 0);
}

#[test]
fn the_same_signature_also_opens_the_payers_trustline() {
    let env = ClassicEnv::new();
    env.lp(200_000 * ONE);
    // An approved payer who holds fund shares and has never held the
    // stablecoin.
    let seller = env.holder(10_000 * ONE);
    let payer = Signer::new(&env.e);
    env.desk.self_authorize(&payer.address);
    env.fund_token
        .transfer(&seller, &payer.address, &(10_000 * ONE));
    assert!(!env.has_trustline(&env.usd, &payer.address));
    let supplier = env.lp(ONE);
    let before = env.usd.balance(&supplier);
    let contract = env.e.register(SellAndPay, ());

    let shares = 1_000 * ONE;
    let amount = 990 * ONE;
    let payout = env.vault.quote_exit(&shares).payout;
    Payment {
        contract: &contract,
        vault: &env.vault.address,
        fund: &env.fund.address,
        asset: &env.usd.address,
        payer: &payer,
        supplier: &supplier,
        shares,
        amount,
        opens_trustline: true,
    }
    .check(&env.e);

    assert_eq!(env.usd.balance(&supplier) - before, amount);
    assert_eq!(env.usd.balance(&payer.address), payout - amount);
}
