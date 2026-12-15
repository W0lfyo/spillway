# RESEARCH.md: findings and sources

Research done on 2026-12-14, in two rounds. Facts are marked **unconfirmed** when we could not check them at the source. DoraHacks winner pages refuse automated fetches (HTTP 405), so winner lists come from the stellarlight.xyz mirror.

## 1. Network and versions (Protocol 30 "Bell")

- **Live:** testnet since 2026-11-03, mainnet since 2026-11-23.
- **Versions:** Stellar CLI 30.0.1, `soroban-sdk` 30.0.0, `@stellar/stellar-sdk` 17.4.0, RPC v30.0.1.
  - JS SDK 16.4.x decodes P30 ledgers but rejects W addresses, so use 17.3 or later.
  - A contract built with an SDK newer than the network's protocol fails to upload.
  - Sources: https://developers.stellar.org/docs/networks/software-versions and https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide
- **CAP-84, muxed contract addresses (W…):**
  - Only a SAC `transfer` accepts a W destination; classic payment operations do not.
  - The event data becomes `{amount, to_muxed_id}`.
  - The receiving contract gets no callback, so attribution happens off-chain from events.
  - In the SDK, a function argument typed `MuxedAddress` accepts both forms (`address()`, `id()`), and a muxed address cannot be used as a storage key.
  - The OZ RWA token `transfer` accepts `MuxedAddress`.
  - Sources: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md and https://developers.stellar.org/docs/build/guides/transactions/send-and-receive-c-accounts
- **CAP-87, ML-DSA-44/65/87 verification:**
  - Usage: `env.crypto().ml_dsa_65_verify(pk, msg, sig, ctx)`. It traps on failure instead of returning false.
  - Transaction signatures remain Ed25519.
  - Source: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md
- **CAP-88, millisecond close times:** Soroban `ledger_timestamp` keeps whole-second semantics.
- **CAP-73 (Protocol 26):** the SAC gains `trust(address)`, which creates a trustline for a G account.
  - It needs the holder's auth and supports no sponsorship.
  - A transfer to a G account with no trustline still fails.
  - Source: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md
- **RPC events:**
  - `getEvents` keeps about 7 days of history (120,960 ledgers), with up to 5 filters.
  - `queryEvents` is in beta and only works on archive nodes.
  - Source: https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/queryEvents

## 2. Building blocks we may use

### RWA token: SEP-57 / T-REX, the OZ RWA suite
- **SDF guidance:** the asset issuance stack recommends classic flags, SAC, SEP-41 or SEP-57 depending on the need, and names the OZ RWA suite and the RWA Wizard as the reference implementation. It also says SEP-40 should not be treated as a generic NAV interface. Source: https://developers.stellar.org/docs/tokens/asset-issuance-stack
- **OZ RWA token** (ERC-3643):
  - It is wired to an identity verifier (`verify_identity`) and a compliance contract (hooks `transferred` / `created` / `destroyed`).
  - Ready-made compliance modules: country allow/restrict, transfer allow, time-based transfer limits, max balance, supply limit, lockup.
  - Operator functions include `forced_transfer`, freeze, `recover_balance`.
  - Every recipient must pass identity verification.
  - Source: https://docs.openzeppelin.com/stellar-contracts/tokens/rwa/rwa
- **OZ Vault** (ERC-4626):
  - Functions: deposit, mint, withdraw, redeem, preview, convert and max.
  - Protection against inflation attacks: virtual decimals offset, zero-share rejection, and recommended "dead shares".
  - It is **synchronous only**, so an asynchronous queue (as in ERC-7540) is ours to build.
  - The underlying asset must be a token contract (SEP-41 or SAC).
  - Source: https://docs.openzeppelin.com/stellar-contracts/tokens/vault/vault
