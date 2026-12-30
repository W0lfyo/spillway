//! # Proven NAV
//!
//! A fund's official net asset value (NAV) per share, taken from Ethereum
//! and **proven** to this contract. It is served through SEP-40
//! ([`sep40::PriceFeedTrait`]), so a Spillway vault reads it like any feed.
//!
//! Chainlink publishes the NAV of Spiko's funds on Ethereum. No oracle
//! publishes it on Stellar. Instead of a key that copies the number, this
//! contract checks a proof, in four steps:
//!
//! 1. **Who signs for Ethereum now.** The contract knows the hash of the
//!    current sync committee: 512 validators drawn at random, replaced about
//!    every 27 hours. The committee in office proves the next one
//!    ([`ProvenNav::advance`]).
//! 2. **Their signature.** At least two thirds of the committee signed an
//!    Ethereum block header (one BLS12-381 aggregate signature).
//! 3. **The state behind it.** That header names a finalized block, and this
//!    block names an execution block, whose header has the root hash of
//!    Ethereum's whole state.
//! 4. **The price in that state.** A Merkle proof leads from the root hash to
//!    the feed's own storage: its current aggregator, its last round, and
//!    the price of that round.
//!
//! The block must also be recent ([`MAX_BLOCK_AGE`]).
//!
//! ## Trust
//!
//! - **Nobody has a key here.** There is no admin, no publisher and no
//!   upgrade. Anyone may bring a proof ([`ProvenNav::update`]), and a proof
//!   with one unit changed fails.
//! - It proves that Chainlink's contract holds this price in a finalized
//!   Ethereum block. It does not prove that the price is right: that is still
//!   Spiko's and Chainlink's word.
//! - Whoever deploys the contract chooses the first committee. It is public:
//!   anyone can compare it with an Ethereum node.
//! - Sync committee members lose no stake for a false signature. Forging a
//!   price takes the keys of 342 of the 512 validators, not of one publisher.
//!
//! ## When it stops
//!
//! Ethereum's Glamsterdam upgrade moves the fields these proofs go through.
//! The contract knows where they are before it and since, and goes on. It does
//! not know the upgrade after that one, which has no date yet: validators
//! sign the version of the rules, so their signatures will fail here. It also
//! refuses a feed or an aggregator whose code changed. In both cases no new
//! price arrives and the vault's own age limit closes its exits.
//!
//! See `docs/decisions/0013-proven-nav.md`.
#![no_std]

mod chainlink;
mod light_client;
#[cfg(any(test, feature = "testutils"))]
pub mod mini;
mod trie;

pub use light_client::{
    SignedBlock, COMMITTEE_SIZE, MIN_SIGNERS, SECONDS_PER_SLOT, SLOTS_PER_PERIOD,
};

use sep40::{Asset, PriceData, PriceFeedTrait};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Bytes, BytesN, Env, Vec,
};

/// Number of decimals of every price served, as on the other feeds here.
pub const DECIMALS: u32 = 7;
/// Expected interval between two NAVs: one day, in seconds.
pub const RESOLUTION: u32 = 86_400;
/// Number of prices kept.
pub const MAX_HISTORY: u32 = 30;
/// Number of committees kept: the one in office and the next one. Older ones
/// are forgotten, so that their keys no longer count.
pub const MAX_COMMITTEES: u32 = 2;
/// Oldest block a price is read from, in seconds: the time a committee is in
/// office. It does not bound `advance`: when nobody brings the next committee,
/// those of the last one known keep the power to name it (decision 0013).
pub const MAX_BLOCK_AGE: u64 = SLOTS_PER_PERIOD * SECONDS_PER_SLOT;

/// About 30 days of ledgers at 5 seconds per ledger.
const TTL_EXTEND: u32 = 30 * 17_280;
/// Extend an entry when fewer than about 29 days remain.
const TTL_THRESHOLD: u32 = TTL_EXTEND - 17_280;

/// Errors returned by the contract. Each one names the step that failed.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum ProvenNavError {
    /// A setting is out of bounds, or missing.
    InvalidParameter = 1,
    /// A part of the proof has the wrong length or encoding.
    Malformed = 2,
    /// The contract does not know the committee of this block. An
    /// [`ProvenNav::advance`] is missing, or the block is too old.
    UnknownCommittee = 3,
    /// These are not the public keys of the committee.
    WrongCommittee = 4,
    /// Fewer than two thirds of the committee signed.
    TooFewSigners = 5,
    /// The committee did not sign this block.
    BadSignature = 6,
    /// The signed block does not say that the other one is final.
    NotFinalized = 7,
    /// The block is older than [`MAX_BLOCK_AGE`] or dated after this ledger,
    /// or the price is dated after its block.
    OutOfDate = 8,
    /// This header, or this committee, is not the one the block names.
    NotInBlock = 9,
    /// This price is not in Ethereum's state.
    NotInState = 10,
    /// The feed, or its aggregator, no longer runs the code this contract
    /// knows how to read.
    UnknownCode = 11,
    /// The contract already has this price, or a later one.
    NotNewer = 12,
    /// The contract already knows the next committee.
    CommitteeKnown = 13,
}

