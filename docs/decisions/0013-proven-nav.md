# 0013: A price nobody of ours can publish, and a vault nobody runs

- **Status:** accepted (2026-12-29)

## Context

The vault prices every exit at the fund's official NAV. On the dEON vault two feeds carry it, copied from two public sources, but one keeper key of ours signs both copies: whoever holds that key could, within the vault's guards, publish something else. Neither Chainlink nor RedStone publishes the NAV of a Spiko fund on Stellar.

Chainlink does publish it on Ethereum, for [SAFO](https://etherscan.io/address/0xC1E5FA6d48ba11cA163b03f2aBf843471eB7B2fB) in dollars and for [eurSAFO](https://etherscan.io/address/0x799fdc55150583b5Baa0b47065E1C901862c95d5). A Stellar contract can check what Ethereum says: the host has had the BLS12-381 functions Ethereum's signatures need since Protocol 22.

## Decision 1: `proven-nav`, a feed that takes proofs instead of a publisher

`update` takes a block of Ethereum and a proof, from anyone, and checks four things:

| | Step | How |
|---|---|---|
| 1 | Who signs for Ethereum now | The contract keeps the hash of the current *sync committee*: 512 validators drawn at random, replaced about every 27 hours. The one in office names the next one in a block it signed (`advance`) |
| 2 | They signed | One aggregate BLS signature, by at least two thirds of the 512 |
| 3 | The state behind it | The signed header names a finalized block, whose body names the root hash of Ethereum's whole state |
| 4 | The price in that state | Merkle-Patricia proofs lead from that hash to the storage of Chainlink's feed: its current aggregator, the number of its last round, the price of that round and when it was written |

It then serves the price through SEP-40, like any other feed. The vault's code did not change for it.

- **No admin, no publisher, no upgrade.** The fund, the feed's address and the hashes of the code behind it are fixed when the contract is created.
- **Two committees are kept,** the one in office and the next. Older validators' keys stop counting.
- **The code of the feed is checked, not only its address.** The proof reads raw storage, whose meaning depends on the code. If Chainlink changes the aggregator for another program, the contract stops accepting prices instead of misreading them.
- **Every number comes from the caller,** so every length is checked, and each part of the proof has its own error. The caller also gives one coordinate of each absent validator's key, which would cost more to compute than to check.
- **Cost, measured on testnet:** 58 million instructions of the 400 million a transaction may use, 36.7 KB ([`22ac1b28…`](https://stellar.expert/explorer/testnet/tx/22ac1b28e359e0214c38975cd3e42f017eb7fb87c6b0aae918029710d72174b7)). Its keys travel compressed, which halves the size.
- **The proof is written by [`ethereum.ts`](../../packages/contracts/src/ethereum.ts),** in the browser or in Node, from public servers and without a key. It does not have to be trusted: a wrong proof is refused.

### What it proves, and what it does not

It proves that Chainlink's contract held this price in a block Ethereum's validators finalized. **It does not prove that the price is right:** that is still Spiko's and Chainlink's word. And it still trusts people:

- **342 of 512 validators.** They would lose no stake for a false signature of this kind. Forging a price takes their keys, not one publisher's.
- **Whoever creates the contract picks the first committee.** We compare the answers of two independent servers, and anyone can compare the contract's `committees()` with an Ethereum node.
- **Somebody has to bring the price.** Our keeper does, any account can (`npm run prove`). Until then the vault uses the previous one: a holder who knows that today's NAV fell could sell at yesterday's. The vault's guards bound it, as for any feed.

### It ends on 26 January 2027

Ethereum's next upgrade (Glamsterdam, epoch 505,600, 14:40 UTC) moves the fields of steps 3 and 4. The contract refuses blocks from that slot on, rather than guess. Its last price then ages, and the vault stops buying seven working days later. LPs can still leave, and open redemptions are still paid. A new feed, and with it a new vault, are needed after that date.

### Prior art

Light clients are an old idea. On Stellar, [Şahit](https://github.com/rbeyzas/sahit) (this hackathon) already checks sync committee signatures, to release an escrow when somebody pays on Ethereum. We found no other project that proves a fund's price this way. No code is shared: `proven-nav` follows [Ethereum's specification](https://github.com/ethereum/consensus-specs/blob/master/specs/electra/light-client/sync-protocol.md).

## Decision 2: a dollar vault without an admin

The dollar fund `dSOFR` (simulated) is a new instance of the bytecode SAFO runs, which is also eurSAFO's. Its vault reads `proven-nav`, and once it was set up we gave up the admin role of the vault and of its adapter.

- **Nobody can change the fee, the limits or the feed, or pause the vault.** With the price proven and the admin gone, no key of ours can set what an exit pays, or change the rules LPs came in with.
- **What that costs.** Nobody can react either: to a hacked fund, to a new permission manager at the issuer, or to a payment short by more than 0.50%. A real vault would keep an admin behind a multisig and a delay. This one shows that the contracts work without us.
- **No second feed.** The other vaults check one feed against another because a key publishes each. The guards on the age and on the daily move of the NAV remain.
- **The fee is 0.05%** instead of 0.20%, for a vault of a million (test) dollars. What that takes to pay LPs is in [ECONOMICS.md](../ECONOMICS.md).
- **The issuer's side is still simulated**, with the same operator contract as dEON. There our keys can do what an issuer can: create shares, approve holders, pay redemptions or not. The two funds share one permission manager and one redemption contract.

The dEON, dGOV and dOVN vaults are not touched.
