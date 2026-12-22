# 0009: Classic regulated assets and CAP-73 payout trustlines

- **Status:** accepted (2026-12-21). Contracts, tests, testnet deployment and demo done (2026-12-22, [`DEPLOYMENTS.md`](../DEPLOYMENTS.md)).

## Context

Regulated money-market funds exist on Stellar in two forms:

1. **Contract tokens:** Wasm contracts. The standard form is SEP-57, as in OpenZeppelin RWA tokens: the token names an identity verifier that decides who may hold it. This is what Spillway supported so far (`mock-fund`, `dOVN`). Spiko's eurSAFO is a contract token too, but not this one: it has its own permission manager and `redeem` function (read from its mainnet contract, `CBOOCGZSVRSZFRE4U2NWR2B4RXYVJWRCBTGOUD2JPI2TDJPWMTJX7FZP`, 2026-12-22), so it needs an adapter ([decision 0011](0011-spiko-adapter.md) adds one).
2. **Classic Stellar assets:** the issuer account sets `AUTH_REQUIRED`, `AUTH_REVOCABLE` and `AUTH_CLAWBACK_ENABLED`, and approves each holder's trustline after KYC. Franklin Templeton's BENJI works this way (about $442M on Stellar, [RedStone, October 2026](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/)). Contracts reach such an asset through its built-in Stellar Asset Contract (SAC), which has no identity verifier: its `authorized(id)` reports the issuer's approval.

A second problem comes with classic stablecoins (USDC on Stellar is one). A Stellar account (`G…`) can receive an issued asset only through a trustline, and a Soroban transaction holds a single operation. Before Protocol 26, a holder without a stablecoin trustline needed a separate `ChangeTrust` transaction before an exit could pay them. [CAP-73](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0073.md) added `trust(addr)` to the SAC: a contract can open the trustline during its own call, with the account's authorization. It does nothing for a contract address or when the trustline exists ([SAC docs](https://developers.stellar.org/docs/tokens/stellar-asset-contract#creating-trustlines-from-a-contract)).

## Decisions

### Vault

1. **The fund's kind is read from its address, not configured.** `Address::executable()` tells a SAC (`Executable::StellarAsset`) from a Wasm contract. The vault derives `FundStandard::StellarAsset` or `FundStandard::Sep57` from it each time (no storage, no constructor argument), and exposes it as `fund_standard()`. No setting can contradict the token, and the constructor and every existing function keep their signatures.
2. **Eligibility follows the fund's own rule.** For a SEP-57 token nothing changes (its identity verifier). For a classic asset, the holder's underlying account must be authorized by the issuer (`authorized` returns `true`): a missing trustline, an unapproved one or a frozen one gives `NotEligible`. A contract address with an authorized balance is eligible too.
3. **Payout trustline in the exit (CAP-73).** When the stablecoin is a SAC, `instant_exit` calls `trust(account)` between the share transfer and the payout. One authorization by the holder covers the exit, the share transfer and, when needed, the new trustline. For a muxed holder the trustline is the underlying account's. LP withdrawals and claims do not call `trust`: their receiver does not authorize those calls, and an LP holds the stablecoin already.
4. **XLM cannot be the stablecoin.** XLM's contract refuses `trust`, and a money-market exit is paid in a stablecoin, so the constructor rejects XLM's SAC (`InvalidParameter`).
5. **A frozen vault gets a typed error.** If the issuer of a classic-asset fund has not authorized the vault's balance, or freezes it, `instant_exit` and `submit_redemptions` fail with `VaultNotAuthorized` (error 25) instead of the SAC's error 11, whose number would read as the vault's own `InsufficientShares`. LP cash stays withdrawable; only the fund shares are frozen.

### Simulated issuer side

1. **The desk is the transfer agent and the SAC's admin.** For a classic-asset fund the issuer account hands the SAC's admin role to the desk. The desk then mints at subscription, burns the shares it redeems, and keeps the holder register: `set_holder_authorized` (admin: approve or freeze), and on testnet `self_authorize` (the account's trustline through `trust`, then its approval, in one call) behind an admin switch. These functions refuse an RWA fund (`NotStellarAsset`).
2. **The desk counts the supply.** A SAC has no total supply, and the daily gate is 10% of it. The desk counts the shares it has issued and not burned. That count is the supply because the issuer account locks its keys once the desk is admin, so nobody else can issue.
3. **A classic test stablecoin with its own faucet.** `ctUSD` is a classic asset whose SAC admin is the new `sac-faucet` contract. Its `faucet` opens the account's trustline (`trust`) and mints, capped at 1,000,000 per call, so fresh demo accounts need no manual step. The admin can hand the role elsewhere (`set_asset_admin`), so it is not stuck with the faucet.
4. **Demo assets.** `dGOV` ("Demo Government Fund", the fund share, with the three issuer flags set before any trustline exists, so every holder can be frozen and clawed back) and `ctUSD`. Both are labelled simulated. Neither uses a real issuer's name.

### Deployment (keeps the live dOVN stack untouched)

1. **The live dOVN vault and desk are never redeployed.** Their code changed (only additions), but the deploy salt includes the Wasm hash, so a new build would give new contract IDs. The release builds those contracts run stay committed for that stack (`deployments/wasm/v1/`, built from commit `7f2505e`), and `npm run deploy` keeps using them for it. `npm run demo` deploys the current builds, so the SEP-57 path of the current code runs on testnet too.
2. **The classic stack is deployed next to it**, from the builds of that day (kept in `deployments/wasm/v2` since [decision 0010](0010-fee-release-redemption-size-weekends.md)), and reuses the two NAV feeds (the keeper publishes the `dGOV` NAV as well, with the same key).
3. **A separate run:** `npm run demo:classic`, renamed `npm run check:classic` when the demo moved to eurSAFO's bytecode ([decision 0011](0011-spiko-adapter.md)).
4. **Issuer keys are derived, then useless.** The scripts derive each issuer account's key from the deployer's key, so an interrupted deployment can be resumed with no other secret to store. Once the asset contract has its new admin, the issuer sets its master key weight to 0: it can never sign again. A later build of the desk or faucet therefore needs new assets.

## Consequences

- One vault codebase covers SEP-57 fund tokens and classic regulated assets. The SEP-57 path is unchanged: all earlier tests pass as they were.
- Tests: `classic_fund.rs` (13 tests: issuer flags, self-authorization with its auth tree, approval and freezing, SAC minting and burning, the counted supply and the gate, the faucet's trustline), `vault_classic.rs` (12 tests: fund standard, eligibility, the payout trustline with its auth tree, muxed and contract holders, frozen holder and frozen vault, the full scenario, XLM refused), `sac-faucet` unit tests (5). Holders are real Stellar accounts with trustlines in the test ledger (`integration_tests::classic::new_account`).
- New risk, the same as for SEP-57 funds: the issuer controls the vault's position. It can freeze the vault's shares or claw them back, and LPs would bear the loss. See [`SECURITY.md`](../SECURITY.md).
