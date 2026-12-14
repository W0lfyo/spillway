# HANDOFF.md: current state for the next session

_Last updated: 2026-12-15, end of session 3 (step 2, UX mockups)._

## State
- **Done:**
  - step 0: research, idea (**Spillway**), project docs, local git repo;
  - step 1, complete; the repo is public at https://github.com/W0lfyo/spillway (`origin`, branch `main`):
    - Stellar CLI 30.0.1 installed (winget);
    - Stellar Docs MCP added to Claude Code (user scope; active in new conversations);
    - Cargo workspace `contracts/` with three simulated contracts: `mock-fund` (OZ RWA token, dOVN), `mock-kyc` (allowlist identity verifier), `mock-compliance` (OZ compliance, no module);
    - 12 unit tests pass, `cargo clippy --all-targets -- -D warnings` is clean;
    - the three contracts are deployed on testnet, with a KYC, a mint and a rejected transfer to an unverified account (`docs/DEPLOYMENTS.md`).
- **Not done yet:**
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
- The OZ audits cover released versions, not commit `a3725b8`: say so in `docs/SECURITY.md` (step 7). Switch to a crates.io release if one ships on sdk 30 before the deadline.
- Stellar Skills plugin (`stellar-dev`) installed on 2026-12-15: use its skills (`stellar-dev:smart-contracts`, `stellar-dev:dapp`, `stellar-dev:assets`, ...) and the Stellar Docs MCP before writing Stellar code.

## Next task
1. **PLAN.md step 3: simulated fund environment** (`nav-oracle`, `redemption-desk`, `test-usd`; extend `mock-fund`). Rust integration test subscribe → redeem → settle. Use `stellar-dev:smart-contracts` and the Stellar Docs MCP first.

**Step 2 result:** mockups in `docs/mockups/index.html` (4 screens, light theme by default, dark toggle). The user delegated the style choice: sober fintech look. The front gets a real polish pass in step 6 and step 9 (a nice front helps first impressions with judges).

**Recommended model for the next session: Opus, high effort** (contracts).

## Message to paste in the new conversation
```
We are continuing the Spillway project (Stellar Hacks: Full Orbit hackathon, deadline 29/12/2026 21:00 Paris).
Read CLAUDE.md, then PLAN.md, then HANDOFF.md (and RESEARCH.md if needed).
Then run the next unfinished step of PLAN.md.
Remember: talk to me in French, ask me before any install, tell me exactly what I need to do on my side.
```
