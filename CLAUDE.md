# CLAUDE.md: Spillway (Stellar Hacks: Full Orbit)

Every new session: read this file, then `PLAN.md`, then `HANDOFF.md`. `RESEARCH.md` holds the research and its sources.
`HACKATHON_BRIEF.md` (local only, not committed) is the reference for every hackathon rule; re-read it when a rule matters.

## Project

**Spillway: instant exits for gated tokenized funds on Stellar.**

- About 83% of RWA value on Stellar (mostly tokenized money-market funds such as Spiko SAFO and Franklin BENJI) has no on-chain market: only allowlisted wallets may hold the shares, and the only way out is the issuer's T+1 redemption on business days.
- Spillway is a compliance-aware liquidity vault:
  - Liquidity providers (LPs) deposit a stablecoin.
  - An eligible fund holder sells shares to the vault instantly, at a guarded NAV minus a small fee.
  - The vault is itself an approved holder. It redeems the shares with the issuer on the fund's normal schedule, and LPs earn the fee plus the fund's yield in the meantime.
- On testnet, the fund, its KYC registry, its NAV feed and its redemption desk are **simulated by our own contracts** (no real fund exists there). This is stated plainly in the README.

**Hackathon:** Stellar Hacks: Full Orbit (DoraHacks, Stellar Development Foundation). The deadline is **2026-12-29 21:00 Paris time** (the DoraHacks countdown is the official clock). Our own target is to have the submission ready by **2026-12-27**.

**Judging:** Working product 30, Innovation 25, Market fit 25, Code quality 20. Only work done between 14 and 29 Dec 2026 counts. Judges clone, build, run and check on-chain references. A claim they cannot confirm counts as not done.

**Team:** one participant (DoraHacks handle `w0lfyo`). Claude writes all the code and the user validates the major decisions.

## Stack

| Layer | Choice |
|---|---|
| Network | Stellar **testnet**, Protocol 30 "Bell" |
| Contracts | Rust, `soroban-sdk` 30.0.0, target `wasm32v1-none`, OpenZeppelin Stellar Contracts (RWA token / SEP-57, Vault / ERC-4626, access control, pausable). OZ is pinned to git commit `a3725b8` (first commit on sdk 30, no crates.io release yet): see `docs/decisions/0001-openzeppelin-version.md`. Build contracts with `stellar contract build`, not plain `cargo build`. |
| CLI | Stellar CLI 30.0.1 |
| Scripts and demo | Node 22.12 or later (26 installed), TypeScript 6.0 run with tsx, `@stellar/stellar-sdk` 17.4.0, TS clients generated with `stellar-js generate` (from the SDK; the CLI command is deprecated) into `packages/contracts` |
| Web app | Vite + React + TypeScript, Stellar Wallets Kit, plus a "demo mode" with throwaway testnet accounts. Static deploy (GitHub Pages). |
| CI | GitHub Actions: `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`, wasm build, web lint/test/build |

**Local environment** (checked 2026-12-14):
- Windows 11, Git Bash and PowerShell.
- `rustc` 1.100.0 with `wasm32v1-none`, VS Build Tools 18.
- Node 26.13.1 and npm 11.20, git 2.56, Docker 29.8 (usable for a local Stellar network via `stellar/quickstart`).
- Stellar CLI 30.0.1 installed 2026-12-15 (`C:\Program Files (x86)\Stellar CLI`). **Missing:** `gh`.
- **Disk space is limited** (about 39 GB free on 2026-12-15): keep caches small, clean up after experiments.
- The repo lives in OneDrive. The cargo target dir is set outside OneDrive by `contracts/.cargo/config.toml` (gitignored, local only) to `C:/Users/nicol/.spillway-target`.

## Repository layout (target)

```
contracts/            Cargo workspace
  spillway-vault/     the product: LP vault, instant exit, T+1 redemption queue
  mock-fund/          simulated gated fund share token (OZ RWA token, dOVN)
  sep40/              shared SEP-40 price feed types and client (no contract)
  mock-kyc/           simulated KYC registry (allowlist, testnet-only self_verify)
  mock-compliance/    simulated compliance contract (OZ compliance, modules optional)
  nav-oracle/         simulated issuer NAV feed (with timestamps)
  redemption-desk/    simulated issuer redemption window (T+1, daily gate)
  test-usd/           faucet stablecoin for the demo (decision 0002)
  integration-tests/  shared test fixture (FundEnv) and cross-contract scenarios, never deployed
apps/web/             front end (step 6)
packages/contracts/   @spillway/contracts: generated TS clients (npm run bindings)
scripts/              deploy.ts, demo.ts (the one-command demo), bindings.ts, lib/
deployments/          testnet.json (written by deploy.ts) and wasm/ (committed release builds)
docs/                 architecture, security model, decision records, deployments and tx hashes
```

