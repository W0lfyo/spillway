//! A random-operation model of the vault, shared by the property tests
//! (`tests/vault_props.rs`, proptest) and the fuzz harness (`fuzz/`,
//! cargo-fuzz).
//!
//! A [`World`] is a fresh fund environment and vault with a few LPs and one
//! large fund holder. [`World::apply`] runs one [`Op`] (LP deposit, instant
//! exit, keeper call, a day passing with a higher or a lower NAV, LP
//! redemption, queued withdrawal, claim) and skips the calls the vault refuses
//! (caps, gate, liquidity). Any input is accepted: amounts and indexes out of range
//! are ignored or wrapped. [`World::step`] applies an operation and checks
//! the invariants:
//!
//! 1. **Only a lower NAV lowers the LP share price.** Exit fees go to the LPs
//!    and every rounding of the vault favours the vault, so
//!    `(total_assets + 1) / (supply + 10^offset)` is non-decreasing for every
//!    other operation. One exception, outside the vault's control: the vault
//!    values all its fund shares at once (rounded down once), while the
//!    issuer's desk pays each redemption separately (rounded down each
//!    time), so settling a redemption at the NAV the vault already uses can
//!    lower `total_assets` by one raw unit (10^-7 tUSD). The check allows
//!    exactly one raw unit per settled redemption.
//! 2. **A lower NAV costs the LPs the fall of the fund shares the vault holds,
//!    to the unit,** no more and no less. Above the jump guard, exits and LP
//!    operations stop while the vault holds fund shares.
//! 3. **LPs can never take out more than the vault owns.** The LPs' shares,
//!    priced by `convert_to_assets`, add up to at most `total_assets`.
//! 4. **An exit is priced as quoted.** `payout + fee == gross`, the fee is
//!    at least `fee_bps` of the gross, the holder's account receives the
//!    payout (also when it is paid to a muxed sub-account address) and
//!    `total_assets` does not fall.
//! 5. **A redemption pays its preview, and a queued withdrawal pays the
//!    amount fixed at request.** An LP who leaves with cash alone, while the
//!    NAV fails its guards, gets at most what its shares are worth.
//!
//! A queued withdrawal is a fixed debt. When the NAV falls while almost all
//! the LPs are in the queue, the LPs who stay can own less than the loss: the
//! vault is then **short**, its last queued withdrawals wait, and it refuses
//! deposits, which would pay the difference. The model follows that case too:
//! whatever happened before, a deposit is worth what it brought, and what is
//! missing is at most what the NAV falls took.
//!
//! [`World::round_trip`] checks that a new LP who deposits and redeems at
//! once, with or without an instant exit in between, never gets back more
//! than the deposit, [`World::deposit_before_nav`] that one who deposits just
//! before a new NAV and leaves just after gets its part of the move and
//! nothing else, and [`World::wind_down`] that everything settles: every
//! redemption, every queued withdrawal and every LP is paid, and only LP share
//! dust worth less than one stablecoin unit remains (the vault refuses to
//! redeem it for zero, `ZeroAssets`).
//!
//! A broken invariant panics, which both proptest and libFuzzer report.

use soroban_sdk::{
    testutils::{Address as _, MuxedAddress as _},
    Address, MuxedAddress, I256,
};
use spillway_vault::{DECIMALS_OFFSET, SHORTFALL_DUST};
use test_usd::FAUCET_MAX;

use crate::{SpillwayEnv, DAY, ONE};

/// LPs in a [`World`], besides the round-trip LP.
pub const LPS: usize = 3;
/// Fund shares the holder subscribes for at the start, in tUSD.
pub const HOLDER_USD: i128 = 900_000 * ONE;
/// Largest daily fall of the NAV in a [`World`], in basis points: six times
/// the default jump guard.
pub const MAX_FALL_BPS: i128 = 300;
const VIRTUAL_SHARES: i128 = 10_i128.pow(DECIMALS_OFFSET);
const BPS: i128 = 10_000;

