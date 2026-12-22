//! Property tests of the vault's accounting (proptest), on the shared
//! random-operation model: see [`integration_tests::model`] for the
//! invariants checked after every operation.
//!
//! Each case builds a fresh vault, runs 1 to 27 random operations, a
//! deposit-and-redeem round trip by a new LP around an instant exit, then
//! winds everything down.
//! Amounts range from one raw unit (rounding edge cases) to large positions.
//! `PROPTEST_CASES` sets the number of cases (default 48).

use integration_tests::{
    model::{Op, World, LPS},
    ONE,
};
use proptest::prelude::*;

/// From one raw unit up to `max_whole` whole tokens.
fn amount(max_whole: i128) -> impl Strategy<Value = i128> {
    prop_oneof![1_i128..1_000, ONE..max_whole * ONE]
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
    ) {
        let mut world = World::new();
        for op in &ops {
            world.step(op);
        }
        world.round_trip(tourist, exit);
        world.wind_down();
    }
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
