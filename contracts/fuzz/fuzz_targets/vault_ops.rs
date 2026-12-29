//! Fuzz target: libFuzzer turns its input bytes into a sequence of vault
//! operations, then runs it on the same model as the property tests
//! (`integration_tests::model`), which panics when an invariant breaks.
//!
//! Run it with `cargo +nightly fuzz run vault_ops` from `contracts/fuzz`
//! (Linux or macOS; see the README).

#![no_main]

use arbitrary::Arbitrary;
use integration_tests::{
    model::{Op, World},
    ONE,
};
use libfuzzer_sys::fuzz_target;

/// Operations per input, so one input runs in bounded time.
const MAX_OPS: usize = 32;

#[derive(Arbitrary, Debug)]
enum RawOp {
    Deposit {
        lp: u8,
        assets: u64,
    },
    Exit {
        shares: u64,
        sub_account: Option<u64>,
    },
    Submit,
    NextDay,
    NavFall {
        bps: u16,
    },
    Settle,
    Redeem {
        lp: u8,
        percent: u8,
    },
    Queue {
        lp: u8,
        percent: u8,
    },
    LeaveWithCash {
        lp: u8,
        percent: u8,
    },
    Claim,
}

#[derive(Arbitrary, Debug)]
struct Input {
    ops: Vec<RawOp>,
    tourist: u64,
    exit: u64,
    nav_move: i16,
}

/// `raw` mapped into 1..=max_whole whole tokens, keeping small raw values
/// (rounding edge cases) as they are.
fn amount(raw: u64, max_whole: i128) -> i128 {
    i128::from(raw) % (max_whole * ONE) + 1
}

impl RawOp {
    fn to_op(&self) -> Op {
        match *self {
            RawOp::Deposit { lp, assets } => Op::Deposit {
                lp: usize::from(lp),
                assets: amount(assets, 200_000),
            },
            RawOp::Exit {
                shares,
                sub_account,
            } => Op::Exit {
                shares: amount(shares, 40_000),
                sub_account,
            },
            RawOp::Submit => Op::Submit,
            RawOp::NextDay => Op::NextDay,
            RawOp::NavFall { bps } => Op::NavFall {
                bps: i128::from(bps),
            },
            RawOp::Settle => Op::Settle,
            RawOp::Redeem { lp, percent } => Op::Redeem {
                lp: usize::from(lp),
                percent: i128::from(percent),
            },
            RawOp::Queue { lp, percent } => Op::Queue {
                lp: usize::from(lp),
                percent: i128::from(percent),
            },
            RawOp::LeaveWithCash { lp, percent } => Op::LeaveWithCash {
                lp: usize::from(lp),
                percent: i128::from(percent),
            },
            RawOp::Claim => Op::Claim,
        }
    }
}

fuzz_target!(|input: Input| {
    let mut world = World::new();
    for raw in input.ops.iter().take(MAX_OPS) {
        world.step(&raw.to_op());
    }
    let tourist = amount(input.tourist, 100_000);
    world.round_trip(tourist, amount(input.exit, 40_000));
    world.deposit_before_nav(tourist, i128::from(input.nav_move));
    world.wind_down();
});
