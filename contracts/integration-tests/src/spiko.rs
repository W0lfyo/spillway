//! Shared fixtures for a Spiko fund: a token whose holders and redemptions
//! follow Spiko's own interface, and a vault that reaches it through the
//! `spiko-adapter`. [`SpikoEnv`] has two published NAV feeds, [`ProvenEnv`]
//! one that is proven from (a small test copy of) Ethereum.
//!
//! The three issuer contracts below are **stand-ins written for these
//! tests** from the public interface of Spiko's contracts
//! (<https://github.com/spiko-tech/stellar-contracts>): same functions, same
//! checks, no code copied. The real bytecode runs in `npm run demo`.

use fund_pay::{FundPay, FundPayClient};
use nav_oracle::{NavOracle, NavOracleClient};
use proven_nav::{
    mini::{MiniEthereum, MiniProof},
    ProvenNav, ProvenNavClient, SECONDS_PER_SLOT, SLOTS_PER_PERIOD,
};
use sep40::Asset;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Ledger as _},
    vec, Address, Env, String, Symbol,
};
use spiko_adapter::{AdapterSettings, SpikoAdapter, SpikoAdapterClient, HOLDER_ROLE};
use spillway_vault::{SpillwayVault, SpillwayVaultClient, VaultParams};
use test_usd::{TestUsd, TestUsdClient};

use crate::{default_params, publish_navs, DAY, ONE, START};

pub use redemption::{Operation, Redemption, RedemptionClient};
pub use roles::{Roles, RolesClient};
pub use token::{Token, TokenClient};

/// One whole fund share: Spiko's tokens have 5 decimals.
pub const SHARE: i128 = 100_000;
/// eurSAFO's official NAV on 2026-12-21, with the feeds' 7 decimals.
pub const EURSAFO_NAV: i128 = 10_201_670;
/// SAFO's official NAV on 2026-12-29, with Chainlink's 6 decimals.
pub const SAFO_NAV: i128 = 1_033_611;
/// Tolerance of the adapter for a payment below the shares' value: 0.50%.
pub const SHORTFALL_BPS: u32 = 50;
/// Role allowed to approve and remove holders.
pub const APPROVER_ROLE: Symbol = symbol_short!("WLISTER");
/// Role allowed to issue shares.
pub const MINTER_ROLE: Symbol = symbol_short!("MINTER");
/// Role allowed to burn shares.
pub const BURNER_ROLE: Symbol = symbol_short!("BURNER");
/// Role allowed to execute and cancel redemptions.
pub const EXECUTOR_ROLE: Symbol = symbol_short!("REXECUTOR");

/// Stand-in for Spiko's permission manager.
pub mod roles {
    use super::{APPROVER_ROLE, HOLDER_ROLE};
    use soroban_sdk::{contract, contractimpl, symbol_short, Address, Env, Symbol};

    const ADMIN: Symbol = symbol_short!("ADMIN");

    #[contract]
    pub struct Roles;

    #[contractimpl]
    impl Roles {
        pub fn __constructor(e: &Env, admin: Address) {
            e.storage().instance().set(&ADMIN, &admin);
        }

        /// Gives `role` to `account`.
        pub fn grant_role(e: &Env, caller: Address, account: Address, role: Symbol) {
            require_role_admin(e, &caller, &role);
            e.storage().persistent().set(&(account, role), &0_u32);
        }

        /// Takes `role` from `account`.
        pub fn revoke_role(e: &Env, caller: Address, account: Address, role: Symbol) {
            require_role_admin(e, &caller, &role);
            e.storage().persistent().remove(&(account, role));
        }

        /// `Some` when `account` has `role`.
        pub fn has_role(e: &Env, account: Address, role: Symbol) -> Option<u32> {
            e.storage().persistent().get(&(account, role))
        }
    }

    /// The admin gives every role, except holders, which approvers give.
    fn require_role_admin(e: &Env, caller: &Address, role: &Symbol) {
        caller.require_auth();
        let allowed = if *role == HOLDER_ROLE {
            Roles::has_role(e, caller.clone(), APPROVER_ROLE).is_some()
        } else {
            e.storage().instance().get(&ADMIN) == Some(caller.clone())
        };
        assert!(allowed, "Not allowed to manage this role");
    }
}

