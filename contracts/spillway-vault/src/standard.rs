//! The kinds of regulated fund share on Stellar, and what each means for an
//! exit.
//!
//! - A **SEP-57 token**, a Wasm contract such as an OpenZeppelin RWA token:
//!   the token names an identity verifier, which decides who may hold it.
//! - A **classic Stellar asset** whose issuer sets `AUTH_REQUIRED` (Franklin
//!   Templeton's BENJI is one), used from contracts through its Stellar Asset
//!   Contract (SAC): the issuer approves each holder's trustline, and the
//!   SAC's `authorized` reports that approval.
//! - **Any other token**, with rules of its own, such as Spiko's funds: an
//!   adapter, which the vault uses as its redemption desk, answers for it.
//!
//! The vault reads which kind the fund is from the fund itself
//! ([`Address::executable`], then `identity_verifier`), so no setting can
//! contradict the token.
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
    interfaces::{DeskClient, FundClient, IdentityVerifierClient},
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
    /// A token with rules of its own: the vault's desk, an adapter, answers
    /// for the fund.
    Adapter,
}

/// Who to ask whether an account may hold the fund.
pub(crate) enum HolderRule {
    /// This SEP-57 identity verifier.
    Verifier(Address),
    /// The classic asset's Stellar Asset Contract.
    Trustline,
    /// The vault's desk, an adapter.
    Adapter,
}

impl HolderRule {
    /// The kind of fund that has this rule.
    pub(crate) fn standard(&self) -> FundStandard {
        match self {
            Self::Verifier(_) => FundStandard::Sep57,
            Self::Trustline => FundStandard::StellarAsset,
            Self::Adapter => FundStandard::Adapter,
        }
    }
}

/// The fund's holder rule. A SEP-57 token whose `identity_verifier` fails
/// falls back to the desk: an ordinary desk has no `is_holder_approved`, so
/// nobody is eligible until the token answers again.
pub(crate) fn holder_rule(e: &Env, config: &VaultConfig) -> HolderRule {
    if is_stellar_asset(&config.fund) {
        return HolderRule::Trustline;
    }
    match FundClient::new(e, &config.fund).try_identity_verifier() {
        Ok(Ok(verifier)) => HolderRule::Verifier(verifier),
        _ => HolderRule::Adapter,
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
/// as a holder: through its identity verifier for a SEP-57 token, through an
/// authorized trustline (or contract balance) for a classic asset, or
/// through its adapter. A missing trustline or a frozen one is not eligible.
pub(crate) fn check_eligible(e: &Env, config: &VaultConfig, rule: &HolderRule, holder: &Address) {
    if !accepts(e, config, rule, holder) {
        panic_with_error!(e, VaultError::NotEligible);
    }
}

/// Panics with [`VaultError::VaultNotAuthorized`] when the issuer has not
/// approved the vault as a holder (or has frozen it), so a transfer of
/// shares to or from the vault would fail. With an adapter, the adapter must
/// be approved too, or the vault would buy shares it cannot redeem. For a
/// SEP-57 token the token itself reports a vault it no longer accepts.
pub(crate) fn check_vault_authorized(e: &Env, config: &VaultConfig, rule: &HolderRule) {
    let approved = match rule {
        HolderRule::Verifier(_) => true,
        HolderRule::Trustline => accepts(e, config, rule, &e.current_contract_address()),
        HolderRule::Adapter => {
            accepts(e, config, rule, &e.current_contract_address())
                && accepts(e, config, rule, &config.desk)
        }
    };
    if !approved {
        panic_with_error!(e, VaultError::VaultNotAuthorized);
    }
}

/// `true` when the fund accepts `account` as a holder. A rule that cannot be
/// read counts as a refusal.
fn accepts(e: &Env, config: &VaultConfig, rule: &HolderRule, account: &Address) -> bool {
    match rule {
        HolderRule::Verifier(verifier) => matches!(
            IdentityVerifierClient::new(e, verifier).try_verify_identity(account),
            Ok(Ok(()))
        ),
        HolderRule::Trustline => matches!(
            StellarAssetClient::new(e, &config.fund).try_authorized(account),
            Ok(Ok(true))
        ),
        HolderRule::Adapter => matches!(
            DeskClient::new(e, &config.desk).try_is_holder_approved(account),
            Ok(Ok(true))
        ),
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