/// One operation on the vault. `lp` indexes wrap around [`LPS`]; `percent`
/// is clamped to 1..=100.
#[derive(Debug, Clone)]
pub enum Op {
    /// An LP takes `assets` tUSD from the faucet and deposits them.
    Deposit { lp: usize, assets: i128 },
    /// The holder sells `shares` fund shares to the vault at its quote,
    /// paid to its plain address or, with `sub_account`, to its muxed
    /// address with that ID (a custodian's client).
    Exit {
        shares: i128,
        sub_account: Option<u64>,
    },
    /// A keeper sends the vault's fund shares to the desk.
    Submit,
    /// One day passes; the issuer publishes the accrued NAV.
    NextDay,
    /// One day passes; the issuer publishes a NAV `bps` basis points lower
    /// (clamped to 1..=[`MAX_FALL_BPS`]).
    NavFall { bps: i128 },
    /// A keeper settles every open desk redemption it can.
    Settle,
    /// An LP redeems `percent` of what it can redeem now.
    Redeem { lp: usize, percent: i128 },
    /// An LP queues `percent` of its shares for withdrawal.
    Queue { lp: usize, percent: i128 },
    /// An LP leaves with `percent` of its shares for its part of the cash
    /// alone. The vault accepts it only when the NAV fails its guards.
    LeaveWithCash { lp: usize, percent: i128 },
    /// Anyone claims every queued withdrawal the vault can pay.
    Claim,
}

/// The vault, its LPs, one large fund holder, and the queued withdrawal
/// requests with the amount each was promised.
pub struct World {
    pub env: SpillwayEnv,
    pub lps: Vec<Address>,
    pub holder: Address,
    queued: Vec<(u64, Address, i128)>,
    /// The most that lower NAVs and the desk's rounding have cost the vault.
    lost: i128,
}

/// `shares` fund shares in stablecoin at `nav`, rounded down as the vault does.
fn value(shares: i128, nav: i128) -> i128 {
    shares * nav / ONE
}

impl World {
    /// A fresh vault with [`LPS`] LPs (no deposits yet) and a holder of
    /// about 900,000 fund shares.
    pub fn new() -> Self {
        let env = SpillwayEnv::new();
        let lps = (0..LPS).map(|_| Address::generate(&env.e)).collect();
        let holder = env.holder(HOLDER_USD);
        Self {
            env,
            lps,
            holder,
            queued: Vec::new(),
            lost: 0,
        }
    }

    /// `(total_assets + 1, supply + 10^offset)`: the share price as a fraction.
    pub fn price(&self) -> (i128, i128) {
        (
            self.env.vault.total_assets() + 1,
            self.env.vault.total_supply() + VIRTUAL_SHARES,
        )
    }

    /// What the vault owes to the withdrawal queue, exit fees not released yet
    /// included, beyond everything it holds. 0 unless a fall of the NAV cost
    /// more than what the LPs outside the queue owned.
    pub fn shortfall(&self) -> i128 {
        let vault = &self.env.vault;
        let held = self.env.vault_cash() + value(vault.fund_exposure(), self.env.nav());
        (vault.queue_debt() + vault.locked_fees() - held).max(0)
    }

    /// Applies `op`, then checks every invariant. The share price may fall
    /// with a lower NAV only (see [`World::nav_falls`]), and by the desk's
    /// rounding, one raw unit of `total_assets` per settled redemption. A
    /// deposit may pay for that dust, never for more: the vault refuses it
    /// when it is short.
    pub fn step(&mut self, op: &Op) {
        if let Op::NavFall { bps } = *op {
            self.nav_falls(bps);
            return self.check();
        }
        let (assets, supply) = self.price();
        let missing = self.shortfall();
        let dust = if missing > SHORTFALL_DUST { 0 } else { missing };
        let open_before = self.env.vault.open_redemptions().len();
        self.apply(op);
        self.check();
        let (assets_after, supply_after) = self.price();
        let settled = open_before.saturating_sub(self.env.vault.open_redemptions().len());
        let desk_rounding = i128::from(settled);
        self.lost += desk_rounding;
        assert!(
            self.product(assets_after + desk_rounding + dust, supply)
                >= self.product(assets, supply_after),
            "share price fell after {op:?}: {assets}/{supply} -> {assets_after}/{supply_after}"
        );
    }