/// Stand-in for a Spiko fund token.
pub mod token {
    use super::{
        redemption::RedemptionClient, roles::RolesClient, BURNER_ROLE, HOLDER_ROLE, MINTER_ROLE,
    };
    use soroban_sdk::{contract, contractimpl, symbol_short, Address, Env, String, Symbol};

    const ROLES: Symbol = symbol_short!("ROLES");
    const REDEMPTION: Symbol = symbol_short!("REDEMP");
    const DECIMALS: Symbol = symbol_short!("DECIMALS");
    const SUPPLY: Symbol = symbol_short!("SUPPLY");

    #[contract]
    pub struct Token;

    #[contractimpl]
    impl Token {
        pub fn __constructor(e: &Env, roles: Address, decimals: u32) {
            e.storage().instance().set(&ROLES, &roles);
            e.storage().instance().set(&DECIMALS, &decimals);
        }

        /// Names the contract that receives redeemed shares.
        pub fn set_redemption(e: &Env, redemption: Address) {
            e.storage().instance().set(&REDEMPTION, &redemption);
        }

        pub fn decimals(e: &Env) -> u32 {
            e.storage().instance().get(&DECIMALS).unwrap()
        }

        pub fn total_supply(e: &Env) -> i128 {
            e.storage().instance().get(&SUPPLY).unwrap_or(0)
        }

        pub fn balance(e: &Env, account: Address) -> i128 {
            e.storage().persistent().get(&account).unwrap_or(0)
        }

        /// Issues shares to an approved holder; `caller` needs the minter
        /// role.
        pub fn mint(e: &Env, account: Address, amount: i128, caller: Address) {
            caller.require_auth();
            require_role(e, &caller, &MINTER_ROLE);
            require_role(e, &account, &HOLDER_ROLE);
            credit(e, &account, amount);
            add_supply(e, amount);
        }

        /// Cancels shares; `caller` needs the burner role.
        pub fn burn(e: &Env, account: Address, amount: i128, caller: Address) {
            caller.require_auth();
            require_role(e, &caller, &BURNER_ROLE);
            credit(e, &account, -amount);
            add_supply(e, -amount);
        }

        /// Both sides must be approved holders.
        pub fn transfer(e: &Env, from: Address, to: Address, amount: i128) {
            require_role(e, &from, &HOLDER_ROLE);
            require_role(e, &to, &HOLDER_ROLE);
            assert!(amount > 0, "Invalid zero-amount transfer");
            from.require_auth();
            credit(e, &from, -amount);
            credit(e, &to, amount);
        }

        /// Hands shares to the redemption contract. A key can be used once,
        /// by any holder.
        pub fn redeem(e: &Env, amount: i128, caller: Address, idempotency_key: String) {
            assert!(amount > 0, "Redemption amount should be more than zero");
            require_role(e, &caller, &HOLDER_ROLE);
            assert!(
                !e.storage().temporary().has(&idempotency_key),
                "Idempotency key already used"
            );
            let redemption: Address = e.storage().instance().get(&REDEMPTION).unwrap();
            require_role(e, &redemption, &HOLDER_ROLE);
            caller.require_auth();
            credit(e, &caller, -amount);
            credit(e, &redemption, amount);
            RedemptionClient::new(e, &redemption).on_redeem(
                &e.current_contract_address(),
                &caller,
                &amount,
                &idempotency_key,
            );
            e.storage().temporary().set(&idempotency_key, &true);
        }
    }

    fn require_role(e: &Env, account: &Address, role: &Symbol) {
        let roles: Address = e.storage().instance().get(&ROLES).unwrap();
        let has = RolesClient::new(e, &roles).has_role(account, role);
        assert!(has.is_some(), "Invalid role");
    }

    fn credit(e: &Env, account: &Address, amount: i128) {
        let balance = Token::balance(e, account.clone()) + amount;
        assert!(balance >= 0, "Insufficient balance");
        e.storage().persistent().set(account, &balance);
    }

    fn add_supply(e: &Env, amount: i128) {
        let supply = Token::total_supply(e) + amount;
        e.storage().instance().set(&SUPPLY, &supply);
    }
}

/// Stand-in for Spiko's redemption contract.
pub mod redemption {
    use super::{roles::RolesClient, token::TokenClient, EXECUTOR_ROLE};
    use soroban_sdk::{
        contract, contractimpl, contracttype, symbol_short, Address, Env, String, Symbol, Vec,
    };

