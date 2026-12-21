# 0007: Custodial payouts and a second NAV source

- **Status:** accepted (2026-12-21)

## Context

Two gaps remained after the first version of the vault:

1. **Custodians.** Many holders of tokenized money-market funds are custodians or brokers that hold shares for many clients in one omnibus account. When such a holder exits, its back office must know which client the payout belongs to. Stellar's answer is the muxed address: an account plus a 64-bit ID (`M…`, CAP-67), and since Protocol 30 a contract plus an ID (`W…`, [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md)). A token transfer to a muxed address credits the underlying account and puts the ID in the transfer event.
2. **A single NAV publisher.** The vault priced exits on the issuer's NAV feed alone. The jump guard (0.5% between two NAVs) bounds one wrong publication, not a series of them, so a compromised publisher could move the price step by step ([`SECURITY.md`](../SECURITY.md), known limits).

## Decisions

### Custodial payouts (muxed holder address)

1. **`instant_exit` takes the holder as a `MuxedAddress`.** A plain address still works (the type accepts both, so existing callers are unchanged). For a muxed address, the authorization, the KYC check, the caps and the fund shares are those of the underlying account; only the payout goes to the muxed address.
2. **The payout always goes to the holder's own account.** We considered a separate `to` argument and chose not to allow a third-party payee: the account that passed KYC is the one paid, and the ID only attributes the payout to a client. A new ID is not a way around the per-holder cap: every sub-account of one custodian shares its cap.
3. **Both events carry the ID.** The stablecoin's SEP-41 transfer event has `to_muxed_id`, and the vault's `InstantExit` event gains `muxed_id`, so a custodian can reconcile from either.
4. **LP side unchanged.** LP functions follow the ERC-4626 interface with plain addresses, and LPs are not gated; muxing them adds nothing for this use case.

### Second NAV source (reference feed with a divergence guard)

1. **A reference feed, set by the admin.** `set_reference_feed(Some(feed))` points the vault to a second SEP-40 feed of the same NAV, run by another party than the issuer (for example the fund administrator or an oracle network). The vault refuses the fund's own feed, and a feed with another base asset or other decimals, so the two NAVs compare as they are. `None` removes it; both changes emit `ReferenceFeedUpdated`.
2. **Check, not median.** Exits are still priced at the fund's own NAV, because the desk redeems at that NAV: pricing at an average or a median would open a gap between what the vault pays and what it receives. The reference feed only confirms the price. With two sources, a median is an average anyway.
3. **Fail closed.** While a reference feed is set, every NAV check (exits, quotes, LP pricing while the vault holds fund shares) also requires the reference NAV to be at most `max_nav_age` old (`ReferenceNavStale`, error 24) and within `max_nav_divergence_bps` of the fund's NAV (`NavDivergence`, error 23). A feed that has no price, or cannot be read at all, counts as stale: exits stop instead of trusting one source.
4. **0.10% by default, half the exit fee.** A money-market fund's NAV moves about 0.01% a day, so two honest feeds a day apart stay far within 0.10%. If one feed is wrong by up to 0.10%, an exit at that price still pays less than the shares are worth once the 0.20% fee is taken, so a single bad feed cannot make an exit profitable at the LPs' expense; a bad reference feed can only stop exits. The parameter is bounded to 1–500 bps like the jump guard.
5. **On testnet, a second instance of `nav-oracle`.** It is deployed next to the first one (`reference` in `deployments/testnet.json`), starts from the first feed's current NAV, and accrues on its own. The keeper key publishes both, so on testnet the guard is real but the independence of the two publishers is simulated. The demo shows the guard on-chain: the second source publishes a NAV 0.5% low, `quote_exit` is refused with `NavDivergence`, then the right NAV reopens exits.

## Consequences

- The vault's Wasm changed, so `npm run deploy` created a new vault (new contract ID) and a second NAV feed; the other contracts kept their IDs. The previous vault stays on testnet with its state and history and is no longer used by the app or the keeper ([`DEPLOYMENTS.md`](../DEPLOYMENTS.md)).
- Exits now depend on two feeds being live. If the keeper stops, both age at the same pace, so nothing changes in practice on testnet; in production the second feed is a second liveness dependency.
- Tests: `vault_custody.rs` (5 tests: `M…` and `W…` payouts with both events, auth and caps on the custodian account), `vault_nav_sources.rs` (6 tests: admin checks, divergence, inclusive limit, stale or empty reference, one-day lag, LP pricing), and the property tests and the fuzzer now draw exits paid to random sub-accounts.
