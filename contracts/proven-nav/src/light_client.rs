//! The Ethereum side of the proof, up to the state root: the sync committee's
//! signature, the finalized block and the way into its body.
//!
//! This follows the light client of Ethereum's consensus specification
//! (`specs/electra/light-client/sync-protocol.md`), with stricter rules where
//! the specification leaves a choice: at least two thirds of the committee,
//! only finalized blocks, and only a committee already known.
//!
//! SSZ, Ethereum's serialization, commits to a structure with a binary tree of
//! SHA-256 hashes. A field sits at a fixed place in that tree, given here by
//! its depth and its index, so a short list of hashes proves it.

use soroban_sdk::{
    contracttype,
    crypto::bls12_381::{Bls12381G1Affine, Bls12381G2Affine},
    vec, Bytes, BytesN, Env, Vec,
};

use crate::{Committee, ProvenNavConfig, ProvenNavError};

/// Validators in a sync committee.
pub const COMMITTEE_SIZE: u32 = 512;
/// Fewest signatures accepted: two thirds of the committee, rounded up.
pub const MIN_SIGNERS: u32 = 342;
/// Slots a committee is in office: 256 epochs of 32 slots, about 27 hours.
pub const SLOTS_PER_PERIOD: u64 = 8_192;
/// Seconds between two slots.
pub const SECONDS_PER_SLOT: u64 = 12;

/// Bytes of a compressed public key, and of one coordinate.
const KEY: usize = 48;
/// Keys hashed per copy out of the host.
const CHUNK: usize = 32;
/// `finalized_checkpoint.root` in the state: depth 7.
const FINALIZED_INDEX: usize = 41;
/// `next_sync_committee` in the state: depth 6.
const NEXT_COMMITTEE_INDEX: usize = 23;
/// `execution_payload.state_root` in the block's body: field 9 of the body
/// (depth 4), then field 2 of the payload (depth 5).
const STATE_ROOT_INDEX: usize = 9 * 32 + 2;
/// `DOMAIN_SYNC_COMMITTEE`: separates these signatures from all others.
const SYNC_COMMITTEE_DOMAIN: u8 = 7;
/// Ethereum's signature scheme.
const DST: &[u8] = b"BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_";

/// Flags in the first byte of a compressed key.
const COMPRESSED: u8 = 0x80;
const INFINITY: u8 = 0x40;
const LARGER_Y: u8 = 0x20;
const FLAGS: u8 = COMPRESSED | INFINITY | LARGER_Y;

/// The opposite of the generator of G1, uncompressed.
const MINUS_G1: [u8; 96] = [
    0x17, 0xf1, 0xd3, 0xa7, 0x31, 0x97, 0xd7, 0x94, 0x26, 0x95, 0x63, 0x8c, 0x4f, 0xa9, 0xac, 0x0f,
    0xc3, 0x68, 0x8c, 0x4f, 0x97, 0x74, 0xb9, 0x05, 0xa1, 0x4e, 0x3a, 0x3f, 0x17, 0x1b, 0xac, 0x58,
    0x6c, 0x55, 0xe8, 0x3f, 0xf9, 0x7a, 0x1a, 0xef, 0xfb, 0x3a, 0xf0, 0x0a, 0xdb, 0x22, 0xc6, 0xbb,
    0x11, 0x4d, 0x1d, 0x68, 0x55, 0xd5, 0x45, 0xa8, 0xaa, 0x7d, 0x76, 0xc8, 0xcf, 0x2e, 0x21, 0xf2,
    0x67, 0x81, 0x6a, 0xef, 0x1d, 0xb5, 0x07, 0xc9, 0x66, 0x55, 0xb9, 0xd5, 0xca, 0xac, 0x42, 0x36,
    0x4e, 0x6f, 0x38, 0xba, 0x0e, 0xcb, 0x75, 0x1b, 0xad, 0x54, 0xdc, 0xd6, 0xb9, 0x39, 0xc2, 0xca,
];
/// `(p - 1) / 2`, with `p` the field's prime. Of the two `y` a key may have,
/// the larger one is above it.
const HALF_P: [u8; KEY] = [
    0x0d, 0x00, 0x88, 0xf5, 0x1c, 0xbf, 0xf3, 0x4d, 0x25, 0x8d, 0xd3, 0xdb, 0x21, 0xa5, 0xd6, 0x6b,
    0xb2, 0x3b, 0xa5, 0xc2, 0x79, 0xc2, 0x89, 0x5f, 0xb3, 0x98, 0x69, 0x50, 0x7b, 0x58, 0x7b, 0x12,
    0x0f, 0x55, 0xff, 0xff, 0x58, 0xa9, 0xff, 0xff, 0xdc, 0xff, 0x7f, 0xff, 0xff, 0xff, 0xd5, 0x55,
];

