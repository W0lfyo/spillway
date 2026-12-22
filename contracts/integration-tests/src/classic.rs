//! Shared fixture for the classic-asset stack: the fund share is a classic
//! Stellar asset whose issuer sets the flags Franklin Templeton's BENJI uses
//! (`AUTH_REQUIRED`, `AUTH_REVOCABLE`, `AUTH_CLAWBACK_ENABLED`), the
//! stablecoin is a classic asset too (as USDC is on Stellar) with the
//! `sac-faucet` as its admin, and the desk is the fund's transfer agent (the
//! admin of the fund's Stellar Asset Contract). It is wired the way
//! `scripts/lib/classic.ts` does it on testnet.
//!
//! Holders here are real Stellar accounts (`G…`), which hold classic assets
//! in trustlines, unlike the contract addresses `Address::generate` makes.

use std::{cell::Cell, rc::Rc};

use nav_oracle::{NavOracle, NavOracleClient};
use redemption_desk::{RedemptionDesk, RedemptionDeskClient};
use sac_faucet::{SacFaucet, SacFaucetClient};
use sep40::Asset;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, IssuerFlags, Ledger as _, StellarAssetIssuer},
    token::{StellarAssetClient, TokenClient},
    xdr, Address, Env, TryFromVal,
};
use spillway_vault::{SpillwayVault, SpillwayVaultClient};

use crate::{accrue_days, default_params, publish_navs, DAY, ONE, START};

/// XLM, in stroops, given to every new account (as Friendbot does).
const STARTING_XLM: i64 = 10_000 * 10_000_000;

/// The classic-asset stack.
pub struct ClassicEnv {
    pub e: Env,
    /// Admin of the desk, the vault, the NAV feeds and the faucet (the
    /// simulated issuer's operator), and NAV publisher.
    pub issuer: Address,
    /// The fund share (`dGOV`): admin functions of its Stellar Asset
    /// Contract, whose admin is the desk.
    pub fund: StellarAssetClient<'static>,
    /// The fund share's token interface.
    pub fund_token: TokenClient<'static>,
    /// The fund share's issuer account (flags only).
    pub fund_issuer: StellarAssetIssuer,
    /// The classic stablecoin (`ctUSD`), whose admin is the faucet.
    pub usd: TokenClient<'static>,
    pub faucet: SacFaucetClient<'static>,
    /// The fund's own NAV feed.
    pub oracle: NavOracleClient<'static>,
    /// A second, independent feed of the same NAV.
    pub reference: NavOracleClient<'static>,
    pub desk: RedemptionDeskClient<'static>,
    pub vault: SpillwayVaultClient<'static>,
    next_account: Cell<u32>,
}

impl ClassicEnv {
    /// Deploys and wires the stack, with all auths mocked, T+1 settlement,
    /// a 10% daily gate and a first NAV of 1.0 on both feeds.
    pub fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(START);
        let issuer = Address::generate(&e);

        // The fund share: flags set before any trustline or balance exists,
        // so every one of them can be frozen and clawed back.
        let fund_sac = e.register_stellar_asset_contract_v2(issuer.clone());
        for flag in [
            IssuerFlags::RequiredFlag,
            IssuerFlags::RevocableFlag,
            IssuerFlags::ClawbackEnabledFlag,
        ] {
            fund_sac.issuer().set_flag(flag);
        }
        let fund_id = fund_sac.address();
        // The stablecoin: no flags, anyone may hold it.
        let usd_id = e
            .register_stellar_asset_contract_v2(issuer.clone())
            .address();

        let faucet_id = e.register(SacFaucet, (&issuer, &usd_id));
        StellarAssetClient::new(&e, &usd_id).set_admin(&faucet_id);

        let base = Asset::Other(symbol_short!("USD"));
        let oracle_id = e.register(NavOracle, (&issuer, &issuer, base.clone()));
        let reference_id = e.register(NavOracle, (&issuer, &issuer, base));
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
        let fund = StellarAssetClient::new(&e, &fund_id);
        fund.set_admin(&desk_id);
        let vault_id = e.register(
            SpillwayVault,
            (
                &issuer,
                &fund_id,
                &usd_id,
                &oracle_id,
                &desk_id,
                default_params(),
            ),
        );

