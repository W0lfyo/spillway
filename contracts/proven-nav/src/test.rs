extern crate std;

use std::vec::Vec as StdVec;

use proptest::prelude::*;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Events as _, Ledger as _},
    vec, Address, Bytes, BytesN, Env, Event as _,
};

use crate::{
    mini::{MiniBlock, MiniEthereum, MiniProof, Trie, AGGREGATOR},
    trie::Proofs,
    Asset, Committee, CommitteeAdvanced, NavProven, PriceData, ProvenNav, ProvenNavClient,
    ProvenNavConfig, ProvenNavError, MAX_BLOCK_AGE, MAX_HISTORY, MIN_SIGNERS, SECONDS_PER_SLOT,
    SLOTS_PER_PERIOD,
};

/// The committee in office at the start of every test.
const PERIOD: u64 = 500;
/// A slot in the middle of that period.
const SLOT: u64 = PERIOD * SLOTS_PER_PERIOD + 4_000;
/// A Tuesday.
const NOW: u32 = 1_798_560_000;
/// When slot 0 was: the block that `SLOT` finalizes is 30 minutes after `NOW`.
const GENESIS_TIME: u64 = NOW as u64 + 1_800 - (SLOT - 64) * SECONDS_PER_SLOT;
/// 1.033611, with the feed's 6 decimals.
const PRICE: i128 = 1_033_611;

struct World {
    e: Env,
    fund: Address,
    ethereum: MiniEthereum,
    feed: ProvenNavClient<'static>,
}

impl World {
    fn new() -> Self {
        Self::with(|_| {})
    }

    fn with(change: impl FnOnce(&mut ProvenNavConfig)) -> Self {
        Self::on(MiniEthereum::new(&Env::default()), change)
    }

    /// With an Ethereum whose Glamsterdam upgrade is at `slot`.
    fn upgrading_at(slot: u64) -> Self {
        Self::on(MiniEthereum::upgrading_at(&Env::default(), slot), |_| {})
    }

    fn on(ethereum: MiniEthereum, change: impl FnOnce(&mut ProvenNavConfig)) -> Self {
        let e = ethereum.env().clone();
        e.cost_estimate().budget().reset_unlimited();
        e.ledger().set_timestamp(u64::from(NOW) + 3_600);
        let fund = Address::generate(&e);
        let mut config = ethereum.config(&fund, GENESIS_TIME);
        change(&mut config);
        let id = e.register(ProvenNav, (config, ethereum.committee(PERIOD)));
        let feed = ProvenNavClient::new(&e, &id);
        Self {
            e,
            fund,
            ethereum,
            feed,
        }
    }

    /// Moves the ledger to `seconds` after `slot`.
    fn go_to(&self, slot: u64, seconds: u64) {
        let time = GENESIS_TIME + slot * SECONDS_PER_SLOT + seconds;
        self.e.ledger().set_timestamp(time);
    }

    fn block(&self) -> MiniBlock {
        self.ethereum.block(SLOT, PRICE, NOW)
    }

    fn update(&self, block: &MiniBlock) -> Result<i128, ProvenNavError> {
        self.send(&self.ethereum.prove(block))
    }

    fn send(&self, proof: &MiniProof) -> Result<i128, ProvenNavError> {
        match self.feed.try_update(&proof.block, &proof.price) {
            Ok(price) => Ok(price.unwrap()),
            Err(error) => Err(error.unwrap().try_into().unwrap()),
        }
    }

    fn advance(&self, slot: u64) -> Result<u64, ProvenNavError> {
        self.advance_with(&self.ethereum.prove(&self.ethereum.block(slot, PRICE, NOW)))
    }

    fn advance_with(&self, proof: &MiniProof) -> Result<u64, ProvenNavError> {
        match self
            .feed
            .try_advance(&proof.block, &proof.next, &proof.next_branch)
        {
            Ok(period) => Ok(period.unwrap()),
            Err(error) => Err(error.unwrap().try_into().unwrap()),
        }
    }

    fn asset(&self) -> Asset {
        Asset::Stellar(self.fund.clone())
    }
}

/// `bytes` with one bit changed.
fn flip<const N: usize>(e: &Env, bytes: &BytesN<N>, at: usize) -> BytesN<N> {
    let mut array = bytes.to_array();
    array[at] ^= 1;
    BytesN::from_array(e, &array)
}

