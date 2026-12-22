# 0004: Vault accounting, exit guards and LP queue

> Changed by [decision 0010](0010-fee-release-redemption-size-weekends.md) (2026-12-22): exit fees are released to the LPs over the desk's settlement delay instead of at once.

- **Status:** accepted (2026-12-15)

## Context

The Spillway vault (`contracts/spillway-vault`) holds two things: the stablecoin LPs deposit, and fund shares it buys from exiting holders until the issuer's desk redeems them (T+1, 10% daily gate). LP shares must be priced on both, exits must not let anyone drain the LPs with a bad price, and LPs must always be able to leave, even when the cash is out at the desk.

## Decisions

1. **ERC-4626 interface, Spillway valuation.** The OpenZeppelin `Vault` (commit `a3725b8`) prices shares from the vault's stablecoin balance only, in inherent functions we cannot replace. We keep the standard `FungibleVault` trait and plug our own contract type `SpillwayShares` into OZ's `VaultOverrides` hook. It reuses `Vault::deposit_internal` / `withdraw_internal`, the virtual-offset formula (offset 3, so `spLP` has 10 decimals) and OZ's `mul_div_with_rounding`. Rounding always favours the vault.
   ```
   total_assets = cash + (fund shares held + at the desk, unsettled) × latest NAV − LP queue debt
   ```
2. **The desk is the source of truth for pending redemptions.** The vault keeps a bounded list (16) of its open desk requests and reads `desk.request(id).settled` when valuing them. A settlement made directly at the desk is therefore never counted twice; `settle` then only records it.
3. **Instant exit guards, in order:** holder authorization; eligibility through the fund's own identity verifier (`fund.identity_verifier()` → `try_verify_identity`), so it works with any SEP-57 token; NAV guards (fresh within `max_nav_age`, at most `max_nav_jump_bps` from the previous NAV); slippage (`min_out`); free liquidity; caps per transaction, per holder per UTC day (temporary storage, expires by itself) and per vault per UTC day. Fee in basis points of the NAV value, rounded up.
4. **NAV guard on LP pricing too.** When the vault has fund exposure, `deposit`, `mint`, `withdraw`, `redeem` and `request_withdraw` need a NAV that passes the guards, and the `max_*` views return 0 otherwise. Without it, an LP could enter or leave at a stale price. Claims do not need it (their amount is fixed).
5. **LP queue, ERC-7540 style.** `request_withdraw` burns the LP shares at once and fixes the stablecoin owed at the current price (the LP stops earning and stops bearing risk). The debt is subtracted from `total_assets`, and only cash above it (`free_liquidity`) pays exits and instant LP withdrawals. `claim(id)` pays when `queue_end ≤ claimed_total + cash`: requests become claimable first-in, first-out, and paying one never hurts an earlier one (the sum `claimed + cash` does not change on a claim). Anyone can call `claim`; the cash goes to the receiver fixed at the request.
6. **Keeper functions are permissionless.** `submit_redemptions` sends `min(held, desk.gate_remaining())`. The desk's nested `fund.transfer(vault, desk, shares)` is authorized with `authorize_as_current_contract` (a test without any signature proves it, and fails when the authorization is removed).
7. **Roles and pause.** OZ access control: `admin` sets bounded parameters (`fee_bps ≤ 200`, `max_nav_age` 1 h to 7 days, `max_nav_jump_bps` 1 to 500, caps > 0 and per-tx / per-holder ≤ daily) and unpauses; the `guardian` role (or the admin) can pause. A pause stops deposits and instant exits only: LP withdrawals, claims and keeper functions stay open.
8. **No dependency on the simulated contracts' crates.** The vault declares minimal clients (`interfaces.rs`) for the fund, the identity verifier and the desk, so their exported functions are not linked into the vault's Wasm and any real fund with the same interface works.

## Defaults (testnet and tests)

Fee 0.20%; NAV at most 26 hours old and within 0.5% of the previous one; caps 50,000 tUSD per exit, 100,000 per holder per day, 250,000 per vault per day (`integration_tests::default_params`).

## Consequences

- If the NAV feed stops while the vault holds fund shares, LP deposits and withdrawals pause by themselves (claims still work). To be documented in `docs/SECURITY.md` (step 7).
- `total_assets` makes one cross-contract read per open desk request; the bound of 16 keeps the cost predictable.
- `submit_redemptions` records the desk's request id after the call (the desk is the issuer's trusted contract); this is the one place where checks-effects-interactions is relaxed.
