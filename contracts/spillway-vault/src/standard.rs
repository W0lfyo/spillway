//! The two kinds of regulated fund share on Stellar, and what each means for
//! an exit.
//!
//! - A **SEP-57 token**, a Wasm contract such as an OpenZeppelin RWA token
//!   (Spiko's funds are tokens of this kind): the token names an identity
//!   verifier, which decides who may hold it.
//! - A **classic Stellar asset** whose issuer sets `AUTH_REQUIRED` (Franklin
//!   Templeton's BENJI is one), used from contracts through its Stellar Asset
//!   Contract (SAC): the issuer approves each holder's trustline, and the
//!   SAC's `authorized` reports that approval.
//!
//! The vault reads which kind the fund is from the fund's address
//! ([`Address::executable`]), so no setting can contradict the token.
//!
//! The stablecoin may also be a classic asset (USDC on Stellar is one). A
//! Stellar account needs a trustline to receive it, and a Soroban
//! transaction holds a single operation, so before Protocol 26 a holder
//! without that trustline needed a separate transaction first. The vault
//! opens it during the exit with the SAC's `trust` (CAP-73).

use soroban_sdk::{
    contracttype, panic_with_error,
    token::{StellarAssetClient, TokenClient},
    Address, Env, Executable, String,
};

use crate::{
    interfaces::{FundClient, IdentityVerifierClient},
    types::{VaultConfig, VaultError},
};

/// How the fund decides who may hold its shares.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum FundStandard {
    /// A SEP-57 token (Wasm contract): its identity verifier decides.
    Sep57,
    /// A classic Stellar asset with `AUTH_REQUIRED`, through its Stellar
    /// Asset Contract: the issuer's trustline authorization decides.
    StellarAsset,
}

/// The kind of fund share `fund` is.
pub(crate) fn fund_standard(fund: &Address) -> FundStandard {
    if is_stellar_asset(fund) {
        FundStandard::StellarAsset
    } else {
        FundStandard::Sep57
    }
}

/// `true` when `token` is a Stellar Asset Contract.
fn is_stellar_asset(token: &Address) -> bool {
    matches!(token.executable(), Some(Executable::StellarAsset))
}

/// Panics with [`VaultError::InvalidParameter`] when `asset` is XLM's
/// Stellar Asset Contract: XLM needs no trustline and its contract refuses
/// `trust`, so it cannot be the payout stablecoin.
pub(crate) fn check_stablecoin(e: &Env, asset: &Address) {
    if is_stellar_asset(asset) && TokenClient::new(e, asset).name() == String::from_str(e, "native")
    {
        panic_with_error!(e, VaultError::InvalidParameter);
    }
}

/// Panics with [`VaultError::NotEligible`] unless the fund accepts `holder`
/// as a holder: through its identity verifier for a SEP-57 token, or
/// through an authorized trustline (or contract balance) for a classic
/// asset. A missing trustline or a frozen one is not eligible.
pub(crate) fn check_eligible(e: &Env, config: &VaultConfig, holder: &Address) {
    let accepted = match fund_standard(&config.fund) {
        FundStandard::Sep57 => {
            let verifier = FundClient::new(e, &config.fund).identity_verifier();
            matches!(
                IdentityVerifierClient::new(e, &verifier).try_verify_identity(holder),
                Ok(Ok(()))
            )
        }
        FundStandard::StellarAsset => matches!(
            StellarAssetClient::new(e, &config.fund).try_authorized(holder),
            Ok(Ok(true))
        ),
    };
    if !accepted {
        panic_with_error!(e, VaultError::NotEligible);
    }
}

/// Panics with [`VaultError::VaultNotAuthorized`] when the fund is a classic
/// asset and its issuer has not authorized the vault's own balance (or has
/// frozen it), so a transfer of shares to or from the vault would fail. For
/// a SEP-57 token the token itself reports a vault it no longer accepts.
pub(crate) fn check_vault_authorized(e: &Env, config: &VaultConfig) {
    if fund_standard(&config.fund) == FundStandard::StellarAsset
        && !matches!(
            StellarAssetClient::new(e, &config.fund).try_authorized(&e.current_contract_address()),
            Ok(Ok(true))
        )
    {
        panic_with_error!(e, VaultError::VaultNotAuthorized);
    }
}

/// Opens `holder`'s trustline for the stablecoin when the stablecoin is a
/// classic asset, so a holder who has never held it can be paid in the same
/// transaction. It needs `holder`'s authorization only when it creates the
/// trustline; for a contract address or an existing trustline it does
/// nothing. A contract token stablecoin needs no trustline.
pub(crate) fn open_payout_trustline(e: &Env, config: &VaultConfig, holder: &Address) {
    if is_stellar_asset(&config.asset) {
        StellarAssetClient::new(e, &config.asset).trust(holder);
    }
}