fn flip_bytes(bytes: &Bytes, at: u32) -> Bytes {
    let mut out = bytes.clone();
    out.set(at, bytes.get(at).unwrap() ^ 1);
    out
}

// ------------------------------------------------------------------- prices

#[test]
fn a_proven_price_is_served_through_sep40() {
    let w = World::new();
    assert_eq!(w.feed.lastprice(&w.asset()), None);
    assert_eq!(w.feed.prices(&w.asset(), &2), None);
    assert_eq!(w.feed.last_proof(), None);

    assert_eq!(w.update(&w.block()), Ok(PRICE * 10));
    let event = NavProven {
        fund: w.fund.clone(),
        price: PRICE * 10,
        timestamp: u64::from(NOW),
        slot: SLOT - 64,
        signers: 492,
    };
    assert_eq!(
        w.e.events().all(),
        std::vec![event.to_xdr(&w.e, &w.feed.address)]
    );

    let expected = PriceData {
        price: PRICE * 10,
        timestamp: u64::from(NOW),
    };
    assert_eq!(w.feed.lastprice(&w.asset()), Some(expected.clone()));
    assert_eq!(
        w.feed.price(&w.asset(), &u64::from(NOW)),
        Some(expected.clone())
    );
    assert_eq!(w.feed.price(&w.asset(), &(u64::from(NOW) + 1)), None);
    assert_eq!(
        w.feed.prices(&w.asset(), &5),
        Some(vec![&w.e, expected.clone()])
    );
    assert_eq!(w.feed.assets(), vec![&w.e, w.asset()]);
    assert_eq!(w.feed.base(), Asset::Other(symbol_short!("USD")));
    assert_eq!((w.feed.decimals(), w.feed.resolution()), (7, 86_400));

    let record = w.feed.last_proof().unwrap();
    assert_eq!((record.price, record.timestamp), (PRICE * 10, NOW.into()));
    assert_eq!((record.slot, record.signers), (SLOT - 64, 492));
    assert_eq!(record.proven_at, u64::from(NOW) + 3_600);
}

#[test]
fn another_asset_has_no_price() {
    let w = World::new();
    w.update(&w.block()).unwrap();
    for other in [
        Asset::Stellar(Address::generate(&w.e)),
        Asset::Other(symbol_short!("USD")),
    ] {
        assert_eq!(w.feed.lastprice(&other), None);
        assert_eq!(w.feed.prices(&other, &1), None);
        assert_eq!(w.feed.price(&other, &u64::from(NOW)), None);
    }
}

#[test]
fn only_a_later_price_replaces_the_last_one() {
    let w = World::new();
    let first = w.block();
    w.update(&first).unwrap();
    // The same price again, even from a later block, and an earlier one.
    let again = MiniBlock {
        slot: SLOT + 32,
        finalized_slot: SLOT - 32,
        ..first.clone()
    };
    assert_eq!(w.update(&again), Err(ProvenNavError::NotNewer));
    let earlier = MiniBlock {
        written_at: NOW - 1,
        price: PRICE + 1,
        ..first.clone()
    };
    assert_eq!(w.update(&earlier), Err(ProvenNavError::NotNewer));

    let later = MiniBlock {
        written_at: NOW + 600,
        price: PRICE + 120,
        round: 8,
        ..first
    };
    assert_eq!(w.update(&later), Ok((PRICE + 120) * 10));
    let prices = w.feed.prices(&w.asset(), &2).unwrap();
    assert_eq!(prices.get(0).unwrap().price, (PRICE + 120) * 10);
    assert_eq!(prices.get(1).unwrap().price, PRICE * 10);
}

#[test]
fn check_proves_without_storing() {
    let w = World::new();
    let proof = w.ethereum.prove(&w.block());
    assert_eq!(w.feed.check(&proof.block, &proof.price).price, PRICE * 10);
    assert_eq!(w.feed.lastprice(&w.asset()), None);
    // A price the contract already has can be checked again.
    w.send(&proof).unwrap();
    assert_eq!(w.feed.check(&proof.block, &proof.price).price, PRICE * 10);
}

