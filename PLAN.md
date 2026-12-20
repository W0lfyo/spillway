# PLAN.md: Spillway

The steps are ordered. Each step lists what we do, what must work at the end ("Done when"), and an estimate in working sessions.

- **Step 5 produces a minimal version that is already submittable.** Everything after it improves the score, ordered by impact.
- **Deadline:** 2026-12-29 21:00 Paris. Target: submission ready on **2026-12-27**, which leaves 2 days of margin.
- **Budget:** about 11 to 13 sessions over the 15 days left on 2026-12-14, so roughly one session per day. If we fall behind, apply the cut list at the bottom.
- **Revised calendar (2026-12-21):** steps 0–5 took 6 sessions on 14–15 Dec, then no work until 21 Dec. 5 to 7 sessions remain for 7 days before the target, so one session a day from now on:
  - 21 Dec: step 6, session 1 (app skeleton, wallet and demo mode, Instant exit and LP screens);
  - 22 Dec: step 6, session 2 (dashboard, NAV publisher and keeper job, GitHub Pages);
  - 23 Dec: step 7 (CI, ESLint, property tests, SECURITY.md, ARCHITECTURE.md);
  - 24–26 Dec: step 8a and 8b if time allows; 8c and 8d are cut first;
  - 27 Dec: step 9 (final README, video script; the user records the video and submits);
  - 28–29 Dec: margin only.

## Status

| # | Step | Status | Sessions |
|---|---|---|---|
| 0 | Research, idea choice, project docs, git init | ✅ done (2026-12-14) | 1 |
| 1 | Tooling and technical spike | ✅ done (2026-12-15) | 1 |
| 2 | UX sketches (front first) | ✅ done (2026-12-15), mockups in `docs/mockups/index.html` | 1 |
| 3 | Simulated fund environment (contracts) | ✅ done (2026-12-15), decision 0003 | 1 |
| 4 | Spillway vault core (contracts) | ✅ done (2026-12-15), decision 0004 | 1 (2 planned) |
| 5 | Testnet deploy, one-command demo, README v1: **MVP submittable** | ✅ done (2026-12-15), decision 0005 | 1 |
| 6 | Web app, live on GitHub Pages | ⏳ next | 2 |
| 7 | Quality pass (tests, fuzz, CI, docs) | ⬜ | 1–2 |
| 8 | Impact improvements (8a→8d) | ⬜ | 1–2 |
| 9 | Final polish and submission | ⬜ | 1 |

---

## Step 0: Research and project setup ✅
- Done: research (RESEARCH.md), shortlist in two rounds, Spillway chosen, CLAUDE.md, PLAN.md, HANDOFF.md, SUBMISSION_CHECKLIST.md, git repo initialised.

## Step 1: Tooling and technical spike (1 session, Opus high effort) ✅

**Result (2026-12-15):** Stellar CLI 30.0.1 installed; workspace `contracts/` with `mock-fund`, `mock-kyc`, `mock-compliance` (12 tests, clippy clean); OZ pinned to `a3725b8` (decision 0001); `test-usd` faucet chosen (decision 0002); the three contracts deployed on testnet, with a mint and a rejected transfer (`docs/DEPLOYMENTS.md`). Pushed to https://github.com/W0lfyo/spillway.

**Do:**
- Ask the user, then install **Stellar CLI 30.0.1** (`winget install --id Stellar.StellarCLI`, falling back to `cargo install --locked stellar-cli --version 30.0.1`). Check it with `stellar --version`.
- Optional, after asking: the Stellar Skills plugin for Claude Code and the Stellar Docs MCP server (see RESEARCH.md §10).
- **User action:** create an empty **public** GitHub repo named `spillway`. Then add the remote and push.
- Create the Cargo workspace skeleton under `contracts/`.
- Find the OpenZeppelin `stellar-contracts` version that works with `soroban-sdk` 30.0.0, including its RWA and Vault modules.
- Spike: compile a minimal OZ RWA token and deploy it on testnet, with a testnet identity created by the CLI and funded by Friendbot.
- Decide: our own faucet stablecoin (`test-usd`) or Circle testnet USDC. Default is the faucet token, because judges need a one-command demo with no manual faucet.

**Done when:**
- `stellar contract build` (sdk 30 refuses a plain `cargo build` to wasm) and `cargo test` pass on the skeleton. ✅
- One contract is deployed on testnet and its ID is recorded. ✅
- The repo is pushed to GitHub. ✅

