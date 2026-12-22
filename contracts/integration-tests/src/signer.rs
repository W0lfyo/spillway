//! A Stellar account that really signs. The other tests mock authorizations;
//! this signer produces the ed25519 signature a wallet would, over the exact
//! call tree it is shown, and the host checks it. Nothing outside that tree
//! is authorized.

use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    testutils::MockAuthInvoke,
    xdr::{self, Limits, WriteXdr},
    Address, Bytes, Env,
};

use crate::classic::account_with_key;

/// How many ledgers a signature stays valid.
const VALIDITY: u32 = 100;

/// A Stellar account (`G…`) and its secret key.
pub struct Signer {
    key: SigningKey,
    /// The account's address.
    pub address: Address,
}

impl Signer {
    /// Creates the account in the test ledger, with XLM and no trustline.
    pub fn new(e: &Env) -> Self {
        let key = SigningKey::from_bytes(&[0x42; 32]);
        let address = account_with_key(e, key.verifying_key().to_bytes());
        Self { key, address }
    }

    /// Signs the call `root` and its sub-calls, once.
    pub fn sign(
        &self,
        e: &Env,
        root: &MockAuthInvoke,
        nonce: i64,
    ) -> xdr::SorobanAuthorizationEntry {
        let invocation = xdr::SorobanAuthorizedInvocation::from(root);
        let expiration = e.ledger().sequence() + VALIDITY;
        let preimage =
            xdr::HashIdPreimage::SorobanAuthorization(xdr::HashIdPreimageSorobanAuthorization {
                network_id: xdr::Hash(e.ledger().network_id().to_array()),
                nonce,
                signature_expiration_ledger: expiration,
                invocation: invocation.clone(),
            });
        let preimage = preimage.to_xdr(Limits::none()).expect("the tree encodes");
        let hash = e.crypto().sha256(&Bytes::from_slice(e, &preimage));
        let signature = self.key.sign(&hash.to_array());
        xdr::SorobanAuthorizationEntry {
            credentials: xdr::SorobanCredentials::Address(xdr::SorobanAddressCredentials {
                address: (&self.address).into(),
                nonce,
                signature_expiration_ledger: expiration,
                signature: signature_value(
                    &self.key.verifying_key().to_bytes(),
                    &signature.to_bytes(),
                ),
            }),
            root_invocation: invocation,
        }
    }
}

/// The signature format of a Stellar account: a list of
/// `{public_key, signature}`.
fn signature_value(public_key: &[u8], signature: &[u8]) -> xdr::ScVal {
    let entry = |name: &str, bytes: &[u8]| xdr::ScMapEntry {
        key: xdr::ScVal::Symbol(name.try_into().expect("a short symbol")),
        val: xdr::ScVal::Bytes(xdr::ScBytes(bytes.try_into().expect("a short value"))),
    };
    let one = vec![
        entry("public_key", public_key),
        entry("signature", signature),
    ];
    let one = xdr::ScVal::Map(Some(one.try_into().expect("two entries")));
    xdr::ScVal::Vec(Some(vec![one].try_into().expect("one signature")))
}