#[test]
fn keeps_the_last_prices_only() {
    let w = World::new();
    for day in 0..MAX_HISTORY + 2 {
        let block = MiniBlock {
            written_at: NOW + day,
            price: PRICE + i128::from(day),
            ..w.block()
        };
        w.update(&block).unwrap();
    }
    let prices = w.feed.prices(&w.asset(), &100).unwrap();
    assert_eq!(prices.len(), MAX_HISTORY);
    assert_eq!(prices.last().unwrap().price, (PRICE + 2) * 10);
}

#[test]
fn reads_the_aggregator_the_feed_names_now() {
    let w = World::new();
    let moved = MiniBlock {
        aggregator: [0xb7; 20],
        ..w.block()
    };
    assert_ne!(moved.aggregator, AGGREGATOR);
    assert_eq!(w.update(&moved), Ok(PRICE * 10));
}

#[test]
fn a_feed_or_an_aggregator_with_other_code_is_refused() {
    let w = World::new();
    let feed = MiniBlock {
        feed_code: [9; 32],
        ..w.block()
    };
    assert_eq!(w.update(&feed), Err(ProvenNavError::UnknownCode));
    let aggregator = MiniBlock {
        aggregator_code: [9; 32],
        ..w.block()
    };
    assert_eq!(w.update(&aggregator), Err(ProvenNavError::UnknownCode));
}

#[test]
fn a_price_of_zero_or_less_is_refused() {
    let w = World::new();
    for price in [0, -1, -PRICE] {
        let block = MiniBlock { price, ..w.block() };
        assert_eq!(w.update(&block), Err(ProvenNavError::NotInState));
    }
}

// --------------------------------------------------------------- signatures

#[test]
fn two_thirds_of_the_committee_must_sign() {
    let w = World::new();
    let absent = |n: u32| (0..n as usize).collect::<StdVec<_>>();
    let enough = MiniBlock {
        absent: absent(512 - MIN_SIGNERS),
        ..w.block()
    };
    let short = MiniBlock {
        absent: absent(512 - MIN_SIGNERS + 1),
        ..w.block()
    };
    assert_eq!(w.update(&short), Err(ProvenNavError::TooFewSigners));
    assert_eq!(w.update(&enough), Ok(PRICE * 10));
    assert_eq!(w.feed.last_proof().unwrap().signers, MIN_SIGNERS);
}

#[test]
fn a_block_everybody_signed_needs_no_absent_key() {
    let w = World::new();
    let block = MiniBlock {
        absent: StdVec::new(),
        ..w.block()
    };
    assert_eq!(w.update(&block), Ok(PRICE * 10));
    assert_eq!(w.feed.last_proof().unwrap().signers, 512);
}

#[test]
fn claiming_more_signers_than_there_were_fails() {
    let w = World::new();
    let mut proof = w.ethereum.prove(&w.block());
    proof.block.participation = BytesN::from_array(&w.e, &[0xff; 64]);
    assert_eq!(w.send(&proof), Err(ProvenNavError::Malformed));
    proof.block.absent = Bytes::new(&w.e);
    assert_eq!(w.send(&proof), Err(ProvenNavError::BadSignature));
}

#[test]
fn a_signature_of_another_network_fails() {
    let w = World::with(|config| {
        config.genesis_validators_root = flip(
            &config.genesis_validators_root.env().clone(),
            &config.genesis_validators_root,
            0,
        );
    });
    assert_eq!(w.update(&w.block()), Err(ProvenNavError::BadSignature));
}

