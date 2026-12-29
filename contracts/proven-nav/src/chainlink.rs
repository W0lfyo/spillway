//! Where a Chainlink feed keeps its latest price in Ethereum's state.
//!
//! A feed is a proxy (`EACAggregatorProxy`) in front of the aggregator that
//! receives the prices (`AccessControlledOCR2Aggregator`). The places below
//! are those of their published source code:
//!
//! | Contract | Slot | Content |
//! |---|---|---|
//! | proxy | 2 | the current aggregator's address |
//! | aggregator | 11 | the number of the last round |
//! | aggregator | 12 (mapping) | per round: the price and when it was written |
//!
//! They only hold for that code, so the hash of both codes is checked too.

use soroban_sdk::{Bytes, BytesN, Env};

use crate::light_client::part;
use crate::trie::{keccak, Proofs};
use crate::{ProvenNavConfig, ProvenNavError};

const PROXY_PHASE_SLOT: u8 = 2;
const HOT_VARS_SLOT: u8 = 11;
const TRANSMISSIONS_SLOT: u8 = 12;

/// The latest price of a feed.
pub(crate) struct Round {
    /// The price, with the feed's decimals.
    pub answer: i128,
    /// When it was written on Ethereum: `updatedAt` in `latestRoundData()`.
    pub updated_at: u64,
}

/// Reads the feed's latest round in the state whose root is `state`.
pub(crate) fn latest_round(
    e: &Env,
    config: &ProvenNavConfig,
    state: &BytesN<32>,
    nodes: &Bytes,
) -> Result<Round, ProvenNavError> {
    const ABSENT: ProvenNavError = ProvenNavError::NotInState;
    let state = state.to_array();
    let mut proofs = Proofs::new(e, nodes);

    // The proxy names its aggregator: 2 bytes of phase number, then 20 of
    // address, from the right.
    let feed = proofs
        .account(&state, &config.feed.to_array())
        .ok_or(ABSENT)?;
    if feed.code != config.feed_code.to_array() {
        return Err(ProvenNavError::UnknownCode);
    }
    let phase = proofs
        .word(&feed.storage, &slot(PROXY_PHASE_SLOT))
        .ok_or(ABSENT)?;

    let aggregator = proofs.account(&state, &part(&phase, 10)).ok_or(ABSENT)?;
    if aggregator.code != config.aggregator_code.to_array() {
        return Err(ProvenNavError::UnknownCode);
    }
    // `HotVars`: 1 byte `f`, 5 of epoch and round, then 4 of round number,
    // from the right.
    let hot = proofs
        .word(&aggregator.storage, &slot(HOT_VARS_SLOT))
        .ok_or(ABSENT)?;

    // `Transmission`: 24 bytes of price, 4 of observation time, 4 of writing
    // time, from the right. The mapping's key is the round number.
    let mut place = [0; 64];
    place[28..32].copy_from_slice(&hot[22..26]);
    place[32..].copy_from_slice(&slot(TRANSMISSIONS_SLOT));
    let round = proofs
        .word(&aggregator.storage, &keccak(e, &place))
        .ok_or(ABSENT)?;
    let answer = i128::from_be_bytes(part(&round, 16));
    let fits = round[8..16].iter().all(|byte| *byte == 0);
    if !proofs.finished() || !fits || answer <= 0 {
        return Err(ABSENT);
    }
    Ok(Round {
        answer,
        updated_at: u32::from_be_bytes(part(&round, 0)).into(),
    })
}

/// Storage slot `n` as a 32-byte word.
fn slot(n: u8) -> [u8; 32] {
    let mut word = [0; 32];
    word[31] = n;
    word
}