## Working rules

- **Language:**
  - The product is in English: UI, README, code, comments, commit messages, and the docs in this repo.
  - Talk to the user **in French**, simply. Explain every new concept: what it is, why it helps us win, and what it costs in work.
- **Front first:** show sketches or mockups and get the user's validation before writing real UI code.
- **No attribution in commits:** never add a `Co-Authored-By` line or any Claude attribution to commits or PRs. This user instruction overrides any default.
- **Ask before installing:** ask the user before any download or install (CLI, SDK, npm/cargo packages, plugins, MCP servers). Say what it is and why it is needed now.
- **Waits:** avoid needless long waits. Do the necessary ones (builds, deploys, network confirmations).
- **Honesty:**
  - Never present something as done or real when it is mocked. The README keeps a "What's real vs simulated" table.
  - No hidden content meant to influence judging, including text aimed at AI judges. It is disqualifying.
  - No fake or borrowed on-chain evidence. All tx hashes come from our own runs.
- **No secrets in git:** no private keys, seed phrases or API keys. Use `.env` (gitignored) plus `.env.example`. Testnet identities stay in the Stellar CLI keystore, never in the repo.
- **Commits:** commit at least at the end of every working block, with conventional commit messages (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `ci:`).
- **Verify, don't claim:** run builds and tests before saying something works. Record every deployed contract ID and demo tx hash in `docs/DEPLOYMENTS.md`.
- **Tidy repo:** keep the folder clean, so a new session understands the project from CLAUDE.md, PLAN.md and HANDOFF.md alone.

## Quality bar (aim: Working product 30/30, Code quality 20/20)

**Contracts:**
- Typed errors (`#[contracterror]`) and an event for every state change.
- OZ access control and pausable. No `unwrap()` on user input.
- Checks-effects-interactions.
- Rustdoc on every public function.

**Tests:**
- Unit tests for every function, and integration tests that run the full scenario across all contracts.
- Property tests (`proptest`) on vault invariants: no value is created by rounding, and an LP can never withdraw more than its share.
- A fuzz harness, following the Stellar fuzzing guide.

**Tooling:**
- `cargo fmt`, `cargo clippy -D warnings`, ESLint plus strict TypeScript.
- CI green on every push.

**Demo:**
- A fresh clone runs `npm install && npm run demo` on testnet with no secrets, using Friendbot-funded throwaway accounts.
- The demo prints explorer links for every transaction.

**Docs:**
- README: what it is, who it is for, how to run, contract IDs, tx hashes, real vs simulated.
- AGENTS.md (factual run steps only), `docs/ARCHITECTURE.md`, `docs/SECURITY.md` (threat model and known limits), and decision records.

## Session organisation (Claude Code)

**Name every conversation.** At the start of a session, rename it (desktop app session title) to `Spillway · Étape N : <short topic in French>`, for example `Spillway · Étape 4 : vault`, so the user can tell sessions apart.

**When to switch conversations.** Claude tells the user to open a new conversation when:
- the context gets heavy;
- a PLAN.md step ends;
- the topic changes (contracts to front end to deploy);
- Claude notices it is getting less effective.

Never let a degrading session continue.

**Before every switch:**
1. Update PLAN.md (status of each step).
2. Update RESEARCH.md if something new was learned.
3. Update HANDOFF.md: exact state, decisions, open problems, next task.
4. Commit.
5. Give the user a ready-to-paste message for the new conversation (the template is in HANDOFF.md).

**Recommend a model and effort** for the next session:
- **Opus, high effort:** architecture and contracts.
- **Sonnet, medium effort:** mockups, front-end polish, README.

**Suggest Claude Code features when they help**, and explain how to use them:
- plan mode;
- subagents for wide searches;
- MCP servers: Stellar Docs MCP, or Raven, which needs an OAuth login;
- the Stellar Skills plugin;
- `/compact`.

**Tell the user exactly what to do on their side and when:** create the GitHub repo, record the video, submit on DoraHacks, and so on.

**When the user says "on passe à l'étape suivante",** do the next unfinished PLAN.md step.

**If the deadline gets close** with a lot left, warn the user and propose cuts, using the PLAN.md cut list.
