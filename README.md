# Spillway

[![CI](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml/badge.svg)](https://github.com/W0lfyo/spillway/actions/workflows/ci.yml)

**Instant exits for gated tokenized funds on Stellar.**

Only approved wallets may hold the shares of a tokenized money-market fund, so they cannot be sold on a market: the way out is the issuer's redemption, paid the next business day. Spillway is a vault the issuer approves as one more holder. It buys the shares at once, at the fund's NAV minus 0.20%, then redeems them with the issuer on the fund's normal schedule. The people who fund the vault earn the fee, plus the fund's yield while the shares wait.

> **Status: hackathon MVP on Stellar testnet** (Stellar Hacks: Full Orbit, December 2026). The vault is the product. No tokenized money-market fund exists on testnet, so the funds, their issuers and the stablecoins are **simulated**: see [What's real vs simulated](#whats-real-vs-simulated).

## How to run

**In the browser:** https://w0lfyo.github.io/spillway/ (choose "demo account": no wallet needed).

**One command** runs the whole story on testnet. It needs Node.js 22.12 or later; no wallet, no Rust, no secret, and no environment variable ([`.env.example`](.env.example) lists the optional ones).

```sh
git clone https://github.com/W0lfyo/spillway.git && cd spillway
npm install
npm run demo            # contract-token fund, about 4 minutes, 29 transactions
npm run demo:classic    # classic-asset fund, about 4 minutes, 33 transactions
npm run demo:spiko      # a fund on eurSAFO's own contract code, about 5 minutes, 38 transactions
```

Each demo creates its own accounts and contracts and prints an explorer link per transaction. One transaction in each fails on purpose: it shows the vault refusing an exit on chain. If testnet no longer has one of the Wasm files, the demo uploads it first (one more transaction per file).

| Instant exit | Vault dashboard |
|---|---|
| [![Instant exit screen: amount to sell, estimated payout, eligibility and guard checks](docs/screenshots/exit.jpg)](https://w0lfyo.github.io/spillway/#/exit) | [![Vault dashboard: total assets, free liquidity, guard status, redemptions at the issuer](docs/screenshots/vault.jpg)](https://w0lfyo.github.io/spillway/#/vault) |

## The problem

[RedStone's October 2026 research](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/) finds that **83% of the RWA value on Stellar has no on-chain market**. The largest family, Spiko's SAFO funds (about $1.5B), pays out the next business day, and [may defer redemptions](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) above 25% of the fund.

**The need can be measured.** In the week of 15 to 21 December 2026, Spiko's funds had 2,626 redemptions by 1,885 accounts on Stellar mainnet, none on the weekend. eurSAFO alone: €144.7M. A €10M vault would break even with 2.6% of that. `npm run demand` reads it again from mainnet; [`docs/DEMAND.md`](docs/DEMAND.md) says what it shows and what it does not.

- **Holders** who need cash today have no buyer.
- **Liquidity providers** cannot earn anything from that need.
- **Issuers** would like faster exits without opening their allowlist to a public market.

What the fee has to pay for, and how much exit volume an LP needs, is worked out in [`docs/ECONOMICS.md`](docs/ECONOMICS.md). No issuer, holder or LP has committed to using Spillway yet.

## How it works

```
              fund shares                          fund shares
  holder ────────────────────────►  Spillway  ───────────────────►  issuer's
         ◄────────────────────────    vault   ◄───────────────────  redemption desk
          stablecoin now: NAV − 0.20%  ▲  │     stablecoin at T+1, at the next NAV
                                       │  ▼
                                       LPs: deposit stablecoin, hold vault shares (spLP)
```

1. **Exit** (`instant_exit`). In one transaction the vault checks that the fund itself accepts the holder, that the NAV is fresh, has not jumped and agrees with a second feed, that the exit is within the caps and the free cash, and pays.
2. **Redemption** (`submit_redemptions`, `settle`). Anyone can send the vault's shares to the issuer's desk and collect the money. Nobody needs a special right, and the money can only go back to the vault.
3. **Liquidity** (`deposit`, `redeem`, `request_withdraw`, `claim`). An ERC-4626 vault (OpenZeppelin). When its cash is at the desk, LPs queue: the amount is fixed at the request and paid first in, first out.

A guardian can pause deposits and exits, never withdrawals. The admin can only move parameters within fixed bounds and cannot take funds. More: [architecture](docs/ARCHITECTURE.md), [security model](docs/SECURITY.md), [design decisions](docs/decisions).

## What is different

Others work on the same need. On Stellar, [Octarine](https://communityfund.stellar.org/submissions/recbRpXosPJ3lhhgr) ([contracts](https://github.com/mystic-finance/Stellar-RFQ), testnet, October 2026) is the closest: curated pools buy RWA tokens at an oracle price minus a daily rate, and the pool's manager books the redemption. [Strata](https://blog.bootnode.dev/posts/strata-rwa-vault-kit-stellar) is a Stellar vault kit with request-and-claim withdrawals. Elsewhere, [Upshift Clear](https://www.theblock.co/post/401285/upshift-rolls-out-new-vault-platform-providing-bridging-capital-for-instant-rwa-redemptions), [Symbiotic Liquid Lane](https://symbiotic.fi/liquid-lane), [RedStone Settle](https://www.redstone.finance/settle), [Ondo Nexus](https://ondo.finance/nexus) and [Grove Basin](https://crypto.news/grove-launches-1-billion-liquidity-network-for-tokenized-treasury-funds/) front the cash through dedicated vaults, quotes, auctions between approved buyers, or a buffer. Spiko itself built an [`InstantRedemption`](https://www.openzeppelin.com/news/spiko-instantredemption-audit) buffer, meant for Ethereum only according to its audit (November 2026). In this same hackathon, [Curb](https://github.com/0xdopewilly/curb), [ExitDesk](https://github.com/Des-works/exitdesk) and [Sameday](https://github.com/JafetCHVDev/sameday) also work on fund exits.

What Spillway does that we did not find described in their public documents (read in December 2026):

- **The fund decides who may sell.** The vault asks the fund's own on-chain rule at every exit, so a holder the issuer freezes can no longer exit. There is no second allowlist to keep in step.
- **It runs on the contract code of Stellar's largest fund.** `npm run demo:spiko` deploys the exact bytecode of eurSAFO's token, permission manager and redemption contract on testnet, and a vault that buys, redeems and gets paid through them, at eurSAFO's official NAV. A small [adapter](contracts/spiko-adapter) does the translation ([decision 0011](docs/decisions/0011-spiko-adapter.md)).
- **Three kinds of fund share, one vault contract.** A SEP-57 token with an identity verifier, a classic asset whose issuer approves each trustline ([decision 0009](docs/decisions/0009-classic-regulated-assets.md)), or a token behind an adapter. The vault detects which from the fund's contract.
- **An exit into a stablecoin the holder has never held, with one signature.** The vault opens the missing trustline inside the exit ([CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md)).
- **Exits for a custodian's client.** The holder can be a muxed address, for an account (`M…`) or, since Protocol 30, a contract (`W…`, [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)): the payment and the event carry the client's ID.
- **No operator of ours to wait for.** Anyone can provide the liquidity, and anyone can run the redemption: only the issuer's NAV and schedule set the pace.

## On-chain evidence

The three demos, run on 2026-12-22. All contracts and transactions: [`docs/DEPLOYMENTS.md`](docs/DEPLOYMENTS.md).

| What it shows | Transaction |
|---|---|
| Holder sells 5,000 dOVN and receives 4,990 tUSD | [`611e11d3…`](https://stellar.expert/explorer/testnet/tx/611e11d3e484a5d20d48dfc87c2b375d31cb47474a22fa3c42163733d79f064d) |
| Exit **refused**: the two NAV feeds are 0.5% apart (`NavDivergence`, #23) | [`b27e6cf9…`](https://stellar.expert/explorer/testnet/tx/b27e6cf93e8a1efc28afef7187c3052708413b30b6b5d26f5ade0a5b0e20d03c) |
| Exit paid to a custodian's client #1042 (muxed address) | [`71ae4f1a…`](https://stellar.expert/explorer/testnet/tx/71ae4f1a4e99e63d42c753b30be84a52cb4cf268a77656cc3f159f9ad08a4dc3) |
| The vault redeems with the issuer: 6,000.0006 tUSD for 6,000 dOVN | [`20871d5a…`](https://stellar.expert/explorer/testnet/tx/20871d5a48fa6474949f9bc2b7241e4d2ede4c6d64bb515d7d2735e3d0f5eed9) |
| LP deposited 20,000 tUSD and withdraws 20,012.0006 | [`bf62d193…`](https://stellar.expert/explorer/testnet/tx/bf62d1933cba0ce23b1d40a06e4e47c9f6a8cbca2e4421c64e14b775cff1c1a5) |
| Classic asset: one transaction takes 5,000 dGOV, **opens the ctUSD trustline** and pays 4,990 into it | [`304ba314…`](https://stellar.expert/explorer/testnet/tx/304ba3141f7012c0bbaa406c52f254c6a375e58fb50c7a2c88a9ffdf25be0bcd) |
| Classic asset: exit **refused**, the issuer froze the holder (`NotEligible`, #2) | [`1525c19b…`](https://stellar.expert/explorer/testnet/tx/1525c19b4cd191e6a15a5b46621bcc37baf946a79d6969827eef78adb6aca0e5) |
| On eurSAFO's bytecode: holder sells 5,000 dEON and receives 5,090.63 ctEUR at NAV 1.020167 | [`cef5ce16…`](https://stellar.expert/explorer/testnet/tx/cef5ce160c92147b9ee1f5f2d4220e43358913f61a853de9cdc61b5e33cfa748) |
| On eurSAFO's bytecode: exit **refused**, the issuer revoked the holder's role (`NotEligible`, #2) | [`8c6c5c71…`](https://stellar.expert/explorer/testnet/tx/8c6c5c715262f7ab6f2af1c3c6675e5863c09c363b5a7806455a4c54d80195ea) |
| On eurSAFO's bytecode: the vault's shares enter the fund's own `redeem`, are [burned](https://stellar.expert/explorer/testnet/tx/7d968d818a52e165879f2bf31b6f78fbc4921ab776c3bc1b24e6a34948d4cc89), and the [payment](https://stellar.expert/explorer/testnet/tx/35a8213ee73aa450cc327a15770d7d6470fa97c095cf53a4012473eed925d3e3) reaches the vault | [`0199a430…`](https://stellar.expert/explorer/testnet/tx/0199a430fc417e057e7f8ddbaa79976fdaabc5c8704f51b762eaeaa01c94b110) |

**Long-lived contracts**, used by the web app and by a scheduled keeper:

| Contract | ID |
|---|---|
| `spillway-vault` for dOVN (the web app's) | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) |
| `spillway-vault` for dGOV (classic asset) | [`CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU`](https://stellar.expert/explorer/testnet/contract/CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU) |
| `spillway-vault` for dEON (eurSAFO's bytecode and NAV) | [`CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM`](https://stellar.expert/explorer/testnet/contract/CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM) |

The dOVN vault has gone through full cycles with the simulated issuer, for example 3,700 dOVN redeemed for 3,702.83 tUSD ([`2ad86263…`](https://stellar.expert/explorer/testnet/tx/2ad86263a31674790a45bf24dcf5c516949c98460bcbcc87b74bee1b120c942a)).

**Which build runs where.** The demos, the tests and the dEON vault run the current code. The dOVN and dGOV vaults keep the builds they were deployed with ([`wasm/v1`](deployments/wasm/v1), [`wasm/v2`](deployments/wasm/v2)), so that their addresses and history stay. Those builds do not have the three improvements of [decision 0010](docs/decisions/0010-fee-release-redemption-size-weekends.md): exit fees released to LPs over time, protection of the redemption slots against dust, and a NAV age that ignores weekends.

## What's real vs simulated

| Part | Status | Notes |
|---|---|---|
| Vault ([`spillway-vault`](contracts/spillway-vault)) | **Real** | The product, on testnet. Not audited. |
| Web app ([`apps/web`](apps/web)), demos, keeper, tests, CI | **Real** | On testnet. The app covers the dOVN vault only. |
| dOVN fund share ([`mock-fund`](contracts/mock-fund)), KYC ([`mock-kyc`](contracts/mock-kyc)), compliance ([`mock-compliance`](contracts/mock-compliance)) | Simulated | A real OpenZeppelin RWA token with no fund behind it. On the long-lived deployment anyone can pass the KYC (`self_verify`, testnet only). |
| dGOV fund share | Simulated | A real classic asset with the three flags of a regulated issuer (approve, freeze, claw back), and no fund behind it. |
| Spiko adapter ([`spiko-adapter`](contracts/spiko-adapter)) | **Real** | Part of the product. We are not affiliated with Spiko, and it has not reviewed it. |
| dEON fund share (`demo:spiko`) | Real code, simulated fund | New testnet instances of the bytecode eurSAFO runs on mainnet. The fund has no assets, and our own key plays the issuer: approvals, burns, payments. The NAV is eurSAFO's official one, copied from Spiko's and Chainlink's feeds. |
| NAV feeds (two [`nav-oracle`](contracts/nav-oracle)) | Simulated | They grow at 4% a year. In the demos each feed has its own key; on the long-lived deployment one keeper key publishes both, so the check is real but the two sources are not independent. |
| Redemption desk ([`redemption-desk`](contracts/redemption-desk)) | Simulated | Pays at the next NAV, at most 10% of the fund per day. T+1 is shortened to 60 seconds; no business days or cut-off times. |
| Stablecoins tUSD ([`test-usd`](contracts/test-usd)), ctUSD and ctEUR ([`sac-faucet`](contracts/sac-faucet)) | Simulated | Faucet tokens. ctUSD and ctEUR are classic assets, as USDC and EURC are on Stellar. |

The keeper runs on GitHub Actions, which often starts scheduled jobs late or skips them. The three long-lived vaults therefore accept a NAV up to 7 days old instead of 26 hours ([decision 0008](docs/decisions/0008-live-nav-age.md)), and anyone can run the same redemption calls from the app's dashboard.

## What a real deployment needs

Spillway is not connected to any real fund. For the two largest families on Stellar:

- **Spiko's eurSAFO**: the code is ready and runs on its bytecode. What is missing is Spiko's decision: approve the vault and its adapter as holders, and pay their redemptions in a stablecoin on Stellar.
- **Franklin's BENJI** is a classic asset of the kind Spillway supports, but it is redeemed by KYC'd investors through Franklin's own channel, which a contract cannot use today.

So the first step is an **issuer** that accepts the vault as a holder. Then: a second NAV source run by another party, USDC as the stablecoin, a multisig or timelocked admin, an audit.

## Build and test

Contracts need Rust (stable, target `wasm32v1-none`) and Stellar CLI 30.0.1; all commands are in [`AGENTS.md`](AGENTS.md).

```sh
(cd contracts && cargo test)    # 176 tests, about 3 minutes once built
npm test                        # keeper decisions, live vault addresses, web app logic and screens
```

- **Unit and integration tests**: every guard, error and role; the vault against the whole simulated environment, for the three kinds of fund.
- **Property tests and fuzzing** on one random model: after every operation, the LP share price has not fallen (beyond the desk's own rounding), LPs cannot claim more than the vault owns, and every payment equals its quote. A new LP never gains from a deposit and withdrawal around someone else's exit.
- **[CI](.github/workflows/ci.yml)** on every push: format, lints as errors, all tests, release build, two minutes of fuzzing, web tests and build.

## Repository

```
contracts/     Rust workspace: spillway-vault and spiko-adapter (the product), the simulated funds, tests, fuzzing
apps/web/      web app (Vite, React, Stellar Wallets Kit), published on GitHub Pages
packages/      TypeScript clients generated from the contracts
scripts/       demos, keeper, deployment
deployments/   contract IDs (testnet.json) and the deployed Wasm
docs/          architecture, security model, economics, decisions, deployments
```

**Words used here.** *NAV*: the value of one fund share, published by the issuer each business day. *T+1*: paid one business day later. *dOVN*, *dGOV*, *dEON*: the three simulated funds. *tUSD*, *ctUSD*, *ctEUR*: their test stablecoins. *spLP*: a share of the vault. *Keeper*: anyone who calls the redemption functions. *Trustline*: the entry a Stellar account needs before it can receive a classic asset.

MIT, see [`LICENSE`](LICENSE). Built on [OpenZeppelin Stellar Contracts](https://github.com/OpenZeppelin/stellar-contracts) (pinned to an unreleased commit, the first on `soroban-sdk` 30: [decision 0001](docs/decisions/0001-openzeppelin-version.md)) and the Stellar [Rust](https://github.com/stellar/rs-soroban-sdk) and [JavaScript](https://github.com/stellar/js-stellar-sdk) SDKs.
