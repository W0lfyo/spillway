# Real data from Ethereum

The two `servers.json` files hold the raw answers of public servers; `packages/contracts/src/ethereum.ts` turns them into the `.xdr` files, each one argument of a contract call. `src/recorded_test.rs` gives these files to the contract, and `scripts/lib/ethereum.test.ts` checks that the answers still give the same files.

**Mainnet** (`servers.json`), saved on 2026-12-29 at 20:06 UTC:

| File | What it is |
|---|---|
| `price-block.xdr` | The finalized block at [slot 15979136](https://beaconcha.in/slot/15979136) (block [26738150](https://etherscan.io/block/26738150)) and the signature of 505 of the 512 validators of period 1950 |
| `price-proof.xdr` | The way from that block to the last price of [Chainlink's SAFO NAV feed](https://etherscan.io/address/0xC1E5FA6d48ba11cA163b03f2aBf843471eB7B2fB): 1.033611, written on 2026-12-29 at 16:07:11 UTC |
| `committee-block.xdr` | A finalized block of period 1949, signed by its committee, whose state names the committee of period 1950 |

**Sepolia** (`sepolia-servers.json`), Ethereum's test network, saved on 2026-12-29 at 22:50 UTC. It has had the Glamsterdam upgrade since 6 October 2026; mainnet has it on 26 January 2027:

| File | What it is |
|---|---|
| `sepolia-price-block.xdr` | The finalized block at [slot 11904160](https://sepolia.beaconcha.in/slot/11904160) (block [12439262](https://sepolia.etherscan.io/block/12439262)) and the signature of 455 of the 512 validators of period 1453 |
| `sepolia-price-proof.xdr` | The way from that block to the last price of [Chainlink's USHP feed](https://sepolia.etherscan.io/address/0x7447b4b2180257dE521B278cF3691E38A42Dc07D), which runs the same code as SAFO's: 1.0015, written on 2026-12-29 at 21:33:00 UTC |
| `sepolia-committee-block.xdr` | A finalized block of period 1452, signed by its committee, whose state names the committee of period 1453 |