- **Unconfirmed:** the exact OZ release compatible with `soroban-sdk` 30, and its audit coverage of the RWA and Vault modules (audits: https://github.com/OpenZeppelin/stellar-contracts/tree/main/audits). To check in PLAN step 1.

### Oracles (testnet)
- **RedStone:** push model, SEP-40 multi-feed adapter `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3` (BTC, ETH, XLM, USDC, PYUSD, SolvBTC).
- **Reflector:** SEP-40, 3 testnet contracts (DEX, CEX/DEX, fiat).
- **Chainlink:** testnet proxy `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4`, using `latest_round` at 18 decimals. Not SEP-40.
- **Pyth:** pull model, needs a subscription.
- **DIA and Band:** testnet contracts exist.
- **No NAV feed** for gated funds on Stellar (RedStone lists this as a gap), so we publish our own simulated NAV.
- Source: https://developers.stellar.org/docs/data/oracles/oracle-providers

### Smart accounts and fees (optional for us)
- **Smart Account Kit** (npm `smart-account-kit`, Node 22.12 or later, stellar-sdk ^17.4.0):
  - signers: passkeys (secp256r1), Ed25519, delegated G addresses;
  - policies: threshold, weighted threshold, spending limit;
  - status: **unaudited**.
  - Source: https://github.com/stellar/smart-account-kit
- **Sponsored fees:** OpenZeppelin Channels (`https://channels.openzeppelin.com/testnet`), with a free key from `/testnet/gen`. Launchtube is retired. Source: https://developers.stellar.org/docs/tools/openzeppelin-relayer

### Agent payments (context only: crowded)
- **x402:**
  - packages `@x402/stellar` and `@x402/express`;
  - free testnet facilitator at `https://channels.openzeppelin.com/x402/testnet`;
  - testnet USDC SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`.
  - Source: https://developers.stellar.org/docs/build/agentic-payments/x402
- **MPP:**
  - packages `@stellar/mpp` and `mppx`;
  - one-off charges, or sessions over the one-way-channel contract (experimental and unaudited).
  - Source: https://developers.stellar.org/docs/build/agentic-payments/mpp
- **CLI plugins that already exist:** `stellar-agent-pay` (x402 under a spending policy), `Soneso/stellar-agent-wallet`, `OpenZeppelin/stellar-upgrader-cli`, `stellar-registry/cli`, and a SEP-58 verify plugin. Source: https://developers.stellar.org/docs/tools/cli/plugins-list

## 3. The gap Spillway addresses

**RedStone research, October 2026** (vendor source, data as of 2026-10-16): https://www.redstone.finance/research/next-phase-rwa-stellar-2026/

- **"83% of RWA value has no onchain market at all"**: about $2.94B of $3.56B. Their test was a $100K sell into USDC on Horizon and Aquarius.
- **Spiko SAFO family**, Soroban tokens: eurSAFO $1,355M, SAFO $116M, gbpSAFO $48.1M.
  - Redemption: daily at NAV, T+1, with a **gate at 10% of net assets**.
  - Holders: allowlisted wallets only.
  - Each eurSAFO transfer calls `safe_transfer` with an approval signature.
- **Franklin BENJI**, classic asset (auth required, freeze, clawback): $441.7M, daily redemption, approved wallets only.
- **Other funds:** Ondo USDY (classic, T+2/3), Etherfuse (redeem at NAV on business days), Centrifuge deJAAA/deJTRSY (Soroban, daily).
- **What RedStone says is missing:**
  - liquidation access for gated collateral ("no approved buyer");
  - exits;
  - NAV feeds for gated funds;
  - risk layers.
- **Lending against RWAs:** only Templar does it (deJAAA, about $4.2M).
- **Comparable products on other chains:**
  - Ondo Nexus: near-real-time redemption into stablecoins from a liquidity buffer. https://ondo.finance/nexus
  - Symbiotic Liquid Lane: RFQ with a NAV quote, T+0 USDC, curators redeem with the issuer in the background. https://symbiotic.fi/liquid-lane
  - Circle USYC: near-instant redemption.
  - **None found on Stellar.** Adjacent: Alloy (HackMeridian 2026 winner, multi-asset fund tokens with a redeem flow).
- **SDF context:**
  - RWAs went from about $785M to more than $5B in 2026.
  - The Q3 report says the question is now "what those assets can do".
  - The organisers' idea list includes "Put tokenized assets to work … or a clean exit".
  - Sources: https://stellar.org/blog/foundation-news/q3-2026-the-rail-put-to-work and https://stellar.org/blog/foundation-news/q2-2026-what-stellar-was-built-for-has-arrived

## 4. What has won before (Stellar)

| Event | Winners (one line each) | Source |
|---|---|---|
| Stellar Hacks: Agents (Mar–Apr 2026, 258 subs) | 1 Cards402 (agent wallets plus Visa cards), 2 clevercon (on-chain budgets), 3 RenderGate (pay-per-render), 4 x402-mcp template, 5 TollPay | https://stellarlight.xyz/hackathons/stellar-agents-x402-stripe-mpp |
| Real-World ZK (Jun–Jul 2026, 339 subs) | 1 Wraith (shielded DeFi), 2 AnchorShield (ZK KYC pass), 3 Umbra (confidential wallet plus auditor key), 4 zkProofofReserve, 5 Tukar | https://stellarlight.xyz/hackathons/stellar-hacks-zk |
| ZK Gaming (Feb 2026, 97 subs) | Chickenz.io, xray.games, Stellar Poker, Cosmic Coders, Oppia zkArcade | https://stellarlight.xyz/hackathons/stellar-hacks-zk-gaming |
| HackMeridian 2026 Lisbon ($30k) | Nest (DeFi via Blend), Alloy (RWA fund tokens, mainnet), ZKross, TroqPay (DeFindex), BookerBob | https://stellarlight.xyz/hackathons/hackmeridian-2026 |
| Scaffold Stellar (Oct–Nov 2025) | Splicers, No Loss Lottery, Streamr, SAMPLED, Secureflow | https://stellarlight.xyz/hackathons/scaffoldstellar |
| KALE x Reflector (Aug–Sep 2025) | xbid.ai, Kale Farmers Market, Not Circle of Trust, … | https://stellarlight.xyz/hackathons/stellar-hacks-kale-reflector |
| APAC Stellar 2026 | 1 Olio (confidential USDC payments) | https://stellarlight.xyz/hackathons/apac-stellar-hackathon-2026 |

**Patterns among the winners:**
1. They track the event theme closely.
2. They plug into existing infrastructure (Blend, DeFindex, x402, OZ).
3. They give verifiable on-chain evidence.
4. They name a concrete user and pain in the first line.
5. The ZK winners pitch privacy with accountability.

No per-winner jury comments are public. The only published criteria are HackMeridian's: problem clarity, MVP quality, Stellar integration, and potential for continued development.

## 5. Trends: what helps, what is gadget

- **AI agents:** they dominate Web3 hackathons in 2026, but on Stellar a whole hackathon was dedicated to them, and the brief lists x402 paywalls and agent registries as "already built". An LLM also adds failure points and an API key. Only worth it when the agent is a genuine user of a missing primitive. **Not used in Spillway.**
- **ZK:** two Stellar hackathons in 2026, expensive to build, and the shielded pools, ZK KYC and proof-of-reserves ideas are saturated.
- **Post-quantum:** became crowded within three weeks of P30:
  - an official example: https://developers.stellar.org/docs/build/smart-contracts/example-contracts/ml-dsa-account
  - Starseal: https://github.com/Starseal-soroban/Starseal
  - woxie: https://github.com/kaankacar/woxie
  - latticework: https://github.com/latticework-dev/soroban-ml-dsa
  - an open OZ request for an ML-DSA verifier: https://github.com/OpenZeppelin/stellar-contracts/issues/1014
- **RWA utility:** the SDF's top growth story, and the gap is documented. **This is our pick.**
- **General Web3 judging advice:**
  - a working demo beats slides;
  - the README is the first thing judges read;
  - steady commits show the work was done during the event.
  - Sources: https://blog.jetbrains.com/ai/2026/06/how-to-win-a-hackathon-notes-from-the-judging-table/ and https://chain.link/blog/blockchain-hackathon-tips

## 6. Ecosystem DB check (prior art)

- https://github.com/lumenloop/stellar-ecosystem-db lists 972 projects; we scanned only a partial sample.
- **Crowded:** oracles (Reflector, RedStone, Chainlink, DIA, Band), streaming and pay-per-call (Fluxity, Drips, ApiCharge, AgentSmith), confidential tokens (Fairblock, which received $150k from SCF).
- **No match found:** an RWA instant exit, a fleet-upgrade tool, VAT refund.

## 7. SCF RFP track (possible funding after the hackathon)

Source: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/rfp-track. The Build Award is capped at $150k in XLM, over 6 months at most.

- **RFP 1:** web and API analytics for SCF projects. Builders unknown to SCF are not eligible.
- **RFP 2:** an XDR/CAP-coverage audit tool and indexer-hardening guide. This was the runner-up idea, scored about 86.

## 8. Ideas considered and scores (my estimates: Working /30, Innovation /25, Market /25, Code /20)

| Idea | W | I | M | C | Total | Note |
|---|---|---|---|---|---|---|
| **Spillway: instant exit for gated RWAs** | 27 | 21 | 23 | 19 | **90** | chosen |
| XDR/CAP conformance kit (SCF RFP 2) | 26 | 20 | 21 | 19 | 86 | dev tool, SCF path |
| Price guard (multi-oracle median) | 27 | 12 | 18 | 18 | 75 | its logic is reused as Spillway's NAV guard |
| Post-quantum hybrid account | 24 | 15 | 17 | 18 | 74 | crowded since P30 |
| Muxed deposit gateway | 25 | 19 | 15 | 15 | 74 | attribution is off-chain only |
| Pay-per-token AI over MPP | 20 | 20 | 18 | 14 | 72 | experimental channels, needs an LLM key |
| CCTP and passkey onboarding | 21 | 15 | 21 | 14 | 71 | two chains, low novelty |
| Carimbo 2.0 (VAT refund) | 21 | 16 | 19 | 14 | 70 | the earlier HackMeridian project is public |
| x402/MPP payments dashboard | 22 | 17 | 17 | 14 | 70 | attribution is heuristic |

## 9. Hackathon FAQ

https://github.com/briwylde08/stellar-hackathon-faq dates from February 2025 and covers only Etherfuse, Blend and DeFindex. Useful points:
- build a demo or mock mode from the start, and document the gaps;
- testnet assets are fragmented: each protocol uses a different testnet USDC;
- a text memo is limited to 28 bytes;
- after sending, poll transactions that come back PENDING;
- Soroban transactions need `simulateTransaction` first.

## 10. AI tooling for Claude Code (install only with the user's OK)

- **Stellar Skills:** `/plugin marketplace add stellar/stellar-dev-skill`, then `/plugin install stellar-dev@stellar-dev`. Alternative: copy the repo's `skills/` folder into `%USERPROFILE%\.claude\skills\`. https://skills.stellar.org/
- **Stellar Docs MCP (no login):** `claude mcp add --transport http --scope user stellar-docs "https://developers.stellar.org/mcp"`
- **Raven MCP (OAuth login):** `claude mcp add --transport http stellar-raven "https://raven.stellar.org/mcp"`, then `/mcp` → Authenticate.
- **Stellar CLI on Windows:** `winget install --id Stellar.StellarCLI`, or `cargo install --locked stellar-cli`.
- **Agent-friendly CLI commands:** `stellar token balance|transfer|approve`, `--output json`, `contract init` (generates an AGENTS.md). https://developers.stellar.org/docs/tools/cli/agent-cli

## 11. Open questions (to resolve during the build)

- [x] Which OZ `stellar-contracts` release works with `soroban-sdk` 30.0.0? None on crates.io yet (0.8.0 and v0.9.0-rc.1 target sdk 28). `main` commit `a3725b8` (2026-12-14) is the first on sdk 30; we pin it (decision 0001).
- [ ] Is the name "Spillway" free in crypto or fintech? (before step 9)
- [x] Faucet stablecoin or Circle testnet USDC: our own `test-usd` faucet token; the vault accepts any SEP-41 token (decision 0002).
- [x] How to simulate the issuer side (NAV, redemption window, gate)? SEP-40-shaped NAV oracle, a redemption desk with T+1, forward pricing and a 10% daily gate (decision 0003).
- [ ] Can a DoraHacks BUIDL be edited after it is first submitted? (step 5)
- [ ] Does Templar Precept or XOXNO already offer RWA exits? (their pages refused to load; recheck before step 9)

## 12. Learned while building (step 5, 2026-12-15)

- **Testnet resets:** "Testnet resets typically happen 2-4 times per year", announced at least two weeks ahead; "There are no more resets scheduled for 2026." Source: https://developers.stellar.org/docs/networks (section "Testnet and Futurenet data reset"). The demo re-uploads the committed Wasm if testnet loses it (decision 0005).
- **TypeScript bindings:** Stellar CLI 30.0.1 prints that `stellar contract bindings typescript` is deprecated in favour of the generator shipped with `@stellar/stellar-sdk` (`stellar-js generate --wasm … --output-dir … --contract-name …`). It outputs `client.ts`, `types.ts` (with typed events and event topic filters) and `index.ts`, and no static `deploy`: use `contract.Client.deploy(args, { wasmHash, salt, … })` from the SDK. Source: the SDK README, section "CLI".
- **SDK 17 behaviour:**
  - the generated client's `tx.result` returns a known contract error as an `Err` value (message = the Rust doc comment of the variant) instead of throwing; `signAndSend()` throws on a failed simulation;
  - the XDR layer is new (`@stellar/js-xdr` 5): enum values are static properties (`xdr.ContractDataDurability.persistent`), struct fields are read-only properties;
  - `hash()` returns a `Uint8Array`.
- **Timing:** about 5 s per transaction on testnet (simulate, send, poll). The full demo is 22 transactions plus a 60 s settlement wait, about 3 minutes.
- **npm 11.20:** install scripts need an `allowScripts` approval; `esbuild`'s postinstall is skipped with a warning, and `tsx` still works because the platform binary is an optional dependency.
- **typescript-eslint 8.76** supports TypeScript `>=4.8.4 <6.1.0`, so the repo pins TypeScript 6.0.3 rather than 7.