#[test]
fn every_part_of_the_proof_has_its_own_refusal() {
    let w = World::new();
    let e = &w.e;
    let honest = w.ethereum.prove(&w.block());
    let last = honest.price.nodes.len() - 1;
    type Lie = fn(&Env, &mut MiniProof, u32);
    let lies: [(&str, Lie, ProvenNavError); 11] = [
        (
            "one unit more on the price",
            |_, p, last| p.price.nodes = flip_bytes(&p.price.nodes, last),
            ProvenNavError::NotInState,
        ),
        (
            "another state",
            |_, p, _| p.price.header = flip_bytes(&p.price.header, 91),
            ProvenNavError::NotInBlock,
        ),
        (
            "another way to the state",
            |_, p, _| p.price.header_branch = flip_bytes(&p.price.header_branch, 287),
            ProvenNavError::NotInBlock,
        ),
        (
            "a way to the state that is too short",
            |_, p, _| p.price.header_branch = p.price.header_branch.slice(32..),
            ProvenNavError::Malformed,
        ),
        (
            "another finalized block",
            |e, p, _| p.block.finalized = flip(e, &p.block.finalized, 0),
            ProvenNavError::NotFinalized,
        ),
        (
            "another signed block",
            |e, p, _| p.block.attested = flip(e, &p.block.attested, 0),
            ProvenNavError::BadSignature,
        ),
        (
            "a way to the signed block that is too long",
            |_, p, _| p.block.finality_branch.push_back(0),
            ProvenNavError::Malformed,
        ),
        (
            "the key of an outsider",
            |_, p, _| p.block.keys = flip_bytes(&p.block.keys, 47),
            ProvenNavError::WrongCommittee,
        ),
        (
            "another sum of the keys",
            |e, p, _| p.block.aggregate = flip(e, &p.block.aggregate, 47),
            ProvenNavError::WrongCommittee,
        ),
        (
            "a missing key",
            |_, p, _| p.block.keys = p.block.keys.slice(48..),
            ProvenNavError::Malformed,
        ),
        (
            "one byte after the end",
            |_, p, _| p.price.nodes.push_back(0),
            ProvenNavError::NotInState,
        ),
    ];
    for (name, lie, error) in lies {
        let mut proof = honest.clone();
        lie(e, &mut proof, last);
        assert_eq!(w.send(&proof), Err(error), "{name}");
    }
    assert_eq!(w.send(&honest), Ok(PRICE * 10));
}

/// The caller gives the `y` of each absent key. The opposite `y` is on the
/// curve too: it would add the key instead of taking it out.
#[test]
fn the_opposite_of_an_absent_key_is_refused() {
    let w = World::new();
    let proof = w.ethereum.prove(&w.block());
    for i in 0..proof.block.absent.len() / 48 {
        let y = absent_y(&proof, i);
        let opposite = with_absent_y(&w.e, &proof, i, plus_p(y, -1));
        assert_eq!(w.send(&opposite), Err(ProvenNavError::Malformed));
    }
    assert_eq!(w.send(&proof), Ok(PRICE * 10));
}

/// `y` and `y + p` are the same number of the field. Written that way, the
/// smaller of two opposite `y` would look like the larger one: the host
/// refuses numbers that are not below `p`.
#[test]
fn an_absent_key_has_one_encoding_only() {
    let w = World::new();
    let proof = w.ethereum.prove(&w.block());
    for i in 0..proof.block.absent.len() / 48 {
        let y = absent_y(&proof, i);
        for other in [plus_p(y, 1), plus_p(plus_p(y, -1), 1)] {
            let odd = with_absent_y(&w.e, &proof, i, other);
            assert!(w.feed.try_update(&odd.block, &odd.price).is_err());
        }
    }
    assert_eq!(w.send(&proof), Ok(PRICE * 10));
}

fn absent_y(proof: &MiniProof, i: u32) -> [u8; 48] {
    let mut y = [0; 48];
    let from = i * 48;
    proof
        .block
        .absent
        .slice(from..from + 48)
        .copy_into_slice(&mut y);
    y
}

fn with_absent_y(e: &Env, proof: &MiniProof, i: u32, y: [u8; 48]) -> MiniProof {
    let mut other = proof.clone();
    let mut absent = proof.block.absent.slice(..i * 48);
    absent.append(&Bytes::from_array(e, &y));
    absent.append(&proof.block.absent.slice((i + 1) * 48..));
    other.block.absent = absent;
    other
}

/// `p + y`, or `p - y` when `sign` is -1, with `p` the field's prime.
fn plus_p(y: [u8; 48], sign: i16) -> [u8; 48] {
    const P: [u8; 48] = [
        0x1a, 0x01, 0x11, 0xea, 0x39, 0x7f, 0xe6, 0x9a, 0x4b, 0x1b, 0xa7, 0xb6, 0x43, 0x4b, 0xac,
        0xd7, 0x64, 0x77, 0x4b, 0x84, 0xf3, 0x85, 0x12, 0xbf, 0x67, 0x30, 0xd2, 0xa0, 0xf6, 0xb0,
        0xf6, 0x24, 0x1e, 0xab, 0xff, 0xfe, 0xb1, 0x53, 0xff, 0xff, 0xb9, 0xfe, 0xff, 0xff, 0xff,
        0xff, 0xaa, 0xab,
    ];
    let mut out = [0; 48];
    let mut carry = 0;
    for i in (0..48).rev() {
        let d = i16::from(P[i]) + sign * i16::from(y[i]) + carry;
        carry = d.div_euclid(256);
        out[i] = d.rem_euclid(256) as u8;
    }
    out
}

