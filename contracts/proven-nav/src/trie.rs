//! Ethereum's state: Merkle-Patricia tries of RLP nodes, hashed with
//! Keccak-256.
//!
//! A trie maps a 32-byte key to a value. Its root hash commits to all of them:
//! the nodes on the way to one key prove its value, because each node holds
//! the hash of the next. Everything read here is chosen by the caller, so
//! every length is checked and a proof that does not add up gives `None`.

use soroban_sdk::{Bytes, Env};

/// Longest node: a branch of 16 hashes takes 532 bytes.
const MAX_NODE: usize = 600;
/// Longest value read: an account takes at most 110 bytes.
const MAX_VALUE: usize = 128;
/// Hexadecimal digits in a key.
const DIGITS: usize = 64;

/// The parts of an account the proof needs.
pub(crate) struct Account {
    /// Root hash of the account's own storage.
    pub storage: [u8; 32],
    /// Keccak-256 of its code.
    pub code: [u8; 32],
}

/// Reads the proofs of a `nodes` list one after the other.
pub(crate) struct Proofs<'a> {
    env: &'a Env,
    nodes: &'a Bytes,
    at: u32,
}

impl<'a> Proofs<'a> {
    pub fn new(env: &'a Env, nodes: &'a Bytes) -> Self {
        Self { env, nodes, at: 0 }
    }

    /// `true` once every byte was read.
    pub fn finished(&self) -> bool {
        self.at == self.nodes.len()
    }

    /// The account at `address` in the state whose root is `state`.
    pub fn account(&mut self, state: &[u8; 32], address: &[u8; 20]) -> Option<Account> {
        let mut value = [0; MAX_VALUE];
        let len = self.value(state, &keccak(self.env, address), &mut value)?;
        // [nonce, balance, storage root, code hash]
        let fields = Item::read(value.get(..len)?)?.0.list()?;
        let (_nonce, fields) = Item::read(fields)?;
        let (_balance, fields) = Item::read(fields)?;
        let (storage, fields) = Item::read(fields)?;
        let (code, _) = Item::read(fields)?;
        Some(Account {
            storage: storage.string()?.try_into().ok()?,
            code: code.string()?.try_into().ok()?,
        })
    }

    /// The 32-byte word at `slot` of the storage whose root is `storage`.
    pub fn word(&mut self, storage: &[u8; 32], slot: &[u8; 32]) -> Option<[u8; 32]> {
        let mut value = [0; MAX_VALUE];
        let len = self.value(storage, &keccak(self.env, slot), &mut value)?;
        let short = Item::read(value.get(..len)?)?.0.string()?;
        // Leading zeros are left out.
        let mut word = [0; 32];
        let start = word.len().checked_sub(short.len())?;
        word[start..].copy_from_slice(short);
        Some(word)
    }

    /// Follows the next proof of the list from `root` to `key`. Copies the
    /// value into `out` and returns its length.
    fn value(&mut self, root: &[u8; 32], key: &[u8; 32], out: &mut [u8]) -> Option<usize> {
        let count = self.byte()?;
        let mut expected = *root;
        let mut depth = 0;
        let mut buffer = [0; MAX_NODE];
        for i in 0..count {
            let node = self.node(&expected, &mut buffer)?;
            let items = Item::read(node)?.0.list()?;
            let (first, rest) = Item::read(items)?;
            let (second, more) = Item::read(rest)?;
            if more.is_empty() {
                // Two items: a leaf, or an extension that shares a part of
                // the key.
                let (is_leaf, digits) = match_path(first.string()?, key, depth)?;
                depth += digits;
                if is_leaf {
                    if depth != DIGITS || i + 1 != count {
                        return None;
                    }
                    let value = second.string()?;
                    out.get_mut(..value.len())?.copy_from_slice(value);
                    return Some(value.len());
                }
                expected = second.string()?.try_into().ok()?;
            } else {
                // Seventeen items: a branch, one child per digit.
                if depth >= DIGITS {
                    return None;
                }
                let mut rest = items;
                for _ in 0..digit(key, depth) {
                    rest = Item::read(rest)?.1;
                }
                expected = Item::read(rest)?.0.string()?.try_into().ok()?;
                depth += 1;
            }
        }
        None
    }

