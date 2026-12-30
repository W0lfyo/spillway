# 0013: A price nobody of ours can publish, and a vault nobody runs

- **Status:** accepted (2026-12-29)

## Context

The vault prices every exit at the fund's official NAV. On the dEON vault two feeds carry it, copied from two public sources, but one keeper key of ours signs both copies: whoever holds that key could, within the vault's guards, publish something else. Nobody publishes the NAV of a Spiko fund on Stellar. Chainlink's feeds opened there in October 2026, with [ten prices](https://docs.chain.link/files/json/feeds-stellar-mainnet.json) on 29 December: one is the NAV of a fund, none is Spiko's.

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
- **The block must be recent.** A price is read only from a block less than 27 hours old, the time a committee is in office, and older than the block the validators signed. So validators who left office longer ago cannot sign a price directly.
- **The code of the feed is checked, not only its address.** The proof reads raw storage, whose meaning depends on the code. If Chainlink changes the aggregator for another program, the contract stops accepting prices instead of misreading them.
- **Every number comes from the caller,** so every length is checked, and each part of the proof has its own error. The caller also gives one coordinate of each absent validator's key, which would cost more to compute than to check.
- **Cost, measured on testnet:** 58 million instructions of the 400 million a transaction may use, 37.3 KB ([`c2c5e251…`](https://stellar.expert/explorer/testnet/tx/c2c5e251eb82720bd4918a0cb44424ccab5ff84b3809c405b0560dc9152810cf)). Its keys travel compressed, which halves the size.
- **The proof is written by [`ethereum.ts`](../../packages/contracts/src/ethereum.ts),** in the browser or in Node, from public servers and without a key. It does not have to be trusted: a wrong proof is refused.

### What it proves, and what it does not

It proves that Chainlink's contract held this price in a block Ethereum's validators finalized. **It does not prove that the price is right:** that is still Spiko's and Chainlink's word. And it still trusts people:

- **342 of 512 validators.** They would lose no stake for a false signature of this kind. Forging a price takes their keys, not one publisher's.
- **Whoever creates the contract picks the first committee.** We compare the answers of two independent servers, and anyone can compare the contract's `committees()` with an Ethereum node.
- **Somebody has to bring the committees.** The contract follows them one by one, and it cannot tell that the last one it knows has left office. If nobody calls it for a long time, 342 of those 512 validators could still name a false successor, go forward from there to today, then sign a false price. Our keeper brings the new committee when it brings the price; `npm run prove` does it from any account. We could have made the feed stop for good after some days without news: we did not, because nobody could then start the vault again after a mere outage.
- **Somebody has to bring the price.** Our keeper does, any account can (`npm run prove`). Until then the vault uses the previous one: a holder who knows that today's NAV fell could sell at yesterday's. The vault's guards bound it, as for any feed.

### It goes through Ethereum's next upgrade, and stops at a later one

The Glamsterdam upgrade (26 January 2027, 14:40 UTC, epoch 505,600) moves the fields of step 3. The contract knows both forms and picks one by the block's slot.

- **Checked on the real thing.** Ethereum's test network Sepolia has had this upgrade since 6 October 2026. `npm run check:glamsterdam` binds the same Wasm to a Chainlink feed there and brings a price from it to Stellar testnet ([`ebaf0c24…`](https://stellar.expert/explorer/testnet/tx/ebaf0c2411850033f027dc70096a822589352f34fb93e03c0d109e72bf9bf4fc)). Real blocks of both networks are in the [tests](../../contracts/proven-nav/testdata/README.md).
- **If the date moves,** the contract refuses blocks between the planned day and the new one, then goes on.
- **Any later upgrade stops it.** Validators sign the version of Ethereum's rules, and the contract knows these two only: it refuses to guess what the next one moves. No date is set for it. The last price then ages, and the vault stops buying seven working days later. Open redemptions are still paid, and LPs can still leave (decision 2). A new feed, and with it a new vault, are needed then.

The first version of this contract stopped on 26 January. It was replaced the same night, before it was published.

### If Chainlink brings this price to Stellar

Then its own feed is the simpler choice: no proof to bring, and no upgrade of Ethereum to follow. It would still need a small contract in front of it, because Chainlink's proxy does not speak SEP-40, and a new vault, because the feed of this one is fixed. `proven-nav` stays useful for the prices that are on Ethereum only, as SAFO's is today.

### Prior art

Light clients are an old idea. On Stellar, [Şahit](https://github.com/rbeyzas/sahit) (this hackathon) already checks sync committee signatures, to release an escrow when somebody pays on Ethereum. Its light client can prove a log, a transaction or a storage slot to any contract, and it was ready for Glamsterdam before ours. We found no other project that proves a fund's price this way. No code is shared: `proven-nav` follows [Ethereum's specification](https://github.com/ethereum/consensus-specs/blob/master/specs/gloas/light-client/sync-protocol.md).

## Decision 2: a dollar vault without an admin

The dollar fund `dSOFR` (simulated) is a new instance of the bytecode SAFO runs, which is also eurSAFO's. Its vault reads `proven-nav`, and once it was set up we gave up the admin role of the vault and of its adapter.

- **Nobody can change the fee, the limits or the feed, or pause the vault.** With the price proven and the admin gone, no key of ours can set what an exit pays, or change the rules LPs came in with.
- **What that costs.** Nobody can react either: to a hacked fund, to a new permission manager at the issuer, or to a payment short by more than 0.50%. A real vault would keep an admin behind a multisig and a delay. This one shows that the contracts work without us.
- **LPs can leave without a price.** The vault prices its LP shares on the NAV as soon as it holds one fund share. With a feed that can stop and no admin, one share sent to the vault would lock the cash of every LP. So the vault has `redeem_cash_only`: when the NAV fails its guards, an LP may take its part of the free cash and give up its part of the fund shares to those who stay. It is refused while there is a price, because `redeem` then pays more. Our review found this on the first dollar vault, on 29 December 2026; this vault replaced it before anything was published.
- **No second feed.** The other vaults check one feed against another because a key publishes each. The guards on the age and on the daily move of the NAV remain.
- **The fee is 0.05%** instead of 0.20%, for a vault of a million (test) dollars. What that takes to pay LPs is in [ECONOMICS.md](../ECONOMICS.md).
- **The issuer's side is still simulated**, with the same operator contract as dEON. There our keys can do what an issuer can: create shares, approve holders, pay redemptions or not. The two funds share one permission manager and one redemption contract.

The dEON, dGOV and dOVN vaults are not touched.
