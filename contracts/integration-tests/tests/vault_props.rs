//! Property tests of the vault's accounting (proptest), on the shared
//! random-operation model: see [`integration_tests::model`] for the
//! invariants checked after every operation.
//!
//! Each case builds a fresh vault, runs 1 to 27 random operations, a
//! deposit-and-redeem round trip by a new LP around an instant exit, a deposit
//! just before a new NAV, then winds everything down. The NAV rises every day
//! in the first property, and also falls, by up to 3% a day, in the second. The
//! third starts from a vault that owes its withdrawal queue more than it holds,
//! a state the second one does not reach by chance.
//! Amounts range from one raw unit (rounding edge cases) to large positions.
//! `PROPTEST_CASES` sets the number of cases (default 48).

use integration_tests::{
    model::{Op, World, LPS, MAX_FALL_BPS},
    ONE,
};
use proptest::prelude::*;

/// From one raw unit up to `max_whole` whole tokens.
fn amount(max_whole: i128) -> impl Strategy<Value = i128> {
    prop_oneof![1_i128..1_000, ONE..max_whole * ONE]
}

/// A lower NAV: mostly within the default jump guard (0.50%), sometimes above.
fn nav_fall() -> impl Strategy<Value = Op> {
    prop_oneof![3 => 1_i128..=50, 1 => 51..=MAX_FALL_BPS].prop_map(|bps| Op::NavFall { bps })
}

fn op() -> impl Strategy<Value = Op> {
    prop_oneof![
        4 => (0..LPS, amount(200_000)).prop_map(|(lp, assets)| Op::Deposit { lp, assets }),
        4 => (amount(40_000), prop::option::of(any::<u64>()))
            .prop_map(|(shares, sub_account)| Op::Exit { shares, sub_account }),
        2 => Just(Op::Submit),
        2 => Just(Op::NextDay),
        2 => Just(Op::Settle),
        2 => (0..LPS, 1_i128..=100).prop_map(|(lp, percent)| Op::Redeem { lp, percent }),
        2 => (0..LPS, 1_i128..=100).prop_map(|(lp, percent)| Op::Queue { lp, percent }),
        1 => (0..LPS, 1_i128..=100).prop_map(|(lp, percent)| Op::LeaveWithCash { lp, percent }),
        1 => Just(Op::Claim),
    ]
}

proptest! {
    #![proptest_config(ProptestConfig {
        cases: std::env::var("PROPTEST_CASES").ok().and_then(|c| c.parse().ok()).unwrap_or(48),
        ..ProptestConfig::default()
    })]

    #[test]
    fn vault_invariants_hold(
        ops in prop::collection::vec(op(), 1..28),
        tourist in amount(100_000),
        exit in amount(40_000),
        rise in 0_i128..=50,
    ) {
        run(&ops, tourist, exit, rise);
    }

    #[test]
    fn vault_invariants_hold_when_the_nav_falls(
        ops in prop::collection::vec(prop_oneof![4 => op(), 1 => nav_fall()], 1..28),
        tourist in amount(100_000),
        exit in amount(40_000),
        nav_move in -MAX_FALL_BPS..=50,
    ) {
        run(&ops, tourist, exit, nav_move);
    }

    #[test]
    fn vault_invariants_hold_when_the_vault_is_short(
        assets in prop::array::uniform3(20_000 * ONE..200_000 * ONE),
        sold in 1_000 * ONE..40_000 * ONE,
        submit in any::<bool>(),
        bps in 30..=MAX_FALL_BPS,
        ops in prop::collection::vec(prop_oneof![4 => op(), 1 => nav_fall()], 0..14),
        tourist in amount(100_000),
        exit in amount(40_000),
        nav_move in -MAX_FALL_BPS..=50,
    ) {
        let mut world = World::new();
        for (lp, assets) in assets.into_iter().enumerate() {
            world.step(&Op::Deposit { lp, assets });
        }
        world.step(&Op::Exit { shares: sold, sub_account: None });
        for lp in 0..LPS {
            world.step(&Op::Queue { lp, percent: 100 });
        }
        if submit {
            world.step(&Op::Submit);
        }
        world.step(&Op::NavFall { bps });
        prop_assert!(world.shortfall() > 0, "this case must start short");
        finish(world, &ops, tourist, exit, nav_move);
    }
}

