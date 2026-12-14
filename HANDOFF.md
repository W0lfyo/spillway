# HANDOFF.md: current state for the next session

_Last updated: 2026-12-14, end of session 1 ("Spillway: research and project setup")._

## State
- **Done:**
  - research in two rounds (see RESEARCH.md);
  - idea chosen: **Spillway**, instant exits for gated tokenized funds on Stellar;
  - CLAUDE.md, PLAN.md, RESEARCH.md, SUBMISSION_CHECKLIST.md written;
  - local git repo initialised on `main`, with a first commit.
- **Not done yet:**
  - no code;
  - Stellar CLI not installed;
  - no GitHub remote;
  - nothing deployed.

## Decisions taken
- **Product scope:**
  - LP vault, instant exit at a guarded NAV, T+1 redemption queue with a simulated issuer desk;
  - the simulated fund is an OZ RWA (SEP-57) token with a mock KYC registry.
- **Simulated on testnet, and said so in the README:** the fund, KYC, NAV feed and redemption desk.
- **Stack:** soroban-sdk 30.0.0, OpenZeppelin Stellar Contracts, Stellar CLI 30.0.1, TypeScript with stellar-sdk 17.4.0, Vite + React web app, GitHub Pages, GitHub Actions.
- **No AI agent and no ZK in the core:** they would be gadget-like and risky here (RESEARCH.md §5).
- **The project stays in the OneDrive folder** (the user's choice). If cargo hits file locks, use `CARGO_TARGET_DIR` outside OneDrive.
- **`HACKATHON_BRIEF.md` is gitignored:** it holds the user's personal details and the organisers' text. It stays local.
- **Never add `Co-Authored-By` lines to commits.**

## Open problems and questions
- The OZ `stellar-contracts` release compatible with soroban-sdk 30 is unconfirmed (step 1).
- Faucet stablecoin or Circle testnet USDC (step 1; default: faucet).
- The git email configured on this machine is a personal address, so it will be public in commits once pushed. The user may switch to their GitHub noreply address before the first push (see the step 1 notes).

## Next task: PLAN.md step 1 (tooling and technical spike)
1. Ask permission, then install Stellar CLI 30.0.1. Optionally the Stellar Skills plugin and the Stellar Docs MCP.
2. The user creates the empty public GitHub repo `spillway`. Before the first push, decide on the git email (personal or noreply).
3. Create the Cargo workspace skeleton. Confirm the OZ version. Deploy a minimal OZ RWA token on testnet.

**Recommended model for the next session: Opus, high effort.**

## Message to paste in the new conversation
```
We are continuing the Spillway project (Stellar Hacks: Full Orbit hackathon, deadline 29/12/2026 21:00 Paris).
Read CLAUDE.md, then PLAN.md, then HANDOFF.md (and RESEARCH.md if needed).
Then run the next unfinished step of PLAN.md (step 1: tooling and technical spike).
Remember: talk to me in French, ask me before any install, tell me exactly what I need to do on my side.
```