    const ROLES: Symbol = symbol_short!("ROLES");

    /// One redemption: token, holder, shares and idempotency key.
    #[contracttype]
    #[derive(Clone, Debug, Eq, PartialEq)]
    pub struct Operation(pub Address, pub Address, pub i128, pub String);

    #[contracttype]
    #[derive(Clone, Debug, Eq, PartialEq)]
    enum Status {
        Pending,
        Executed,
        Cancelled,
    }

    #[contract]
    pub struct Redemption;

    #[contractimpl]
    impl Redemption {
        pub fn __constructor(e: &Env, roles: Address) {
            e.storage().instance().set(&ROLES, &roles);
        }

        /// Called by the token once it has moved the shares here.
        pub fn on_redeem(e: &Env, token: Address, from: Address, amount: i128, salt: String) {
            token.require_auth();
            let operation = Operation(token, from, amount, salt);
            assert!(!e.storage().persistent().has(&operation), "Not unique");
            e.storage().persistent().set(&operation, &Status::Pending);
        }

        /// Burns the shares of pending redemptions. Pays nothing.
        pub fn execute_redemptions(e: &Env, caller: Address, operations: Vec<Operation>) {
            require_executor(e, &caller);
            let this = e.current_contract_address();
            for operation in &operations {
                close(e, &operation, &Status::Executed);
                TokenClient::new(e, &operation.0).burn(&this, &operation.2, &this);
            }
        }

        /// Gives the shares of a pending redemption back.
        pub fn cancel_redemption(
            e: &Env,
            caller: Address,
            token: Address,
            from: Address,
            amount: i128,
            salt: String,
        ) {
            require_executor(e, &caller);
            let operation = Operation(token.clone(), from.clone(), amount, salt);
            close(e, &operation, &Status::Cancelled);
            TokenClient::new(e, &token).transfer(&e.current_contract_address(), &from, &amount);
        }
    }

    fn require_executor(e: &Env, caller: &Address) {
        caller.require_auth();
        let roles: Address = e.storage().instance().get(&ROLES).unwrap();
        let has = RolesClient::new(e, &roles).has_role(caller, &EXECUTOR_ROLE);
        assert!(has.is_some(), "Invalid role");
    }

    fn close(e: &Env, operation: &Operation, status: &Status) {
        let pending = e.storage().persistent().get(operation) == Some(Status::Pending);
        assert!(pending, "Redemption not in proper status");
        e.storage().persistent().set(operation, status);
    }
}

/// A Spiko-like fund and a vault that serves it through the adapter, on any
/// NAV feed.
pub struct SpikoFund {
    pub e: Env,
    /// The issuer's operator: executes, cancels and pays redemptions. Also
    /// admin of our contracts.
    pub operator: Address,
    pub roles: RolesClient<'static>,
    pub fund: TokenClient<'static>,
    pub redemption: RedemptionClient<'static>,
    pub usd: TestUsdClient<'static>,
    pub adapter: SpikoAdapterClient<'static>,
    pub vault: SpillwayVaultClient<'static>,
}

impl SpikoFund {
    /// Deploys and wires everything, with all auths mocked and payment at
    /// T+1. `oracle` deploys the NAV feed, given the operator and the fund.
    pub fn new(
        params: VaultParams,
        oracle: impl FnOnce(&Env, &Address, &Address) -> Address,
    ) -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(START);
        let operator = Address::generate(&e);

        let roles_id = e.register(Roles, (&operator,));
        let fund_id = e.register(Token, (&roles_id, 5_u32));
        let redemption_id = e.register(Redemption, (&roles_id,));
        let usd_id = e.register(TestUsd, (&operator,));
        let oracle_id = oracle(&e, &operator, &fund_id);
        let adapter_id = e.register(
            SpikoAdapter,
            (
                &operator,
                AdapterSettings {
                    fund: fund_id.clone(),
                    stablecoin: usd_id.clone(),
                    oracle: oracle_id.clone(),
                    permission_manager: roles_id.clone(),
                    settlement_delay: DAY,
                    max_shortfall_bps: SHORTFALL_BPS,
                },
            ),
        );
        let vault_id = e.register(
            SpillwayVault,
            (
                &operator,
                &fund_id,
                &usd_id,
                &oracle_id,
                &adapter_id,
                params,
            ),
        );