/// A finalized Ethereum block and the signature that vouches for it, as the
/// light client API of an Ethereum node gives them.
///
/// Two headers are involved: the committee signs the most recent one, whose
/// state names the finalized one.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignedBlock {
    /// The committee's 512 public keys, compressed (48 bytes each), in order.
    pub keys: Bytes,
    /// The `y` coordinate (48 bytes) of the key of each validator that did
    /// **not** sign, in order. A compressed key leaves it out, and computing
    /// it here would cost more than the rest of the proof.
    pub absent: Bytes,
    /// The sum of the 512 keys, uncompressed. The committee's hash covers it.
    pub aggregate: BytesN<96>,
    /// Who signed: bit `i % 8` of byte `i / 8` for validator `i`.
    pub participation: BytesN<64>,
    /// The aggregate signature, uncompressed.
    pub signature: BytesN<192>,
    /// The version of Ethereum's rules the signature was made under. The
    /// committee signs it too.
    pub fork_version: BytesN<4>,
    /// The signed header: slot, proposer, parent root, state root and body
    /// root, 32 bytes each.
    pub attested: BytesN<160>,
    /// The finalized header, in the same form.
    pub finalized: BytesN<160>,
    /// The seven hashes that lead from the finalized header to the state of
    /// the signed one.
    pub finality_branch: BytesN<224>,
}

/// What [`verify`] established.
pub(crate) struct CheckedBlock {
    /// Slot of the signed header.
    attested_slot: u64,
    /// State root of the signed header.
    attested_state: [u8; 32],
    /// Slot of the finalized header.
    pub finalized_slot: u64,
    /// Body root of the finalized header.
    finalized_body: [u8; 32],
    /// Validators that signed.
    pub signers: u32,
}

/// Checks that a known committee signed `block.attested`, and that this
/// header's state names `block.finalized` as final.
pub(crate) fn verify(
    e: &Env,
    config: &ProvenNavConfig,
    committees: &Vec<Committee>,
    block: &SignedBlock,
) -> Result<CheckedBlock, ProvenNavError> {
    let attested = Header(block.attested.to_array());
    let finalized = Header(block.finalized.to_array());
    let attested_slot = attested.slot();
    if attested_slot >= config.until_slot {
        return Err(ProvenNavError::FormatEnded);
    }

    // The header of slot `n` is signed in slot `n + 1` or later. The
    // committee of slot `n + 1` must have signed it: a committee that has left
    // office cannot sign newer blocks.
    let period = (attested_slot + 1) / SLOTS_PER_PERIOD;
    let committee = committees
        .iter()
        .find(|c| c.period == period)
        .ok_or(ProvenNavError::UnknownCommittee)?;
    let (key, signers) = signers_key(e, block, &committee.root)?;

    let message = signing_root(e, config, block, &attested);
    let bls = e.crypto().bls12_381();
    let hash = bls.hash_to_g2(&Bytes::from_array(e, &message), &Bytes::from_slice(e, DST));
    let signed = bls.pairing_check(
        vec![e, key, Bls12381G1Affine::from_array(e, &MINUS_G1)],
        vec![
            e,
            hash,
            Bls12381G2Affine::from_bytes(block.signature.clone()),
        ],
    );
    if !signed {
        return Err(ProvenNavError::BadSignature);
    }

    let branch = block.finality_branch.to_array();
    if root_from(e, finalized.root(e), &branch, FINALIZED_INDEX) != attested.state_root() {
        return Err(ProvenNavError::NotFinalized);
    }
    Ok(CheckedBlock {
        attested_slot,
        attested_state: attested.state_root(),
        finalized_slot: finalized.slot(),
        finalized_body: finalized.body_root(),
        signers,
    })
}

