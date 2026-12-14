# 0001: OpenZeppelin Stellar Contracts version

- **Status:** accepted (2026-12-15)

## Context

The hackathon asks for Protocol 30 tooling: Stellar CLI 30.0.1 and `soroban-sdk` 30.0.0. We use the OpenZeppelin RWA token (SEP-57 / ERC-3643 style) for the simulated fund and plan to use the OpenZeppelin Vault (ERC-4626) for Spillway.

On 2026-12-15:

- the latest crates.io release, `0.8.0` (2026-10-20), requires `soroban-sdk ^28`;
- the `v0.9.0-rc.1` tag still requires `soroban-sdk 28`;
- `main` moved to `soroban-sdk 30.0.0` in commit [`a3725b8`](https://github.com/OpenZeppelin/stellar-contracts/commit/a3725b841f2209cb686e7597258b71e852c928f1) ("Bump soroban-sdk to 30.0.0", #1021, 2026-12-14).

A contract cannot mix two `soroban-sdk` majors.

## Decision

Depend on OpenZeppelin through git, **pinned to commit `a3725b8`**, together with `soroban-sdk` 30.0.0.

## Consequences

- We follow the organisers' recommended stack, and we can use Protocol 30 features later (muxed contract addresses, PLAN step 8a).
- The pinned commit is not a tagged release. Between `0.8.0` and `a3725b8`, `main` adds the SDK bump, vesting wallets and an RWA document-size fix. The audits in the OpenZeppelin repo cover released versions, so `docs/SECURITY.md` (step 7) must say so.
- `Cargo.lock` is committed, so builds are reproducible.
- If OpenZeppelin publishes a crates.io release on `soroban-sdk` 30 before the deadline, we switch to it.

## Build note

With `soroban-sdk` 30, a plain `cargo build --target wasm32v1-none` stops with "soroban-sdk requires stellar-cli v30.0.0+ to build a contract". Contracts are built with `stellar contract build` (Stellar CLI 30.0.1), which calls cargo for us. `cargo test` and `cargo clippy` work as usual.
