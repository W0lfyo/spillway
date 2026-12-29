//! A small Ethereum of our own, for tests only: committees of 512 keys that
//! really sign, blocks, a state trie and a price feed in it. It writes proofs
//! for any price, date or set of signers, true or false, that the real
//! network would never give. `testdata/` holds proofs of the real one.
//!
//! The secret keys are small numbers and public: never use them for anything
//! else.

extern crate std;

use std::{cell::RefCell, collections::BTreeMap, rc::Rc, vec, vec::Vec};

use soroban_sdk::{
    crypto::bls12_381::{Bls12381Fr, Bls12381G1Affine, Bls12381G2Affine},
    symbol_short, Address, Bytes, BytesN, Env, U256,
};

use crate::{
    light_client::{part, SignedBlock, BEFORE, COMMITTEE_SIZE, SINCE, SLOTS_PER_PERIOD},
    trie::keccak,
    Asset, Committee, PriceProof, ProvenNavConfig,
};

const KEYS: usize = COMMITTEE_SIZE as usize;
const G1: [u8; 96] = [
    0x17, 0xf1, 0xd3, 0xa7, 0x31, 0x97, 0xd7, 0x94, 0x26, 0x95, 0x63, 0x8c, 0x4f, 0xa9, 0xac, 0x0f,
    0xc3, 0x68, 0x8c, 0x4f, 0x97, 0x74, 0xb9, 0x05, 0xa1, 0x4e, 0x3a, 0x3f, 0x17, 0x1b, 0xac, 0x58,
    0x6c, 0x55, 0xe8, 0x3f, 0xf9, 0x7a, 0x1a, 0xef, 0xfb, 0x3a, 0xf0, 0x0a, 0xdb, 0x22, 0xc6, 0xbb,
    0x08, 0xb3, 0xf4, 0x81, 0xe3, 0xaa, 0xa0, 0xf1, 0xa0, 0x9e, 0x30, 0xed, 0x74, 0x1d, 0x8a, 0xe4,
    0xfc, 0xf5, 0xe0, 0x95, 0xd5, 0xd0, 0x0a, 0xf6, 0x00, 0xdb, 0x18, 0xcb, 0x2c, 0x04, 0xb3, 0xed,
    0xd0, 0x3c, 0xc7, 0x44, 0xa2, 0x88, 0x8a, 0xe4, 0x0c, 0xaa, 0x23, 0x29, 0x46, 0xc5, 0xe7, 0xe1,
];
/// `(p - 1) / 2` starts with these bytes; no test key comes closer to it.
const HALF_P_START: [u8; 4] = [0x0d, 0x00, 0x88, 0xf5];
const SIGNATURE_SCHEME: &[u8] = b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_";
/// The feed's address.
pub const FEED: [u8; 20] = [0xfe; 20];
/// The aggregator's address, unless a block says otherwise.
pub const AGGREGATOR: [u8; 20] = [0xa9; 20];
/// Stands for the hash of the feed's code.
pub const FEED_CODE: [u8; 32] = [0xc1; 32];
/// Stands for the hash of the aggregator's code.
pub const AGGREGATOR_CODE: [u8; 32] = [0xc2; 32];
const NETWORK: [u8; 32] = [0x4b; 32];
/// The versions of the rules, before Glamsterdam and since.
const VERSIONS: [[u8; 4]; 2] = [[6, 0, 0, 0], [7, 0, 0, 0]];

/// What a block says. Start from [`MiniEthereum::block`] and change fields.
#[derive(Clone, Debug)]
pub struct MiniBlock {
    /// Slot of the signed header.
    pub slot: u64,
    /// Slot of the block it finalizes.
    pub finalized_slot: u64,
    /// The feed's price, with 6 decimals.
    pub price: i128,
    /// When it was written.
    pub written_at: u32,
    /// Its round number.
    pub round: u32,
    /// The validators that do not sign.
    pub absent: Vec<usize>,
    /// The period of the committee that signs, if not the one in office.
    pub signed_by: Option<u64>,
    /// The version of the rules it is signed under, if not the one in force.
    pub version: Option<[u8; 4]>,
    /// The aggregator the feed names.
    pub aggregator: [u8; 20],
    /// The hash of the feed's code.
    pub feed_code: [u8; 32],
    /// The hash of the aggregator's code.
    pub aggregator_code: [u8; 32],
}

/// A block with every proof of it.
#[derive(Clone, Debug)]
pub struct MiniProof {
    /// For both functions of the contract.
    pub block: SignedBlock,
    /// For `update`.
    pub price: PriceProof,
    /// For `advance`: the next committee's root.
    pub next: BytesN<32>,
    /// For `advance`: its branch.
    pub next_branch: Bytes,
}

