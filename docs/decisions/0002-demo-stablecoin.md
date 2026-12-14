# 0002: Stablecoin for the testnet demo

- **Status:** accepted (2026-12-15)

## Context

LPs deposit a stablecoin and exiting holders are paid in it. On testnet we can either use Circle's testnet USDC or deploy our own faucet token.

Judges clone the repo and run `npm install && npm run demo` with no secrets, and they check on-chain references. Circle's testnet faucet is a web form with a captcha and rate limits: a script cannot fund fresh demo accounts with it.

## Decision

Deploy our own SEP-41 faucet token, `test-usd` (tUSD, 7 decimals), clearly labelled as simulated. Anyone can mint a capped amount for themselves on testnet.

The Spillway vault does not depend on `test-usd`: it takes the stablecoin address at construction and works with any SEP-41 token, including a Stellar Asset Contract such as USDC. The README says so.

## Consequences

- The one-command demo and the web app's demo mode work without any manual faucet step.
- About one hour of work for a small contract and its tests (PLAN step 3).
- The README lists `test-usd` in the "What's real vs simulated" table.
