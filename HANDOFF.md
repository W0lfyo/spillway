# HANDOFF.md: current state for the next session

_Last updated: 2026-12-15, end of session 4 (step 3, simulated fund environment)._

## State
- **Done:**
  - step 0: research, idea (**Spillway**), project docs, local git repo;
  - step 1: tooling, OZ spike, three contracts deployed on testnet (`docs/DEPLOYMENTS.md`); repo public at https://github.com/W0lfyo/spillway (`origin`, branch `main`);
  - step 2: UX mockups in `docs/mockups/index.html` (validated; sober fintech look, light theme by default);
  - step 3: simulated fund environment (decision 0003):
    - `sep40`: shared SEP-40 types (`Asset`, `PriceData`) and `PriceFeedClient`; no contract;
    - `nav-oracle`: issuer NAV feed, SEP-40 read side, `publisher` role, strictly increasing ledger timestamps, 30-record history, `publish_accrued(asset, apy_bps)` for daily NAV growth;
    - `test-usd`: OZ fungible token, `faucet` (≤ 1,000,000 tUSD per call, self only) and `mint` (`minter` role);
    - `redemption-desk`: `subscribe` (instant, at NAV), `request_redemption` (T+1, 10% daily gate on the supply snapshot, rejected above the gate), `settle` (anyone; forward pricing: needs a NAV published after the request; fails if the reserve is short), `set_schedule`, pause, views `config`, `request`, `gate_remaining`, `quote_redemption`, `reserve`, `next_request_id`;
    - `mock-kyc`: `self_verify` (testnet only, off by default, `set_self_verify_enabled`);
    - `integration-tests`: `FundEnv` fixture (deploys and wires everything, NAV 1.0, T+1, 10% gate) and 4 scenarios in `tests/fund_lifecycle.rs`.
  - Checks: `cargo test` 70 tests pass; `cargo clippy --all-targets -- -D warnings` clean; `cargo fmt` applied; `stellar contract build` builds the six contracts (19–42 KB).
- **Not done yet:**
  - the new contracts are **not deployed** (step 5 deploys everything with `scripts/deploy.ts`);
  - no vault, no CI, no scripts, no web app.

## Decisions taken
- Everything from earlier sessions still holds (PLAN.md, CLAUDE.md, decisions 0001 and 0002).
- **Decision 0003** (simulated fund environment): SEP-40 shape for the NAV, instant subscription, forward pricing at settlement, daily gate rejects (no partial deferral), desk pays from its own tUSD reserve (issuer tops it up with `test-usd.mint`), `self_verify` for demo onboarding, short settlement delay on testnet (about a minute, stated in the README).
- **Wiring** (as in `FundEnv::new` and the future `deploy.ts`): bind the fund in compliance; `kyc.set_verified(desk)`; `fund.grant_role(desk, "manager", admin)`; publish a first NAV.
- `#[only_admin]` checks the admin's signature; the `caller` argument of `pause`/`unpause` is informational (OZ pattern). Tests check admin auth with `set_auths(&[])`.
- In tests, `e.events().all()` and `e.auths()` only show the **last** top-level call: assert them right after the call under test.
- Git email: `dev.wolfyo@gmail.com` for public commits. Disk space is limited: cargo target dir at `C:/Users/nicol/.spillway-target` (gitignored `contracts/.cargo/config.toml`).

## Testnet identities (Stellar CLI keystore, `C:\Users\nicol\.config\stellar\identity\`, never in git)
- `spillway-deployer`: `GC4LZSEML34ICUVREAZ3V442DU7K7Z7BQNKTMEBSSOXCUNN4U3T2GJLJ`, admin and manager of the spike contracts.
- `spillway-stranger`: an unverified account used to show a rejected transfer.
- CLI aliases: `spillway-kyc`, `spillway-compliance`, `spillway-fund` (step 1 spike; step 5 redeploys everything).

## Open problems and questions
- OZ audits cover released versions, not commit `a3725b8`: say so in `docs/SECURITY.md` (step 7).
- **For the vault (step 4):** when the vault calls `desk.request_redemption(vault, shares)`, the desk's nested `fund.transfer(vault, desk, shares)` needs the vault's auth for a call it does not make directly → use `e.authorize_as_current_contract(...)` for that sub-invocation. Same pattern for any nested token pull.
- The vault reads the NAV through `sep40::PriceFeedClient` (`lastprice`, `decimals`) and the gate through `desk.gate_remaining()`.
- Use the Stellar Skills plugin (`stellar-dev:smart-contracts`, see its `testing.md` for proptest/fuzz) and the Stellar Docs MCP before writing Stellar code.

## Next task
1. **PLAN.md step 4: Spillway vault core** (`contracts/spillway-vault`): OZ Vault (ERC-4626) for LP shares, async LP withdraw queue, `quote_exit` / `instant_exit` with eligibility + NAV guard + caps, keeper `submit_redemptions` / `settle`, accounting, roles, pause, events, typed errors. Integration test of the full scenario on top of `integration_tests::FundEnv` (LP deposit → holder exit → submit → T+1 → settle → LP withdraw with profit). Check the OZ vault module at `a3725b8` first (`packages/tokens/src/vault`, `examples/fungible-vault`).

**Recommended model for the next session: Opus, high effort** (contracts). Step 4 is planned for 2 sessions; plan mode at the start is worth it (vault accounting is the core of the product).

## Message to paste in the new conversation
```
We are continuing the Spillway project (Stellar Hacks: Full Orbit hackathon, deadline 29/12/2026 21:00 Paris).
Read CLAUDE.md, then PLAN.md, then HANDOFF.md (and RESEARCH.md if needed).
Then run the next unfinished step of PLAN.md.
Remember: talk to me in French, ask me before any install, tell me exactly what I need to do on my side.
```