struct Keys {
    /// The first secret key; the others follow one by one.
    first_secret: u128,
    points: Vec<[u8; 96]>,
    aggregate: [u8; 96],
    root: [u8; 32],
}

/// The network.
#[derive(Clone)]
pub struct MiniEthereum {
    e: Env,
    /// First slot of its Glamsterdam upgrade.
    glamsterdam_slot: u64,
    committees: Rc<RefCell<BTreeMap<u64, Rc<Keys>>>>,
}

impl MiniEthereum {
    /// A network whose committees are made when a block needs them. Its
    /// Glamsterdam upgrade is far away.
    pub fn new(e: &Env) -> Self {
        Self::upgrading_at(e, 1_000 * SLOTS_PER_PERIOD)
    }

    /// A network whose Glamsterdam upgrade is at `glamsterdam_slot`.
    pub fn upgrading_at(e: &Env, glamsterdam_slot: u64) -> Self {
        Self {
            e: e.clone(),
            glamsterdam_slot,
            committees: Rc::default(),
        }
    }

    /// Where it runs.
    pub fn env(&self) -> &Env {
        &self.e
    }

    /// The settings of a contract that reads this network's feed for `fund`.
    /// Slot 0 was at `genesis_time`.
    pub fn config(&self, fund: &Address, genesis_time: u64) -> ProvenNavConfig {
        let e = &self.e;
        ProvenNavConfig {
            fund: fund.clone(),
            base: Asset::Other(symbol_short!("USD")),
            feed: BytesN::from_array(e, &FEED),
            feed_code: BytesN::from_array(e, &FEED_CODE),
            aggregator_code: BytesN::from_array(e, &AGGREGATOR_CODE),
            feed_decimals: 6,
            genesis_validators_root: BytesN::from_array(e, &NETWORK),
            genesis_time,
            glamsterdam_slot: self.glamsterdam_slot,
            version_before: BytesN::from_array(e, &VERSIONS[0]),
            version_since: BytesN::from_array(e, &VERSIONS[1]),
        }
    }

    /// The committee of `period`, as the contract stores it.
    pub fn committee(&self, period: u64) -> Committee {
        Committee {
            period,
            root: BytesN::from_array(&self.e, &self.keys(period).root),
        }
    }

    /// An ordinary block: finalized two epochs before `slot`, signed by all
    /// but 20 validators, with `price` written at `written_at`.
    pub fn block(&self, slot: u64, price: i128, written_at: u32) -> MiniBlock {
        MiniBlock {
            slot,
            finalized_slot: slot - 64,
            price,
            written_at,
            round: 7,
            absent: (0..20).map(|i| i * 25 + 3).collect(),
            signed_by: None,
            version: None,
            aggregator: AGGREGATOR,
            feed_code: FEED_CODE,
            aggregator_code: AGGREGATOR_CODE,
        }
    }

    /// Signs `block` and writes its proofs.
    pub fn prove(&self, block: &MiniBlock) -> MiniProof {
        let e = &self.e;
        let (state_root, nodes) = self.state(block);
        let [finalized_in, signed_in] = [block.finalized_slot, block.slot].map(|slot| {
            if slot < self.glamsterdam_slot {
                &BEFORE
            } else {
                &SINCE
            }
        });
        let execution = execution_header(&state_root);
        let place = finalized_in.execution_block;
        let (body, header_branch) = self.prove_place(&[(place, keccak(e, &execution))], place);
        let finalized = header(block.finalized_slot, [0x33; 32], body);

        // The signed header's state names the finalized block and the next
        // committee.
        let next = self.keys((block.slot / SLOTS_PER_PERIOD) + 1).root;
        let fields = [
            (signed_in.finalized, self.header_root(&finalized)),
            (signed_in.next_committee, next),
        ];
        let (state, finality_branch) = self.prove_place(&fields, signed_in.finalized);
        let (_, next_branch) = self.prove_place(&fields, signed_in.next_committee);
        let attested = header(block.slot, state, [0x44; 32]);

        // The signature: the sum of the secret keys, times the message.
        let office = (block.slot + 1) / SLOTS_PER_PERIOD;
        let keys = self.keys(block.signed_by.unwrap_or(office));
        let signs = |i: &usize| !block.absent.contains(i);
        let secret: u128 = (0..KEYS)
            .filter(signs)
            .map(|i| keys.first_secret + i as u128)
            .sum();
        let in_force = VERSIONS[usize::from(block.slot >= self.glamsterdam_slot)];
        let message = self.signing_root(&attested, block.version.unwrap_or(in_force));
        let bls = e.crypto().bls12_381();
        let hash = bls.hash_to_g2(
            &Bytes::from_array(e, &message),
            &Bytes::from_slice(e, SIGNATURE_SCHEME),
        );
        let signature: Bls12381G2Affine = bls.g2_mul(&hash, &self.scalar(secret));

        let mut participation = [0; 64];
        for i in (0..KEYS).filter(signs) {
            participation[i / 8] |= 1 << (i % 8);
        }
        let mut compressed = Vec::new();
        let mut absent = Vec::new();
        for (i, point) in keys.points.iter().enumerate() {
            compressed.extend_from_slice(&compress(point));
            if !signs(&i) {
                absent.extend_from_slice(&point[48..]);
            }
        }
        MiniProof {
            block: SignedBlock {
                keys: Bytes::from_slice(e, &compressed),
                absent: Bytes::from_slice(e, &absent),
                aggregate: BytesN::from_array(e, &keys.aggregate),
                participation: BytesN::from_array(e, &participation),
                signature: signature.to_bytes(),
                attested: BytesN::from_array(e, &attested),
                finalized: BytesN::from_array(e, &finalized),
                finality_branch,
            },
            price: PriceProof {
                header: Bytes::from_slice(e, &execution),
                header_branch,
                nodes: Bytes::from_slice(e, &nodes),
            },
            next: BytesN::from_array(e, &next),
            next_branch,
        }
    }