/// Checks that `next` is the committee after the one of the signed block, and
/// returns its period.
pub(crate) fn proves_next(
    e: &Env,
    block: &CheckedBlock,
    next: &BytesN<32>,
    branch: &BytesN<192>,
) -> Result<u64, ProvenNavError> {
    // The next committee is fixed for a whole period, so a block finalized in
    // that period settles it.
    let period = block.attested_slot / SLOTS_PER_PERIOD;
    if block.finalized_slot / SLOTS_PER_PERIOD != period {
        return Err(ProvenNavError::NotFinalized);
    }
    let root = root_from(e, next.to_array(), &branch.to_array(), NEXT_COMMITTEE_INDEX);
    if root != block.attested_state {
        return Err(ProvenNavError::NotInBlock);
    }
    Ok(period + 1)
}

/// Checks that `state` is the root of Ethereum's state in the finalized block.
pub(crate) fn proves_state(
    e: &Env,
    block: &CheckedBlock,
    state: &BytesN<32>,
    branch: &BytesN<288>,
) -> Result<(), ProvenNavError> {
    let root = root_from(e, state.to_array(), &branch.to_array(), STATE_ROOT_INDEX);
    if root != block.finalized_body {
        return Err(ProvenNavError::NotInBlock);
    }
    Ok(())
}

/// The sum of the public keys that signed, and their number.
///
/// The keys must be those of the committee whose root is `committee`. Most of
/// it signs, so the sum starts from the key of the whole committee and takes
/// the few absent keys out.
fn signers_key(
    e: &Env,
    block: &SignedBlock,
    committee: &BytesN<32>,
) -> Result<(Bls12381G1Affine, u32), ProvenNavError> {
    let participation = block.participation.to_array();
    let signers: u32 = participation.iter().map(|byte| byte.count_ones()).sum();
    if signers < MIN_SIGNERS {
        return Err(ProvenNavError::TooFewSigners);
    }
    let absent = COMMITTEE_SIZE - signers;
    if block.keys.len() != COMMITTEE_SIZE * KEY as u32 || block.absent.len() != absent * KEY as u32
    {
        return Err(ProvenNavError::Malformed);
    }

    let bls = e.crypto().bls12_381();
    let mut missing: Option<Bls12381G1Affine> = None;
    let mut next_y = 0;
    let mut tree = Tree::new();
    let mut chunk = [0; CHUNK * KEY];
    for start in (0..COMMITTEE_SIZE as usize).step_by(CHUNK) {
        let from = (start * KEY) as u32;
        block
            .keys
            .slice(from..from + chunk.len() as u32)
            .copy_into_slice(&mut chunk);
        for (j, key) in chunk.as_chunks::<KEY>().0.iter().enumerate() {
            tree.push(e, key_leaf(e, key));
            let i = start + j;
            if participation[i / 8] >> (i % 8) & 1 == 0 {
                let mut y = [0; KEY];
                block
                    .absent
                    .slice(next_y..next_y + KEY as u32)
                    .copy_into_slice(&mut y);
                next_y += KEY as u32;
                let key = decompress(e, key, &y)?;
                missing = Some(match missing {
                    Some(sum) => bls.g1_add(&sum, &key),
                    None => key,
                });
            }
        }
    }

    let aggregate = block.aggregate.to_array();
    let compressed = compress(&aggregate)?;
    let root = hash_pair(e, &tree.root(), &key_leaf(e, &compressed));
    if root != committee.to_array() {
        return Err(ProvenNavError::WrongCommittee);
    }
    let all = Bls12381G1Affine::from_array(e, &aggregate);
    let key = match missing {
        Some(sum) => bls.g1_add(&all, &-sum),
        None => all,
    };
    Ok((key, signers))
}

/// The point whose compressed form is `key` and whose `y` coordinate is `y`.
/// The host checks that it is on the curve, so only the right `y` works.
fn decompress(e: &Env, key: &[u8; KEY], y: &[u8; KEY]) -> Result<Bls12381G1Affine, ProvenNavError> {
    let larger = key[0] & LARGER_Y != 0;
    if key[0] & (COMPRESSED | INFINITY) != COMPRESSED || larger != (*y > HALF_P) {
        return Err(ProvenNavError::Malformed);
    }
    let mut point = [0; 2 * KEY];
    point[..KEY].copy_from_slice(key);
    point[0] &= !FLAGS;
    point[KEY..].copy_from_slice(y);
    Ok(Bls12381G1Affine::from_array(e, &point))
}