    /// `a × b`, which may not fit in an `i128`: a deposit into a vault that is
    /// short mints a very large number of shares.
    fn product(&self, a: i128, b: i128) -> I256 {
        let e = &self.env.e;
        I256::from_i128(e, a).mul(&I256::from_i128(e, b))
    }

    /// A day passes and the NAV falls by `bps`. The LPs lose the fall of the
    /// fund shares, to the unit, and nothing else.
    fn nav_falls(&mut self, bps: i128) {
        let nav = self.env.nav();
        let assets = self.env.vault.total_assets();
        let exposure = self.env.vault.fund_exposure();
        let locked = self.env.vault.locked_fees();
        self.apply(&Op::NavFall { bps });
        let vault = &self.env.vault;
        let released = locked - vault.locked_fees();
        let loss = value(exposure, nav) - value(exposure, self.env.nav());
        assert!(loss >= 0 && released >= 0);
        self.lost += loss;
        let assets_after = vault.total_assets();
        // Never negative: when the loss is more than the LPs own, they own 0.
        if assets > 0 && assets_after > 0 {
            assert_eq!(assets_after, assets - loss + released);
        } else {
            assert!(assets_after >= assets - loss);
        }
        if exposure > 0 && bps > i128::from(vault.params().max_nav_jump_bps) {
            assert_eq!(vault.max_deposit(&self.holder), 0);
            assert!(
                vault.try_quote_exit(&ONE).is_err(),
                "a NAV jump was accepted"
            );
        }
    }

    /// Runs `op`, skipping calls the vault refuses.
    pub fn apply(&mut self, op: &Op) {
        let env = &self.env;
        let vault = &env.vault;
        match *op {
            Op::Deposit { lp, assets } => {
                if assets <= 0 || assets > FAUCET_MAX {
                    return;
                }
                let lp = &self.lps[lp % LPS];
                env.usd.faucet(lp, &assets);
                let short = self.shortfall() > SHORTFALL_DUST;
                let deposited = vault.try_deposit(&assets, lp, lp, lp).is_ok();
                assert!(!(short && deposited), "a deposit paid what is missing");
            }
            Op::Exit {
                shares,
                sub_account,
            } => {
                let Ok(Ok(quote)) = vault.try_quote_exit(&shares) else {
                    return;
                };
                let to = match sub_account {
                    Some(id) => MuxedAddress::new(&self.holder, id),
                    None => MuxedAddress::from(&self.holder),
                };
                let fee_bps = i128::from(vault.params().fee_bps);
                assert_eq!(quote.payout + quote.fee, quote.gross);
                assert!(
                    quote.fee * BPS >= quote.gross * fee_bps,
                    "fee below fee_bps"
                );
                let before = vault.total_assets();
                let cash = env.usd.balance(&self.holder);
                if let Ok(Ok(paid)) = vault.try_instant_exit(&to, &shares, &quote.payout) {
                    assert_eq!(paid, quote.payout);
                    assert_eq!(env.usd.balance(&self.holder), cash + paid);
                    assert!(vault.total_assets() >= before, "an exit lowered LP assets");
                }
            }
            Op::Submit => {
                let _ = vault.try_submit_redemptions();
            }
            Op::NextDay => {
                env.pass_days(1);
            }
            Op::NavFall { bps } => {
                let nav = env.nav() * (BPS - bps.clamp(1, MAX_FALL_BPS)) / BPS;
                env.advance(DAY);
                env.publish_both(nav);
            }
            Op::Settle => {
                for redemption in vault.open_redemptions().iter() {
                    let _ = vault.try_settle(&redemption.id);
                }
            }
            Op::Redeem { lp, percent } => {
                let lp = &self.lps[lp % LPS];
                let shares = vault.max_redeem(lp) * percent.clamp(1, 100) / 100;
                if shares > 0 {
                    let preview = vault.preview_redeem(&shares);
                    if let Ok(Ok(out)) = vault.try_redeem(&shares, lp, lp, lp) {
                        assert_eq!(out, preview);
                    }
                }
            }
            Op::Queue { lp, percent } => {
                let lp = self.lps[lp % LPS].clone();
                let shares = vault.balance(&lp) * percent.clamp(1, 100) / 100;
                if shares > 0 {
                    let owed = vault.convert_to_assets(&shares);
                    if let Ok(Ok(id)) = vault.try_request_withdraw(&lp, &lp, &shares) {
                        self.queued.push((id, lp, owed));
                    }
                }
            }
            Op::LeaveWithCash { lp, percent } => {
                let lp = &self.lps[lp % LPS];
                let shares = vault.balance(lp) * percent.clamp(1, 100) / 100;
                let priced = vault.max_deposit(lp) > 0 || vault.max_redeem(lp) > 0;
                let most = vault.convert_to_assets(&shares).min(vault.free_liquidity());
                if let Ok(Ok(paid)) = vault.try_redeem_cash_only(lp, lp, &shares) {
                    assert!(!priced, "an LP got less than the price it could have");
                    assert!(paid <= most, "{paid} paid for shares worth {most}");
                }
            }
            Op::Claim => self.claim_all(),
        }
    }