/// What the contract is bound to, fixed at construction.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProvenNavConfig {
    /// The Stellar token priced: `Asset::Stellar(fund)`.
    pub fund: Address,
    /// The asset prices are quoted in, for example `Asset::Other("USD")`.
    pub base: Asset,
    /// Chainlink's feed (its proxy) on Ethereum.
    pub feed: BytesN<20>,
    /// Keccak-256 of the feed's code.
    pub feed_code: BytesN<32>,
    /// Keccak-256 of the code of the aggregator behind the feed.
    pub aggregator_code: BytesN<32>,
    /// Decimals of the feed's price, at most [`DECIMALS`].
    pub feed_decimals: u32,
    /// Names the Ethereum network: a signature made on another network
    /// fails.
    pub genesis_validators_root: BytesN<32>,
    /// When slot 0 of that network was, in Unix seconds: it dates the blocks.
    pub genesis_time: u64,
    /// First slot of Ethereum's Glamsterdam upgrade, which moves the fields
    /// the proofs go through.
    pub glamsterdam_slot: u64,
    /// The version of Ethereum's rules before Glamsterdam. Validators sign it.
    pub version_before: BytesN<4>,
    /// The version since.
    pub version_since: BytesN<4>,
}

/// The way from a finalized block to the price, as Ethereum nodes give it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceProof {
    /// Header of the execution block that the finalized block names, encoded
    /// as Ethereum hashes it (RLP).
    pub header: Bytes,
    /// The hashes that lead from the hash of `header` to the finalized
    /// block's body root: nine, or eleven since Glamsterdam.
    pub header_branch: Bytes,
    /// Trie nodes, in order: the feed's account, its current aggregator, the
    /// aggregator's account, its last round, the price of that round. Each
    /// list starts with its number of nodes (1 byte), each node with its
    /// length (2 bytes, big endian).
    pub nodes: Bytes,
}

/// How the latest price was proven.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProofRecord {
    /// The price, with [`DECIMALS`] decimals.
    pub price: i128,
    /// When Chainlink wrote it on Ethereum, in Unix seconds.
    pub timestamp: u64,
    /// Slot of the finalized Ethereum block it was read in.
    pub slot: u64,
    /// Validators of the 512 that signed.
    pub signers: u32,
    /// Ledger timestamp of the proof.
    pub proven_at: u64,
}

/// One sync committee.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Committee {
    /// Its period: the slot divided by [`SLOTS_PER_PERIOD`].
    pub period: u64,
    /// Its hash tree root, which commits to its 512 public keys.
    pub root: BytesN<32>,
}

/// Storage keys.
#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// [`ProvenNavConfig`] (instance).
    Config,
    /// The committees known, oldest first (instance).
    Committees,
    /// The [`ProofRecord`] of the latest price (instance).
    Proof,
    /// The prices, oldest first (persistent).
    History,
}

/// Emitted for every new price.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NavProven {
    /// The Stellar token priced.
    #[topic]
    pub fund: Address,
    /// The price, with [`DECIMALS`] decimals.
    pub price: i128,
    /// When Chainlink wrote it on Ethereum.
    pub timestamp: u64,
    /// Slot of the finalized Ethereum block it was read in.
    pub slot: u64,
    /// Validators of the 512 that signed.
    pub signers: u32,
}

/// Emitted when a committee proves the next one.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CommitteeAdvanced {
    /// Period of the new committee.
    #[topic]
    pub period: u64,
    /// Its hash tree root.
    pub root: BytesN<32>,
    /// Validators of the 512 in office that signed.
    pub signers: u32,
}

/// The proven NAV feed.
#[contract]
pub struct ProvenNav;