        let env = Self {
            fund,
            fund_token: TokenClient::new(&e, &fund_id),
            fund_issuer: fund_sac.issuer(),
            usd: TokenClient::new(&e, &usd_id),
            faucet: SacFaucetClient::new(&e, &faucet_id),
            oracle: NavOracleClient::new(&e, &oracle_id),
            reference: NavOracleClient::new(&e, &reference_id),
            desk: RedemptionDeskClient::new(&e, &desk_id),
            vault: SpillwayVaultClient::new(&e, &vault_id),
            e,
            issuer,
            next_account: Cell::new(0),
        };
        // The transfer agent approves its own balance and the vault's.
        env.desk.set_holder_authorized(&desk_id, &true);
        env.desk.set_holder_authorized(&vault_id, &true);
        env.desk.set_self_authorize_enabled(&true);
        env.publish_both(ONE);
        env.vault
            .set_reference_feed(&Some(env.reference.address.clone()));
        env
    }

    /// A new Stellar account (`G…`) with XLM and no trustline, as Friendbot
    /// creates one.
    pub fn account(&self) -> Address {
        let n = self.next_account.get();
        self.next_account.set(n + 1);
        new_account(&self.e, n)
    }

    /// An account the transfer agent has approved (trustline opened and
    /// authorized by `self_authorize`) and that holds no stablecoin and no
    /// stablecoin trustline.
    pub fn approved_account(&self) -> Address {
        let account = self.account();
        self.desk.self_authorize(&account);
        account
    }

    /// An approved account that bought `usd` of fund shares at the desk, so
    /// holds `usd / NAV` shares and a stablecoin trustline.
    pub fn holder(&self, usd: i128) -> Address {
        let holder = self.approved_account();
        self.faucet.faucet(&holder, &usd);
        self.desk.subscribe(&holder, &usd);
        holder
    }

    /// A liquidity provider (an account, no approval needed) who deposits
    /// `usd` from the faucet. Returns the LP's address.
    pub fn lp(&self, usd: i128) -> Address {
        let lp = self.account();
        self.faucet.faucet(&lp, &usd);
        self.vault.deposit(&usd, &lp, &lp, &lp);
        lp
    }

    /// `true` when `account` holds a trustline for `asset` (a contract
    /// address always counts as having one).
    pub fn has_trustline(&self, asset: &TokenClient, account: &Address) -> bool {
        asset.try_balance(account).is_ok()
    }

    /// The fund share as a SEP-40 asset: the key of its NAV in both feeds.
    pub fn fund_asset(&self) -> Asset {
        Asset::Stellar(self.fund.address.clone())
    }

    /// Publishes `nav` on both NAV feeds.
    pub fn publish_both(&self, nav: i128) {
        publish_navs(
            [&self.oracle, &self.reference],
            &self.fund_asset(),
            nav,
            &self.issuer,
        );
    }

    /// Moves ledger time forward by `seconds`.
    pub fn advance(&self, seconds: u64) {
        self.e.ledger().with_mut(|l| l.timestamp += seconds);
    }

    /// Moves forward `days` days, publishing the accrued NAV every day on
    /// both feeds. Returns the last NAV.
    pub fn pass_days(&self, days: u64) -> i128 {
        accrue_days(
            &self.e,
            [&self.oracle, &self.reference],
            &self.fund_asset(),
            &self.issuer,
            days,
        )
    }

    /// The issuer adds `amount` to the fund's cash at the desk: the faucet
    /// mints it to an account, which pays it in.
    pub fn top_up_reserve(&self, amount: i128) {
        let treasury = self.account();
        self.faucet.faucet(&treasury, &amount);
        self.usd.transfer(&treasury, &self.desk.address, &amount);
    }
}

impl Default for ClassicEnv {
    fn default() -> Self {
        Self::new()
    }
}

/// Creates the Stellar account number `n` (`G…`) in the test ledger, with
/// XLM and no trustline. The base reserve is zero in tests, so the account
/// can open trustlines.
pub fn new_account(e: &Env, n: u32) -> Address {
    let mut key = [0x5a_u8; 32];
    key[..4].copy_from_slice(&n.to_be_bytes());
    account_with_key(e, key)
}

/// Creates the Stellar account whose public key is `key`, like
/// [`new_account`].
pub fn account_with_key(e: &Env, key: [u8; 32]) -> Address {
    let account_id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256(key)));
    let ledger_key = xdr::LedgerKey::Account(xdr::LedgerKeyAccount {
        account_id: account_id.clone(),
    });
    let entry = xdr::LedgerEntry {
        data: xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: account_id.clone(),
            balance: STARTING_XLM,
            flags: 0,
            home_domain: Default::default(),
            inflation_dest: None,
            num_sub_entries: 0,
            seq_num: xdr::SequenceNumber(0),
            thresholds: xdr::Thresholds([1; 4]),
            signers: xdr::VecM::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
        last_modified_ledger_seq: 0,
        ext: xdr::LedgerEntryExt::V0,
    };
    e.host()
        .add_ledger_entry(&Rc::new(ledger_key), &Rc::new(entry), None)
        .expect("test ledger accepts the account");
    Address::try_from_val(e, &xdr::ScAddress::Account(account_id))
        .expect("an account id is an address")
}

/// The Stellar Asset Contract of XLM, the native asset.
pub fn native_asset_contract(e: &Env) -> Address {
    let create = xdr::HostFunction::CreateContract(xdr::CreateContractArgs {
        contract_id_preimage: xdr::ContractIdPreimage::Asset(xdr::Asset::Native),
        executable: xdr::ContractExecutable::StellarAsset,
    });
    let id = e
        .host()
        .invoke_function(create)
        .expect("the native asset contract deploys");
    Address::try_from_val(e, &id).expect("a contract id is an address")
}