## Step 2: UX sketches, front first (1 session, Sonnet medium effort)

**Do:** static mockups, shown as an HTML preview, of:
1. Landing: the problem in one sentence, with live numbers.
2. **Holder, Instant exit:** eligibility check, NAV, fee, payout, confirm.
3. **LP, Provide liquidity:** deposit, share price, APY breakdown (exit fees plus fund yield), withdraw or queue.
4. **Vault dashboard:** idle liquidity, shares pending redemption, next settlement, guard status (NAV freshness, caps), tx links.

Then agree on a visual style: colours, typography, logo.

**Done when:** the user has validated the mockups. No real UI code before that.

## Step 3: Simulated fund environment (1–2 sessions, Opus high effort) ✅

**Result (2026-12-15):** new crates `sep40` (shared SEP-40 types), `nav-oracle`, `test-usd`, `redemption-desk` (subscribe, T+1 redemption with forward pricing, 10% daily gate), `integration-tests` (shared `FundEnv` fixture + 4 cross-contract scenarios); `mock-kyc` gained a testnet-only `self_verify`. 70 tests pass, clippy clean, all six contracts build to Wasm (19–42 KB). Design choices in `docs/decisions/0003-simulated-fund-environment.md`. Not deployed yet (step 5 deploys everything with `deploy.ts`).

These contracts stand in for the real-world parts that do not exist on testnet. Every one is labelled "simulated" in the code and README.

- `mock-fund`: a SEP-57 / OZ RWA token, "Demo Overnight Fund" (`dOVN`).
  - Identity verifier: a mock KYC registry. On testnet only, it has a `self_verify` entry point that is clearly labelled.
  - Compliance module: allowlist.
  - The NAV grows daily.
- `nav-oracle`: an issuer-published NAV with timestamps, SEP-40-style `lastprice`.
- `redemption-desk`: accepts shares and pays the stablecoin at NAV after a T+1 delay (based on ledger time), with a daily gate of 10% of net assets, as in Spiko's prospectus.
- `test-usd`: the faucet stablecoin, if chosen in step 1.

**Done when:** unit tests pass for each contract, and a Rust integration test runs subscribe → redeem → settle.

## Step 4: Spillway vault core (2 sessions, Opus high effort) ✅

