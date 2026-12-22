# 0003: Simulated fund environment

- **Status:** accepted (2026-12-15)

## Context

Spillway needs a gated fund to exit from. On testnet no real tokenized money-market fund exists, so we simulate the issuer's side: the share token and its KYC (step 1), plus the NAV feed, the stablecoin and the transfer agent that subscribes and redeems shares. The simulation must follow the rules of real funds closely enough that the vault's logic would carry over, while staying small and testable.

Reference rules for the Spiko SAFO funds, as summarised by [RedStone (October 2026)](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/): daily dealing at NAV, T+1 settlement, a redemption gate at 10% of net assets per day.

> **Correction (2026-12-22):** Spiko's [prospectus](https://cdn.spiko.finance/legal_docs/EN/Prospectus_Spiko_SICAV_EN.pdf) sets that threshold at 25% of net assets for the SAFO funds; 10% is the threshold of its T-bill funds. The simulated desk keeps 10%, the stricter of the two.

## Decisions

1. **NAV feed: `nav-oracle`, SEP-40 read interface.** It exposes `lastprice`, `price`, `prices`, `decimals` (7), `resolution` (one day), `base` (`USD`), `assets`. SDF's asset issuance guide warns that SEP-40 is not a generic NAV standard; we use its shape only because consumers (our vault, explorers, other protocols) already know it. The shared types live in the `sep40` crate.
   - Timestamps come from the ledger and must strictly increase, so a consumer can always judge freshness. The vault's staleness and deviation guards (step 4) rely on this.
   - `publish_accrued` grows the last NAV by a yearly yield, pro rata of elapsed time (simple interest), to simulate a money-market fund's daily NAV without an off-chain feed.
2. **Transfer agent: `redemption-desk`.**
   - `subscribe` is instant (shares minted at the latest NAV). Real subscriptions also settle later; this is not what Spillway is about, so we keep it simple and say so.
   - `request_redemption` takes the shares at once and matures after `settlement_delay` (T+1 by default). Shares stay in circulation until settled, as with a real pending redemption.
   - **Forward pricing:** `settle` pays at the latest NAV, which must have been published *after* the request. A holder never redeems at a price known when the request was made; this matches real funds and lets the vault earn the yield while it waits.
   - **Daily gate:** all requests of one UTC day may not exceed `gate_bps` of the fund supply snapshotted at the first request of the day. A request above the remaining gate is **rejected**, not partly deferred; the caller asks for less, or tomorrow. `gate_remaining()` tells it how much is left. Business days and cut-off times are not simulated.
   - The desk pays from its own stablecoin balance: subscription cash, plus top-ups minted by the issuer to represent the fund's income. If the reserve is short, settlement fails (`InsufficientReserve`) rather than paying partly.
   - Anyone can call `settle`: Spillway's keeper needs no special role at the issuer.
   - The fund and the stablecoin must have the same decimals (checked in the constructor).
3. **Demo onboarding: `mock-kyc.self_verify`.** When the admin turns it on (off by default), any account can add itself to the allowlist. It stands for "this investor completed the issuer's KYC", so the demo can use fresh Friendbot accounts. Clearly labelled testnet-only.
4. **Testnet settlement delay.** Judges cannot wait a day. The testnet deploy will use a short `settlement_delay` (about a minute) and say so in the README; tests use the real T+1.
5. **Test fixture crate: `integration-tests`.** It deploys and wires the whole environment in a test `Env` (`FundEnv`), the same way the deploy script will. The vault's tests (step 4) reuse it. It is never built to Wasm.

## Consequences

- When the vault (a contract) calls `request_redemption`, the desk's nested `fund.transfer(vault, desk, shares)` needs the vault's authorization for a call it does not make directly: the vault must use `authorize_as_current_contract` for that sub-invocation (step 4).
- Rounding always goes against the person receiving (shares and payouts are rounded down), so the desk never pays out value it does not have.
- The README's "What's real vs simulated" table lists `nav-oracle`, `redemption-desk`, `test-usd` and `self_verify`.