// --------------------------------------------------------------- committees

#[test]
fn a_committee_proves_the_next_one() {
    let w = World::new();
    let next = PERIOD + 1;
    let slot = next * SLOTS_PER_PERIOD + 100;
    let block = MiniBlock {
        finalized_slot: slot - 64,
        ..w.ethereum.block(slot, PRICE, NOW)
    };
    assert_eq!(w.update(&block), Err(ProvenNavError::UnknownCommittee));

    assert_eq!(w.advance(SLOT), Ok(next));
    let event = CommitteeAdvanced {
        period: next,
        root: w.ethereum.committee(next).root,
        signers: 492,
    };
    assert_eq!(
        w.e.events().all(),
        std::vec![event.to_xdr(&w.e, &w.feed.address)]
    );
    assert_eq!(
        w.feed.committees(),
        vec![
            &w.e,
            w.ethereum.committee(PERIOD),
            w.ethereum.committee(next)
        ]
    );
    w.go_to(slot, 0);
    assert_eq!(w.update(&block), Ok(PRICE * 10));
    assert_eq!(w.advance(SLOT), Err(ProvenNavError::CommitteeKnown));
}

#[test]
fn catches_up_one_period_at_a_time_and_forgets_old_committees() {
    let w = World::new();
    for n in 0..4 {
        assert_eq!(w.advance(SLOT + n * SLOTS_PER_PERIOD), Ok(PERIOD + n + 1));
    }
    let periods: StdVec<_> = w.feed.committees().iter().map(|c| c.period).collect();
    assert_eq!(periods, [PERIOD + 3, PERIOD + 4]);
    assert_eq!(
        w.update(&w.block()),
        Err(ProvenNavError::UnknownCommittee),
        "a committee gone for long no longer counts"
    );
    assert_eq!(
        w.advance(SLOT + 6 * SLOTS_PER_PERIOD),
        Err(ProvenNavError::UnknownCommittee),
        "no period can be skipped"
    );
}

#[test]
fn a_committee_out_of_office_cannot_sign() {
    let w = World::new();
    w.advance(SLOT).unwrap();
    let block = MiniBlock {
        signed_by: Some(PERIOD),
        ..w.ethereum.block(SLOT + SLOTS_PER_PERIOD, PRICE, NOW)
    };
    assert_eq!(w.update(&block), Err(ProvenNavError::WrongCommittee));
}

#[test]
fn the_last_block_of_a_period_is_signed_by_the_next_committee() {
    let w = World::new();
    let last = (PERIOD + 1) * SLOTS_PER_PERIOD - 1;
    let block = w.ethereum.block(last, PRICE, NOW);
    assert_eq!(w.update(&block), Err(ProvenNavError::UnknownCommittee));
    w.advance(SLOT).unwrap();
    w.go_to(last, 0);
    assert_eq!(w.update(&block), Ok(PRICE * 10));
}

#[test]
fn a_false_next_committee_is_refused() {
    let w = World::new();
    let mut proof = w.ethereum.prove(&w.block());
    proof.next = w.ethereum.committee(PERIOD + 9).root;
    assert_eq!(w.advance_with(&proof), Err(ProvenNavError::NotInBlock));
    // A block that is only signed, not finalized in the same period.
    let early = w.ethereum.block(PERIOD * SLOTS_PER_PERIOD + 10, PRICE, NOW);
    let proof = w.ethereum.prove(&early);
    assert_eq!(w.advance_with(&proof), Err(ProvenNavError::NotFinalized));
}

// ------------------------------------------------------------------- limits