#[contractimpl]
impl ProvenNav {
    /// Binds the contract, for life, to one feed on Ethereum and one fund on
    /// Stellar, and gives it the first committee it trusts.
    ///
    /// # Errors
    ///
    /// [`ProvenNavError::InvalidParameter`] when the feed has more than
    /// [`DECIMALS`] decimals.
    pub fn __constructor(e: &Env, config: ProvenNavConfig, committee: Committee) {
        if config.feed_decimals > DECIMALS {
            panic_with_error!(e, ProvenNavError::InvalidParameter);
        }
        let storage = e.storage().instance();
        storage.set(&DataKey::Config, &config);
        storage.set(&DataKey::Committees, &Vec::from_array(e, [committee]));
    }

    /// Brings the feed's latest price from Ethereum. Anyone can call it.
    /// Returns the price, with [`DECIMALS`] decimals.
    ///
    /// `block` is a finalized Ethereum block signed by a committee the
    /// contract knows, `proof` the way from that block to the price. Emits
    /// [`NavProven`].
    ///
    /// # Errors
    ///
    /// - Those of a block that is not proven, from
    ///   [`ProvenNavError::Malformed`] to [`ProvenNavError::NotFinalized`].
    /// - [`ProvenNavError::NotInBlock`] when the header is another block's.
    /// - [`ProvenNavError::NotInState`] when the price is not in that state.
    /// - [`ProvenNavError::UnknownCode`] when the feed changed its code.
    /// - [`ProvenNavError::OutOfDate`] when the block is not a recent one.
    /// - [`ProvenNavError::NotNewer`] when the contract has this price, or a
    ///   later one.
    pub fn update(e: &Env, block: SignedBlock, proof: PriceProof) -> i128 {
        let config = Self::config(e);
        let proven = Self::prove(e, &config, &block, &proof)
            .unwrap_or_else(|error| panic_with_error!(e, error));

        let mut history = Self::history(e);
        if history
            .last()
            .is_some_and(|last| proven.timestamp <= last.timestamp)
        {
            panic_with_error!(e, ProvenNavError::NotNewer);
        }
        history.push_back(PriceData {
            price: proven.price,
            timestamp: proven.timestamp,
        });
        while history.len() > MAX_HISTORY {
            history.pop_front();
        }
        e.storage().persistent().set(&DataKey::History, &history);
        e.storage().instance().set(&DataKey::Proof, &proven);
        bump(e);

        NavProven {
            fund: config.fund,
            price: proven.price,
            timestamp: proven.timestamp,
            slot: proven.slot,
            signers: proven.signers,
        }
        .publish(e);
        proven.price
    }

    /// Learns the next committee from the one in office. Anyone can call it,
    /// once per period of about 27 hours. After a longer pause, one call per
    /// period missed brings the contract up to date. Returns the new period.
    ///
    /// `block` is a finalized block of the period in office, `next` the hash
    /// tree root of the next committee, and `branch` the hashes that lead from
    /// it to the state of the signed block: six, or eleven since Glamsterdam.
    /// Emits [`CommitteeAdvanced`].
    ///
    /// # Errors
    ///
    /// - Those of a block that is not proven, from
    ///   [`ProvenNavError::Malformed`] to [`ProvenNavError::NotFinalized`].
    /// - [`ProvenNavError::NotFinalized`] when the finalized block is from an
    ///   earlier period than the signed one.
    /// - [`ProvenNavError::NotInBlock`] when `next` is not the next committee.
    /// - [`ProvenNavError::CommitteeKnown`] when the contract knows it.
    pub fn advance(e: &Env, block: SignedBlock, next: BytesN<32>, branch: Bytes) -> u64 {
        let config = Self::config(e);
        let mut committees = Self::committees(e);
        let checked = light_client::verify(e, &config, &committees, &block)
            .unwrap_or_else(|error| panic_with_error!(e, error));
        let period = light_client::proves_next(e, &config, &checked, &next, &branch)
            .unwrap_or_else(|error| panic_with_error!(e, error));
        if committees.last().is_some_and(|c| c.period >= period) {
            panic_with_error!(e, ProvenNavError::CommitteeKnown);
        }
        committees.push_back(Committee {
            period,
            root: next.clone(),
        });
        while committees.len() > MAX_COMMITTEES {
            committees.pop_front();
        }
        e.storage()
            .instance()
            .set(&DataKey::Committees, &committees);
        bump(e);

        CommitteeAdvanced {
            period,
            root: next,
            signers: checked.signers,
        }
        .publish(e);
        period
    }

    // ---------------------------------------------------------------- views

    /// Checks a proof exactly as [`ProvenNav::update`] does and returns what
    /// it proves, without storing it. A price the contract already has passes
    /// too.
    ///
    /// # Errors
    ///
    /// Those of [`ProvenNav::update`], except [`ProvenNavError::NotNewer`].
    pub fn check(e: &Env, block: SignedBlock, proof: PriceProof) -> ProofRecord {
        Self::prove(e, &Self::config(e), &block, &proof)
            .unwrap_or_else(|error| panic_with_error!(e, error))
    }