    /// The state root of `block`, and the proofs of its price.
    fn state(&self, block: &MiniBlock) -> ([u8; 32], Vec<u8>) {
        let e = &self.e;
        let mut phase = [0; 32];
        phase[10..30].copy_from_slice(&block.aggregator);
        phase[31] = 1;
        let mut hot = [0; 32];
        hot[22..26].copy_from_slice(&block.round.to_be_bytes());
        hot[31] = 1;
        let mut transmission = [0; 32];
        transmission[..4].copy_from_slice(&block.written_at.to_be_bytes());
        transmission[4..8].copy_from_slice(&(block.written_at - 30).to_be_bytes());
        // An `int192` below zero fills its 24 bytes with ones.
        transmission[8..16].copy_from_slice(&[if block.price < 0 { 0xff } else { 0 }; 8]);
        transmission[16..].copy_from_slice(&block.price.to_be_bytes());
        let mut place = [0; 64];
        place[28..32].copy_from_slice(&block.round.to_be_bytes());
        place[63] = 12;

        // Other entries, so that the proofs go through branches.
        let word = |n: u8| -> [u8; 32] { core::array::from_fn(|i| if i == 31 { n } else { 0 }) };
        let feed = Trie::new(
            e,
            &[(word(2), phase), (word(0), [7; 32]), (word(5), [8; 32])],
        );
        let mut slots = vec![(word(11), hot), (keccak(e, &place), transmission)];
        slots.extend((20..60).map(|n| (word(n), [n; 32])));
        let aggregator = Trie::new(e, &slots);

        let account = |storage: &[u8; 32], code: &[u8; 32]| {
            rlp_list(&[rlp(&[1]), rlp(&[]), rlp(storage), rlp(code)])
        };
        let mut accounts: Vec<(Vec<u8>, Vec<u8>)> = (0..40_u8)
            .map(|n| (vec![n; 20], account(&[n; 32], &[n; 32])))
            .collect();
        accounts.push((FEED.to_vec(), account(&feed.root(), &block.feed_code)));
        accounts.push((
            block.aggregator.to_vec(),
            account(&aggregator.root(), &block.aggregator_code),
        ));
        let state = Trie::of(e, accounts);

        let mut nodes = Vec::new();
        for proof in [
            state.proof(&FEED),
            feed.proof(&word(2)),
            state.proof(&block.aggregator),
            aggregator.proof(&word(11)),
            aggregator.proof(&keccak(e, &place)),
        ] {
            nodes.extend_from_slice(&proof);
        }
        (state.root(), nodes)
    }