        let env = Self {
            roles: RolesClient::new(&e, &roles_id),
            fund: TokenClient::new(&e, &fund_id),
            redemption: RedemptionClient::new(&e, &redemption_id),
            usd: TestUsdClient::new(&e, &usd_id),
            adapter: SpikoAdapterClient::new(&e, &adapter_id),
            vault: SpillwayVaultClient::new(&e, &vault_id),
            e,
            operator,
        };
        env.fund.set_redemption(&redemption_id);
        env.grant(&redemption_id, &BURNER_ROLE);
        for role in [APPROVER_ROLE, MINTER_ROLE, EXECUTOR_ROLE] {
            env.grant(&env.operator, &role);
        }
        for holder in [&redemption_id, &adapter_id, &vault_id] {
            env.approve(holder);
        }
        env.adapter.set_vault(&vault_id);
        env
    }

    /// The issuer gives `role` to `account`.
    pub fn grant(&self, account: &Address, role: &Symbol) {
        self.roles.grant_role(&self.operator, account, role);
    }

    /// The issuer approves `account` as a holder.
    pub fn approve(&self, account: &Address) {
        self.grant(account, &HOLDER_ROLE);
    }

    /// The issuer no longer accepts `account` as a holder.
    pub fn revoke(&self, account: &Address) {
        self.roles
            .revoke_role(&self.operator, account, &HOLDER_ROLE);
    }

    /// An approved holder with `shares` fund shares.
    pub fn holder(&self, shares: i128) -> Address {
        let holder = Address::generate(&self.e);
        self.approve(&holder);
        self.fund.mint(&holder, &shares, &self.operator);
        holder
    }

    /// An LP who deposits `amount` of stablecoin.
    pub fn lp(&self, amount: i128) -> Address {
        let lp = Address::generate(&self.e);
        self.usd.faucet(&lp, &amount);
        self.vault.deposit(&amount, &lp, &lp, &lp);
        lp
    }

    /// A `fund-pay` contract bound to the vault.
    pub fn fund_pay(&self) -> FundPayClient<'static> {
        let id = self.e.register(FundPay, (&self.vault.address,));
        FundPayClient::new(&self.e, &id)
    }

    /// Moves ledger time forward by `seconds`.
    pub fn advance(&self, seconds: u64) {
        self.e.ledger().with_mut(|l| l.timestamp += seconds);
    }

    /// The issuer executes request `id`: the shares are burned.
    pub fn execute(&self, id: u64) {
        let operation = Operation(
            self.fund.address.clone(),
            self.adapter.address.clone(),
            self.shares_of(id),
            self.adapter.redemption_key(&id),
        );
        self.redemption
            .execute_redemptions(&self.operator, &vec![&self.e, operation]);
    }

    /// The issuer cancels request `id`: the shares go back to the adapter.
    pub fn cancel(&self, id: u64) {
        self.redemption.cancel_redemption(
            &self.operator,
            &self.fund.address,
            &self.adapter.address,
            &self.shares_of(id),
            &self.adapter.redemption_key(&id),
        );
    }

    /// The issuer pays the adapter `amount`, with a plain transfer.
    pub fn pay(&self, amount: i128) {
        self.usd.mint(&self.operator, &amount, &self.operator);
        self.usd
            .transfer(&self.operator, &self.adapter.address, &amount);
    }

    /// Shares of request `id`.
    pub fn shares_of(&self, id: u64) -> i128 {
        self.adapter.request(&id).map_or(0, |r| r.shares)
    }

    /// A key for `redeem` that the adapter would not use.
    pub fn other_key(&self) -> String {
        String::from_str(&self.e, "another holder's key")
    }
}

/// A [`SpikoFund`] whose NAV is published on two feeds.
pub struct SpikoEnv {
    pub base: SpikoFund,
    /// The fund's own NAV feed.
    pub oracle: NavOracleClient<'static>,
    /// A second, independent feed of the same NAV.
    pub reference: NavOracleClient<'static>,
}