#[test]
fn only_a_recent_block_gives_a_price() {
    let w = World::new();
    let block = w.block();
    let proof = w.ethereum.prove(&block);
    let out_of_date = Err(ProvenNavError::OutOfDate);
    w.go_to(block.finalized_slot, MAX_BLOCK_AGE + 1);
    assert_eq!(w.send(&proof), out_of_date);
    // Its committee, out of office by now, still names the next one: the
    // contract can catch up.
    assert_eq!(w.advance(SLOT), Ok(PERIOD + 1));
    assert_eq!(w.send(&proof), out_of_date);
    // Nor a block that is not there yet.
    w.go_to(block.finalized_slot - 1, SECONDS_PER_SLOT - 1);
    assert_eq!(w.send(&proof), out_of_date);
    w.go_to(block.finalized_slot, MAX_BLOCK_AGE);
    assert_eq!(w.send(&proof), Ok(PRICE * 10));
}

/// Nobody brought a newer committee, so the contract still knows the one of
/// `PERIOD`. Long out of office, its validators sign an old header again, but
/// one that names a recent block as final.
#[test]
fn validators_who_left_cannot_vouch_for_a_newer_block() {
    let w = World::new();
    let recent = SLOT + 3 * SLOTS_PER_PERIOD;
    w.go_to(recent, 900);
    for finalized_slot in [recent, SLOT + 1, SLOT] {
        let block = MiniBlock {
            finalized_slot,
            ..w.block()
        };
        assert_eq!(w.update(&block), Err(ProvenNavError::NotFinalized));
    }
}

#[test]
fn a_price_dated_after_its_block_is_refused() {
    let w = World::new();
    let at_the_block = MiniBlock {
        written_at: NOW + 1_800,
        ..w.block()
    };
    let later = MiniBlock {
        written_at: NOW + 1_801,
        ..w.block()
    };
    assert_eq!(w.update(&later), Err(ProvenNavError::OutOfDate));
    assert_eq!(w.update(&at_the_block), Ok(PRICE * 10));
}

/// The signed block and the finalized one each have the form of their own
/// slot, on the day of the upgrade too.
#[test]
fn goes_on_through_the_glamsterdam_upgrade() {
    for (upgrade, moment) in [
        (SLOT + 1, "just before"),
        (SLOT, "the first signed block"),
        (SLOT - 63, "the last finalized block of the old form"),
        (SLOT - 64, "the first of the new one"),
        (PERIOD * SLOTS_PER_PERIOD, "long after"),
    ] {
        let w = World::upgrading_at(upgrade);
        assert_eq!(w.update(&w.block()), Ok(PRICE * 10), "{moment}");
        assert_eq!(w.advance(SLOT), Ok(PERIOD + 1), "{moment}");
    }
}

/// Validators sign the version of the rules in force. The contract knows two
/// of them, each for its own slots, and no later one.
#[test]
fn a_block_of_other_rules_is_refused() {
    let [before, since, later] = [6, 7, 8].map(|n| Some([n, 0, 0, 0]));
    for (upgrade, right, wrong) in [
        (SLOT + 1, before, [since, later]),
        (SLOT, since, [before, later]),
    ] {
        let w = World::upgrading_at(upgrade);
        for version in wrong {
            let block = MiniBlock {
                version,
                ..w.block()
            };
            assert_eq!(w.update(&block), Err(ProvenNavError::BadSignature));
        }
        let block = MiniBlock {
            version: right,
            ..w.block()
        };
        assert_eq!(w.update(&block), Ok(PRICE * 10));
    }
}

