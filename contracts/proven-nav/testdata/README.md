# Real data from Ethereum mainnet

Saved on 2026-12-29 at 20:06 UTC. `servers.json` holds the raw answers of two public servers; `packages/contracts/src/ethereum.ts` turns them into the three `.xdr` files, each one argument of a contract call. `src/mainnet_test.rs` gives these files to the contract, and `scripts/lib/ethereum.test.ts` checks that the answers still give the same files.

| File | What it is |
|---|---|
| `price-block.xdr` | The finalized block at [slot 15979136](https://beaconcha.in/slot/15979136) (block [26738150](https://etherscan.io/block/26738150)) and the signature of 505 of the 512 validators of period 1950 |
| `price-proof.xdr` | The way from that block's state to the last price of [Chainlink's SAFO NAV feed](https://etherscan.io/address/0xC1E5FA6d48ba11cA163b03f2aBf843471eB7B2fB): 1.033611, written on 2026-12-29 at 16:07:11 UTC |
| `committee-block.xdr` | A finalized block of period 1949, signed by its committee, whose state names the committee of period 1950 |
