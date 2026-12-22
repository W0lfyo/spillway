# 0011: An adapter for Spiko's fund tokens

- **Status:** accepted (2026-12-22)

## Context

Spiko's funds are the largest on Stellar, and their holders redeem every business day ([`DEMAND.md`](../DEMAND.md)). Until now Spillway could not serve them: [decision 0009](0009-classic-regulated-assets.md) noted that eurSAFO "would need an adapter". Spiko publishes the [source of its Stellar contracts](https://github.com/spiko-tech/stellar-contracts), and the bytecode its mainnet contracts run is also uploaded on testnet. So the integration can be built and tested against the real code, without Spiko's involvement. **We are not affiliated with Spiko**, and we copy none of its code: the demo creates new instances from the bytecode's hash, and plays the issuer's role with its own keys.

What differs from the funds Spillway already supports:

| | SEP-57 token, classic asset | Spiko token |
|---|---|---|
| Who may hold it | The token's identity verifier, or the issuer's trustline authorization | Role `WLISTED` in a separate permission manager. The token has no function that returns the manager's address |
| Redemption | A desk contract with a request, a status and a payment | `token.redeem(amount, caller, idempotency_key)`. The shares move to a redemption contract, an operator burns them later |
| Payment | By the desk, in `settle` | **Not on chain as a contract call.** The operator pays separately |
| Status of a request | `desk.request(id)` | Events only: no function returns it |
| Decimals | 7, like the stablecoin | 5, while Stellar's stablecoins have 7 |

## Decisions

### `spiko-adapter`: one small contract next to the vault

1. **It speaks the desk's interface.** The vault calls `request_redemption`, `settle`, `request`, `gate_remaining` and `config` as it does on any desk. Its redemption code does not change, and another issuer needs another adapter, not another vault.
2. **It answers for the fund's holder rule** with `is_holder_approved(account)`, which reads the permission manager. The manager's address is a setting, because the token does not publish it. A wrong setting cannot let anyone through: the token checks both sides of every transfer itself. The setting only gives exits a typed error (`NotEligible`) instead of a trap.
3. **One adapter serves one vault**, set once (`set_vault`). All the money it receives belongs to that vault, so a payment never has to be attributed to a client.
4. **A payment is recognised by its amount.** Requests are settled oldest first. `settle` needs the adapter to hold at least the value of the request's shares at the latest NAV, minus a tolerance (`max_shortfall_bps`, 0.50% by default, at most 10%). Without this floor, anyone could send one unit of stablecoin to the adapter and close a large request for nothing. While other requests are open, a request takes at most its value; the last one takes everything, so nothing stays behind.
5. **A cancelled redemption goes back to the vault.** When the operator cancels, the shares come back to the adapter. Anyone can then call `release(id)`: the shares return to the vault, the request closes with no payout, and the next `submit_redemptions` sends them again. The vault counts them the whole time.
6. **Idempotency keys are hard to block.** The token refuses a key already used by *any* holder in the last days, so a holder could use up a predictable key first. The key is a hash of the adapter, the request and the number of shares: any new exit changes it. It cannot be random, because a Soroban transaction must declare the entries it touches before it runs.
7. **No gate is reported.** Spiko may defer redemptions above a threshold of the fund's net assets (25% for the SAFO funds), but nothing on chain says so. The adapter reports the fund's supply as the limit, and a deferred redemption is simply paid later.

### Vault

1. **A third kind of fund, still read from the contracts.** A Stellar Asset Contract is a classic asset; a token with an `identity_verifier` is SEP-57; for any other token the vault asks its desk (`FundStandard::Adapter`). There is no new constructor argument.
2. **Exits stop when the fund would refuse the vault or the adapter** (`VaultNotAuthorized`): otherwise the vault would buy shares it cannot redeem.
3. **The fund and the stablecoin may have different decimals.** The difference is stored at construction and goes into the one function that values shares.

### Demo

`npm run demo` deploys the token, redemption and permission manager contracts from the hashes eurSAFO uses on mainnet, publishes eurSAFO's official NAV from two real sources (Spiko's feed on Arbitrum One, Chainlink's on Ethereum) on the vault's two feeds, and runs the whole cycle. It is the project's one demo; the two earlier ones became `npm run check:sep57` and `npm run check:classic`. When a NAV source does not answer, the other one's NAV is used on both feeds, or the recorded one, and the output says so. The fund has its own name (`dEON`): it is not eurSAFO, has no assets and holds no value.

## Consequences

- The live vaults are not touched. Only new deployments have this code.
- Rust tests use small stand-ins with the same interface (`integration-tests/src/spiko.rs`). The real bytecode runs in the testnet demo only.
- New risks, in [`SECURITY.md`](../SECURITY.md): the operator's payment is off chain and unreported; between the burn and the payment the vault still counts the shares at the latest NAV, slightly above what will be paid (about 0.01% a day); a payment short by more than the tolerance waits until the admin raises it.
- What is still missing for the real fund: Spiko's approval of the vault and the adapter as holders, and its agreement to pay redemptions in a stablecoin on Stellar (the fund's prospectus lets investors choose USDC or EURC).
