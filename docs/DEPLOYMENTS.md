# Deployments

Every contract ID and transaction hash below comes from our own runs. Explorer: [stellar.expert (testnet)](https://stellar.expert/explorer/testnet).

## Testnet: step 1 spike (2026-12-15)

Purpose: prove that the OpenZeppelin RWA token builds with `soroban-sdk` 30.0.0 and works on testnet (Protocol 30). These contracts are **simulated** stand-ins for a real fund's infrastructure and are superseded by the step 3 deployment.

Built with `stellar contract build` (Stellar CLI 30.0.1), OpenZeppelin `stellar-contracts` at commit `a3725b8`.

| Contract | ID | Wasm hash |
|---|---|---|
| `mock-kyc` | [`CDUG6NGKGHCS7XZBRCCTM5EHPOKPE4HA3AL72HNAC7DHTZHJFDCQQK27`](https://stellar.expert/explorer/testnet/contract/CDUG6NGKGHCS7XZBRCCTM5EHPOKPE4HA3AL72HNAC7DHTZHJFDCQQK27) | `f8bf989fb3675cd2a4481a489bac7379d2f3fb7632c6caf42efcb6eca6943494` |
| `mock-compliance` | [`CBG76T6TYDW5RLXQKXKZ6RDZKV7ILNTXCY6K6ZQPFPJYDPNR7QLZFVAI`](https://stellar.expert/explorer/testnet/contract/CBG76T6TYDW5RLXQKXKZ6RDZKV7ILNTXCY6K6ZQPFPJYDPNR7QLZFVAI) | `5f571831cc486dcf3430292b009005ae50be20c643cdadf5900b3f8568ace816` |
| `mock-fund` (dOVN) | [`CCDKAUA6XWHIFOVU7Q2E6LMSOK5N3DUOY5G7BNRMDWNLG3NAENUKNEUY`](https://stellar.expert/explorer/testnet/contract/CCDKAUA6XWHIFOVU7Q2E6LMSOK5N3DUOY5G7BNRMDWNLG3NAENUKNEUY) | `01f11f9d77a0cb873203e5f9ae75c7b8f193e49f94780b87b156d91ea9b83aaf` |

Deployer (testnet only): `GC4LZSEML34ICUVREAZ3V442DU7K7Z7BQNKTMEBSSOXCUNN4U3T2GJLJ`.

| Step | Transaction |
|---|---|
| Upload `mock-kyc` wasm | [`aa61593e…`](https://stellar.expert/explorer/testnet/tx/aa61593e2671fe9ff35b54545481a78d08ebec6dceaa29b6427619cd70b17fd9) |
| Deploy `mock-kyc` | [`aa15e018…`](https://stellar.expert/explorer/testnet/tx/aa15e0182ab269d9e922dd480c690293f01ecce6e1bc2490c56ef9e2488d1876) |
| Upload `mock-compliance` wasm | [`09442d2d…`](https://stellar.expert/explorer/testnet/tx/09442d2d210d65ea7b579a28561bff3bfef1a38bee79a140a829b768ed3d53e9) |
| Deploy `mock-compliance` | [`8ecc9d23…`](https://stellar.expert/explorer/testnet/tx/8ecc9d2315f82942370134eb7d9826966b35f397b81a33b87fb1d3e4aa72a53c) |
| Upload `mock-fund` wasm | [`86f0a39c…`](https://stellar.expert/explorer/testnet/tx/86f0a39c75ef5b2b33e5d28b353b0bfe8e6dde1731c83ac7e9c209583b764a8f) |
| Deploy `mock-fund` | [`f9cc9afa…`](https://stellar.expert/explorer/testnet/tx/f9cc9afa49a61ac46c4562bc625e930868ccfbba3cdf3396e68a60f6a81d4d4a) |
| `bind_token` (compliance ← fund) | [`08eb9d2b…`](https://stellar.expert/explorer/testnet/tx/08eb9d2b41039cc2b823cb9b42706c38a779060175d7a5906d83307627aec761) |
| `set_verified` (deployer passes simulated KYC) | [`8f9c0add…`](https://stellar.expert/explorer/testnet/tx/8f9c0addbaf0858ea5c767beff9a5b60ae537a47393f858ba3f7109861918dd8) |
| `mint` 1,000 dOVN to the deployer | [`dc444093…`](https://stellar.expert/explorer/testnet/tx/dc444093da6d701dd8dfeee3a6cfaff1568a7df966fd26526ddedcdc79567b14) |

Checked: `balance(deployer)` returns `10000000000` (1,000 dOVN at 7 decimals). A transfer to an unverified account fails in simulation with `Error(Contract, #304)`, which is OpenZeppelin's `RWAError::IdentityVerificationFailed` (no transaction is submitted, so there is no hash).