fn run(ops: &[Op], tourist: i128, exit: i128, nav_move: i128) {
    finish(World::new(), ops, tourist, exit, nav_move);
}

fn finish(mut world: World, ops: &[Op], tourist: i128, exit: i128, nav_move: i128) {
    for op in ops {
        world.step(op);
    }
    world.round_trip(tourist, exit);
    world.deposit_before_nav(tourist, nav_move);
    world.wind_down();
}

/// The random operations do reach the way out for cash alone: a fall above
/// the jump guard closes the usual one.
#[test]
fn an_lp_leaves_with_cash_when_the_nav_jumps() {
    let mut world = World::new();
    for lp in 0..2 {
        let assets = 10_000 * ONE;
        world.step(&Op::Deposit { lp, assets });
    }
    let shares = 1_000 * ONE;
    let sub_account = None;
    world.step(&Op::Exit {
        shares,
        sub_account,
    });
    world.step(&Op::NavFall { bps: 100 });
    let leaver = world.lps[0].clone();
    let percent = 100;
    world.step(&Op::Redeem { lp: 0, percent });
    assert!(world.env.vault.balance(&leaver) > 0);
    world.step(&Op::LeaveWithCash { lp: 0, percent });
    assert_eq!(world.env.vault.balance(&leaver), 0);
    assert!(world.env.usd.balance(&leaver) > 9_000 * ONE);
    world.wind_down();
}

/// Found by the fuzzer: an LP left with LP share dust worth less than one
/// stablecoin unit cannot redeem it (`ZeroAssets`), and the wind-down must
/// accept that instead of expecting a zero supply.
#[test]
fn dust_shares_are_worth_nothing_and_stay() {
    let mut world = World::new();
    world.step(&Op::Deposit {
        lp: 0,
        assets: 1_000 * ONE,
    });
    let lp = world.lps[0].clone();
    let vault = &world.env.vault;
    let dust = 998;
    vault.redeem(&(vault.balance(&lp) - dust), &lp, &lp, &lp);
    assert_eq!(vault.balance(&lp), dust);
    assert_eq!(vault.convert_to_assets(&dust), 0);
    world.wind_down();
}

/// Found by proptest in CI: the vault values all its fund shares (held and
/// at the desk) at once, rounded down once, but the issuer's desk pays each
/// redemption separately, rounded down each time. Settling a redemption at
/// the NAV the vault already uses can therefore lower `total_assets` by one
/// raw unit (10^-7 tUSD). The model accepts exactly that much per settled
/// redemption, and this sequence shows that the case is real.
#[test]
fn settling_loses_at_most_the_desk_rounding() {
    let mut world = World::new();
    let ops = [
        Op::NextDay,
        Op::Deposit { lp: 0, assets: 748 },
        Op::NextDay,
        Op::Exit {
            shares: 416,
            sub_account: None,
        },
        Op::Exit {
            shares: 202,
            sub_account: None,
        },
        Op::Submit,
        Op::Deposit {
            lp: 0,
            assets: 351_576_615_024,
        },
        Op::NextDay,
        Op::Exit {
            shares: 308_145_992_677,
            sub_account: Some(16_750_796_844_668_246_749),
        },
        Op::Exit {
            shares: 537,
            sub_account: None,
        },
    ];
    for op in &ops {
        world.step(op);
    }
    let open = world.env.vault.open_redemptions().len();
    assert_eq!(open, 1);
    let before = world.env.vault.total_assets();
    world.step(&Op::Settle);
    assert_eq!(world.env.vault.open_redemptions().len(), 0);
    assert_eq!(before - world.env.vault.total_assets(), 1);
    world.wind_down();
}