    /// Claims every queued withdrawal the vault can pay now.
    pub fn claim_all(&mut self) {
        let env = &self.env;
        self.queued.retain(|(id, lp, owed)| {
            let before = env.usd.balance(lp);
            match env.vault.try_claim(id) {
                Ok(Ok(paid)) => {
                    assert_eq!(paid, *owed, "claim paid another amount than promised");
                    assert_eq!(env.usd.balance(lp), before + paid);
                    false
                }
                _ => true,
            }
        });
    }

    /// Invariant 3: the LPs' shares are worth at most what the vault owns.
    pub fn check(&self) {
        let vault = &self.env.vault;
        let total = vault.total_assets();
        assert!(total >= 0);
        let claims: i128 = self
            .lps
            .iter()
            .map(|lp| vault.convert_to_assets(&vault.balance(lp)))
            .sum();
        assert!(claims <= total, "LP claims {claims} exceed assets {total}");
    }

    /// A new LP who deposits `assets`, when deposits are open, with its shares.
    fn newcomer(&self, assets: i128) -> Option<(Address, i128)> {
        let vault = &self.env.vault;
        if !(1..=FAUCET_MAX).contains(&assets) || vault.max_deposit(&self.holder) == 0 {
            return None;
        }
        let lp = Address::generate(&self.env.e);
        self.env.usd.faucet(&lp, &assets);
        match vault.try_deposit(&assets, &lp, &lp, &lp) {
            Ok(Ok(shares)) if shares > 0 => {
                // Worth what it brought, minus the rounding to a whole share.
                let (total, supply) = self.price();
                let lost = assets - vault.convert_to_assets(&shares);
                assert!(
                    lost <= total / supply + 2 + SHORTFALL_DUST,
                    "a deposit of {assets} lost {lost}"
                );
                Some((lp, shares))
            }
            _ => None,
        }
    }

    /// `lp` redeems all it can now. Returns what it gets, plus the value of the
    /// shares it cannot redeem at once (cash at the desk).
    fn leave(&self, lp: &Address) -> i128 {
        let vault = &self.env.vault;
        let instant = vault.max_redeem(lp);
        let mut back = 0;
        // Shares worth less than one stablecoin unit cannot be redeemed
        // (`ZeroAssets`): there is nothing to pay for them.
        if instant > 0 && vault.preview_redeem(&instant) > 0 {
            back += vault.redeem(&instant, lp, lp, lp);
        }
        let rest = vault.balance(lp);
        if rest > 0 {
            back += vault.convert_to_assets(&rest);
        }
        back
    }

