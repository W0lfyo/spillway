//! The contract against real data of Ethereum mainnet, saved in `testdata/`
//! on 29 December 2026 (see its README).

extern crate std;

use soroban_sdk::{
    symbol_short, testutils::Ledger as _, xdr::FromXdr, Address, Bytes, BytesN, Env,
};

use crate::{
    Asset, Committee, PriceProof, ProvenNav, ProvenNavClient, ProvenNavConfig, ProvenNavError,
    SignedBlock,
};

/// The committee of period 1949, and the hash of the one of period 1950.
const COMMITTEE_1949: &str = "3c17b0772d7414800479c96218a04e2e4e295d30da35aab5ffb2cb0609282da0";
const COMMITTEE_1950: &str = "8c64845c5687caf12e500dbd1bf8a738dd53b78b4ba9010ad1c5cb8a824afd89";
const BRANCH_1950: &str = "3c17b0772d7414800479c96218a04e2e4e295d30da35aab5ffb2cb0609282da0\
     971da50b07d7405afb4d671174840bd5740668e131d040c29d68a433846ddccb\
     c6f39ddddacf4745a50ee5a99993036ceb7d62eb6d82a235d2c5fc91d5d9fbfd\
     a8008d28a0cb219258913f77170fbd03c2d1d2e7cd3471785739df13bd2a73ab\
     c31f7ef70e366412aeeebf5f4170d50a9956fad464222ae0e1ca8e104429de8b\
     1aeb6798173b3243a132570ad18d5acb7af787c496de56838bea9c6f51f67ae5";
/// Chainlink's feed of SAFO's NAV, and the hashes of its code and of its
/// aggregator's.
const SAFO_FEED: &str = "c1e5fa6d48ba11ca163b03f2abf843471eb7b2fb";
const FEED_CODE: &str = "bd6f524cdc4268b6bd1bb6f77a8821faeea9c52ee9e0afa0b6d948ce82c966c2";
const AGGREGATOR_CODE: &str = "06a99e0beeb8b19dede95c4031dbcd85d1f668858b51de71fa4828ac642c6b5a";
const MAINNET: &str = "4b363db94e286120d76eb905340fdd4e54bfe9f06bf33ff6cf5ad27f511bfe95";
/// 1 December 2020, 12:00:23 UTC.
const GENESIS_TIME: u64 = 1_606_824_023;
/// 29 December 2026, 20:00 UTC: 12 minutes after the block of the price.
const NOW: u64 = 1_798_574_400;

fn hex<const N: usize>(e: &Env, digits: &str) -> BytesN<N> {
    let bytes = core::array::from_fn(|i| u8::from_str_radix(&digits[2 * i..2 * i + 2], 16));
    BytesN::from_array(e, &bytes.map(Result::unwrap))
}

fn read<T: FromXdr>(e: &Env, xdr: &[u8]) -> T {
    match T::from_xdr(e, &Bytes::from_slice(e, xdr)) {
        Ok(value) => value,
        Err(_) => panic!("not the expected type"),
    }
}

fn contract(e: &Env, period: u64, root: &str) -> ProvenNavClient<'static> {
    e.ledger().set_timestamp(NOW);
    let config = ProvenNavConfig {
        fund: Address::from_str(
            e,
            "CDGSC6BA4TCAOVSFQCUEHDMOIIHYYVNYBT6YEARS4MX3ITAHUINVGQHX",
        ),
        base: Asset::Other(symbol_short!("USD")),
        feed: hex(e, SAFO_FEED),
        feed_code: hex(e, FEED_CODE),
        aggregator_code: hex(e, AGGREGATOR_CODE),
        feed_decimals: 6,
        genesis_validators_root: hex(e, MAINNET),
        genesis_time: GENESIS_TIME,
        until_slot: 505_600 * 32,
    };
    let root = hex(e, root);
    ProvenNavClient::new(
        e,
        &e.register(ProvenNav, (config, Committee { period, root })),
    )
}

fn price(e: &Env) -> (SignedBlock, PriceProof) {
    (
        read(e, include_bytes!("../testdata/price-block.xdr")),
        read(e, include_bytes!("../testdata/price-proof.xdr")),
    )
}

#[test]
fn proves_the_official_price_of_safo() {
    let e = Env::default();
    e.cost_estimate().budget().reset_unlimited();
    let feed = contract(&e, 1950, COMMITTEE_1950);
    let (block, proof) = price(&e);
    // 1.033611 dollars, written on 2026-12-29 at 16:07:11 UTC.
    assert_eq!(feed.update(&block, &proof), 10_336_110);
    let record = feed.last_proof().unwrap();
    assert_eq!(record.timestamp, 1_798_560_431);
    assert_eq!((record.slot, record.signers), (15_979_136, 505));
}

#[test]
fn learns_the_next_committee_of_mainnet() {
    let e = Env::default();
    e.cost_estimate().budget().reset_unlimited();
    let feed = contract(&e, 1949, COMMITTEE_1949);
    let (block, proof) = price(&e);
    let early = feed.try_update(&block, &proof).unwrap_err().unwrap();
    assert_eq!(early, ProvenNavError::UnknownCommittee.into());

    let signed: SignedBlock = read(&e, include_bytes!("../testdata/committee-block.xdr"));
    let next = hex(&e, COMMITTEE_1950);
    assert_eq!(feed.advance(&signed, &next, &hex(&e, BRANCH_1950)), 1950);
    assert_eq!(feed.update(&block, &proof), 10_336_110);
}

/// The price sits in the last 16 bytes of the last node: any other number
/// there is refused, whether it is one unit or a million away.
#[test]
fn refuses_any_other_price() {
    let e = Env::default();
    e.cost_estimate().budget().reset_unlimited();
    let feed = contract(&e, 1950, COMMITTEE_1950);
    let (block, honest) = price(&e);
    let at = honest.nodes.len() - 16;
    let mut official = [0; 16];
    honest.nodes.slice(at..).copy_into_slice(&mut official);
    assert_eq!(i128::from_be_bytes(official), 1_033_611);
    for lie in [1_033_610_i128, 1_033_612, 1_043_611, 1, 10_336_110] {
        let mut proof = honest.clone();
        proof.nodes = honest.nodes.slice(..at);
        proof.nodes.extend_from_array(&lie.to_be_bytes());
        let refusal = feed.try_update(&block, &proof).unwrap_err().unwrap();
        assert_eq!(refusal, ProvenNavError::NotInState.into(), "{lie}");
    }
}