impl SpikoEnv {
    /// The fund and its vault, with eurSAFO's NAV on both feeds.
    pub fn new() -> Self {
        let feed = |e: &Env, operator: &Address, _: &Address| {
            let euro = Asset::Other(symbol_short!("EUR"));
            e.register(NavOracle, (operator, operator, euro))
        };
        let base = SpikoFund::new(default_params(), feed);
        let (e, vault) = (&base.e, &base.vault);
        let reference_id = feed(e, &base.operator, &base.fund.address);
        let env = Self {
            oracle: NavOracleClient::new(e, &vault.config().oracle),
            reference: NavOracleClient::new(e, &reference_id),
            base,
        };
        env.publish_both(EURSAFO_NAV);
        env.vault.set_reference_feed(&Some(reference_id));
        env
    }

    /// Publishes `nav` on both feeds.
    pub fn publish_both(&self, nav: i128) {
        publish_navs(
            [&self.oracle, &self.reference],
            &Asset::Stellar(self.fund.address.clone()),
            nav,
            &self.operator,
        );
    }

    /// What `shares` are worth at `nav`, in stablecoin, rounded down.
    pub fn value(shares: i128, nav: i128) -> i128 {
        shares * nav / SHARE
    }
}

impl core::ops::Deref for SpikoEnv {
    type Target = SpikoFund;

    fn deref(&self) -> &SpikoFund {
        &self.base
    }
}

/// The dollar fund: a [`SpikoFund`] whose NAV is proven from Ethereum.
pub struct ProvenEnv {
    pub base: SpikoFund,
    pub ethereum: MiniEthereum,
    pub feed: ProvenNavClient<'static>,
}

/// The committee the proven feed starts from.
const FIRST_PERIOD: u64 = 500;
/// When slot 0 was: the first committee takes office at [`START`].
const GENESIS_TIME: u64 = START - FIRST_PERIOD * SLOTS_PER_PERIOD * SECONDS_PER_SLOT;

impl ProvenEnv {
    /// The fund and its vault, with the parameters of the dollar vault on
    /// testnet and SAFO's NAV.
    pub fn new() -> Self {
        let mut ethereum = None;
        let params = VaultParams {
            fee_bps: 5,
            max_nav_age: 7 * DAY,
            max_exit_per_tx: 100_000 * ONE,
            max_exit_per_holder_per_day: 200_000 * ONE,
            max_exit_per_day: 500_000 * ONE,
            ..default_params()
        };
        let base = SpikoFund::new(params, |e, _, fund| {
            e.cost_estimate().budget().reset_unlimited();
            let network = ethereum.insert(MiniEthereum::new(e));
            let start = network.committee(FIRST_PERIOD);
            e.register(ProvenNav, (network.config(fund, GENESIS_TIME), start))
        });
        let feed = ProvenNavClient::new(&base.e, &base.vault.config().oracle);
        let env = Self {
            ethereum: ethereum.expect("made with the feed"),
            feed,
            base,
        };
        env.bring(SAFO_NAV);
        env
    }

    /// The proof that Chainlink wrote `nav` (6 decimals) now, in the block
    /// that becomes final now. The feed first learns the committees it missed.
    pub fn proof(&self, nav: i128) -> MiniProof {
        let now = self.e.ledger().timestamp();
        let block = self.ethereum.block(
            (now - GENESIS_TIME) / SECONDS_PER_SLOT + 64,
            nav,
            now as u32,
        );
        let mut known = self.feed.committees().last_unchecked().period;
        while known < (block.slot + 1) / SLOTS_PER_PERIOD {
            let middle = known * SLOTS_PER_PERIOD + SLOTS_PER_PERIOD / 2;
            let signed = self
                .ethereum
                .prove(&self.ethereum.block(middle, nav, now as u32));
            let (next, branch) = (&signed.next, &signed.next_branch);
            known = self.feed.advance(&signed.block, next, branch);
        }
        self.ethereum.prove(&block)
    }

    /// Anyone brings the feed that proof.
    pub fn bring(&self, nav: i128) {
        let proof = self.proof(nav);
        self.feed.update(&proof.block, &proof.price);
    }
}

impl core::ops::Deref for ProvenEnv {
    type Target = SpikoFund;

    fn deref(&self) -> &SpikoFund {
        &self.base
    }
}

impl Default for ProvenEnv {
    fn default() -> Self {
        Self::new()
    }
}

impl Default for SpikoEnv {
    fn default() -> Self {
        Self::new()
    }
}