    fn keys(&self, period: u64) -> Rc<Keys> {
        if let Some(keys) = self.committees.borrow().get(&period) {
            return keys.clone();
        }
        let bls = self.e.crypto().bls12_381();
        let generator = Bls12381G1Affine::from_array(&self.e, &G1);
        let first_secret = (u128::from(period) + 1) * 1_000_003;
        let mut point = bls.g1_mul(&generator, &self.scalar(first_secret));
        let mut points = Vec::with_capacity(KEYS);
        let mut leaves = Vec::with_capacity(KEYS);
        for _ in 0..KEYS {
            let bytes = point.to_array();
            points.push(bytes);
            leaves.push(self.key_leaf(&bytes));
            point = bls.g1_add(&point, &generator);
        }
        let sum = first_secret * KEYS as u128 + (KEYS * (KEYS - 1) / 2) as u128;
        let aggregate = bls.g1_mul(&generator, &self.scalar(sum)).to_array();
        let root = self.pair(&self.tree(leaves), &self.key_leaf(&aggregate));
        let keys = Rc::new(Keys {
            first_secret,
            points,
            aggregate,
            root,
        });
        self.committees.borrow_mut().insert(period, keys.clone());
        keys
    }

    fn scalar(&self, n: u128) -> Bls12381Fr {
        Bls12381Fr::from_u256(U256::from_u128(&self.e, n))
    }

    fn signing_root(&self, header: &[u8; 160], version: [u8; 4]) -> [u8; 32] {
        let mut padded = [0; 32];
        padded[..4].copy_from_slice(&version);
        let network = self.pair(&padded, &NETWORK);
        let mut domain = [0; 32];
        domain[0] = 7;
        domain[4..].copy_from_slice(&network[..28]);
        self.pair(&self.header_root(header), &domain)
    }

    fn header_root(&self, header: &[u8; 160]) -> [u8; 32] {
        self.tree(
            (0..8)
                .map(|i| if i < 5 { part(header, i * 32) } else { [0; 32] })
                .collect(),
        )
    }

    fn key_leaf(&self, point: &[u8; 96]) -> [u8; 32] {
        let mut padded = [0; 64];
        padded[..48].copy_from_slice(&compress(point));
        self.pair(&part(&padded, 0), &part(&padded, 32))
    }

    fn tree(&self, mut level: Vec<[u8; 32]>) -> [u8; 32] {
        while level.len() > 1 {
            level = level
                .chunks(2)
                .map(|pair| self.pair(&pair[0], &pair[1]))
                .collect();
        }
        level[0]
    }

    /// The root of a tree that holds `fields` at their places, and the hashes
    /// that lead to it from `place`.
    fn prove_place(&self, fields: &[(u32, [u8; 32])], place: u32) -> ([u8; 32], Bytes) {
        let mut branch = Bytes::new(&self.e);
        for level in 0..place.ilog2() {
            let sibling = self.node_at(fields, place >> level ^ 1);
            branch.extend_from_array(&sibling);
        }
        (self.node_at(fields, 1), branch)
    }

    /// The node at `place` of that tree. What is on the way to no field is
    /// filled with any bytes.
    fn node_at(&self, fields: &[(u32, [u8; 32])], place: u32) -> [u8; 32] {
        if let Some((_, value)) = fields.iter().find(|(at, _)| *at == place) {
            return *value;
        }
        let above = |at: u32| at > place && at >> (at.ilog2() - place.ilog2()) == place;
        if fields.iter().any(|(at, _)| above(*at)) {
            let left = self.node_at(fields, 2 * place);
            self.pair(&left, &self.node_at(fields, 2 * place + 1))
        } else {
            [place as u8; 32]
        }
    }

    fn pair(&self, left: &[u8; 32], right: &[u8; 32]) -> [u8; 32] {
        let both = [*left, *right].concat();
        self.e
            .crypto()
            .sha256(&Bytes::from_slice(&self.e, &both))
            .to_array()
    }
}

fn header(slot: u64, state_root: [u8; 32], body_root: [u8; 32]) -> [u8; 160] {
    let mut out = [0; 160];
    out[..8].copy_from_slice(&slot.to_le_bytes());
    out[32..40].copy_from_slice(&123_u64.to_le_bytes());
    out[64..96].copy_from_slice(&[0x22; 32]);
    out[96..128].copy_from_slice(&state_root);
    out[128..].copy_from_slice(&body_root);
    out
}

/// The header of an execution block, with what matters here: its state root.
fn execution_header(state_root: &[u8; 32]) -> Vec<u8> {
    let mut fields = vec![rlp(&[0x11; 32]), rlp(&[0x12; 32]), rlp(&[0x13; 20])];
    fields.push(rlp(state_root));
    fields.extend([rlp(&[0x14; 32]), rlp(&[0x15; 32]), rlp(&[0x16; 256])]);
    rlp_list(&fields)
}

fn compress(point: &[u8; 96]) -> [u8; 48] {
    let mut key: [u8; 48] = part(point, 0);
    let larger = part::<4>(point, 48) > HALF_P_START;
    key[0] |= if larger { 0xa0 } else { 0x80 };
    key
}