    /// The next node, if its hash is `expected`.
    fn node<'b>(&mut self, expected: &[u8; 32], buffer: &'b mut [u8]) -> Option<&'b [u8]> {
        let len = u32::from(self.byte()?) << 8 | u32::from(self.byte()?);
        let end = self.at.checked_add(len)?;
        if end > self.nodes.len() {
            return None;
        }
        let buffer = buffer.get_mut(..len as usize)?;
        let node = self.nodes.slice(self.at..end);
        self.at = end;
        if self.env.crypto().keccak256(&node).to_array() != *expected {
            return None;
        }
        node.copy_into_slice(buffer);
        Some(buffer)
    }

    fn byte(&mut self) -> Option<u8> {
        let byte = self.nodes.get(self.at)?;
        self.at += 1;
        Some(byte)
    }
}

/// One RLP item: a string of bytes, or a list of items.
enum Item<'a> {
    String(&'a [u8]),
    List(&'a [u8]),
}

impl<'a> Item<'a> {
    /// The first item of `bytes`, and what follows it.
    fn read(bytes: &'a [u8]) -> Option<(Self, &'a [u8])> {
        let first = usize::from(*bytes.first()?);
        if first < 0x80 {
            // A byte below 0x80 stands for itself.
            let (item, rest) = bytes.split_at_checked(1)?;
            return Some((Self::String(item), rest));
        }
        let is_list = first >= 0xc0;
        let short = first & 0x3f;
        let (head, len) = if short < 56 {
            (1, short)
        } else {
            // The length itself takes `short - 55` bytes, two at most here.
            let digits = bytes.get(1..short - 54)?;
            if digits.len() > 2 {
                return None;
            }
            let len = digits.iter().fold(0, |n, d| n << 8 | usize::from(*d));
            (1 + digits.len(), len)
        };
        let (item, rest) = bytes.get(head..)?.split_at_checked(len)?;
        let item = if is_list {
            Self::List(item)
        } else {
            Self::String(item)
        };
        Some((item, rest))
    }

    fn string(self) -> Option<&'a [u8]> {
        match self {
            Self::String(bytes) => Some(bytes),
            Self::List(_) => None,
        }
    }

    fn list(self) -> Option<&'a [u8]> {
        match self {
            Self::List(bytes) => Some(bytes),
            Self::String(_) => None,
        }
    }
}

/// Compares the path stored in a leaf or an extension with `key` from `depth`
/// on. Returns whether it is a leaf, and the number of digits shared.
fn match_path(path: &[u8], key: &[u8; 32], depth: usize) -> Option<(bool, usize)> {
    // The first digit holds two flags: 2 for a leaf, 1 for an odd length. An
    // even path has a zero digit after it.
    let flags = path.first()? >> 4;
    if flags > 3 {
        return None;
    }
    let skipped = if flags & 1 == 1 { 1 } else { 2 };
    let digits = path.len() * 2 - skipped;
    if depth + digits > DIGITS {
        return None;
    }
    let same = (0..digits).all(|i| digit(path, skipped + i) == digit(key, depth + i));
    same.then_some((flags & 2 == 2, digits))
}

/// Hexadecimal digit `i` of `bytes`.
fn digit(bytes: &[u8], i: usize) -> u8 {
    let byte = bytes[i / 2];
    if i.is_multiple_of(2) {
        byte >> 4
    } else {
        byte & 15
    }
}

pub(crate) fn keccak(e: &Env, data: &[u8]) -> [u8; 32] {
    e.crypto().keccak256(&Bytes::from_slice(e, data)).to_array()
}
