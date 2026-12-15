# HANDOFF.md: current state for the next session

_Last updated: 2026-12-15, end of session 5 (step 4, Spillway vault core)._

## State
- **Done:**
  - step 0: research, idea (**Spillway**), project docs, local git repo;
  - step 1: tooling, OZ spike, three contracts deployed on testnet (`docs/DEPLOYMENTS.md`); repo public at https://github.com/W0lfyo/spillway (`origin`, branch `main`);
  - step 2: UX mockups in `docs/mockups/index.html` (validated; sober fintech look, light theme by default);
  - step 3: simulated fund environment (decision 0003): `sep40`, `nav-oracle`, `test-usd`, `redemption-desk`, `mock-kyc.self_verify`, `integration-tests::FundEnv`;
  - step 4: **Spillway vault core** (decision 0004), crate `contracts/spillway-vault` (74 KB Wasm):
    - `accounting.rs`: `SpillwayShares` plugs our valuation into OZ's `VaultOverrides`, so the standard `FungibleVault` (ERC-4626) functions price `spLP` on `cash + fund exposure × NAV − queue debt`; offset 3 (10 decimals);
    - `lib.rs`: `quote_exit`, `instant_exit`, `exit_capacity`, `submit_redemptions`, `settle`, `request_withdraw`, `claim`, `is_claimable`, `set_params`, views (`config`, `params`, `free_liquidity`, `fund_exposure`, `queue_debt`, `queue_totals`, `open_redemptions`, `withdraw_request`, `next_withdraw_id`), pause (admin or `guardian`, LP exits never blocked), unpause (admin);
    - `guards.rs`: NAV staleness and jump guards, caps (tx, holder/day in temporary storage, vault/day), parameter bounds;
    - `interfaces.rs`: minimal clients for the fund, the identity verifier and the desk (no dependency on the mock crates);
    - `integration-tests`: `SpillwayEnv` fixture + `default_params()`; tests `vault_lp.rs` (12), `vault_exit.rs` (13), `vault_keeper.rs` (10), `vault_scenario.rs` (1, the full LP deposit → exit → submit → T+1 → settle → LP withdraws with profit = fee + yield).
  - Checks: `cargo test` **106 tests pass**; `cargo clippy --all-targets -- -D warnings` clean; `cargo fmt` applied; `stellar contract build` builds all seven contracts.
- **Not done yet:** nothing is deployed beyond the step 1 spike; no scripts, no CI, no web app. Property tests and fuzzing are step 7.

## Decisions taken
- Everything from earlier sessions still holds (PLAN.md, CLAUDE.md, decisions 0001 to 0003).
- **Decision 0004** (vault accounting): see `docs/decisions/0004-vault-accounting.md`. Defaults: fee 0.20%, NAV ≤ 26 h old and within 0.5% of the previous one, caps 50k / 100k / 250k tUSD.
- The nested `fund.transfer(vault, desk, shares)` in `submit_redemptions` is authorized with `authorize_as_current_contract`; `submit_needs_no_signature_and_keeps_the_value` proves it (it fails with `Error(Auth, InvalidAction)` when the authorization is removed).
- In tests, `e.events().all()` and `e.auths()` only show the **last** top-level call. `SpillwayEnv` derefs to `FundEnv` (field `base`).
- Git email: `dev.wolfyo@gmail.com` for public commits. Disk space is limited: cargo target dir at `C:/Users/nicol/.spillway-target` (gitignored `contracts/.cargo/config.toml`).

## Testnet identities (Stellar CLI keystore, `C:\Users\nicol\.config\stellar\identity\`, never in git)
- `spillway-deployer`: `GC4LZSEML34ICUVREAZ3V442DU7K7Z7BQNKTMEBSSOXCUNN4U3T2GJLJ`, admin and manager of the spike contracts.
- `spillway-stranger`: an unverified account used to show a rejected transfer.
- CLI aliases: `spillway-kyc`, `spillway-compliance`, `spillway-fund` (step 1 spike; step 5 redeploys everything).

## Open problems and questions
- **For the demo (step 5), decide first:** `npm run demo` must run with no secrets, but publishing a NAV needs the oracle's `publisher` role, and the desk only settles after a NAV published after the request (forward pricing). Options: (a) the demo deploys its own fresh set of contracts with a throwaway issuer each run (simplest, all roles local; reuse uploaded Wasm hashes to save time), or (b) a shared deployment whose NAV is published by a scheduled job. Recommendation: (a) for `npm run demo`, plus one long-lived deployment (`deploy.ts`) for the web app.
- Testnet wiring order (as in `SpillwayEnv::new`): deploy kyc, compliance, fund, oracle, usd, desk (short `settlement_delay`, about 60 s), vault (`default_params`); `compliance.bind_token`; `kyc.set_verified(desk)` and `kyc.set_verified(vault)`; `fund.grant_role(desk, "manager")`; `oracle.publish` a first NAV; `kyc.set_self_verify_enabled(true)`; `vault.grant_role(guardian, "guardian")`.
- If the NAV feed stops while the vault holds fund shares, LP deposits and withdrawals pause by themselves (claims still work): document in `docs/SECURITY.md` (step 7). OZ audits cover released versions, not commit `a3725b8`: say so too.
- Step 7: suggest to the user one `/code-review ultra` run on the vault before submission (they launch it; it is billed).

## Next task
1. **PLAN.md step 5: testnet deploy, one-command demo, README v1 (MVP submittable).** Settle the demo question above first, then `scripts/deploy.ts` (idempotent, writes `deployments/testnet.json`), `scripts/demo.ts` (`npm run demo`, Friendbot accounts, explorer links), TS bindings (`stellar contract bindings typescript`), README v1 with the real-vs-simulated table, `AGENTS.md`, `LICENSE`, `docs/DEPLOYMENTS.md`. Ask the user before any `npm install`.

**Recommended model for the next session: Opus, medium effort** (scripts and deploy; switch to high if the demo design gets tricky).

## Message to paste in the new conversation
```
We are continuing the Spillway project (Stellar Hacks: Full Orbit hackathon, deadline 29/12/2026 21:00 Paris).
Read CLAUDE.md, then PLAN.md, then HANDOFF.md (and RESEARCH.md if needed).
Then run the next unfinished step of PLAN.md.
Remember: talk to me in French, ask me before any install, tell me exactly what I need to do on my side.
```
