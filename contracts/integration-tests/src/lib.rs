//! Shared fixture for cross-contract tests: deploys the whole simulated fund
//! environment (KYC, compliance, fund token, NAV oracle, test stablecoin,
//! redemption desk) in a test [`Env`] and wires it the way
//! `scripts/deploy.ts` does on testnet.
//!
//! This crate is test tooling only: it is never built to Wasm nor deployed.

use mock_compliance::{MockCompliance, MockComplianceClient};
use mock_fund::{MockFund, MockFundClient};
use mock_kyc::{MockKyc, MockKycClient};
use nav_oracle::{NavOracle, NavOracleClient};
use redemption_desk::{RedemptionDesk, RedemptionDeskClient};
use sep40::Asset;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger as _},
    Address, Env, String,
};
use test_usd::{TestUsd, TestUsdClient};

/// One whole unit (7 decimals) of shares, tUSD or NAV.
pub const ONE: i128 = 10_000_000;
/// One day, in seconds.
pub const DAY: u64 = 86_400;
/// Yearly yield of the simulated fund, in basis points (4%).
pub const FUND_APY_BPS: u32 = 400;
/// First ledger timestamp of every scenario (a UTC midnight).
pub const START: u64 = 20_000 * DAY;

/// The simulated fund environment.
pub struct FundEnv {
    pub e: Env,
    /// Admin of every contract, fund manager, NAV publisher and tUSD minter
    /// (the simulated issuer).
    pub issuer: Address,
    pub kyc: MockKycClient<'static>,
    pub compliance: MockComplianceClient<'static>,
    pub fund: MockFundClient<'static>,
    pub oracle: NavOracleClient<'static>,
    pub usd: TestUsdClient<'static>,
    pub desk: RedemptionDeskClient<'static>,
}

impl FundEnv {
    /// Deploys and wires every simulated contract, with all auths mocked,
    /// T+1 settlement, a 10% daily gate and a first NAV of 1.0.
    pub fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(START);
        let issuer = Address::generate(&e);

        let kyc_id = e.register(MockKyc, (&issuer,));
        let compliance_id = e.register(MockCompliance, (&issuer, &issuer));
        let fund_id = e.register(
            MockFund,
            (
                String::from_str(&e, "Demo Overnight Fund"),
                String::from_str(&e, "dOVN"),
                &issuer,
                &issuer,
                &compliance_id,
                &kyc_id,
            ),
        );
        let oracle_id = e.register(
            NavOracle,
            (&issuer, &issuer, Asset::Other(symbol_short!("USD"))),
        );
        let usd_id = e.register(TestUsd, (&issuer,));
        let desk_id = e.register(
            RedemptionDesk,
            (
                &issuer,
                &fund_id,
                &usd_id,
                &oracle_id,
                DAY,
                redemption_desk::DEFAULT_GATE_BPS,
            ),
        );

        let env = Self {
            kyc: MockKycClient::new(&e, &kyc_id),
            compliance: MockComplianceClient::new(&e, &compliance_id),
            fund: MockFundClient::new(&e, &fund_id),
            oracle: NavOracleClient::new(&e, &oracle_id),
            usd: TestUsdClient::new(&e, &usd_id),
            desk: RedemptionDeskClient::new(&e, &desk_id),
            e,
            issuer,
        };
        env.compliance.bind_token(&fund_id, &env.issuer);
        env.kyc.set_verified(&desk_id, &true);
        env.fund
            .grant_role(&desk_id, &symbol_short!("manager"), &env.issuer);
        env.oracle.publish(&env.fund_asset(), &ONE, &env.issuer);
        env
    }

    /// The fund share as a SEP-40 asset.
    pub fn fund_asset(&self) -> Asset {
        Asset::Stellar(self.fund.address.clone())
    }

    /// The latest NAV.
    pub fn nav(&self) -> i128 {
        self.oracle
            .lastprice(&self.fund_asset())
            .map(|p| p.price)
            .unwrap_or(0)
    }

    /// Moves ledger time forward by `seconds`.
    pub fn advance(&self, seconds: u64) {
        self.e.ledger().with_mut(|l| l.timestamp += seconds);
    }

    /// Moves forward `days` days, publishing the accrued NAV every day as the
    /// issuer does. Returns the last NAV.
    pub fn pass_days(&self, days: u64) -> i128 {
        for _ in 0..days {
            self.advance(DAY);
            self.oracle
                .publish_accrued(&self.fund_asset(), &FUND_APY_BPS, &self.issuer);
        }
        self.nav()
    }

    /// A fresh account that has passed (simulated) KYC and holds `usd` tUSD
    /// from the faucet.
    pub fn verified_investor(&self, usd: i128) -> Address {
        let investor = Address::generate(&self.e);
        self.kyc.set_verified(&investor, &true);
        if usd > 0 {
            self.usd.faucet(&investor, &usd);
        }
        investor
    }

    /// The issuer adds `amount` tUSD to the fund's cash at the desk (the
    /// fund's income from its T-bills).
    pub fn top_up_reserve(&self, amount: i128) {
        self.usd.mint(&self.desk.address, &amount, &self.issuer);
    }
}

impl Default for FundEnv {
    fn default() -> Self {
        Self::new()
    }
}