    /// How the latest price was proven, if there is one.
    pub fn last_proof(e: &Env) -> Option<ProofRecord> {
        e.storage().instance().get(&DataKey::Proof)
    }

    /// The committees the contract knows, oldest first.
    pub fn committees(e: &Env) -> Vec<Committee> {
        e.storage()
            .instance()
            .get(&DataKey::Committees)
            .unwrap_or_else(|| Vec::new(e))
    }

    /// What the contract is bound to.
    pub fn config(e: &Env) -> ProvenNavConfig {
        e.storage()
            .instance()
            .get(&DataKey::Config)
            .unwrap_or_else(|| panic_with_error!(e, ProvenNavError::InvalidParameter))
    }

    /// Steps 1 to 4: the block, its state, then the price in that state.
    fn prove(
        e: &Env,
        config: &ProvenNavConfig,
        block: &SignedBlock,
        proof: &PriceProof,
    ) -> Result<ProofRecord, ProvenNavError> {
        let checked = light_client::verify(e, config, &Self::committees(e), block)?;
        let state =
            light_client::state_root(e, config, &checked, &proof.header, &proof.header_branch)?;
        let round = chainlink::latest_round(e, config, &state, &proof.nodes)?;
        let now = e.ledger().timestamp();
        let block_time = checked
            .finalized_slot
            .saturating_mul(SECONDS_PER_SLOT)
            .saturating_add(config.genesis_time);
        let recent = now
            .checked_sub(block_time)
            .is_some_and(|age| age <= MAX_BLOCK_AGE);
        if !recent || round.updated_at > block_time {
            return Err(ProvenNavError::OutOfDate);
        }
        let price = 10_i128
            .checked_pow(DECIMALS - config.feed_decimals)
            .and_then(|scale| round.answer.checked_mul(scale))
            .ok_or(ProvenNavError::NotInState)?;
        Ok(ProofRecord {
            price,
            timestamp: round.updated_at,
            slot: checked.finalized_slot,
            signers: checked.signers,
            proven_at: now,
        })
    }

    fn history(e: &Env) -> Vec<PriceData> {
        e.storage()
            .persistent()
            .get(&DataKey::History)
            .unwrap_or_else(|| Vec::new(e))
    }

    /// The prices of `asset`: none for another asset than the fund.
    fn history_of(e: &Env, asset: &Asset) -> Vec<PriceData> {
        if *asset == Asset::Stellar(Self::config(e).fund) {
            Self::history(e)
        } else {
            Vec::new(e)
        }
    }
}

#[contractimpl]
impl PriceFeedTrait for ProvenNav {
    /// The asset all prices are quoted in.
    fn base(env: Env) -> Asset {
        Self::config(&env).base
    }

    /// The fund, the only asset priced.
    fn assets(env: Env) -> Vec<Asset> {
        Vec::from_array(&env, [Asset::Stellar(Self::config(&env).fund)])
    }

    /// Always [`DECIMALS`].
    fn decimals(_env: Env) -> u32 {
        DECIMALS
    }

    /// Always [`RESOLUTION`] (one day).
    fn resolution(_env: Env) -> u32 {
        RESOLUTION
    }

    /// The price Chainlink wrote exactly at `timestamp`, if it was proven and
    /// is still in the history.
    fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData> {
        Self::history_of(&env, &asset)
            .iter()
            .find(|p| p.timestamp == timestamp)
    }

    /// The last `records` prices, most recent first. `None` without a price.
    fn prices(env: Env, asset: Asset, records: u32) -> Option<Vec<PriceData>> {
        let history = Self::history_of(&env, &asset);
        if history.is_empty() {
            return None;
        }
        let mut out = Vec::new(&env);
        for p in history.iter().rev().take(records as usize) {
            out.push_back(p);
        }
        Some(out)
    }

    /// The most recent price, if any. Its timestamp is the moment Chainlink
    /// wrote it on Ethereum, not the moment of the proof.
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        Self::history_of(&env, &asset).last()
    }
}

/// Extends the contract's own entries.
fn bump(e: &Env) {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    if e.storage().persistent().has(&DataKey::History) {
        e.storage()
            .persistent()
            .extend_ttl(&DataKey::History, TTL_THRESHOLD, TTL_EXTEND);
    }
}

#[cfg(test)]
mod recorded_test;
#[cfg(test)]
mod test;
