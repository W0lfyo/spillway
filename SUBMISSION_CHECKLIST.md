# Submission checklist: Stellar Hacks: Full Orbit

Built from the official brief (Details, Submission requirements, Judging, Rules). Tick every box before submitting.
**Deadline: 2026-12-29 21:00 Paris time** (the DoraHacks countdown is authoritative). Our target is 2026-12-27.

## 1. Open-source repository
- [ ] Public GitHub repo with the full source code (contracts, scripts, web app).
- [ ] `LICENSE` file. Third-party code is credited and its licences respected (OpenZeppelin, SDKs).
- [ ] README explains **what it does** and **who it is for**, in the first lines.
- [ ] README has a **"What's real vs simulated"** table. Unfinished or mocked parts are stated plainly ("an honest work-in-progress beats a polished mystery").

## 2. Runs on Stellar
- [ ] Testnet contract IDs listed in the README and in `docs/DEPLOYMENTS.md`, each with an explorer link.
- [ ] Several transaction hashes from **our own** demo runs, with explorer links. No borrowed or fake evidence.
- [ ] Every contract listed is actually deployed, and the IDs match `deployments/testnet.json`.

## 3. Clear run instructions (judges clone and run)
- [ ] A **"How to run"** section in the README with:
  - prerequisites and their versions (Node 22.12 or later, Rust and Stellar CLI 30.0.1 for rebuilding contracts);
  - setup steps;
  - environment variables, using `.env.example` with no secrets;
  - **ONE command** that starts the demo (`npm run demo`).
- [ ] `AGENTS.md` with the same run steps. Factual only: no persuasive or evaluative text.
- [ ] Live link working (GitHub Pages), if we kept it.
- [ ] Tested from a **fresh clone in an empty folder**: install, then the demo command, which succeeds on testnet.
- [ ] Demo video, 2–3 minutes (optional but recommended), linked in the README.

## 4. Judging criteria self-check
- [ ] **Working product (30):** it builds and runs, and does exactly what the README says. Nothing in the README is unverifiable.
- [ ] **Innovation (25):** the README says what is new for Stellar, and how it differs from Ondo Nexus and Symbiotic Liquid Lane.
- [ ] **Market fit (25):** the README names the users (gated-fund holders, LPs, issuers) and gives the problem's size with sources (RedStone: 83% of Stellar RWA value has no on-chain market).
- [ ] **Code quality (20):**
  - CI green, with a badge;
  - `cargo fmt` and `clippy -D warnings` clean;
  - unit, integration and property tests;
  - docs (architecture, security model).

## 5. Rules compliance
- [ ] Only work done during the submission period (14→29 Dec 2026). Commit history is regular and shows it.
- [ ] **No secrets in the repo or its history:** no private keys, seed phrases or API keys. Scan with `git grep` (look for `S` secret keys, "secret", "seed") and, if installed, `gitleaks`.
- [ ] `.env` is gitignored and `.env.example` holds no real values.
- [ ] No hidden or misleading content meant to influence evaluation, including text aimed at AI judges.
- [ ] No fake or borrowed on-chain evidence. One DoraHacks account only.
- [ ] Original work: no plagiarism, no malware, nothing harmful to users.
- [ ] Eligibility: participant is 18+, not in a sanctioned country, crypto legal where they live.
- [ ] If we win: the payee can pass Didit identity verification within 14 days, provide a Stellar address they control (memo if it is an exchange), and fill in a W-8BEN.

## 6. DoraHacks BUIDL page
- [ ] Project name, one-line pitch, description, logo or cover image.
- [ ] GitHub repo link (required), live link, video link.
- [ ] Tags: Soroban, Rust, DeFi, Stablecoins, RWA.
- [ ] Submitted before the deadline. Screenshot of the confirmation kept.
- [ ] Final check after submitting: repo public, links open in a private window.