    /// A new LP deposits `assets` and redeems at once, when deposits are
    /// open: it must not get back more than it put in, even when the holder
    /// exits `exit` fund shares in between (the fee of that exit belongs to
    /// the LPs who stay). What cannot be
    /// redeemed at once (cash at the desk) is counted at its share value
    /// and paid in [`World::wind_down`].
    pub fn round_trip(&mut self, assets: i128, exit: i128) {
        let Some((tourist, _)) = self.newcomer(assets) else {
            return;
        };
        if exit > 0 {
            let _ = self.env.vault.try_instant_exit(&self.holder, &exit, &0);
        }
        let back = self.leave(&tourist);
        assert!(back <= assets, "round trip of {assets} returned {back}");
        self.lps.push(tourist);
    }

    /// A new LP deposits `assets` just before the issuer publishes a NAV
    /// `bps` basis points away from the last one (lower when negative), and
    /// leaves just after. It gets its part of what the new NAV changed for the
    /// vault, in proportion to its shares: at most that when the NAV rises,
    /// and it bears at least that when the NAV falls.
    pub fn deposit_before_nav(&mut self, assets: i128, bps: i128) {
        let Some((tourist, shares)) = self.newcomer(assets) else {
            return;
        };
        let env = &self.env;
        let vault = &env.vault;
        let (before, supply) = self.price();
        let (nav, exposure, locked) = (env.nav(), vault.fund_exposure(), vault.locked_fees());
        env.advance(1);
        env.publish_both(nav * (BPS + bps.clamp(-MAX_FALL_BPS, MAX_FALL_BPS)) / BPS);

        let (after, _) = self.price();
        let released = locked - vault.locked_fees();
        let change = value(exposure, env.nav()) - value(exposure, nav) + released;
        if before > 1 && after > 1 {
            assert_eq!(after - before, change);
        }
        self.lost += (value(exposure, nav) - value(exposure, env.nav())).max(0);
        let back = self.leave(&tourist);
        // back / assets shares: (back - assets) / shares <= (after - before) / supply.
        assert!(
            self.product(back - assets, supply) <= self.product(shares, after - before),
            "{assets} deposited before a NAV {bps} bps away returned {back}"
        );
        self.lps.push(tourist);
    }

    /// Settles every redemption (within the desk's daily gate, so over
    /// several days), pays every queued withdrawal and redeems every LP. When
    /// the vault is short, it is by at most what the NAV falls took, and a
    /// plain transfer of what is missing pays the queue in full.
    pub fn wind_down(&mut self) {
        for _ in 0..40 {
            let vault = &self.env.vault;
            let _ = vault.try_submit_redemptions();
            self.env.pass_days(1);
            for redemption in vault.open_redemptions().iter() {
                if vault.try_settle(&redemption.id).is_ok() {
                    self.lost += 1;
                }
            }
            if vault.fund_exposure() == 0 {
                break;
            }
        }
        assert_eq!(self.env.vault.fund_exposure(), 0, "the desk never settled");
        self.claim_all();
        let missing = self.shortfall();
        if missing > 0 {
            assert!(
                missing <= self.lost,
                "{missing} missing after losing {}",
                self.lost
            );
            let env = &self.env;
            env.usd.mint(&env.vault.address, &missing, &env.issuer);
            self.claim_all();
        }
        assert!(self.queued.is_empty(), "a queued withdrawal stayed unpaid");
        let vault = &self.env.vault;
        // Redeeming raises the share price a little (rounding), so dust can
        // become redeemable: repeat until nothing is left to pay.
        for _ in 0..4 {
            let mut paid = false;
            for lp in &self.lps {
                let shares = vault.balance(lp);
                if shares > 0 && vault.preview_redeem(&shares) > 0 {
                    assert!(vault.redeem(&shares, lp, lp, lp) > 0);
                    paid = true;
                }
            }
            if !paid {
                break;
            }
        }
        // Only dust worth less than one stablecoin unit may stay: an LP
        // holding it cannot redeem it (`ZeroAssets`), and it is worth nothing.
        for lp in &self.lps {
            let dust = vault.balance(lp);
            assert_eq!(
                vault.convert_to_assets(&dust),
                0,
                "an LP kept redeemable shares"
            );
            if dust > 0 {
                assert!(vault.try_redeem(&dust, lp, lp, lp).is_err());
            }
        }
    }
}

impl Default for World {
    fn default() -> Self {
        Self::new()
    }
}