/// A Merkle-Patricia trie, built in one go.
pub struct Trie {
    e: Env,
    /// By hashed key.
    entries: Vec<([u8; 32], Vec<u8>)>,
}

impl Trie {
    /// The storage of a contract: slots and their words.
    pub fn new(e: &Env, slots: &[([u8; 32], [u8; 32])]) -> Self {
        let entries = slots.iter().map(|(slot, word)| {
            let start = word.iter().position(|b| *b != 0).unwrap_or(32);
            (slot.to_vec(), rlp(&word[start..]))
        });
        Self::of(e, entries.collect())
    }

    /// Any keys and values.
    pub fn of(e: &Env, entries: Vec<(Vec<u8>, Vec<u8>)>) -> Self {
        let mut entries: Vec<_> = entries
            .into_iter()
            .map(|(key, value)| (keccak(e, &key), value))
            .collect();
        entries.sort();
        Self {
            e: e.clone(),
            entries,
        }
    }

    /// Its root hash.
    pub fn root(&self) -> [u8; 32] {
        keccak(&self.e, &self.node(&self.entries, 0, None, &mut Vec::new()))
    }

    /// The proof of `key`, in the contract's encoding.
    pub fn proof(&self, key: &[u8]) -> Vec<u8> {
        let mut path = Vec::new();
        let key = keccak(&self.e, key);
        self.node(&self.entries, 0, Some(&key), &mut path);
        let mut out = vec![path.len() as u8];
        for node in path.iter().rev() {
            out.extend_from_slice(&(node.len() as u16).to_be_bytes());
            out.extend_from_slice(node);
        }
        out
    }

    /// The node of `entries`, which share their first `depth` digits. Adds
    /// the nodes on the way to `key` to `path`, deepest first.
    fn node(
        &self,
        entries: &[([u8; 32], Vec<u8>)],
        depth: usize,
        key: Option<&[u8; 32]>,
        path: &mut Vec<Vec<u8>>,
    ) -> Vec<u8> {
        let shared = (depth..64)
            .take_while(|i| {
                entries
                    .iter()
                    .all(|(k, _)| digit(k, *i) == digit(&entries[0].0, *i))
            })
            .count();
        let node = if entries.len() == 1 {
            rlp_list(&[
                rlp(&encode_path(&entries[0].0, depth, 64, true)),
                rlp(&entries[0].1),
            ])
        } else if shared > 0 {
            let child = self.node(entries, depth + shared, key, path);
            let digits = encode_path(&entries[0].0, depth, depth + shared, false);
            rlp_list(&[rlp(&digits), rlp(&keccak(&self.e, &child))])
        } else {
            let mut items = Vec::new();
            for d in 0..16 {
                let below: Vec<_> = entries
                    .iter()
                    .filter(|(k, _)| digit(k, depth) == d)
                    .cloned()
                    .collect();
                items.push(if below.is_empty() {
                    rlp(&[])
                } else {
                    let key = key.filter(|k| digit(k, depth) == d);
                    rlp(&keccak(&self.e, &self.node(&below, depth + 1, key, path)))
                });
            }
            items.push(rlp(&[]));
            rlp_list(&items)
        };
        if key.is_some() {
            path.push(node.clone());
        }
        node
    }
}

fn digit(bytes: &[u8; 32], i: usize) -> u8 {
    if i.is_multiple_of(2) {
        bytes[i / 2] >> 4
    } else {
        bytes[i / 2] & 15
    }
}

fn encode_path(key: &[u8; 32], from: usize, to: usize, leaf: bool) -> Vec<u8> {
    let odd = (to - from) % 2 == 1;
    let mut digits = vec![u8::from(leaf) * 2 + u8::from(odd)];
    if !odd {
        digits.push(0);
    }
    digits.extend((from..to).map(|i| digit(key, i)));
    digits.chunks(2).map(|d| d[0] << 4 | d[1]).collect()
}

/// One RLP string.
fn rlp(bytes: &[u8]) -> Vec<u8> {
    match bytes {
        [byte] if *byte < 0x80 => vec![*byte],
        _ => with_length(0x80, bytes),
    }
}

/// One RLP list of encoded items.
fn rlp_list(items: &[Vec<u8>]) -> Vec<u8> {
    with_length(0xc0, &items.concat())
}

fn with_length(kind: u8, bytes: &[u8]) -> Vec<u8> {
    let len = bytes.len();
    let mut out = match len {
        0..56 => vec![kind + len as u8],
        56..256 => vec![kind + 56, len as u8],
        _ => vec![kind + 57, (len >> 8) as u8, len as u8],
    };
    out.extend_from_slice(bytes);
    out
}