/// The compressed form of an uncompressed point.
fn compress(point: &[u8; 2 * KEY]) -> Result<[u8; KEY], ProvenNavError> {
    if point[0] & FLAGS != 0 {
        return Err(ProvenNavError::Malformed);
    }
    let mut key: [u8; KEY] = part(point, 0);
    key[0] |= COMPRESSED;
    if part::<KEY>(point, KEY) > HALF_P {
        key[0] |= LARGER_Y;
    }
    Ok(key)
}

/// What the committee signs for a header: its hash, mixed with the network and
/// the version of the rules.
fn signing_root(
    e: &Env,
    config: &ProvenNavConfig,
    block: &SignedBlock,
    header: &Header,
) -> [u8; 32] {
    let mut version = [0; 32];
    version[..4].copy_from_slice(&block.fork_version.to_array());
    let network = hash_pair(e, &version, &config.genesis_validators_root.to_array());
    let mut domain = [0; 32];
    domain[0] = SYNC_COMMITTEE_DOMAIN;
    domain[4..].copy_from_slice(&network[..28]);
    hash_pair(e, &header.root(e), &domain)
}

/// A beacon block header: slot, proposer, parent root, state root, body root.
struct Header([u8; 160]);

impl Header {
    /// Its slot, a little-endian integer.
    fn slot(&self) -> u64 {
        u64::from_le_bytes(part(&self.0, 0))
    }

    fn state_root(&self) -> [u8; 32] {
        part(&self.0, 96)
    }

    fn body_root(&self) -> [u8; 32] {
        part(&self.0, 128)
    }

    /// Its hash tree root: five fields, then three empty places.
    fn root(&self, e: &Env) -> [u8; 32] {
        let mut tree = Tree::new();
        for i in 0..5 {
            tree.push(e, part(&self.0, i * 32));
        }
        for _ in 5..8 {
            tree.push(e, [0; 32]);
        }
        tree.root()
    }
}

/// The root of a binary hash tree, computed as its leaves arrive. The number
/// of leaves must be a power of two, at most [`COMMITTEE_SIZE`].
struct Tree {
    /// `nodes[level]`: the last finished left subtree of `2^level` leaves.
    nodes: [[u8; 32]; 10],
    leaves: usize,
}

impl Tree {
    fn new() -> Self {
        Self {
            nodes: [[0; 32]; 10],
            leaves: 0,
        }
    }

    fn push(&mut self, e: &Env, leaf: [u8; 32]) {
        let mut node = leaf;
        let mut level = 0;
        while self.leaves >> level & 1 == 1 {
            node = hash_pair(e, &self.nodes[level], &node);
            level += 1;
        }
        self.nodes[level] = node;
        self.leaves += 1;
    }

    fn root(&self) -> [u8; 32] {
        self.nodes[self.leaves.trailing_zeros() as usize]
    }
}

/// The hash of one compressed key: 48 bytes, padded to 64.
fn key_leaf(e: &Env, key: &[u8; KEY]) -> [u8; 32] {
    let mut padded = [0; 64];
    padded[..KEY].copy_from_slice(key);
    sha256(e, &padded)
}

/// The root reached from `leaf`, at place `index`, through `branch`.
fn root_from(e: &Env, leaf: [u8; 32], branch: &[u8], index: usize) -> [u8; 32] {
    let mut node = leaf;
    for (level, sibling) in branch.as_chunks::<32>().0.iter().enumerate() {
        node = if index >> level & 1 == 1 {
            hash_pair(e, sibling, &node)
        } else {
            hash_pair(e, &node, sibling)
        };
    }
    node
}

fn hash_pair(e: &Env, left: &[u8; 32], right: &[u8; 32]) -> [u8; 32] {
    let mut both = [0; 64];
    both[..32].copy_from_slice(left);
    both[32..].copy_from_slice(right);
    sha256(e, &both)
}

fn sha256(e: &Env, data: &[u8; 64]) -> [u8; 32] {
    e.crypto().sha256(&Bytes::from_array(e, data)).to_array()
}

/// `N` bytes of `bytes` from `at`. Only called with constant places inside
/// arrays of a fixed size.
pub(crate) fn part<const N: usize>(bytes: &[u8], at: usize) -> [u8; N] {
    let mut out = [0; N];
    out.copy_from_slice(&bytes[at..at + N]);
    out
}
