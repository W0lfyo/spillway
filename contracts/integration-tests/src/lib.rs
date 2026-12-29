//! Shared fixture for cross-contract tests: deploys the whole simulated fund
//! environment (KYC, compliance, fund token, NAV oracle, a second NAV feed,
//! test stablecoin, redemption desk) in a test [`Env`] and wires it the way
//! `scripts/deploy.ts` does on testnet. [`SpillwayEnv`] adds the Spillway
//! vault on top, with the second feed as its reference. [`classic::ClassicEnv`]
//! is the same stack with a classic-asset fund share and stablecoin, and
//! [`spiko::SpikoEnv`] a fund with Spiko's interface behind the adapter.
//! [`spiko::ProvenEnv`] is that fund with a NAV proven from Ethereum.
//!
//! This crate is test tooling only: it is never built to Wasm nor deployed.

pub mod classic;
pub mod model;
pub mod signer;
pub mod spiko;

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
use spillway_vault::{SpillwayVault, SpillwayVaultClient, VaultParams, GUARDIAN_ROLE};
use test_usd::{TestUsd, TestUsdClient};

/// One whole unit (7 decimals) of shares, tUSD or NAV.
pub const ONE: i128 = 10_000_000;
/// One day, in seconds.
pub const DAY: u64 = 86_400;
/// Yearly yield of the simulated fund, in basis points (4%).
pub const FUND_APY_BPS: u32 = 400;
/// First ledger timestamp of every scenario: midnight UTC on a Monday.
pub const START: u64 = 20_003 * DAY;

/// The simulated fund environment.
pub struct FundEnv {
    pub e: Env,
    /// Admin of every contract, fund manager, NAV publisher and tUSD minter
    /// (the simulated issuer).
    pub issuer: Address,
    pub kyc: MockKycClient<'static>,
    pub compliance: MockComplianceClient<'static>,
    pub fund: MockFundClient<'static>,
    /// The fund's own NAV feed (the issuer's), used by the desk and the vault.
    pub oracle: NavOracleClient<'static>,
    /// A second, independent feed of the same NAV (for example the fund
    /// administrator's), published alongside the first one.
    pub reference: NavOracleClient<'static>,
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
        let reference_id = e.register(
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
            reference: NavOracleClient::new(&e, &reference_id),
            usd: TestUsdClient::new(&e, &usd_id),
            desk: RedemptionDeskClient::new(&e, &desk_id),
            e,
            issuer,
        };
        env.compliance.bind_token(&fund_id, &env.issuer);
        env.kyc.set_verified(&desk_id, &true);
        env.fund
            .grant_role(&desk_id, &symbol_short!("manager"), &env.issuer);
        env.publish_both(ONE);
        env
    }

    /// Publishes `nav` on both NAV feeds, as two sources that agree.
    pub fn publish_both(&self, nav: i128) {
        publish_navs(
            [&self.oracle, &self.reference],
            &self.fund_asset(),
            nav,
            &self.issuer,
        );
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

    /// Moves forward `days` days, publishing the accrued NAV every day on
    /// both feeds, as the issuer and the second source do. Returns the last
    /// NAV.
    pub fn pass_days(&self, days: u64) -> i128 {
        accrue_days(
            &self.e,
            [&self.oracle, &self.reference],
            &self.fund_asset(),
            &self.issuer,
            days,
        )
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

/// Publishes `nav` for `asset` on every feed in `feeds`.
pub fn publish_navs(feeds: [&NavOracleClient; 2], asset: &Asset, nav: i128, publisher: &Address) {
    for feed in feeds {
        feed.publish(asset, &nav, publisher);
    }
}

/// Moves forward `days` days, publishing on every feed in `feeds` the NAV of
/// `asset` accrued at [`FUND_APY_BPS`] each day, as the issuer and a second
/// source do. Returns the last NAV of the first feed.
pub fn accrue_days(
    e: &Env,
    feeds: [&NavOracleClient; 2],
    asset: &Asset,
    publisher: &Address,
    days: u64,
) -> i128 {
    for _ in 0..days {
        e.ledger().with_mut(|l| l.timestamp += DAY);
        for feed in feeds {
            feed.publish_accrued(asset, &FUND_APY_BPS, publisher);
        }
    }
    feeds[0].lastprice(asset).map(|p| p.price).unwrap_or(0)
}

/// Risk parameters used by the tests and the testnet deployment: 0.20% fee,
/// NAV at most 26 hours old, within 0.5% of the previous one and within
/// 0.10% of the reference feed, caps of 50,000 / 100,000 / 250,000 tUSD.
pub fn default_params() -> VaultParams {
    VaultParams {
        fee_bps: 20,
        max_nav_age: 26 * 3_600,
        max_nav_jump_bps: 50,
        max_nav_divergence_bps: 10,
        max_exit_per_tx: 50_000 * ONE,
        max_exit_per_holder_per_day: 100_000 * ONE,
        max_exit_per_day: 250_000 * ONE,
    }
}

/// The simulated fund environment plus a Spillway vault, wired the way
/// `scripts/deploy.ts` does it: the vault is on the fund's KYC allowlist,
/// checks the fund's NAV against the second feed, and a `guardian` can
/// pause it.
pub struct SpillwayEnv {
    pub base: FundEnv,
    pub vault: SpillwayVaultClient<'static>,
    /// Holds the vault's `guardian` role.
    pub guardian: Address,
}

impl SpillwayEnv {
    /// Deploys the fund environment and the vault with [`default_params`].
    pub fn new() -> Self {
        let base = FundEnv::new();
        let vault_id = base.e.register(
            SpillwayVault,
            (
                &base.issuer,
                &base.fund.address,
                &base.usd.address,
                &base.oracle.address,
                &base.desk.address,
                default_params(),
            ),
        );
        let vault = SpillwayVaultClient::new(&base.e, &vault_id);
        base.kyc.set_verified(&vault_id, &true);
        vault.set_reference_feed(&Some(base.reference.address.clone()));
        let guardian = Address::generate(&base.e);
        vault.grant_role(&guardian, &GUARDIAN_ROLE, &base.issuer);
        Self {
            base,
            vault,
            guardian,
        }
    }

    /// A liquidity provider (no KYC needed) who deposits `usd` tUSD. Returns
    /// the LP's address.
    pub fn lp(&self, usd: i128) -> Address {
        let lp = Address::generate(&self.e);
        self.usd.faucet(&lp, &usd);
        self.vault.deposit(&usd, &lp, &lp, &lp);
        lp
    }

    /// A verified fund holder who subscribed `usd` tUSD at the desk, so holds
    /// `usd / NAV` fund shares.
    pub fn holder(&self, usd: i128) -> Address {
        let holder = self.verified_investor(usd);
        self.desk.subscribe(&holder, &usd);
        holder
    }

    /// The vault's tUSD balance.
    pub fn vault_cash(&self) -> i128 {
        self.usd.balance(&self.vault.address)
    }
}

impl Default for SpillwayEnv {
    fn default() -> Self {
        Self::new()
    }
}

impl core::ops::Deref for SpillwayEnv {
    type Target = FundEnv;

    fn deref(&self) -> &FundEnv {
        &self.base
    }
}