#[test]
fn a_feed_with_seven_decimals_is_not_scaled() {
    let w = World::with(|config| config.feed_decimals = 7);
    assert_eq!(w.update(&w.block()), Ok(PRICE));
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn a_feed_with_more_than_seven_decimals_is_refused() {
    World::with(|config| config.feed_decimals = 8);
}

// --------------------------------------------------------------- properties

proptest! {
    #![proptest_config(ProptestConfig::with_cases(48))]

    /// Whatever bit of a whole proof changes, it no longer proves anything,
    /// before Glamsterdam or since.
    #[test]
    fn no_changed_bit_gives_a_price(
        place in 0..100_000_usize,
        bit in 0..8_u8,
        upgrade in prop::sample::select(std::vec![SLOT + 1, SLOT - 64]),
    ) {
        let w = World::upgrading_at(upgrade);
        let MiniProof { mut block, mut price, .. } = w.ethereum.prove(&w.block());
        let sizes = [
            block.keys.len(), block.absent.len(), 96, 64, 192, 160, 160,
            block.finality_branch.len(), price.header.len(), price.header_branch.len(),
            price.nodes.len(),
        ].map(|len| len as usize);
        let mut at = place % sizes.iter().sum::<usize>();
        let mut field = 0;
        while at >= sizes[field] {
            at -= sizes[field];
            field += 1;
        }
        let change = |bytes: &Bytes| {
            let mut out = bytes.clone();
            out.set(at as u32, bytes.get(at as u32).unwrap() ^ 1 << bit);
            out
        };
        macro_rules! fixed {
            ($field:expr) => {
                $field = change(&Bytes::from($field.clone())).try_into().unwrap()
            };
        }
        match field {
            0 => block.keys = change(&block.keys),
            1 => block.absent = change(&block.absent),
            2 => fixed!(block.aggregate),
            3 => fixed!(block.participation),
            4 => fixed!(block.signature),
            5 => fixed!(block.attested),
            6 => fixed!(block.finalized),
            7 => block.finality_branch = change(&block.finality_branch),
            8 => price.header = change(&price.header),
            9 => price.header_branch = change(&price.header_branch),
            _ => price.nodes = change(&price.nodes),
        }
        prop_assert!(w.feed.try_update(&block, &price).is_err(), "field {field}, byte {at}");
        prop_assert_eq!(w.feed.lastprice(&w.asset()), None);
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(200))]

    /// Any entry of any storage is read back, and nothing else is.
    #[test]
    fn a_trie_proves_its_entries_and_no_other(
        words in proptest::collection::btree_map(any::<u16>(), 1..u64::MAX, 1..80),
        pick in any::<prop::sample::Index>(),
        other in any::<u16>(),
    ) {
        let e = Env::default();
        e.cost_estimate().budget().reset_unlimited();
        let slot = |n: u16| -> [u8; 32] {
            let mut s = [0; 32];
            s[30..].copy_from_slice(&n.to_be_bytes());
            s
        };
        let value = |v: u64| -> [u8; 32] {
            let mut w = [0; 32];
            w[24..].copy_from_slice(&v.to_be_bytes());
            w
        };
        let entries: StdVec<_> = words.iter().map(|(n, v)| (slot(*n), value(*v))).collect();
        let trie = Trie::new(&e, &entries);
        let (key, word) = entries[pick.index(entries.len())];
        let nodes = Bytes::from_slice(&e, &trie.proof(&key));
        let mut proofs = Proofs::new(&e, &nodes);
        prop_assert_eq!(proofs.word(&trie.root(), &key), Some(word));
        prop_assert!(proofs.finished());
        // The proof of one slot says nothing about another one.
        if slot(other) != key {
            let read = Proofs::new(&e, &nodes).word(&trie.root(), &slot(other));
            prop_assert_eq!(read, None);
        }
    }

    /// Bytes that are not a proof never prove anything, and never trap.
    #[test]
    fn junk_is_not_a_proof(junk in proptest::collection::vec(any::<u8>(), 0..400)) {
        let e = Env::default();
        let nodes = Bytes::from_slice(&e, &junk);
        prop_assert_eq!(Proofs::new(&e, &nodes).word(&[1; 32], &[2; 32]), None);
        // The same bytes as a node whose hash is the expected one.
        let mut framed = std::vec![1];
        framed.extend_from_slice(&(junk.len() as u16).to_be_bytes());
        framed.extend_from_slice(&junk);
        let root = crate::trie::keccak(&e, &junk);
        let nodes = Bytes::from_slice(&e, &framed);
        let _ = Proofs::new(&e, &nodes).word(&root, &[2; 32]);
        let _ = Proofs::new(&e, &nodes).account(&root, &[2; 20]);
    }
}

#[test]
fn the_first_committee_is_the_one_given() {
    let w = World::new();
    let committee: Committee = w.feed.committees().get(0).unwrap();
    assert_eq!(committee, w.ethereum.committee(PERIOD));
    assert_eq!(w.feed.config(), w.ethereum.config(&w.fund, GENESIS_TIME));
}
