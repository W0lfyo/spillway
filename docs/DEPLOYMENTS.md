# Deployments

Every contract ID and transaction hash below comes from our own runs. Explorer: [stellar.expert (testnet)](https://stellar.expert/explorer/testnet).

The fund, its KYC registry and compliance, its NAV oracle, its redemption desk and the tUSD stablecoin are **simulated** by our own contracts (no tokenized money-market fund exists on testnet). `spillway-vault` is the product.

All Wasm files are the release builds committed in [`deployments/wasm`](../deployments/wasm) (built with `stellar contract build`, Stellar CLI 30.0.1, `soroban-sdk` 30.0.0, OpenZeppelin `stellar-contracts` at commit `a3725b8`). The Wasm hash on chain is the SHA-256 of the committed file.

## Testnet: long-lived deployment (step 5, 2026-12-15)

Made by `npm run deploy` and recorded in [`deployments/testnet.json`](../deployments/testnet.json). The web app and the keeper use it.

- Admin of every contract and simulated issuer (NAV publisher, tUSD minter): `GC4LZSEML34ICUVREAZ3V442DU7K7Z7BQNKTMEBSSOXCUNN4U3T2GJLJ` (testnet only).
- Settings: settlement delay 60 s (T+1 compressed for testnet), daily gate 10% of the fund supply, `self_verify` on (anyone can join the simulated KYC allowlist), vault fee 0.20%, NAV at most 26 h old and within 0.5% of the previous one, caps 50,000 / 100,000 / 250,000 tUSD (per exit, per holder per day, per vault per day).

| Contract | ID | Wasm hash |
|---|---|---|
| `mock-kyc` | [`CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB`](https://stellar.expert/explorer/testnet/contract/CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB) | `68f6cd3a909cbdbc5fd73f2073dccce596a7bcdcb47db99ea71ce3cdce79eb89` |
| `mock-compliance` | [`CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2`](https://stellar.expert/explorer/testnet/contract/CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2) | `5f571831cc486dcf3430292b009005ae50be20c643cdadf5900b3f8568ace816` |
| `mock-fund (dOVN)` | [`CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ`](https://stellar.expert/explorer/testnet/contract/CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ) | `01f11f9d77a0cb873203e5f9ae75c7b8f193e49f94780b87b156d91ea9b83aaf` |
| `nav-oracle` | [`CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G`](https://stellar.expert/explorer/testnet/contract/CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G) | `0e98efbd6a4e25d668e590be10e192013b7f361585495c45d8c4ef1b272ff815` |
| `test-usd (tUSD)` | [`CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX`](https://stellar.expert/explorer/testnet/contract/CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX) | `99dad24499afcb143a102b678c80f465f6d02edcc4c26409a45e7482c547963c` |
| `redemption-desk` | [`CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE`](https://stellar.expert/explorer/testnet/contract/CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE) | `7c62e3d59e5760e665ce03eb93f05c7a0df59ba4bb98cb0b39e9b6e551476034` |
| `spillway-vault` | [`CDFQK3FIAUMYTAPJXYTW2QS5XF45TFQCD4HZLQGHUDIXJISSTSI2MJFN`](https://stellar.expert/explorer/testnet/contract/CDFQK3FIAUMYTAPJXYTW2QS5XF45TFQCD4HZLQGHUDIXJISSTSI2MJFN) | `70a5ed978c0d1f211acdb639842266aae3d18c55323ce5d0ae402b27dadb4661` |

Transactions (`mock_compliance` and `mock_fund` Wasm were already uploaded by the step 1 spike, with the same hashes):

| Step | Transaction |
|---|---|
| upload mock_kyc.wasm | [`434c053c…`](https://stellar.expert/explorer/testnet/tx/434c053cdca2741d144df714af766b0fc8ca7f301f76a5ee623c1524c75d6335) |
| upload nav_oracle.wasm | [`0f005145…`](https://stellar.expert/explorer/testnet/tx/0f005145d27216721729deb1001e134891a17a096b6745e19a662fbc609537f6) |
| upload test_usd.wasm | [`0335099e…`](https://stellar.expert/explorer/testnet/tx/0335099ecc88bd8e918f2b433cb76652c0ba4f56fa469546d5b244b920effc10) |
| upload redemption_desk.wasm | [`77f687a5…`](https://stellar.expert/explorer/testnet/tx/77f687a52ffc36b36e5ca70f203c805d3c623d32259819bef843aa4c09bd1366) |
| upload spillway_vault.wasm | [`b565362c…`](https://stellar.expert/explorer/testnet/tx/b565362c50f11b3f4f5ee2c059f8258827d09b1ac85865ceaa7f55e0a6ed448d) |
| deploy mock-kyc | [`46f728c0…`](https://stellar.expert/explorer/testnet/tx/46f728c0e0206bf59bc0fea5b8e6fc2a094e1aaf4cffdfde10457c549dddb25b) |
| deploy mock-compliance | [`9aad2804…`](https://stellar.expert/explorer/testnet/tx/9aad2804f774b16c6d9c5423635bb7d01b215fa2749154c5f789cdd25b730c58) |
| deploy mock-fund | [`4a10cb6e…`](https://stellar.expert/explorer/testnet/tx/4a10cb6e9e8e0865b0d50e53d39febb05dd1fd726a0dfed81ac5b19dcf7c4a9a) |
| deploy nav-oracle | [`6efae636…`](https://stellar.expert/explorer/testnet/tx/6efae636554d9ac39ea54ddf3dec97baf09a665935a90eeaf8c951b8bc3b97c0) |
| deploy test-usd | [`48b6739b…`](https://stellar.expert/explorer/testnet/tx/48b6739b51f4c357cd336c4209907515b28debcbb5f0fa908abe86fde36ff0ee) |
| deploy redemption-desk | [`661709ec…`](https://stellar.expert/explorer/testnet/tx/661709ec3d62e8e0164d1447cacc38b67e2ca0f1c0228486467f17adefda91a2) |
| deploy spillway-vault | [`8f1eef3d…`](https://stellar.expert/explorer/testnet/tx/8f1eef3df7b8edc0d8e13f9d07d756537016fda564ebccc7a8efacef28fed26f) |
| compliance.bind_token(fund) | [`a97b080a…`](https://stellar.expert/explorer/testnet/tx/a97b080a3c2ad229d6c565fdc77477924983b24e5d60a24f82b4e0041e95fb6f) |
| kyc.set_verified(desk) | [`228b5db9…`](https://stellar.expert/explorer/testnet/tx/228b5db9e29ee93b33e8c5e45975bdaa1b2f02ea3dff41ca23a851262f3c9c81) |
| kyc.set_verified(vault) | [`a8e7abc6…`](https://stellar.expert/explorer/testnet/tx/a8e7abc600aed3f2a83ae5dcf69dbff1a1cb67de3af0fcf19a82484dfa6f50d3) |
| fund.grant_role(desk, manager) | [`a65d439e…`](https://stellar.expert/explorer/testnet/tx/a65d439efb7984c2d85debfbd78c9e2ec23a32c1dd07f80354eed14f875a06b5) |
| oracle.publish(NAV 1.0000000) | [`5495931d…`](https://stellar.expert/explorer/testnet/tx/5495931d51aab4472e5eefa71e68a3b4677259f821ae9db346eb500e82a852fa) |
| kyc.set_self_verify_enabled(true) | [`e5458ef3…`](https://stellar.expert/explorer/testnet/tx/e5458ef395c6e8cbf20c7c35b26c833d1114a77d37a2ff964136d98bf671f759) |

### Keeper (step 6, 2026-12-21)

`npm run deploy` gave the oracle's `publisher` role, and nothing else, to a dedicated keeper key, `GA5MG5XV2PP34WTQBSR7LL2PIUU4AXTLO2WWE5TIFSAUJQ3623YTWNMN` (testnet only), so the NAV can be kept fresh from CI without the admin key. `npm run keeper` (scheduled by [`.github/workflows/keeper.yml`](../.github/workflows/keeper.yml)) publishes the next simulated NAV, settles mature redemptions and sends the vault's fund shares to the desk.

| Step | Transaction |
|---|---|
| oracle.grant_role(keeper, publisher) | [`2bef707d…`](https://stellar.expert/explorer/testnet/tx/2bef707dc6ed29c38ce2b58e9d9dcb821942e212ab8f185ca9fd71ad30eac69d) |
| keeper: publish_accrued (NAV 1.0000000 → 1.0006540 after 6 days at 4%) | [`4dd94550…`](https://stellar.expert/explorer/testnet/tx/4dd9455052fd7a5191e038428f998749b36699cc54cd6602c81174296c8d4636) |
| keeper: publish_accrued (NAV 1.0006552) | [`fdb1b6f3…`](https://stellar.expert/explorer/testnet/tx/fdb1b6f39bf93dadea912099e4dd2be3a72118f0978b02459827a43c0edbe232) |
| keeper: vault.settle(#1), 999.3464274 dOVN redeemed for 1,000.0011991 tUSD | [`9a596bda…`](https://stellar.expert/explorer/testnet/tx/9a596bdac5514c94ee2ad6f1fdd626a19b51587efeaa5eda344c0c197f76d3a4) |

### First run of the web app (step 6, 2026-12-21)

From the web app on a local dev server (`npm run dev -w @spillway/web`), with a demo account (`GDVGY5W34V34PXIVXDXL4O4TFFU54DWVHHY5D5HFFY2MVOJXOOSDJY23`, a throwaway testnet key created in the browser), on the long-lived deployment above:

| Step | Transaction |
|---|---|
| Get 10,000 test tUSD (faucet) | [`c635d977…`](https://stellar.expert/explorer/testnet/tx/c635d977483b0a2d337e23e1848bc09a30fc2550d8ee9a5c3dcfbe31687c3a9b) |
| LP deposit: 10,000 tUSD → 10,000 spLP | [`5d2bab3a…`](https://stellar.expert/explorer/testnet/tx/5d2bab3a2fe021cffd7d29e710f273062959f0c50f9f5bee03d21ae01a443a3e) |
| Verify me (simulated KYC, `self_verify`) | [`9620740c…`](https://stellar.expert/explorer/testnet/tx/9620740c29bb124192453ff7cd4899e27f66fb96f099c992cf45a62548662def) |
| Get 10,000 test tUSD (faucet) | [`d53eb261…`](https://stellar.expert/explorer/testnet/tx/d53eb2616da1cf20a710b819cba741b40f91cb542f45162ce84c2de271fcf612) |
| Subscribe 10,000 tUSD at the desk → 9,993.46 dOVN | [`cdad87ed…`](https://stellar.expert/explorer/testnet/tx/cdad87ed5fef480fe48a33e4b38c6abb392af84e0448d46c89bedbc4be92aba6) |
| Instant exit: 5,000 dOVN → 4,993.26 tUSD (fee 10.00) | [`3034af7e…`](https://stellar.expert/explorer/testnet/tx/3034af7e10606e9538c99d36ce4dff4ed8291aecc89c62c231bc2da6769f0e62) |
| Run keeper: submit_redemptions (999.35 dOVN, the desk's daily gate) | [`ed7cae3e…`](https://stellar.expert/explorer/testnet/tx/ed7cae3e88b56c5d97198fd1cbabde8423ad9f0f95458afc60f0fcef8944d9dd) |

### Live web app on GitHub Pages (step 6, 2026-12-21)

From https://w0lfyo.github.io/spillway/ with a fresh demo account, on the long-lived deployment:

| Step | Transaction |
|---|---|
| Get 10,000 test tUSD (faucet) | [`f1d27fa3…`](https://stellar.expert/explorer/testnet/tx/f1d27fa3578ac4076cddb7affc903202d4b281ccb984a3c2d1d4e083bf6dcacd) |
| LP deposit: 5,000 tUSD | [`2d8da997…`](https://stellar.expert/explorer/testnet/tx/2d8da997d46299e1a9701a1468411204f0362009cd5589e0af35417dd2b47c7f) |
| Verify me (simulated KYC) | [`87e09993…`](https://stellar.expert/explorer/testnet/tx/87e09993f32cced4fbafa4772d04e857e4a7a02b80ab5d865bfb68276187f7d8) |
| Get 10,000 test tUSD (faucet) | [`4069825f…`](https://stellar.expert/explorer/testnet/tx/4069825f25c96114b9cebe760e169b5958fd2b17081788d3fc358fc91f8fd2b1) |
| Subscribe 10,000 tUSD at the desk | [`0484774b…`](https://stellar.expert/explorer/testnet/tx/0484774bf58e47088b814fd82d965aa513e28bd384b1ba07e3f9cc3787bb7212) |
| Instant exit: 3,000 dOVN | [`7d53faac…`](https://stellar.expert/explorer/testnet/tx/7d53faac041081df525f6f8b23df0b0c34200331a2940ac892f1c58a215cc09b) |

## Testnet: `npm run demo` from a fresh clone (2026-12-15)

`git clone` into an empty folder, then `npm install && npm run demo`: exit code 0, 22 transactions in 192 s. Each demo run deploys its own contracts with throwaway Friendbot accounts, so these IDs belong to this run only.

| Account (throwaway) | Role | Address |
|---|---|---|
| issuer | simulated fund issuer: admin, NAV publisher | [`GBI3FYOCLXT4FFCW4GRRBEISLMVTTQRWBYVKX3AYSVSCT7ZBKHBYIHZS`](https://stellar.expert/explorer/testnet/account/GBI3FYOCLXT4FFCW4GRRBEISLMVTTQRWBYVKX3AYSVSCT7ZBKHBYIHZS) |
| lp | liquidity provider | [`GDILWQSPNVY6VZYFXISA7RCV6UJZ53W6AXNHBYCLQKPGEMTN3NCYPPTK`](https://stellar.expert/explorer/testnet/account/GDILWQSPNVY6VZYFXISA7RCV6UJZ53W6AXNHBYCLQKPGEMTN3NCYPPTK) |
| holder | fund holder with (simulated) KYC | [`GACKA4Z2AQKUKOKCBVRRPHEDBN7PCYCX6AVLIKOP2ETCP4JNSTIME7BI`](https://stellar.expert/explorer/testnet/account/GACKA4Z2AQKUKOKCBVRRPHEDBN7PCYCX6AVLIKOP2ETCP4JNSTIME7BI) |
| keeper | anyone: calls `submit_redemptions` and `settle` | [`GB5QSOZQ37IMSMUG2G2NT2JH5DE2TT6K2J4IRWIQ2OZ3KGUJFFL2IYQG`](https://stellar.expert/explorer/testnet/account/GB5QSOZQ37IMSMUG2G2NT2JH5DE2TT6K2J4IRWIQ2OZ3KGUJFFL2IYQG) |

| Contract | ID |
|---|---|
| `mock-kyc` | [`CAE7DGNNT647VDOOHM4JN2P4UBDHOJ6H45EYVMGCMR7W4EIDGPFP3K4D`](https://stellar.expert/explorer/testnet/contract/CAE7DGNNT647VDOOHM4JN2P4UBDHOJ6H45EYVMGCMR7W4EIDGPFP3K4D) |
| `mock-compliance` | [`CDU4N6CEUAEMKH5UZJI3HQ3HUDNDKJSXLENKGZJGMBS5TSH4JMHSR5DR`](https://stellar.expert/explorer/testnet/contract/CDU4N6CEUAEMKH5UZJI3HQ3HUDNDKJSXLENKGZJGMBS5TSH4JMHSR5DR) |
| `mock-fund` (dOVN) | [`CATMGTV7KH3HAJHDX35BFM6GBTDQ2KCUX46ITMCYJCPPO4F5SXRULUKK`](https://stellar.expert/explorer/testnet/contract/CATMGTV7KH3HAJHDX35BFM6GBTDQ2KCUX46ITMCYJCPPO4F5SXRULUKK) |
| `nav-oracle` | [`CAWI4M3U4DOXQSVOWSPZXFAUHRLFRY52EIX6G7M7R7ECUI2F7DVBNYS2`](https://stellar.expert/explorer/testnet/contract/CAWI4M3U4DOXQSVOWSPZXFAUHRLFRY52EIX6G7M7R7ECUI2F7DVBNYS2) |
| `test-usd` (tUSD) | [`CA5F4X2KAXMO5YZMYOVZPM2QB2FPM4GONMKBWWJG6YX4CDADLE5BB5V2`](https://stellar.expert/explorer/testnet/contract/CA5F4X2KAXMO5YZMYOVZPM2QB2FPM4GONMKBWWJG6YX4CDADLE5BB5V2) |
| `redemption-desk` | [`CCLCQIS6A6FR2AIF7DHAV2OCC4DAJALRTNBKE5WBTUOMDNNJFTULMNOZ`](https://stellar.expert/explorer/testnet/contract/CCLCQIS6A6FR2AIF7DHAV2OCC4DAJALRTNBKE5WBTUOMDNNJFTULMNOZ) |
| `spillway-vault` | [`CARD7I4LE4K5INEZ5R4MHJKNLPJVKMQ2X2CRRP7V74NHPEKP7TFH3IOS`](https://stellar.expert/explorer/testnet/contract/CARD7I4LE4K5INEZ5R4MHJKNLPJVKMQ2X2CRRP7V74NHPEKP7TFH3IOS) |

Outcome: the holder sold 5,000 dOVN and received 4,990 tUSD in one transaction (NAV 1.0, fee 0.20%). After the 60 s settlement delay the desk paid the vault 5,000.0005 tUSD at the next NAV. The LP deposited 20,000 tUSD and withdrew 20,010.0004999 tUSD: the 10 tUSD fee plus 0.0005 tUSD of fund yield, minus 1 unit (10⁻⁷ tUSD) of rounding in the vault's favour. A transfer of dOVN to the LP (no KYC) was refused in simulation with `Error(Contract, #304)` (OpenZeppelin `IdentityVerificationFailed`); nothing was sent.

| Step | Transaction |
|---|---|
| deploy mock-kyc | [`f958de21…`](https://stellar.expert/explorer/testnet/tx/f958de219eadb054f0b0d244f5d17033fb74915cb04702bd1c050b870b8c3a5f) |
| deploy mock-compliance | [`0470a4b5…`](https://stellar.expert/explorer/testnet/tx/0470a4b58ba38bc23875d98a14377e61179c3756d76eb72888bb0f9e57bc4c33) |
| deploy mock-fund | [`71fb65cd…`](https://stellar.expert/explorer/testnet/tx/71fb65cd08da7e59cf986a694be0cfbdd4016948f021719355359767ba3b73c6) |
| deploy nav-oracle | [`b93226a3…`](https://stellar.expert/explorer/testnet/tx/b93226a3d9391f62102479897249a0a0c59d07459bb208ade5244cf1e81d1846) |
| deploy test-usd | [`100ccee0…`](https://stellar.expert/explorer/testnet/tx/100ccee0c07de6ea859359f477d9c8d779866bd25f0c7f0c46538b242fea2b43) |
| deploy redemption-desk | [`66fd4e90…`](https://stellar.expert/explorer/testnet/tx/66fd4e90b32e4a909e83f3f585803929b7bd9ce41bba8b0ef16afaa0f61b623f) |
| deploy spillway-vault | [`0d4e07c0…`](https://stellar.expert/explorer/testnet/tx/0d4e07c0e5ab9e99a31af1bb2a0fcd134599b688a58776b30f2127406d8d0383) |
| compliance.bind_token(fund) | [`d98329df…`](https://stellar.expert/explorer/testnet/tx/d98329dfa9cfaeddfb7eaaf258221c4222f1e50fb5015cdd4e6c0b1f230b1ab4) |
| kyc.set_verified(desk) | [`71d8d64e…`](https://stellar.expert/explorer/testnet/tx/71d8d64e17aa4eb4e4e4cb9c55e06c0f5927737bbb585db94f314049ebb4b946) |
| kyc.set_verified(vault) | [`eeac3b90…`](https://stellar.expert/explorer/testnet/tx/eeac3b90d626734e70dc6bc64a727af3f01c2c5100b9a5a5eab3a365e05358aa) |
| fund.grant_role(desk, manager) | [`1fe24cb8…`](https://stellar.expert/explorer/testnet/tx/1fe24cb82808c59a0f618f00d4af61d1ed6e2ae7105111f006078f206cc393d5) |
| oracle.publish(NAV 1.0000000) | [`fc3531a2…`](https://stellar.expert/explorer/testnet/tx/fc3531a21d1ae5d84cdb2e582c2c5ce64101e441734c1c20bba61a865cf45275) |
| issuer approves the holder's KYC | [`fffbab6a…`](https://stellar.expert/explorer/testnet/tx/fffbab6a66362015642a82175bf3583ac6f8ff1ebb5ee8a387327ca5ea7c3fb0) |
| holder takes 100,000 tUSD from the faucet | [`a0f82e76…`](https://stellar.expert/explorer/testnet/tx/a0f82e761839c1d2fb8a53d130bed095d9f33e9318cd25185699a3f48dd685a5) |
| holder subscribes 100,000 tUSD at the fund's desk | [`2cc0d09a…`](https://stellar.expert/explorer/testnet/tx/2cc0d09acface59b2709101ed30667c3ab60fe266a8fb9a838c283c763a31d09) |
| LP takes 20,000 tUSD from the faucet | [`f29ff80c…`](https://stellar.expert/explorer/testnet/tx/f29ff80c5a015a6debd8828f735e35092bb9244ac6d23851528f7747b4a56311) |
| LP deposits 20,000 tUSD into the vault | [`3f0f9d15…`](https://stellar.expert/explorer/testnet/tx/3f0f9d1549051f2930dcf466a16dc4c0f0a03a7f1010950527a5060a20b1d45a) |
| holder sells 5,000 dOVN to the vault (instant_exit) | [`c1a06c24…`](https://stellar.expert/explorer/testnet/tx/c1a06c24b3f8a65561ff8ca2b2f3b18f69ba135437a42eae0911d5763fb49e62) |
| keeper sends the vault's dOVN to the desk (submit_redemptions) | [`98c58343…`](https://stellar.expert/explorer/testnet/tx/98c58343e591357ec73275e4e0e86878be869cafc668b210a96914728d23ae3d) |
| issuer publishes the next NAV (4% a year, accrued) | [`71ae7106…`](https://stellar.expert/explorer/testnet/tx/71ae710636088cef006a2a0bbebc11bd41486c7944e360ba67dbfcd56d4a035d) |
| keeper collects the redemption (settle) | [`96d92b9e…`](https://stellar.expert/explorer/testnet/tx/96d92b9eb3c973efa5dda8ade4f0634157165020dbd9135f373311b42c911355) |
| LP redeems all its spLP | [`bc47d718…`](https://stellar.expert/explorer/testnet/tx/bc47d71879664b27b7464097dae02fa162dbb82e4307c1115cb1e4f89dd7e559) |

## Testnet: step 1 spike (2026-12-15, superseded)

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
