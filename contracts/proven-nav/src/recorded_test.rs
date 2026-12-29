//! The contract against real data, saved in `testdata/` on 29 December 2026
//! (see its README): Ethereum mainnet, and its test network Sepolia, which has
//! had the Glamsterdam upgrade since October. Mainnet has it on 26 January
//! 2027.

extern crate std;

use soroban_sdk::{
    symbol_short, testutils::Ledger as _, xdr::FromXdr, Address, Bytes, BytesN, Env,
};

use crate::{
    Asset, Committee, PriceProof, ProvenNav, ProvenNavClient, ProvenNavConfig, ProvenNavError,
    SignedBlock,
};

/// What changes from one network to the other.
struct Network {
    /// Chainlink's feed, and the hash of its aggregator's code.
    feed: &'static str,
    aggregator_code: &'static str,
    feed_decimals: u32,
    validators_root: &'static str,
    genesis_time: u64,
    glamsterdam_slot: u64,
    versions: [&'static str; 2],
    /// When the data was saved, a few minutes after the block of the price.
    now: u64,
    /// The period before the one of the price, its committee and the next.
    period: u64,
    committees: [&'static str; 2],
    /// The way to the next committee, and the block that has it.
    branch: &'static str,
    committee_block: &'static [u8],
    price_block: &'static [u8],
    price_proof: &'static [u8],
}

/// SAFO's official NAV.
const MAINNET: Network = Network {
    feed: "c1e5fa6d48ba11ca163b03f2abf843471eb7b2fb",
    aggregator_code: "06a99e0beeb8b19dede95c4031dbcd85d1f668858b51de71fa4828ac642c6b5a",
    feed_decimals: 6,
    validators_root: "4b363db94e286120d76eb905340fdd4e54bfe9f06bf33ff6cf5ad27f511bfe95",
    genesis_time: 1_606_824_023,
    glamsterdam_slot: 505_600 * 32,
    versions: ["06000000", "07000000"],
    now: 1_798_574_400,
    period: 1_949,
    committees: [
        "3c17b0772d7414800479c96218a04e2e4e295d30da35aab5ffb2cb0609282da0",
        "8c64845c5687caf12e500dbd1bf8a738dd53b78b4ba9010ad1c5cb8a824afd89",
    ],
    branch: "3c17b0772d7414800479c96218a04e2e4e295d30da35aab5ffb2cb0609282da0\
        971da50b07d7405afb4d671174840bd5740668e131d040c29d68a433846ddccb\
        c6f39ddddacf4745a50ee5a99993036ceb7d62eb6d82a235d2c5fc91d5d9fbfd\
        a8008d28a0cb219258913f77170fbd03c2d1d2e7cd3471785739df13bd2a73ab\
        c31f7ef70e366412aeeebf5f4170d50a9956fad464222ae0e1ca8e104429de8b\
        1aeb6798173b3243a132570ad18d5acb7af787c496de56838bea9c6f51f67ae5",
    committee_block: include_bytes!("../testdata/committee-block.xdr"),
    price_block: include_bytes!("../testdata/price-block.xdr"),
    price_proof: include_bytes!("../testdata/price-proof.xdr"),
};
/// The exchange rate of USHP, a tokenized fund. Its feed runs the same code as
/// SAFO's, and its aggregator keeps the price in the same places.
const SEPOLIA: Network = Network {
    feed: "7447b4b2180257de521b278cf3691e38a42dc07d",
    aggregator_code: "36fff37d22352081a754e6203dd02305a2277c8480d09aa1ef6b7099c2ad7a3b",
    feed_decimals: 4,
    validators_root: "d8ea171f3c94aea21ebc42a1ed61052acf3f9209c00e4efbaaddac09ed9b8078",
    genesis_time: 1_655_733_600,
    glamsterdam_slot: 353_024 * 32,
    versions: ["90000075", "90000076"],
    now: 1_798_584_600,
    period: 1_452,
    committees: [
        "4b6a0b5fa1f2e014423fb17114a1e8c71bc323b22945e70314dc8c392b529eac",
        "2daff0047820321bc6dd7a6add351289dea8e760d0f29edae3bbe9422b5c338c",
    ],
    branch: "0932e73c652e01c73a662a7727e4fe5fcd2a74411a4d2ce0b1f2ded8c4424b3c\
        152fe40c08d7e42908410db7fd84e8532b0a889133d4df7e737b8e605d73fed3\
        96eb54b14ad226d865d9a84bc9dee6e26ac90c0f9de740e4a7d2d0772f01b527\
        4bf62f24c63bf78c57467d5d597c444d0b0321671ecffcd38ce683c263613ebd\
        ac1eb5c8a52b5e560c21801e530aa51922dedeb135feb58c7b3b18f0c041f3c1\
        9efde052aa15429fae05bad4d0b1d7c64da64d03d7a1854a588c2cb8430c0d30\
        0000000000000000000000000000000000000000000000000000000000000000\
        e8a3ea18382af20a6af90231846c6bbaf08dfe803363102827a5f5afd6b9a01d\
        beddea1b9e86de6e670063710972c27d6132af9662d6ae7d47f921c331ad6a12\
        607db06200000000000000000000000000000000000000000000000000000000\
        ffffffffff3f0000000000000000000000000000000000000000000000000000",
    committee_block: include_bytes!("../testdata/sepolia-committee-block.xdr"),
    price_block: include_bytes!("../testdata/sepolia-price-block.xdr"),
    price_proof: include_bytes!("../testdata/sepolia-price-proof.xdr"),
};
/// The code of both feeds.
const FEED_CODE: &str = "bd6f524cdc4268b6bd1bb6f77a8821faeea9c52ee9e0afa0b6d948ce82c966c2";

impl Network {
    /// A contract that starts with the committee before the one of the price
    /// (0), or with that one (1).
    fn contract(&self, start: usize) -> ProvenNavClient<'static> {
        let e = &Env::default();
        e.cost_estimate().budget().reset_unlimited();
        e.ledger().set_timestamp(self.now);
        let config = ProvenNavConfig {
            fund: Address::from_str(
                e,
                "CDGSC6BA4TCAOVSFQCUEHDMOIIHYYVNYBT6YEARS4MX3ITAHUINVGQHX",
            ),
            base: Asset::Other(symbol_short!("USD")),
            feed: hex(e, self.feed),
            feed_code: hex(e, FEED_CODE),
            aggregator_code: hex(e, self.aggregator_code),
            feed_decimals: self.feed_decimals,
            genesis_validators_root: hex(e, self.validators_root),
            genesis_time: self.genesis_time,
            glamsterdam_slot: self.glamsterdam_slot,
            version_before: hex(e, self.versions[0]),
            version_since: hex(e, self.versions[1]),
        };
        let committee = Committee {
            period: self.period + start as u64,
            root: hex(e, self.committees[start]),
        };
        ProvenNavClient::new(e, &e.register(ProvenNav, (config, committee)))
    }

    fn price(&self, e: &Env) -> (SignedBlock, PriceProof) {
        (read(e, self.price_block), read(e, self.price_proof))
    }

    /// The first committee names the second one, which signed the price.
    fn learns_the_next_committee(&self) -> i128 {
        let feed = self.contract(0);
        let e = &feed.env;
        let (block, proof) = self.price(e);
        let early = feed.try_update(&block, &proof).unwrap_err().unwrap();
        assert_eq!(early, ProvenNavError::UnknownCommittee.into());

        let signed: SignedBlock = read(e, self.committee_block);
        let digits = self.branch.as_bytes().chunks(2);
        let branch = digits.map(|d| u8::from_str_radix(std::str::from_utf8(d).unwrap(), 16));
        let branch: std::vec::Vec<u8> = branch.map(Result::unwrap).collect();
        let next = hex(e, self.committees[1]);
        assert_eq!(
            feed.advance(&signed, &next, &Bytes::from_slice(e, &branch)),
            self.period + 1
        );
        feed.update(&block, &proof)
    }

    /// The price sits in the last 16 bytes of the last node: any other number
    /// there is refused, whether it is one unit or a million away.
    fn refuses_any_other_price(&self, official: i128) {
        let feed = self.contract(1);
        let (block, honest) = self.price(&feed.env);
        let at = honest.nodes.len() - 16;
        let mut price = [0; 16];
        honest.nodes.slice(at..).copy_into_slice(&mut price);
        assert_eq!(i128::from_be_bytes(price), official);
        for lie in [official - 1, official + 1, official + 10_000, 1, 10_336_110] {
            let mut proof = honest.clone();
            proof.nodes = honest.nodes.slice(..at);
            proof.nodes.extend_from_array(&lie.to_be_bytes());
            let refusal = feed.try_update(&block, &proof).unwrap_err().unwrap();
            assert_eq!(refusal, ProvenNavError::NotInState.into(), "{lie}");
        }
    }
}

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

#[test]
fn proves_the_official_price_of_safo() {
    let feed = MAINNET.contract(1);
    let (block, proof) = MAINNET.price(&feed.env);
    // 1.033611 dollars, written on 2026-12-29 at 16:07:11 UTC.
    assert_eq!(feed.update(&block, &proof), 10_336_110);
    let record = feed.last_proof().unwrap();
    assert_eq!(record.timestamp, 1_798_560_431);
    assert_eq!((record.slot, record.signers), (15_979_136, 505));
}

#[test]
fn proves_a_price_of_a_network_that_has_upgraded() {
    let feed = SEPOLIA.contract(1);
    let (block, proof) = SEPOLIA.price(&feed.env);
    // 1.0015 dollars, written on 2026-12-29 at 21:33:00 UTC.
    assert_eq!(feed.update(&block, &proof), 10_015_000);
    let record = feed.last_proof().unwrap();
    assert_eq!(record.timestamp, 1_798_579_980);
    assert_eq!((record.slot, record.signers), (11_904_160, 455));
}

#[test]
fn learns_the_next_committee_of_both_networks() {
    assert_eq!(MAINNET.learns_the_next_committee(), 10_336_110);
    assert_eq!(SEPOLIA.learns_the_next_committee(), 10_015_000);
}

#[test]
fn refuses_any_other_price_on_both_networks() {
    MAINNET.refuses_any_other_price(1_033_611);
    SEPOLIA.refuses_any_other_price(10_015);
}
