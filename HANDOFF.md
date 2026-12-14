# HANDOFF.md: current state for the next session

_Last updated: 2026-12-15, end of session 2 ("Spillway: step 1, tooling and spike")._

## State
- **Done:**
  - step 0: research, idea (**Spillway**), project docs, local git repo;
  - step 1 (except the push):
    - Stellar CLI 30.0.1 installed (winget);
    - Stellar Docs MCP added to Claude Code (user scope; active in new conversations);
    - Cargo workspace `contracts/` with three simulated contracts: `mock-fund` (OZ RWA token, dOVN), `mock-kyc` (allowlist identity verifier), `mock-compliance` (OZ compliance, no module);
    - 12 unit tests pass, `cargo clippy --all-targets -- -D warnings` is clean;
    - the three contracts are deployed on testnet, with a KYC, a mint and a rejected transfer to an unverified account (`docs/DEPLOYMENTS.md`).
- **Not done yet:**
  - no GitHub remote, so nothing is pushed (waiting on the user, see below);
  - no `test-usd`, NAV oracle, redemption desk or vault yet;
  - no CI, no scripts, no web app.

## Decisions taken
- Everything from session 1 still holds (see PLAN.md and CLAUDE.md).
- **OpenZeppelin pinned to git commit `a3725b8`** with `soroban-sdk` 30.0.0: no crates.io release supports sdk 30 yet. `docs/decisions/0001-openzeppelin-version.md`.
- **Build with `stellar contract build`**: sdk 30 refuses a plain `cargo build --target wasm32v1-none`. `cargo test` and `cargo clippy` work normally.
- **Demo stablecoin: our own `test-usd` faucet token**; the vault will accept any SEP-41 token (so Circle USDC works by configuration). `docs/decisions/0002-demo-stablecoin.md`.
- **Separate crates** for the simulated KYC and compliance (a Soroban contract cannot call itself, so the token needs them as separate contracts).
- **Git email:** the user keeps `dev.wolfyo@gmail.com` for public commits (it is a dedicated dev address).
- **Disk space is limited** (about 39 GB free): the cargo target dir lives at `C:/Users/nicol/.spillway-target`, set by the gitignored `contracts/.cargo/config.toml`. Clean up after experiments.
- `test_snapshots/` folders written by `cargo test` are gitignored.

## Testnet identities (Stellar CLI keystore, `C:\Users\nicol\.config\stellar\identity\`, never in git)
- `spillway-deployer`: `GC4LZSEML34ICUVREAZ3V442DU7K7Z7BQNKTMEBSSOXCUNN4U3T2GJLJ`, admin and manager of the spike contracts.
- `spillway-stranger`: an unverified account used to show a rejected transfer.
- CLI aliases: `spillway-kyc`, `spillway-compliance`, `spillway-fund`.

## Open problems and questions
- **User action:** create the empty public GitHub repo `spillway`, then we add the remote and push. Assumed URL: `https://github.com/W0lfyo/spillway` (it is in `contracts/Cargo.toml`, so fix it if the handle differs).
- The OZ audits cover released versions, not commit `a3725b8`: say so in `docs/SECURITY.md` (step 7). Switch to a crates.io release if one ships on sdk 30 before the deadline.
- Optional: the Stellar Skills plugin (`/plugin marketplace add stellar/stellar-dev-skill`, then `/plugin install stellar-dev@stellar-dev`). The user must type these commands.

## Next task
1. Finish step 1: push to GitHub once the repo exists.
2. **PLAN.md step 2: UX sketches (front first).** Static HTML mockups of landing, Instant exit, Provide liquidity and Vault dashboard, then agree on the visual style. No real UI code before the user validates.

**Recommended model for the next session: Sonnet, medium effort** (mockups). Go back to Opus, high effort, for step 3 (contracts).

## Message to paste in the new conversation
```
We are continuing the Spillway project (Stellar Hacks: Full Orbit hackathon, deadline 29/12/2026 21:00 Paris).
Read CLAUDE.md, then PLAN.md, then HANDOFF.md (and RESEARCH.md if needed).
Then run the next unfinished step of PLAN.md.
Remember: talk to me in French, ask me before any install, tell me exactly what I need to do on my side.
```