**Result (2026-12-15, one session):** new crate `spillway-vault` (74 KB Wasm): OZ `FungibleVault` (ERC-4626) interface with our own valuation plugged into `VaultOverrides` (`SpillwayShares`), `quote_exit` / `instant_exit` (eligibility via the fund's identity verifier, NAV staleness and jump guards, slippage, three caps, free liquidity), keeper `submit_redemptions` / `settle`, LP queue `request_withdraw` / `claim` (FIFO, amount fixed at request), `guardian` pause that never blocks LP exits, bounded `set_params`. `SpillwayEnv` fixture and 36 new tests (`vault_lp`, `vault_exit`, `vault_keeper`, `vault_scenario`): 106 tests pass, clippy clean. Design in `docs/decisions/0004-vault-accounting.md`. Not deployed yet (step 5).

**LP side:**
- `deposit` gives vault shares, built on the OZ Vault (ERC-4626).
- `withdraw` pays out instantly up to the idle liquidity. Beyond that, `request_withdraw` → queue → `claim`, an asynchronous pattern in the style of ERC-7540.

**Holder side:**
- `quote_exit` and `instant_exit(holder, shares, min_out)`.
- Checks:
  1. the holder's eligibility, via the fund's own identity registry;
  2. the NAV guard: staleness, maximum deviation, maximum daily move;
  3. caps: per transaction, per 24 hours, per holder.
- Then the fee and the payout.

**Keeper side** (anyone can call these):
- `submit_redemptions` sends shares to the desk.
- `settle` collects the matured payouts.

**Accounting:** total assets = idle stablecoin + fund shares × NAV + matured claims. Exit fees accrue to LPs.

**Admin:**
- Roles with OZ access control, pause, and parameter setters with bounds.
- An event for every state change, and typed errors.

**Done when:** the full scenario passes in a Rust integration test that uses the step 3 contracts:
1. LP deposit;
2. holder exit;
3. submit;
4. time travel to T+1;
5. settle;
6. LP withdraw with profit.

## Step 5: Testnet deploy, one-command demo, README v1 = MVP submittable (1 session, Opus medium effort) ✅

**Result (2026-12-15):** Node workspace (`@stellar/stellar-sdk` 17.4.0, TypeScript 6.0.3, tsx); release Wasm committed in `deployments/wasm`; TS clients generated by `stellar-js generate` into `packages/contracts`; `scripts/deploy.ts` (idempotent, deterministic salts) made the long-lived deployment in `deployments/testnet.json`; `scripts/demo.ts` deploys a fresh stack per run (decision 0005). **A fresh clone ran `npm install && npm run demo` successfully: 22 testnet transactions in 192 s**, recorded in `docs/DEPLOYMENTS.md`. README v1, `AGENTS.md`, `LICENSE` (MIT), `.env.example`. The DoraHacks BUIDL draft is a user action (see HANDOFF).

**Do:**
- `scripts/deploy.ts`: idempotent, writes `deployments/testnet.json`.
- `scripts/demo.ts` (`npm run demo`):
  - creates fresh Friendbot accounts;
  - runs LP deposit → holder exit → redemption → settlement → LP withdraw;
  - prints explorer links.
- README v1: what, who, how to run, contract IDs, tx hashes, real vs simulated.
- `AGENTS.md`, `LICENSE`, `docs/DEPLOYMENTS.md`.
- Push.
- Optional safety net: create the DoraHacks BUIDL draft now. Check whether it can be edited until the deadline.

**Done when:** a fresh clone in a clean folder runs `npm install && npm run demo` successfully on testnet.

## Step 6: Web app (2 sessions, Sonnet or Opus, medium effort)

**Do:**
- Build the validated mockups: Wallets Kit connection plus demo mode (throwaway accounts).
- Show live testnet data through RPC, and a link for every tx.
- Use the long-lived deployment (`deployments/testnet.json`) and the `@spillway/contracts` clients.
- Keep its NAV fresh: a scheduled publisher (for example a GitHub Actions cron with the deployer key as a repository secret, **user action** to add the secret), plus a keeper for `submit_redemptions` / `settle`. Without it, exits stop after 26 h.
- Deploy to GitHub Pages.

**Done when:** the live link runs an exit and an LP deposit end to end on testnet.

## Step 7: Quality pass (1–2 sessions, Opus high effort)

**Do:**
- `proptest` invariants, a `cargo-fuzz` harness, and coverage.
- Clippy clean and rustdoc.
- GitHub Actions CI with a badge. If feasible, e2e tests against a local `stellar/quickstart` network in Docker.
- `docs/SECURITY.md` (threat model, known limits), `docs/ARCHITECTURE.md` (diagram), decision records.
- A reproducible wasm build, and optionally verified source via SEP-58 or Stellar Registry.

**Done when:** CI is green and the README lists the tests and how to run them.

## Step 8: Impact improvements (1–2 sessions, in this order, as time allows)

- **8a. Muxed custodial payouts** (P30, CAP-84): pay an exit to a custodian's omnibus account with a sub-account ID. Small.
- **8b. Second NAV source** with a divergence guard (multi-source median). Small.
- **8c. Classic regulated asset support** (BENJI-like): an AUTH_REQUIRED classic asset through its SAC, plus CAP-73 `trust` for the payout trustline. Medium.
- **8d. Liquidation backstop** for lenders holding gated collateral (for example Blend). Large: most likely a design doc only.

## Step 9: Final polish and submission (1 session, Sonnet medium effort). Target 2026-12-27.

**Do:**
- Final README and architecture diagram.
- A 2–3 minute demo video. **User action:** record the screen, Claude writes the script.
- DoraHacks BUIDL text.
- Go through `SUBMISSION_CHECKLIST.md`.
- Tag `v1.0.0`.
- **User action:** submit on DoraHacks.

**Done when:** submitted and every checklist item is ticked.

---

## Cut list (apply from the top if we are late)

1. 8d liquidation backstop
2. 8c classic asset support
3. 8b second NAV source
4. 8a muxed payouts
5. e2e CI on Docker (keep unit and integration tests)
6. Web app reduced to Instant exit plus Dashboard (the LP actions stay in the demo script)
7. GitHub Pages live link (the one-command demo stays)

**Never cut:** the step 5 MVP, the honest README, contract IDs and tx hashes, the checklist pass.
