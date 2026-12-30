# Deployments

Every contract ID and transaction hash below comes from our own runs. Explorer: [stellar.expert (testnet)](https://stellar.expert/explorer/testnet).

The fund, its KYC registry and compliance, its two NAV feeds, its redemption desk and the tUSD stablecoin are **simulated** by our own contracts, and so are the classic assets dGOV, ctUSD and ctEUR and the funds dSOFR and dEON, which run Spiko's bytecode (no tokenized money-market fund exists on testnet). `spillway-vault` is the product.

The dOVN vault and desk of the long-lived deployment run the builds kept in [`deployments/wasm/v1`](../deployments/wasm/v1) (commit `7f2505e`), and so do the demo runs of 2026-12-21 below. The classic-asset vault and desk, the `npm run demo:classic` run and the runs of both demos from a fresh clone (2026-12-22) use those of [`deployments/wasm/v2`](../deployments/wasm/v2) (commit `d79e936`). One pair of demo runs uses the vault build of commit `44abbcd` ([decision 0010](decisions/0010-fee-release-redemption-size-weekends.md)); the next build adds funds behind an adapter ([decision 0011](decisions/0011-spiko-adapter.md)): the dEON vault, its adapter, `fund-pay` and operator run it, kept in [`deployments/wasm/v3`](../deployments/wasm/v3). The current build refuses deposits while the vault owes more than it holds. All other Wasm files are the release builds committed in [`deployments/wasm`](../deployments/wasm) (built with `stellar contract build`, Stellar CLI 30.0.1, `soroban-sdk` 30.0.0, OpenZeppelin `stellar-contracts` at commit `a3725b8`). The Wasm hash on chain is the SHA-256 of the committed file.

**Names of the runs.** Until 2026-12-22 the demo on eurSAFO's bytecode was `npm run demo:spiko`, the SEP-57 run was `npm run demo` and the classic-asset run was `npm run demo:classic`. They are now `npm run demo`, `npm run check:sep57` and `npm run check:classic`. The records below keep the names of their day.

## The contracts in use today

| Contract | ID | Build |
|---|---|---|
| `spillway-vault` for dSOFR (SAFO's bytecode, NAV proven from Ethereum, no admin; the web app opens on it) | [`CD2DEVHRDHHJVRBXRT6R5DFZ6AOKSU4LNRR6ON6365546EUXGBPUPGFF`](https://stellar.expert/explorer/testnet/contract/CD2DEVHRDHHJVRBXRT6R5DFZ6AOKSU4LNRR6ON6365546EUXGBPUPGFF) | current |
| `proven-nav`: SAFO's official NAV | [`CACH5TBH7VWDQZIK5WFVCTV4UHD5JZCPGMSWVTD4A5VZQPTDDDWMMGKD`](https://stellar.expert/explorer/testnet/contract/CACH5TBH7VWDQZIK5WFVCTV4UHD5JZCPGMSWVTD4A5VZQPTDDDWMMGKD) | current |
| `fund-pay` for dSOFR | [`CB2EJ2UZNIALT57BNIZ55YTOOAAYJCFJJXOQKJARTTC5MFC6HOOR5EZG`](https://stellar.expert/explorer/testnet/contract/CB2EJ2UZNIALT57BNIZ55YTOOAAYJCFJJXOQKJARTTC5MFC6HOOR5EZG) | current |
| `spiko-adapter` for dSOFR | [`CAHJAOLU63T5HOGUBTSZRY47SDU74N5XXKRFIYJHOQHCFYW5JMYHTURS`](https://stellar.expert/explorer/testnet/contract/CAHJAOLU63T5HOGUBTSZRY47SDU74N5XXKRFIYJHOQHCFYW5JMYHTURS) | current |
| `spillway-vault` for dEON (eurSAFO's bytecode and NAV; second fund of the web app) | [`CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ`](https://stellar.expert/explorer/testnet/contract/CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ) | [`wasm/v3`](../deployments/wasm/v3) |
| `fund-pay` for dEON (pays suppliers through that vault) | [`CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR`](https://stellar.expert/explorer/testnet/contract/CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR) | [`wasm/v3`](../deployments/wasm/v3) |
| `spiko-adapter` for dEON | [`CCWBJY32I2SZ73U4GX2YHQT5ZW47LFF6QFIHBUMFCFF5YDKNPZEXSW5D`](https://stellar.expert/explorer/testnet/contract/CCWBJY32I2SZ73U4GX2YHQT5ZW47LFF6QFIHBUMFCFF5YDKNPZEXSW5D) | [`wasm/v3`](../deployments/wasm/v3) |
| `spillway-vault` for dOVN (SEP-57 token; third fund of the web app) | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) | [`wasm/v1`](../deployments/wasm/v1) |
| `spillway-vault` for dGOV (classic asset; not in the web app) | [`CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU`](https://stellar.expert/explorer/testnet/contract/CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU) | [`wasm/v2`](../deployments/wasm/v2) |

The dOVN and dGOV vaults do not have the three improvements of [decision 0010](decisions/0010-fee-release-redemption-size-weekends.md). All IDs, the simulated contracts included: [`deployments/testnet.json`](../deployments/testnet.json).

The two payments filmed for the README, on 2026-12-29, with the web app run locally on the live dollar vault: [`e3250cdc…`](https://stellar.expert/explorer/testnet/tx/e3250cdcacec83bd9cd3e69b19196b9308cc47306e399b4ccd91974f23aded29) (light version) and [`321198fb…`](https://stellar.expert/explorer/testnet/tx/321198fb469917ddab6fbc50ad5d5c0cad6631b7d1f72325cb2d7bb3159b66ed) (dark version), 500 ctUSD each. Those of the previous README, on the published web app on 2026-12-23: [`376dcc51…`](https://stellar.expert/explorer/testnet/tx/376dcc511393ca2827e5b547b2d4c39695199bd6a381d4ac4bf159d97c111a7a) (light version) and [`2ec47594…`](https://stellar.expert/explorer/testnet/tx/2ec475944b42bece06e4289bf937bc170e24d7fded62caa4e5d5fc67b7788150) (dark version), 500 ctEUR each.

The payment filmed in the [demo video](https://youtu.be/9A6RDKHTqWg), on 2026-12-30 at 00:35 UTC, on the public web app: 500.00 ctUSD out of 483.98298 dSOFR ([`28056ce6…`](https://stellar.expert/explorer/testnet/tx/28056ce6e036253442663f397d25bd01c16f33648899016c6797d99e2f002d8c)).

The payment filmed in the [first video](https://youtu.be/8JY78-kge-c), of the version in euros at a 0.20% fee, on 2026-12-23 at 11:46 UTC, on the public web app: 500.00 ctEUR out of 491.06049 dEON ([`8492a901…`](https://stellar.expert/explorer/testnet/tx/8492a901aaaf801e9e6e938db96a468a93915f6adfc8f9218aad6783ccc708c6)). It was made before the change of reference below: its reference is the SHA-256 of the invoice number alone.

Two suppliers with the same invoice number, on 2026-12-23, with the web app run locally on the same contracts: one company pays invoice `2026-001` to a first supplier (10 ctEUR, [`c3b84b93…`](https://stellar.expert/explorer/testnet/tx/c3b84b9381c1cef97c7d9e89c56015734bd0ce1a9f575646907f0e7e14de15d6)), then invoice `2026-001` to a second one (20 ctEUR, [`7895be4b…`](https://stellar.expert/explorer/testnet/tx/7895be4b8daf345cb572e73cb9f901419c6929242b204c2a81903d86f7e09a6a)). Each reference on chain is the SHA-256 of the supplier's address, a colon and the number ([decision 0012](decisions/0012-pay-from-the-fund.md)). A second payment to either one was refused in simulation (`InvoiceAlreadyPaid`), so nothing was sent.

## Testnet: the official demo on the final contracts (2026-12-29, 23:07 to 23:11 UTC)

`npm run demo`: 42 transactions in 285 s, exit code 0, on fresh accounts, with the current builds of [`deployments/wasm`](../deployments/wasm). SAFO's price 1.033611, written on Ethereum by Chainlink on 29 December at 16:07 UTC, in a block signed by 505 of 512 validators. One transaction is refused by the vault on purpose. The README's evidence comes from this run.

| Step | Transaction |
|---|---|
| deploy Spiko's permission manager → CAXUMDU7ZAXWI5Q3YUT37MS5A4NMVQ52UYYT2WLOZH2H3BJHXRKFFE7Y | [`f88e1126…`](https://stellar.expert/explorer/testnet/tx/f88e1126da8916a2ffcd959b8db9ec71c9aba4ffc68baa699706fb6ed9200fac) |
| deploy Spiko's fund token → CCRNON62ITQLWATKWAHUJDYOGYFBDKCUI4TO4CT2QCMQW2EATHW6WAOY | [`66d03cb4…`](https://stellar.expert/explorer/testnet/tx/66d03cb4b86876c8612a392729b0f9f6caae5bf99602cdc4cd0377d3ab9f520a) |
| deploy Spiko's redemption → CDVYSKRIEBMTVXTIINK3ETEBT6G55SCR34R42FMKVNZB7N4HZQ32OVDH | [`774574f9…`](https://stellar.expert/explorer/testnet/tx/774574f95bd01f93a244a0945ccd49378b90db3ab91f39752078f8288af571ee) |
| deploy the ctUSD Stellar Asset Contract → CD4ISXYZS2TSKPSRMDNUELAVOXW33JBHO4TUW6J5PHKRPXKEA5TP6F54 | [`b64a641d…`](https://stellar.expert/explorer/testnet/tx/b64a641d14874f0a2b2c362387bc99df4c406cc45916e424185bb3beecd81b68) |
| deploy proven-nav → CDHJNNDWI5CRA5TDYESA6BKJQI2M23I2SVM4BJLAXI6KHXUTJOIB4SWK | [`9b26fc1c…`](https://stellar.expert/explorer/testnet/tx/9b26fc1ca3766bb6a21499d1b37acd341239a1c881ecdb15cc82333526b0d16f) |
| deploy sac-faucet → CCJDYZMWBE4MX4JFJIKLLIR2TIZ4EIB3U2HOARH3MNS3VRFBDGGPILSQ | [`6672fa9a…`](https://stellar.expert/explorer/testnet/tx/6672fa9a704b960eb487f93559b1ca34d2b794f645b70f228ddad87b7733052a) |
| deploy spiko-adapter → CA44L3J3MW2NXYXE3CU2NSMFYMUJCSMVFCWGCJRNOKC654LTHMMJHBPE | [`fe6c2154…`](https://stellar.expert/explorer/testnet/tx/fe6c215464f00d0f9ca3127e689d2f5630cade3b66462c23de3323ba843d75bc) |
| deploy spillway-vault → CBZLYV2V4ITVNFGQI5NYCSDXN3Y3NG5AYGU5AAS3TV545XVOADBFYRZC | [`036f1b0c…`](https://stellar.expert/explorer/testnet/tx/036f1b0c66d76e1c63ac62c8b4e383dca751dc7cdf795aeaca72e4eee420db8d) |
| ctUSD issuer makes the faucet the asset's admin | [`f622317a…`](https://stellar.expert/explorer/testnet/tx/f622317a8610b454ef4ee03503ad1e9ff2280897a890714ae6b9e603f9e2a42e) |
| ctUSD issuer locks its account (master key weight 0) | [`51b7740a…`](https://stellar.expert/explorer/testnet/tx/51b7740a4aef28eabe456eff73f3764927aa076c814655839243cb9ee13cebc7) |
| token.set_permission_manager | [`cef4786f…`](https://stellar.expert/explorer/testnet/tx/cef4786f7b61d3c06a1a161ab89c28e7f4cb4a9a8ff4a20f841f60fff4bb4f80) |
| token.set_redemption | [`acc59b00…`](https://stellar.expert/explorer/testnet/tx/acc59b00296de7ebe6a95ac8b8ea8e514021c544e5786c79e71d5db81e9aa248) |
| redemption.set_permission_manager | [`14c007c6…`](https://stellar.expert/explorer/testnet/tx/14c007c6566565557b155bb6808caaa5b426c1d55e9dadea19fb685fd5d85d6e) |
| redemption.add_token | [`79a7a3ee…`](https://stellar.expert/explorer/testnet/tx/79a7a3eed1a4b664bb38a94ec0fc791a9d0b20977816fab11c10b2c1feedbb5e) |
| grant_role(redemption contract, BURNER) | [`dbb1023b…`](https://stellar.expert/explorer/testnet/tx/dbb1023b624998af97434d3674fe5767d859782bf0a5d48c13ef00a72751edb4) |
| grant_role(issuer, WLISTER) | [`99c45cb7…`](https://stellar.expert/explorer/testnet/tx/99c45cb74b232ba429aac772c0ab4b2fab48d473219f7d6d12a53f1b5849713d) |
| grant_role(issuer, MINTER) | [`40e20bb9…`](https://stellar.expert/explorer/testnet/tx/40e20bb9362f4123a7e4c432f44c75b20cceab85aab2fec0e09bf5e81d0407eb) |
| grant_role(issuer, REXECUTOR) | [`6c037507…`](https://stellar.expert/explorer/testnet/tx/6c037507959e01d4d8e439b5201434da22a11e541afc075eea89da753cc980c2) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`6f3be3bd…`](https://stellar.expert/explorer/testnet/tx/6f3be3bd67d0523785448876f838a43d6bde020c1f72a1aa1a390a4ba047b3f1) |
| adapter.set_vault(vault) | [`a06ba9a6…`](https://stellar.expert/explorer/testnet/tx/a06ba9a624fda8ccf1552d11cf28a00663ce66ef4bd224a7e9c3478440ee7edf) |
| deploy fund-pay → CDVR2OCQUWRQMBMSNEZZWBJZ3KYGX67YHDW7LZO4DCG3LN6BXWDCCQHE | [`1e5505f6…`](https://stellar.expert/explorer/testnet/tx/1e5505f636f68e85b421b5110202f381f330ccf70fb6b07ae42df8caf8b7f5f0) |
| proven-nav.update: 1.033611, signed by 505 of 512 validators | [`71dbc45c…`](https://stellar.expert/explorer/testnet/tx/71dbc45cee4e15931e0513cf8a4d12a3562baf9f68972b3ce40f4ab4a6cf0ce4) |
| vault.renounce_admin | [`8530a444…`](https://stellar.expert/explorer/testnet/tx/8530a444c4d28f1bdf258dcf82b200d7e79b903e643050e78f8435675c466c96) |
| adapter.renounce_admin | [`22b4c34d…`](https://stellar.expert/explorer/testnet/tx/22b4c34d8b96b034036a451902bf994507c496677aea12c14b04ef1fd93ffad6) |
| issuer approves the holder (role WLISTED) | [`a59205d6…`](https://stellar.expert/explorer/testnet/tx/a59205d685a19afaf9029f1160fb3b49191815bb3bd55d4fc59309d2ac5f2925) |
| issuer issues 100,000.00 dSOFR to the holder | [`068a9988…`](https://stellar.expert/explorer/testnet/tx/068a99885ab3abb934c8f4ba35ec644edc8889cd2302ea517d3406d55bc4eae9) |
| LP takes 20,000.00 ctUSD from the faucet | [`d3f67c69…`](https://stellar.expert/explorer/testnet/tx/d3f67c696baf55827f469e44a20b9d5bbd237a92d7097a6a44e5367bf1464ea4) |
| LP deposits 20,000.00 ctUSD into the vault | [`127e5ca0…`](https://stellar.expert/explorer/testnet/tx/127e5ca0fd34d1d0a0ad779f5e890d19d9649ac814b24ace2c9be81effb54075) |
| issuer revokes the holder's WLISTED role | [`04e4e4a8…`](https://stellar.expert/explorer/testnet/tx/04e4e4a856e653624f02c7bbf10d18bc3cf539be9682ad294a985844fd932a30) |
| holder's exit, sent now: refused on chain | [`89a7d057…`](https://stellar.expert/explorer/testnet/tx/89a7d0577ca973180c4e1175a7783cbd9b258ab257ebb94c6d55d7f9698442a5) |
| issuer approves the holder again | [`2330461b…`](https://stellar.expert/explorer/testnet/tx/2330461b712b97d3e67f379b9489e2bab8e1e536578bcc5f58c3c8f89c382514) |
| holder sells 5,000.00 dSOFR to the vault (instant_exit) | [`d2451e2c…`](https://stellar.expert/explorer/testnet/tx/d2451e2cb4f05b5015b619f368945c411868a8f30588a5c0bbbf5259586989ce) |
| platform opens both accounts with 0 XLM and a ctUSD trustline | [`d9daf016…`](https://stellar.expert/explorer/testnet/tx/d9daf016e9cf93c94740c1845ca1328529187f52370b7e9d58b713f4cf9c6bdd) |
| issuer approves the company | [`39a77a4e…`](https://stellar.expert/explorer/testnet/tx/39a77a4e69141947127f4ec4e93d04dfb46fdb867c270af743b072865349a3fc) |
| issuer issues 10,000.00 dSOFR to the company | [`dbed6858…`](https://stellar.expert/explorer/testnet/tx/dbed68585c92be009e71bb320e212e6a68351c92465d6857c8447113c8dad112) |
| company sells the shares and pays the supplier (fund-pay), fee paid by the platform | [`47a1353b…`](https://stellar.expert/explorer/testnet/tx/47a1353b9a5f4edb406b1cdb4dda7646ee1729d2c780983edef7a2f410975f47) |
| keeper sends the vault's dSOFR to the issuer (submit_redemptions → token.redeem) | [`9996e1e5…`](https://stellar.expert/explorer/testnet/tx/9996e1e532e45ad4d3f58bfa02048670c87f75a87e416d38944edc7674893686) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`83ebe72c…`](https://stellar.expert/explorer/testnet/tx/83ebe72cfea41df9457d953771e80f8353a9f78735dbcbe9ab656e32593f4cb3) |
| issuer takes 5,668.3051319 ctUSD from the faucet | [`d68445fb…`](https://stellar.expert/explorer/testnet/tx/d68445fb76c3fc3b8ca6e84d3aec57e93464d59ea2c7342adbe6f6c3ac6a54e2) |
| issuer pays the redemption: a plain transfer of 5,668.3051319 ctUSD to the adapter | [`c778eba5…`](https://stellar.expert/explorer/testnet/tx/c778eba558c14d3f943817227ce47858ae6b79a96907743583c658c293d5d2b3) |
| keeper passes the payment on to the vault (settle) | [`710b85a4…`](https://stellar.expert/explorer/testnet/tx/710b85a419c14e86c23fd069a13754ee71802fd3d6a8e23dcd4ee87567562681) |
| LP redeems all its spLP | [`bb94b7b3…`](https://stellar.expert/explorer/testnet/tx/bb94b7b3a562416e52ce5c0144a73e368b93490fbf847ca29551ecaf87f6a76f) |

## Testnet: the official demo on the second dollar builds (2026-12-29, 22:06 to 22:11 UTC)

`npm run demo`: 42 transactions in 290 s, exit code 0, on fresh accounts, with the builds of commit `df4a33b`. SAFO's price 1.033611, written on Ethereum by Chainlink at 16:07 UTC, in a block signed by 506 of 512 validators. One transaction is refused by the vault on purpose.

| Step | Transaction |
|---|---|
| deploy Spiko's permission manager → CAQKV52PAGGCPZNUVVBWNKPBAPH3SRJO3QU66XE2ZLXEZUCUR6JB65TI | [`61a51ce9…`](https://stellar.expert/explorer/testnet/tx/61a51ce953968d0ec4e8b7e5c1bf8795f02294a82f5dd81187f90e0726a8d9db) |
| deploy Spiko's fund token → CDFU6M5SYXZ3JS5DCJWWPIZMHOLBDISVTGQP7MVH3ERWRV2BBKQLYW5N | [`a893f5d2…`](https://stellar.expert/explorer/testnet/tx/a893f5d28a94fe9dbc7b3ba0596e9f44a2f8a5bd816e78fdebf696bc769a6479) |
| deploy Spiko's redemption → CAEA266UHQLVUICLAQW6C7BILOEXXXZ4VREDUKZ55MPLWP4ROUCODXUS | [`296c563c…`](https://stellar.expert/explorer/testnet/tx/296c563cb521b49e63875e3d1f80fbee86137b9ec4f9b5002d52cacbded5fda9) |
| deploy the ctUSD Stellar Asset Contract → CDIAEAHLTFF7ALICXFFEMPEDYZUA4QIZSSJNUBKHYT46BHO566DY4LGO | [`b0d7c97f…`](https://stellar.expert/explorer/testnet/tx/b0d7c97f5ed2a7a3c8f175dee60920e13eb8b2ab83325d24876fecd57e42d0e1) |
| deploy proven-nav → CCFFHIM42QQCL2FO642S5GSUNT4YOSEB2SRZRPC7OSKCHH3UC4QU52QC | [`c6646455…`](https://stellar.expert/explorer/testnet/tx/c6646455f211e2c659e7c5d6cc4fbcff7b2e31fb641bee23993c4c7a0d0b4e5f) |
| deploy sac-faucet → CCEP4OMBUHBPVVLEBEVLJEYLHHBGBNAP32OAUR6WL4UZSXLADWSOOCE7 | [`095de017…`](https://stellar.expert/explorer/testnet/tx/095de01767dd2df3b2e1bc3d5b26548a2376cfadba066b59824b7b5666251ecd) |
| deploy spiko-adapter → CDHGAPKPD3XEXFBBMS2T2FH3TFTQCPGB7TI7QDDQJVRFNWS7GNDG76OV | [`6d1d4961…`](https://stellar.expert/explorer/testnet/tx/6d1d49614476e9e2edb6f0bc65f10de79c22ded8c4258a7e9dbd9de752d46008) |
| deploy spillway-vault → CB6RDWEEV22CEVIJAZTGCEGC6RLKHRQRQ24EYSG6BXGYYNCEWA3QHDM4 | [`5b2fe4c0…`](https://stellar.expert/explorer/testnet/tx/5b2fe4c09537a705c19f478f28aec890e42afe7b3c4c36966372efbc4a1bf2d1) |
| ctUSD issuer makes the faucet the asset's admin | [`f22ffbe5…`](https://stellar.expert/explorer/testnet/tx/f22ffbe5dec10ef0b865a424393faffc8c043c70821d905b545bd06f96f6ae05) |
| ctUSD issuer locks its account (master key weight 0) | [`d35daa94…`](https://stellar.expert/explorer/testnet/tx/d35daa946d47d86febe3adb95d7ac5965ce8391bd44b037ee928aab4fe446cb6) |
| token.set_permission_manager | [`5a470abd…`](https://stellar.expert/explorer/testnet/tx/5a470abdbfeb61830e9d52304fe9f1ff3fbd43090914af71bf2a32054071bb55) |
| token.set_redemption | [`92ffe2c3…`](https://stellar.expert/explorer/testnet/tx/92ffe2c300d242e5f1b55c27284096d4daeb4f5e5eb00520f4481ccee4e9ca63) |
| redemption.set_permission_manager | [`30643ba4…`](https://stellar.expert/explorer/testnet/tx/30643ba458fa655592eeb3d6851e07d1923b3e964493f2f302b5d4f78ce6afd5) |
| redemption.add_token | [`2f5c29c8…`](https://stellar.expert/explorer/testnet/tx/2f5c29c832500570b65dc8a331af42336f171b3022a8b3ac15aebc7ea493cb7f) |
| grant_role(redemption contract, BURNER) | [`92315166…`](https://stellar.expert/explorer/testnet/tx/9231516695d31f0f9aa6fb9044e31ef534ca45096caa407498c4c1b111453089) |
| grant_role(issuer, WLISTER) | [`c0fa590f…`](https://stellar.expert/explorer/testnet/tx/c0fa590fae17264196e8670a0567cb7c6bd39aa3be6253086487ea2516eb9099) |
| grant_role(issuer, MINTER) | [`66a5c526…`](https://stellar.expert/explorer/testnet/tx/66a5c526b088e2db977bd9c034e8b64439933df141bcd24890d58592aeed281c) |
| grant_role(issuer, REXECUTOR) | [`892d5560…`](https://stellar.expert/explorer/testnet/tx/892d55605fba2a7e82bd787e0986cadc3f107dd82ca29e47920a53614d4c07b6) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`dfc4de11…`](https://stellar.expert/explorer/testnet/tx/dfc4de117b0295502f1c068fbd68a2ba1563b86668e4beeb5f40273ab17ea8c8) |
| adapter.set_vault(vault) | [`7bababb4…`](https://stellar.expert/explorer/testnet/tx/7bababb49d00ec381526f480527e136f32317ed1b91ebddd57de8b07b415c33c) |
| deploy fund-pay → CD2J53HB7HIPZD5X7ULUS4OQK43WF6HB3XF6B4LZVYDFOGYUKFNSNILO | [`cb8cbc05…`](https://stellar.expert/explorer/testnet/tx/cb8cbc05ebba53d00dbb64a3d38aa1a15d1934a3cd1ac4b5bd7e3b68b7becebe) |
| proven-nav.update: 1.033611, signed by 506 of 512 validators | [`e24a4048…`](https://stellar.expert/explorer/testnet/tx/e24a4048b7b1169efa4ed00a8ace604f71e8fc0862c387ff71678bfe4d7e8e98) |
| vault.renounce_admin | [`2f457281…`](https://stellar.expert/explorer/testnet/tx/2f457281e4115c8b80d7bbe29bab4fd5f63f7f7f72f327f97bf51ea79731df0d) |
| adapter.renounce_admin | [`db4cacfd…`](https://stellar.expert/explorer/testnet/tx/db4cacfdacd303306f1e2e1ce37ffc2f6dfd3494d3098a4e423b65a92b09fa1c) |
| issuer approves the holder (role WLISTED) | [`49d32e20…`](https://stellar.expert/explorer/testnet/tx/49d32e208928cb7fb04ef861a364910beec5b0dbe2868f9e3be1524f7fef6255) |
| issuer issues 100,000.00 dSOFR to the holder | [`3428265a…`](https://stellar.expert/explorer/testnet/tx/3428265aad1e905c81e1c8ed38fad2a731fd577485c198fc266677215f3fc520) |
| LP takes 20,000.00 ctUSD from the faucet | [`b76feafc…`](https://stellar.expert/explorer/testnet/tx/b76feafcf0f70bd8987b5f32d7d695c488f0644d49d44f203e8008cbdec916a6) |
| LP deposits 20,000.00 ctUSD into the vault | [`39ad8cd3…`](https://stellar.expert/explorer/testnet/tx/39ad8cd35f53e191f820107ee482d75e9e7105630e865186206e53448a24030e) |
| issuer revokes the holder's WLISTED role | [`8beb0ed2…`](https://stellar.expert/explorer/testnet/tx/8beb0ed2f2104c0ed1a9846751ff67c7709d3ea72bfe35bdc9306a13c9d0f0e9) |
| holder's exit, sent now: refused on chain | [`5965df0d…`](https://stellar.expert/explorer/testnet/tx/5965df0d226e009e7adefaea5951976f11770c4bef2ba0333e53971097351355) |
| issuer approves the holder again | [`d6da809f…`](https://stellar.expert/explorer/testnet/tx/d6da809fcace002765ee1707fb31684484cc568a664532229c7760bd268b9fa4) |
| holder sells 5,000.00 dSOFR to the vault (instant_exit) | [`c8be811d…`](https://stellar.expert/explorer/testnet/tx/c8be811de15d6f703ebf2e6f2e4b5f926ea1d309dfa6eca4dc056d490ca4e1ec) |
| platform opens both accounts with 0 XLM and a ctUSD trustline | [`39fe3874…`](https://stellar.expert/explorer/testnet/tx/39fe3874c6aa996c4138862e9ad051ce2196a05063f70a6781b49dab0ccce52b) |
| issuer approves the company | [`361c3e5d…`](https://stellar.expert/explorer/testnet/tx/361c3e5de4206ca69524f82e37ea554bc5a6a299c6c530d250551ef3ef42c3b1) |
| issuer issues 10,000.00 dSOFR to the company | [`96734ce7…`](https://stellar.expert/explorer/testnet/tx/96734ce7639a4f4f96601e5d026cdce32c0daf8fe765c34ef4bb11477741b078) |
| company sells the shares and pays the supplier (fund-pay), fee paid by the platform | [`c095fbdd…`](https://stellar.expert/explorer/testnet/tx/c095fbdd032efa66e6b1fb0e9ffea52da4e0138c2cdaf01fb9791053e3ce0f73) |
| keeper sends the vault's dSOFR to the issuer (submit_redemptions → token.redeem) | [`43be6759…`](https://stellar.expert/explorer/testnet/tx/43be675964535d5977c85ca1050ba6a1765fa1bd3b3852c6222eb7b911d8bf18) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`b84913c4…`](https://stellar.expert/explorer/testnet/tx/b84913c4c701ec3fb42d99c9aecb8f1f834c1b7965bddc770c62249a96489ffe) |
| issuer takes 5,668.3051319 ctUSD from the faucet | [`c8d410fe…`](https://stellar.expert/explorer/testnet/tx/c8d410feb76a3e4d038d89fb1d582d956eb2487b94d5a71972a7ffcf11dfffda) |
| issuer pays the redemption: a plain transfer of 5,668.3051319 ctUSD to the adapter | [`c643fce2…`](https://stellar.expert/explorer/testnet/tx/c643fce2170a780bc3587c942291a924f0fe303e9994ea747dba8b91b3f93d86) |
| keeper passes the payment on to the vault (settle) | [`8b45dc76…`](https://stellar.expert/explorer/testnet/tx/8b45dc760293ebf308aba68852c2e2a44a6308bf62192bc2a57c09b648b84e10) |
| LP redeems all its spLP | [`7689adc8…`](https://stellar.expert/explorer/testnet/tx/7689adc8d88ba7a1b48325abf46708fdd316fd09a552c43cc64f030b78a583dd) |

## Testnet: the official demo on the first dollar builds (2026-12-29, 21:08 to 21:13 UTC)

`npm run demo`: 42 transactions in 288 s, exit code 0, on fresh accounts, with the builds of commit `168a2e7`. SAFO's price 1.033611, written on Ethereum by Chainlink at 16:07 UTC. The first proof read was signed by 505 of 512 validators, the one sent a few minutes later by 488. One transaction is refused by the vault on purpose.

| Step | Transaction |
|---|---|
| deploy Spiko's permission manager → CDIPRXLJ24JBBMFFIVT7TCOVYJHSFVOF6C3EQ4B5W5DKTTWKM7TJJUVJ | [`84c443e1…`](https://stellar.expert/explorer/testnet/tx/84c443e1535f293df94f97cc10a03eef17e18e914ab4dfdf665da4752c1f18a4) |
| deploy Spiko's fund token → CAORVY6SANU2NKTRU2URCNCPO4ZDWXABRCGWDUWAKAVX5IX7QEAMCBP3 | [`e35b6761…`](https://stellar.expert/explorer/testnet/tx/e35b6761d780bcd63111f0f8a35d6dfb7c4cc129bed320281edf666556ff11ca) |
| deploy Spiko's redemption → CDPNOTRRTHWYHKOJUF2KJXLKCHQF73EIN2YMW6PPL3MHXFFSTGH7NGEN | [`51de16a2…`](https://stellar.expert/explorer/testnet/tx/51de16a23fc42b9e56f542193a6c7b8c455edd7d989f568151625448d030c47c) |
| deploy the ctUSD Stellar Asset Contract → CDOTIPGDNCJ2UZ74RQ24DLUGETIR7WEIZGHGJPI3S744Q25MMIKRXK5R | [`5570c81c…`](https://stellar.expert/explorer/testnet/tx/5570c81c781ae196f7dee4b33508c05ace7e874b4e0d225bc5c62209f1a7acbb) |
| deploy proven-nav → CCF2YRCXJQNCJ5G4WJF7XVMXUKZNHCGXTGNADYL6RD5H6EG7Z46A3EFF | [`0cb842b3…`](https://stellar.expert/explorer/testnet/tx/0cb842b34ebf84a48ac67be5f18520a45cc1631dd6d727bf1109258dc53b2168) |
| deploy sac-faucet → CDCJFCFYXACXVRDIHZ4MXPXLOMMEZSPSBH4WHB5GYRRULG3B3REUI6ST | [`bb8a4c22…`](https://stellar.expert/explorer/testnet/tx/bb8a4c221432d411bfb448dda959214bbd1bbd313d2c5332fc6f91dd429b1e85) |
| deploy spiko-adapter → CCDITSV5PN53MGOYD2T3HWNCFRX7GV2JNAP7NDV52BC3K75HG247ZEU5 | [`26a7b86f…`](https://stellar.expert/explorer/testnet/tx/26a7b86f1c7298095e0c46e8f0010d19ab59510343c6b298ea9b246eac1a0d66) |
| deploy spillway-vault → CBRZRCGFJTINKV43V2I3FK52DAJNXGTMUB64LOP7CBXNNKEGVJLHQAQR | [`c12a8ac3…`](https://stellar.expert/explorer/testnet/tx/c12a8ac3027cfe313bd1e2c3b3332f80c51adc13577b05184b6b4f28ae66ae3f) |
| ctUSD issuer makes the faucet the asset's admin | [`c145cd77…`](https://stellar.expert/explorer/testnet/tx/c145cd77dfc1bfcdaaabc839c3d04350e5b4ef246dd887c31650045598d38b8e) |
| ctUSD issuer locks its account (master key weight 0) | [`20ca775c…`](https://stellar.expert/explorer/testnet/tx/20ca775cd6fc05f65d6479b45bb7988c507c6191280034c5656ab8919e6e8e56) |
| token.set_permission_manager | [`7c863885…`](https://stellar.expert/explorer/testnet/tx/7c8638856b037b17456ed0afda5147f848ca594a8047b92fcdfc10984de891d3) |
| token.set_redemption | [`0ba84b1f…`](https://stellar.expert/explorer/testnet/tx/0ba84b1f3d71941c09103bacd642c7a6a9be0bb515a7bdd20fc2fbe0be2ec82a) |
| redemption.set_permission_manager | [`de2b99f1…`](https://stellar.expert/explorer/testnet/tx/de2b99f1d15965dce98cc9a2f774181b66408a7e856885b68a651b24f0eff627) |
| redemption.add_token | [`6e798b02…`](https://stellar.expert/explorer/testnet/tx/6e798b02202a1c8048bbedb43c724893e695b7bcc996098c2a5c9ffaaf8a99e6) |
| grant_role(redemption contract, BURNER) | [`10bcd2ee…`](https://stellar.expert/explorer/testnet/tx/10bcd2ee72b262e3c5f680791e59700cc833d4650006810685b52456a9aec418) |
| grant_role(issuer, WLISTER) | [`d5749e84…`](https://stellar.expert/explorer/testnet/tx/d5749e84f13074cc6a34751b0cced9e51ade46b7be2f75ad3c13445d2da621fd) |
| grant_role(issuer, MINTER) | [`9314a448…`](https://stellar.expert/explorer/testnet/tx/9314a4482c4e7412495695758836aeb0f743fa6b2182516189e217cf2d0ac825) |
| grant_role(issuer, REXECUTOR) | [`c118809b…`](https://stellar.expert/explorer/testnet/tx/c118809bc7a791ae481484941ef91b8b643ffacd04ea5e76666c91b0fc6d4f27) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`a88912d6…`](https://stellar.expert/explorer/testnet/tx/a88912d6be5430565c1ed0c6cb3b75bcd9a759a271b98116847319fb66e181ed) |
| adapter.set_vault(vault) | [`7ddc8e91…`](https://stellar.expert/explorer/testnet/tx/7ddc8e916a106d213269e687815dfe939ab294efa63bf558968f475bdd54e5dd) |
| deploy fund-pay → CAAKTT3EEIT75WBMR6GWOVK6M4IMKMGUQ2Q3ELL3POZRF3M7LST4O57Q | [`62bfc668…`](https://stellar.expert/explorer/testnet/tx/62bfc668e575d19333d2c58acc98ea4f68c66242811d2552ad1bc8a8cc652822) |
| proven-nav.update: 1.033611, signed by 488 of 512 validators | [`4a596e17…`](https://stellar.expert/explorer/testnet/tx/4a596e1739efbd2fe000a095aa6689be342675c435039c3f83b4018a45e14e1b) |
| vault.renounce_admin | [`141a78bb…`](https://stellar.expert/explorer/testnet/tx/141a78bb5cd15ef49bf84126dd1cd604ad96b513a7f16ab54229c4e6de8985b4) |
| adapter.renounce_admin | [`b77f890d…`](https://stellar.expert/explorer/testnet/tx/b77f890d2b4d5b5d6e8b745aa52ad328f86612b274f00fe7ddf60a717a4c44db) |
| issuer approves the holder (role WLISTED) | [`8812f0ef…`](https://stellar.expert/explorer/testnet/tx/8812f0efc35973f67a91616cae20ff703b8387c29adfed5a77b20c3ff9f65c2f) |
| issuer issues 100,000.00 dSOFR to the holder | [`66ff2085…`](https://stellar.expert/explorer/testnet/tx/66ff208522bec9d869b7e48a4c9faff7871605e32e44a2e0940db94662833084) |
| LP takes 20,000.00 ctUSD from the faucet | [`ac692435…`](https://stellar.expert/explorer/testnet/tx/ac692435969b92546ac86bf6dfeae77622cd94bc88d1909224c84546fee21c9c) |
| LP deposits 20,000.00 ctUSD into the vault | [`35486ef7…`](https://stellar.expert/explorer/testnet/tx/35486ef767a6a3e61631a0c5541e70c08bb978b3383ca46648020d27bf6972df) |
| issuer revokes the holder's WLISTED role | [`31df6297…`](https://stellar.expert/explorer/testnet/tx/31df629727fe962926e0bbdc8cfba174d6686903d2e38d6a0d329edb2c847a8e) |
| holder's exit, sent now: refused on chain | [`b9de15f6…`](https://stellar.expert/explorer/testnet/tx/b9de15f60907832e007634b6d2d15e0c0fde315b6ff7609fc4724bbd92baaa2f) |
| issuer approves the holder again | [`7b6b9729…`](https://stellar.expert/explorer/testnet/tx/7b6b9729d6d3cae0626e7b2579a434434709a421a9c43eaebb42fe61e4e1cacf) |
| holder sells 5,000.00 dSOFR to the vault (instant_exit) | [`ffadaa69…`](https://stellar.expert/explorer/testnet/tx/ffadaa69b5535289c868aa7c876cdaf41441d25e8a7239537a1bcb36e897c288) |
| platform opens both accounts with 0 XLM and a ctUSD trustline | [`c843b2f8…`](https://stellar.expert/explorer/testnet/tx/c843b2f851ddf743cc4b31e25a05081a44dae48e4bb05a6c192a70e2c4700a6b) |
| issuer approves the company | [`9b4d9778…`](https://stellar.expert/explorer/testnet/tx/9b4d97786081021e4ee3a81d5a791a19f4320b00292c3d714ca3293a2e41625f) |
| issuer issues 10,000.00 dSOFR to the company | [`2dce5373…`](https://stellar.expert/explorer/testnet/tx/2dce53737ad833c83cb8a50b4ce3027b32192eb6171a2b547435d4d2ea63d74d) |
| company sells the shares and pays the supplier (fund-pay), fee paid by the platform | [`fab60844…`](https://stellar.expert/explorer/testnet/tx/fab608448288836bc39859d117666bd2ec4b0d38beeaa333139de9cb13751421) |
| keeper sends the vault's dSOFR to the issuer (submit_redemptions → token.redeem) | [`eb7c70ce…`](https://stellar.expert/explorer/testnet/tx/eb7c70ce4143e10ae971a8e6e68602df978df2ea91463ee9cf40a98ce74b03df) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`ea7d0b5c…`](https://stellar.expert/explorer/testnet/tx/ea7d0b5c74133166aaf754ca3d6403d8bbef0f63588c5f2d6496605cbeeef617) |
| issuer takes 5,668.3051319 ctUSD from the faucet | [`69af2e22…`](https://stellar.expert/explorer/testnet/tx/69af2e22840fa8b1bb269ecdcc24bb746a6caf0bcfec8480c146d236407c37ca) |
| issuer pays the redemption: a plain transfer of 5,668.3051319 ctUSD to the adapter | [`bd2d3566…`](https://stellar.expert/explorer/testnet/tx/bd2d3566ba1b7028d44d49a369c04722b1109ab1b423b25ea03714bb5cc5d994) |
| keeper passes the payment on to the vault (settle) | [`c425d9ae…`](https://stellar.expert/explorer/testnet/tx/c425d9aea42290a76db56c29bf9e1c09a9432484462b07e87182f4da7f69fee3) |
| LP redeems all its spLP | [`32e0dd43…`](https://stellar.expert/explorer/testnet/tx/32e0dd43db1109c7c71bc898ce99573ea9fdc9e9de6ac607d4cf729238d1e2c0) |

The same evening, `npm run demo -- --euro`, the version it falls back to when Ethereum's public servers do not answer: 43 transactions in 300 s, exit code 0. Vault [`CDWTGZDS…`](https://stellar.expert/explorer/testnet/contract/CDWTGZDS6WRKMZURGLLDG64P2UEMWMPJMMWGTFOJK5YT4OWKHEKTX7AH), adapter [`CB6FM6L2…`](https://stellar.expert/explorer/testnet/contract/CB6FM6L27XKM7ULYGAVSFZY2GCMW22BLIR624X5N3DOGQIY4RZ6AVBX2), `fund-pay` [`CCEYTGRA…`](https://stellar.expert/explorer/testnet/contract/CCEYTGRAVJQ6DTK6FA3HT26ZBXZ6MUM2FX57YG5GEMOUPHQSII4L34UX).

## Testnet: the dollar vault whose price outlives January (2026-12-29, 23:01 to 23:03 UTC)

`npm run deploy`. The price feed of the vault before this one (next section) would have stopped at Ethereum's upgrade of 26 January 2027, and did not check that a finalized block is older than the block that names it. This one reads the blocks of before and after that upgrade, and checks the order ([decision 0013](decisions/0013-proven-nav.md#it-goes-through-ethereums-next-upgrade-and-stops-at-a-later-one)). A vault's feed never changes, so the vault, its adapter, its operator and `fund-pay` are new too, from the same builds. The fund, the stablecoin and its faucet are the same; the vault and its adapter have no admin again.

| Contract | ID | Wasm hash |
|---|---|---|
| `spillway-vault` | [`CD2DEVHRDHHJVRBXRT6R5DFZ6AOKSU4LNRR6ON6365546EUXGBPUPGFF`](https://stellar.expert/explorer/testnet/contract/CD2DEVHRDHHJVRBXRT6R5DFZ6AOKSU4LNRR6ON6365546EUXGBPUPGFF) | `b46acfc49f230f3242afd30ae02fcd154da5ac3214f10b14a8f5816fc1139aac` |
| `proven-nav` | [`CACH5TBH7VWDQZIK5WFVCTV4UHD5JZCPGMSWVTD4A5VZQPTDDDWMMGKD`](https://stellar.expert/explorer/testnet/contract/CACH5TBH7VWDQZIK5WFVCTV4UHD5JZCPGMSWVTD4A5VZQPTDDDWMMGKD) | `49a9884ef585317afe51076fca62d6899824aec1c8099b438adceab4d2f33f09` |
| `spiko-adapter` | [`CAHJAOLU63T5HOGUBTSZRY47SDU74N5XXKRFIYJHOQHCFYW5JMYHTURS`](https://stellar.expert/explorer/testnet/contract/CAHJAOLU63T5HOGUBTSZRY47SDU74N5XXKRFIYJHOQHCFYW5JMYHTURS) | `dfd81618d3c4ce76298479402d68302ae0bc0fd814e2e69fd3f16fda27c9fdbf` |
| `fund-pay` | [`CB2EJ2UZNIALT57BNIZ55YTOOAAYJCFJJXOQKJARTTC5MFC6HOOR5EZG`](https://stellar.expert/explorer/testnet/contract/CB2EJ2UZNIALT57BNIZ55YTOOAAYJCFJJXOQKJARTTC5MFC6HOOR5EZG) | `2b66feca5d373105a0ba8a6f5577f854bfaeb526e6847faff7e3ff728beabd54` |
| `mock-operator` (simulated issuer) | [`CDS6EUJCIKN4E7QJ5BZDFE5E6KFFA4URGPN4MAPLN5S6KHH7XV57TC7G`](https://stellar.expert/explorer/testnet/contract/CDS6EUJCIKN4E7QJ5BZDFE5E6KFFA4URGPN4MAPLN5S6KHH7XV57TC7G) | `afceb6a0be8b3936132c2607af18ec4957bded33b5ab160263ee8c90fdbf93b6` |

| Step | Transaction |
|---|---|
| upload proven_nav.wasm (by `npm run check:glamsterdam`, below) | [`e9321c58…`](https://stellar.expert/explorer/testnet/tx/e9321c5879c3c5f945b6ecf70313f526dcf58f1f4a0bb58789bd3e9571288790) |
| deploy proven-nav → CACH5TBH7VWDQZIK5WFVCTV4UHD5JZCPGMSWVTD4A5VZQPTDDDWMMGKD | [`d0448093…`](https://stellar.expert/explorer/testnet/tx/d04480939fa43d6f46564885c97952c8c9fdeb319ea6b8e0a62ca8f7215e4f3a) |
| deploy spiko-adapter → CAHJAOLU63T5HOGUBTSZRY47SDU74N5XXKRFIYJHOQHCFYW5JMYHTURS | [`92e5614e…`](https://stellar.expert/explorer/testnet/tx/92e5614e2d8593414feeb97367fc3d738646c04e15a4e7bef45140c43c27bb7e) |
| deploy spillway-vault → CD2DEVHRDHHJVRBXRT6R5DFZ6AOKSU4LNRR6ON6365546EUXGBPUPGFF | [`d4439149…`](https://stellar.expert/explorer/testnet/tx/d4439149e37090f196df86f5c1a9b551134cbe009e8658ced9a598309c1ed77a) |
| token.set_permission_manager | [`aead6bea…`](https://stellar.expert/explorer/testnet/tx/aead6bea1dc2356e5c9168f9948d7452cb8c9515f1b961c03a3ef2c9dabfdc3c) |
| token.set_redemption | [`c50d0e64…`](https://stellar.expert/explorer/testnet/tx/c50d0e64e384ffa7cb691b459d4192fd59d73d813a1ec43bcea43c7c94a49391) |
| redemption.set_permission_manager | [`b9ad34d2…`](https://stellar.expert/explorer/testnet/tx/b9ad34d2eb3ee62c99f41b519373abbe709ba4963dada24a4e32387347b33cb4) |
| redemption.add_token | [`6348c3ac…`](https://stellar.expert/explorer/testnet/tx/6348c3ac3667e8bdb857d4ae6506d30be1b813b867710e7daffb9006d4e2e66e) |
| grant_role(redemption contract, BURNER) | [`b9b28db1…`](https://stellar.expert/explorer/testnet/tx/b9b28db1a64b6c5422a6569a90ea849ab2598d12cc2fc5c54082a942d4b917fd) |
| grant_role(issuer, WLISTER) | [`8770a231…`](https://stellar.expert/explorer/testnet/tx/8770a231e8a609cf7cd6f8fe7b0171684cd31e283bcae0c6234a3b5c687d4ad0) |
| grant_role(issuer, MINTER) | [`8a2e486d…`](https://stellar.expert/explorer/testnet/tx/8a2e486d37f39aca12b225738badd2f3546f2185ce3754c7b1110ede869b0e04) |
| grant_role(issuer, REXECUTOR) | [`b865d505…`](https://stellar.expert/explorer/testnet/tx/b865d505f5357b8ced42e402288eeb4b3856b037f6e08fdc83451a813526a0ec) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`cd76ffa6…`](https://stellar.expert/explorer/testnet/tx/cd76ffa69312117ce3d1aaa87a4f64e9996f26bde1ef68accf2a7185974f9b4f) |
| adapter.set_vault(vault) | [`d88db817…`](https://stellar.expert/explorer/testnet/tx/d88db8178ea76094cc5b9455aa49d60134656c6999e713adb0da16d6d032aff4) |
| deploy mock-operator → CDS6EUJCIKN4E7QJ5BZDFE5E6KFFA4URGPN4MAPLN5S6KHH7XV57TC7G | [`5362fdc1…`](https://stellar.expert/explorer/testnet/tx/5362fdc1c7e5c28367dba83f47f730174420942f4cffaa9d78489a38ef403f5d) |
| grant_role(operator, WLISTER) | [`4ceb74f9…`](https://stellar.expert/explorer/testnet/tx/4ceb74f9f86be7525cdd6f39879ef4d53837f1134e8465ac5eec6613fc7cc9d1) |
| grant_role(operator, MINTER) | [`b7315269…`](https://stellar.expert/explorer/testnet/tx/b7315269ebf23a584fd30bc7694a7881a0d0a49ef10446a4046869eca63403c0) |
| grant_role(operator, REXECUTOR) | [`0935c48f…`](https://stellar.expert/explorer/testnet/tx/0935c48fde86674c143ebc9fad9bf30c1981bba3173af301893b9d0c6d1f4870) |
| deploy fund-pay → CB2EJ2UZNIALT57BNIZ55YTOOAAYJCFJJXOQKJARTTC5MFC6HOOR5EZG | [`687bf9cc…`](https://stellar.expert/explorer/testnet/tx/687bf9cce01443400de96cd0fc729326b23646d26fd219aa110bc8fd4596c647) |
| proven-nav.update: 1.033611, signed by 506 of 512 validators | [`c2c5e251…`](https://stellar.expert/explorer/testnet/tx/c2c5e251eb82720bd4918a0cb44424ccab5ff84b3809c405b0560dc9152810cf) |
| faucet: 1000000 ctUSD to deployer | [`d5d1f061…`](https://stellar.expert/explorer/testnet/tx/d5d1f06167bdee3974bc5052889308fa72383ab4d9966eb128720401fb19338b) |
| first LP deposit: 1000000 ctUSD | [`a5c44917…`](https://stellar.expert/explorer/testnet/tx/a5c449176788c3a12e93f3b207fbfc401d849d50a50040d252a4c38ce277a334) |
| vault.renounce_admin | [`ecd53d04…`](https://stellar.expert/explorer/testnet/tx/ecd53d04fe8f8584ea22c5b1daea34b12ecf167b81f7d69f40a22043450a5ae1) |
| adapter.renounce_admin | [`5ee2865b…`](https://stellar.expert/explorer/testnet/tx/5ee2865beb3a21f1fad6a52d5a62c82505f81af8ce2237e406052fad75df0fd7) |

First payments: `npm run judge` at 23:04 UTC ([`e1decddf…`](https://stellar.expert/explorer/testnet/tx/e1decddf8bb6e610fdf59dd9dc704d04ac25b46f477ab77e23d610bca14e18b0)), then the two payments filmed for the README, listed at the top of this page. The app's "Cheat" page tries to pay the first of these two again ([`e3250cdc…`](https://stellar.expert/explorer/testnet/tx/e3250cdcacec83bd9cd3e69b19196b9308cc47306e399b4ccd91974f23aded29), 500.00 ctUSD out of 483.98298 dSOFR), and the contract refuses.

### The same price feed, on two other funds (2026-12-29)

Same Wasm, other settings, no code changed. Neither feeds a vault: the address of the account that ran it stands for the token priced.

| What | Transaction |
|---|---|
| `npm run check:glamsterdam`: deploy it for Chainlink's USHP feed on Sepolia, Ethereum's test network, after its Glamsterdam upgrade | [`f60e47bc…`](https://stellar.expert/explorer/testnet/tx/f60e47bcbc46c9f60f9726879b52d94de7a1da73ac41fb8ec20bd5c22db53c3d) |
| It accepts 1.0015, signed by 459 of 512 validators | [`ebaf0c24…`](https://stellar.expert/explorer/testnet/tx/ebaf0c2411850033f027dc70096a822589352f34fb93e03c0d109e72bf9bf4fc) |
| Deploy it for Chainlink's [USTBL feed](https://etherscan.io/address/0x477e363c51Ab0C4D13B22CD6B57D56d4a3Cb7Abe) on Ethereum: Spiko's US T-Bills fund, another dollar fund | [`844c8a30…`](https://stellar.expert/explorer/testnet/tx/844c8a30a4ec42576128fbf5de04ab2d866660a6072ab817ebaa4b39f300689e) |
| It accepts 1.108148, signed by 505 of 512 validators | [`1ca75e05…`](https://stellar.expert/explorer/testnet/tx/1ca75e0555732b6c23809bae2515c10071b2e81e2dacfd339e452c02d609c136) |

## Testnet: the dollar vault that LPs can always leave, replaced the same night (2026-12-29, 22:01 to 22:03 UTC)

`npm run deploy`, after our own review of the first dollar vault (next section) and before anything was published. That vault asked for a valid NAV as soon as it held one fund share. Its feed ends on 26 January 2027 and it has no admin, so one share sent to it afterwards would have locked the cash of every LP. This one has `redeem_cash_only` ([decision 0013](decisions/0013-proven-nav.md#decision-2-a-dollar-vault-without-an-admin)), and its feed also refuses a block more than 27 hours old. The fund, the stablecoin and its faucet are the same; the vault and its adapter have no admin again.

| Contract | ID | Wasm hash |
|---|---|---|
| `spillway-vault` | [`CC2FMPXFQX27MDLNRHNQ77QFCIM6ZDAL3H5CER7SU2AXMMPINF5ACVU7`](https://stellar.expert/explorer/testnet/contract/CC2FMPXFQX27MDLNRHNQ77QFCIM6ZDAL3H5CER7SU2AXMMPINF5ACVU7) | `b46acfc49f230f3242afd30ae02fcd154da5ac3214f10b14a8f5816fc1139aac` |
| `proven-nav` | [`CBXPFMW7Z47UMRYWG7YBCJIO77INJ2NCKZOCEAC7N5OUEMU22RRNPZ5C`](https://stellar.expert/explorer/testnet/contract/CBXPFMW7Z47UMRYWG7YBCJIO77INJ2NCKZOCEAC7N5OUEMU22RRNPZ5C) | `83d63889de983c4b9be25efe6513c3f56417e0a74f7b0114094657d3167749d8` |
| `spiko-adapter` | [`CBM4OY37VCI6XM5HUWEICQZNJG7XE7A54YQVEI3GQUEJQTGRKD3Z2Y3Y`](https://stellar.expert/explorer/testnet/contract/CBM4OY37VCI6XM5HUWEICQZNJG7XE7A54YQVEI3GQUEJQTGRKD3Z2Y3Y) | `dfd81618d3c4ce76298479402d68302ae0bc0fd814e2e69fd3f16fda27c9fdbf` |
| `fund-pay` | [`CACLNGDMAPRCQJXJTHSU4NA55DHSBP7NIT33653DQVQT63UGVHE6RYQX`](https://stellar.expert/explorer/testnet/contract/CACLNGDMAPRCQJXJTHSU4NA55DHSBP7NIT33653DQVQT63UGVHE6RYQX) | `2b66feca5d373105a0ba8a6f5577f854bfaeb526e6847faff7e3ff728beabd54` |
| `mock-operator` (simulated issuer) | [`CBHTQZKUV2V5OVN7FDSX3CVDASN2M5CEBRYTMOMCQXVYDCTAFI3EZPFA`](https://stellar.expert/explorer/testnet/contract/CBHTQZKUV2V5OVN7FDSX3CVDASN2M5CEBRYTMOMCQXVYDCTAFI3EZPFA) | `afceb6a0be8b3936132c2607af18ec4957bded33b5ab160263ee8c90fdbf93b6` |

| Step | Transaction |
|---|---|
| upload proven_nav.wasm | [`ab434a97…`](https://stellar.expert/explorer/testnet/tx/ab434a974ebf4c90d32090797d7eb9b5814783cd280c7f0d430426e3c9c460ab) |
| upload spillway_vault.wasm | [`bddc64dc…`](https://stellar.expert/explorer/testnet/tx/bddc64dc67e25e075af38e2292277aeaf6cbe4574d42d5856e455147c5731b32) |
| deploy proven-nav → CBXPFMW7Z47UMRYWG7YBCJIO77INJ2NCKZOCEAC7N5OUEMU22RRNPZ5C | [`7d38bd77…`](https://stellar.expert/explorer/testnet/tx/7d38bd771f1a99826d64c675a45ce4ebabb4a54d3910a16d3953c13f1f80dee5) |
| deploy spiko-adapter → CBM4OY37VCI6XM5HUWEICQZNJG7XE7A54YQVEI3GQUEJQTGRKD3Z2Y3Y | [`b0abf32a…`](https://stellar.expert/explorer/testnet/tx/b0abf32a764d4a071f819e7297b9aef2a762216e4796008e02f20a27d69f87f0) |
| deploy spillway-vault → CC2FMPXFQX27MDLNRHNQ77QFCIM6ZDAL3H5CER7SU2AXMMPINF5ACVU7 | [`3a39983e…`](https://stellar.expert/explorer/testnet/tx/3a39983e802377f54a7e0c7a8e6f4c88e5573b79f4cecf1d381c70b738a963c3) |
| token.set_permission_manager | [`c6bf7caf…`](https://stellar.expert/explorer/testnet/tx/c6bf7cafbdfcdeb39d9fd9186de20cc495c25e7306da1758dafd4003e4e770c0) |
| token.set_redemption | [`18fdc147…`](https://stellar.expert/explorer/testnet/tx/18fdc1478dbb45fca9c832bf98b5fae8edbc19c2f50532aff38e3822e4d3926f) |
| redemption.set_permission_manager | [`62c08c61…`](https://stellar.expert/explorer/testnet/tx/62c08c6149d93ff4bd5a38fafd713d468f4742f8e5dff8f20b22bea3cbedcb03) |
| redemption.add_token | [`c5bb65c2…`](https://stellar.expert/explorer/testnet/tx/c5bb65c271f2fc878989bff4ba80002a2bf42ea7b07a3f325323eed198a3c0fc) |
| grant_role(redemption contract, BURNER) | [`741c71c8…`](https://stellar.expert/explorer/testnet/tx/741c71c873510c5f5c32cf71450997834f2d95e82a20a485cefebd3c47d9c4c3) |
| grant_role(issuer, WLISTER) | [`e2bd4336…`](https://stellar.expert/explorer/testnet/tx/e2bd433614edb6bbb881923a04a57558795367333fac3d35dce1eac5a1ce162c) |
| grant_role(issuer, MINTER) | [`2fad7678…`](https://stellar.expert/explorer/testnet/tx/2fad7678db745006ddc2d591c954862351ba5f43dd1c02b41e6ec529f56e78dc) |
| grant_role(issuer, REXECUTOR) | [`8954e223…`](https://stellar.expert/explorer/testnet/tx/8954e2237243d563d53ebc01d659dd0193999af1cd3300d30ac18d1d775204e6) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`7c2abe13…`](https://stellar.expert/explorer/testnet/tx/7c2abe1396b8c4da83a755fce62052146a471e43eaf5586b12d65a1c06b7bb9b) |
| adapter.set_vault(vault) | [`bb2460ce…`](https://stellar.expert/explorer/testnet/tx/bb2460cebb95774eb7f637ae75801541b2d3bfe8412e302a2f925d12fc03ea15) |
| deploy mock-operator → CBHTQZKUV2V5OVN7FDSX3CVDASN2M5CEBRYTMOMCQXVYDCTAFI3EZPFA | [`e4fc9333…`](https://stellar.expert/explorer/testnet/tx/e4fc9333f4a12c1776f2eda4b0b910a7cc8daa1273fce8719ab02010eddc561a) |
| grant_role(operator, WLISTER) | [`5fc3e46d…`](https://stellar.expert/explorer/testnet/tx/5fc3e46decc8d954c64b92cdd4091771ab10d5e5fd799764f683ebae75ca04c8) |
| grant_role(operator, MINTER) | [`3509f300…`](https://stellar.expert/explorer/testnet/tx/3509f300e1c7b051ffe69ae902b67e1cccd28d1e9e24b3ed0f72a77df992c50b) |
| grant_role(operator, REXECUTOR) | [`7ce7222a…`](https://stellar.expert/explorer/testnet/tx/7ce7222aba347c1b07a8c0a80d4f9f3b99ea1f56f7d765c631c535a90b308632) |
| deploy fund-pay → CACLNGDMAPRCQJXJTHSU4NA55DHSBP7NIT33653DQVQT63UGVHE6RYQX | [`2b57f1ed…`](https://stellar.expert/explorer/testnet/tx/2b57f1ed4ef58a8ee438af109e452f317480f4c172ed6c43f44bccd3f513e6e4) |
| proven-nav.update: 1.033611, signed by 503 of 512 validators | [`81decf70…`](https://stellar.expert/explorer/testnet/tx/81decf700d7bddb6a294cff932d1deb12938db5d0d9d556709937ca5f109b0a0) |
| faucet: 1000000 ctUSD to deployer | [`64f0f9cb…`](https://stellar.expert/explorer/testnet/tx/64f0f9cb2fab51152b02288d2dc43114ec958e3a40ec60063d1d8345dbc99174) |
| first LP deposit: 1000000 ctUSD | [`3e4fa88e…`](https://stellar.expert/explorer/testnet/tx/3e4fa88e0c06e6da132f7c9157253e1dd09b9ec353742b89a158332182fd7a77) |
| vault.renounce_admin | [`8d3c0ca3…`](https://stellar.expert/explorer/testnet/tx/8d3c0ca39c3b71ff502bdea6469690923ed7513c664b72b46ea76949a96419c5) |
| adapter.renounce_admin | [`8173f2d8…`](https://stellar.expert/explorer/testnet/tx/8173f2d88f0a58672373b6f4fa1c029210be815450a769c56eb90d054bccca1c) |

First payments: `npm run judge` at 22:04 UTC ([`09f78a6c…`](https://stellar.expert/explorer/testnet/tx/09f78a6cb2bbe3f1b3ac32ee18e6e251a4da0d2180fd52561e988a44efe6bd37)), then two filmed payments ([`2ea23a93…`](https://stellar.expert/explorer/testnet/tx/2ea23a93c1d1ce798af5ff79e18289fa83c2c4083014eb03046adb1a6011a804), [`636b4bb7…`](https://stellar.expert/explorer/testnet/tx/636b4bb77032f251273e4293b8ac97f6f6ef859f721841bc7d9a8f256f068222)).

## Testnet: the first dollar vault, replaced the same evening (2026-12-29, 20:26 to 20:31 UTC)

`npm run deploy`, with the new stack of [decision 0013](decisions/0013-proven-nav.md). The other three stacks were found again and not changed, except that dEON's redemption contract now also serves the new fund. `dSOFR` shares dEON's permission manager and redemption contract, and dGOV's stablecoin ctUSD with its faucet.

| Contract | ID | Wasm hash |
|---|---|---|
| `spillway-vault` | [`CAJTT7VHM6VNW42MZOPGT7CG4XY2KUJBMZDW7EHD7PSQV723I3WDVQ2X`](https://stellar.expert/explorer/testnet/contract/CAJTT7VHM6VNW42MZOPGT7CG4XY2KUJBMZDW7EHD7PSQV723I3WDVQ2X) | `34640a0a4d52a7ae7a34b108524b5f3a76db179f2698236b0001909ea5d92024` |
| `proven-nav` | [`CAULAJFCPWALF5M2XZTDJSGO53TCDCDSUOH66H6OCHH77KESUOHLCGXP`](https://stellar.expert/explorer/testnet/contract/CAULAJFCPWALF5M2XZTDJSGO53TCDCDSUOH66H6OCHH77KESUOHLCGXP) | `06e86096febf5ad50ef6ed4d3bb381e479f75c917c9bcfd9f2fb30c1a6d06783` |
| `spiko-adapter` | [`CC4TUX5ZIZAQMABWA5V7B7FYBGGUJS2UNPMPT6DG2XGKJY6UFRLEOA53`](https://stellar.expert/explorer/testnet/contract/CC4TUX5ZIZAQMABWA5V7B7FYBGGUJS2UNPMPT6DG2XGKJY6UFRLEOA53) | `dfd81618d3c4ce76298479402d68302ae0bc0fd814e2e69fd3f16fda27c9fdbf` |
| `fund-pay` | [`CAEUWWWD3HW66JDIRBZOLTP76BJHFQR742YMOIWSSADMKE52JPEWU2NO`](https://stellar.expert/explorer/testnet/contract/CAEUWWWD3HW66JDIRBZOLTP76BJHFQR742YMOIWSSADMKE52JPEWU2NO) | `2b66feca5d373105a0ba8a6f5577f854bfaeb526e6847faff7e3ff728beabd54` |
| `mock-operator` (simulated issuer) | [`CAVUH5NHBQB2BPSIE5A5SNDBY7NC3PAJRIIEYH34QWUVDSTTHK4XGTXM`](https://stellar.expert/explorer/testnet/contract/CAVUH5NHBQB2BPSIE5A5SNDBY7NC3PAJRIIEYH34QWUVDSTTHK4XGTXM) | `afceb6a0be8b3936132c2607af18ec4957bded33b5ab160263ee8c90fdbf93b6` |
| fund token `dSOFR`, SAFO's bytecode (simulated fund) | [`CCTBLXAZJO4J5L4CEO2TMXYDFM2IKP6PEGVNR42O44CQBOFSJGLSBLAY`](https://stellar.expert/explorer/testnet/contract/CCTBLXAZJO4J5L4CEO2TMXYDFM2IKP6PEGVNR42O44CQBOFSJGLSBLAY) | `83bf0a7fbe1502271f2e14d2a5a46c9cde1aa213be97616bd7c6b102b342692f` |

The vault and its adapter have no admin: `get_admin` returns nothing since the last two transactions of this list.

| Step | Transaction |
|---|---|
| upload proven_nav.wasm | [`4e194c74…`](https://stellar.expert/explorer/testnet/tx/4e194c7459dbdeed410c9a14395636677777db951eff0096cf3e5296be2686e3) |
| deploy Spiko's fund token → CCTBLXAZJO4J5L4CEO2TMXYDFM2IKP6PEGVNR42O44CQBOFSJGLSBLAY | [`c08b04b5…`](https://stellar.expert/explorer/testnet/tx/c08b04b55e6585ffc94cfa8e6b5ff76dfe763eee0113cdf1adb50041c524dddd) |
| deploy proven-nav → CAULAJFCPWALF5M2XZTDJSGO53TCDCDSUOH66H6OCHH77KESUOHLCGXP | [`609f5c63…`](https://stellar.expert/explorer/testnet/tx/609f5c638d7daa9ef5026d345c18ecd195c9aa3809473efff24890f1f3183864) |
| deploy spiko-adapter → CC4TUX5ZIZAQMABWA5V7B7FYBGGUJS2UNPMPT6DG2XGKJY6UFRLEOA53 | [`a2be73e2…`](https://stellar.expert/explorer/testnet/tx/a2be73e28670bfc73fdca1ee7941860492d8353e9405edd93eec2d144888a70a) |
| deploy spillway-vault → CAJTT7VHM6VNW42MZOPGT7CG4XY2KUJBMZDW7EHD7PSQV723I3WDVQ2X | [`184aebb5…`](https://stellar.expert/explorer/testnet/tx/184aebb509393d504149df664d61d00082ec5235283ab2fdfc4f57069557fffe) |
| token.set_permission_manager | [`381d066e…`](https://stellar.expert/explorer/testnet/tx/381d066e0865df5ae3927c488768598c4d31519f6edbc6a1685b8770c35be3ae) |
| token.set_redemption | [`27babf14…`](https://stellar.expert/explorer/testnet/tx/27babf14d156b000c769a68e9602f75ff13f098c0323ceaa65f84aec6cef3534) |
| redemption.set_permission_manager | [`dc02e276…`](https://stellar.expert/explorer/testnet/tx/dc02e2762d7de2487b55225d748e4c6a9940ceb4716fe6494c21215b53cbb064) |
| redemption.add_token | [`2db01932…`](https://stellar.expert/explorer/testnet/tx/2db0193260e9717210f065ade59204ced2ce010c7f0f2a1cb6e22ae26e9cf2d4) |
| grant_role(redemption contract, BURNER) | [`30272f75…`](https://stellar.expert/explorer/testnet/tx/30272f7582b0affb673f2bd2604b4c8584afd9be5fc16f5067b80c71a6f4394f) |
| grant_role(issuer, WLISTER) | [`24af3f36…`](https://stellar.expert/explorer/testnet/tx/24af3f368d8aec98dfefdd31d31ec531aa7c6507da3ceb455375645cb10e68e7) |
| grant_role(issuer, MINTER) | [`70c9d985…`](https://stellar.expert/explorer/testnet/tx/70c9d985cb9f427f3d4924516db28cd8644b57e9b707fce6cc9fbd513852828b) |
| grant_role(issuer, REXECUTOR) | [`0fe58db0…`](https://stellar.expert/explorer/testnet/tx/0fe58db031496387b194942272f6d5057098e827dd3f6f6fd5299c2a43149665) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`481bc0fe…`](https://stellar.expert/explorer/testnet/tx/481bc0fedb5b6bd872200ef1621aa1edf727055875c70707f84e1df760ddd5bc) |
| adapter.set_vault(vault) | [`2a0fec04…`](https://stellar.expert/explorer/testnet/tx/2a0fec04eea978b4036c0d8ef79a66f0f45bd7717f9c90157b201c0bdaaef96d) |
| deploy mock-operator → CAVUH5NHBQB2BPSIE5A5SNDBY7NC3PAJRIIEYH34QWUVDSTTHK4XGTXM | [`1d01eb2a…`](https://stellar.expert/explorer/testnet/tx/1d01eb2afabbd9cebd466c2e506a3d63e76521bdf4da1f0b3fbaa89ec5ba83d6) |
| grant_role(operator, WLISTER) | [`a2cc9794…`](https://stellar.expert/explorer/testnet/tx/a2cc9794d936ea5ac4b692acef8c9c7f28b664fcc245bda8ee0c8868851c84d3) |
| grant_role(operator, MINTER) | [`9bb9dcdc…`](https://stellar.expert/explorer/testnet/tx/9bb9dcdc99bb9cc27465628e0f5ac711c0bedd9bfcb9fbef78fdf6696a6ac842) |
| grant_role(operator, REXECUTOR) | [`84300474…`](https://stellar.expert/explorer/testnet/tx/84300474565dc226434c65e4a87207b9bea135e7af20c05f3bfe6394bc72060b) |
| deploy fund-pay → CAEUWWWD3HW66JDIRBZOLTP76BJHFQR742YMOIWSSADMKE52JPEWU2NO | [`799cf41b…`](https://stellar.expert/explorer/testnet/tx/799cf41b7d911f5cba79ef37fd2c68a5ada899c9282afa8b5d1957c196605ac9) |
| proven-nav.update: 1.033611, signed by 506 of 512 validators | [`22ac1b28…`](https://stellar.expert/explorer/testnet/tx/22ac1b28e359e0214c38975cd3e42f017eb7fb87c6b0aae918029710d72174b7) |
| faucet: 1000000 ctUSD to deployer | [`d963a336…`](https://stellar.expert/explorer/testnet/tx/d963a33630290ea4ef28c153c6e7443c7b238c7fb6bf337ddacaaf49da3ee626) |
| first LP deposit: 1000000 ctUSD | [`a2ac7027…`](https://stellar.expert/explorer/testnet/tx/a2ac7027518aee8b0743cebe53913218f2a3928a10f41a9c036270611e2356fd) |
| vault.renounce_admin | [`3777d776…`](https://stellar.expert/explorer/testnet/tx/3777d776c333948ab93e6307857fc47068f152ed6fbba958bc508d4996421002) |
| adapter.renounce_admin | [`e76ac8a3…`](https://stellar.expert/explorer/testnet/tx/e76ac8a33decb1c9198145b54650ec52a9128b114d5173763f629c8b468168ce) |

### First payments out of dSOFR (2026-12-29)

In the web app run locally on these contracts, at 20:41 UTC: a new company with 0 XLM pays invoice `INV-20261229-204031`, 500.00 ctUSD out of 483.98298 dSOFR, fee 0.25 ctUSD ([`3c44fa98…`](https://stellar.expert/explorer/testnet/tx/3c44fa980c7967c34f47a272c28cb3986dfc1dbcf88d9ef932a295746b87165a)). The README's first filmed payments were made here too: [`52b479a7…`](https://stellar.expert/explorer/testnet/tx/52b479a7fff70ca13c7a5bc1f88c87efacbde150dcef2313854e89fb21b2f71d) and [`6b882431…`](https://stellar.expert/explorer/testnet/tx/6b882431178845ee224c0bfc0a0e92c973c9389b73e961661e3aa883aaca06cf), 500 ctUSD each.

By `npm run judge`, 500 ctUSD each: [`c84b2437…`](https://stellar.expert/explorer/testnet/tx/c84b2437015f690085da5cbb9eae80a62dc44b5f494e3f2068584b1013d62cc5), and with the code of `examples/pay-invoice.ts` [`ec780421…`](https://stellar.expert/explorer/testnet/tx/ec780421827ea46ed84896a8c3f95a2f6d65c26551cd43f9b14a75814449e066).

## Testnet: new dEON vault with the corrected adapter (2026-12-22, 22:02 UTC)

`npm run deploy`, run again after the correction of [decision 0011](decisions/0011-spiko-adapter.md). The vault and the simulated operator name the adapter when they are created, and `fund-pay` names the vault, so all four are new. The fund `dEON`, its roles and redemption contracts, ctEUR, the faucet and the two NAV feeds are those of the [first deployment](#testnet-long-lived-spiko-type-deployment-2026-12-22), and the dOVN and dGOV vaults did not change. The vault and `fund-pay` run the same builds as before.

| Contract | ID | Wasm hash |
|---|---|---|
| `spiko-adapter` | [`CCWBJY32I2SZ73U4GX2YHQT5ZW47LFF6QFIHBUMFCFF5YDKNPZEXSW5D`](https://stellar.expert/explorer/testnet/contract/CCWBJY32I2SZ73U4GX2YHQT5ZW47LFF6QFIHBUMFCFF5YDKNPZEXSW5D) | `dfd81618d3c4ce76298479402d68302ae0bc0fd814e2e69fd3f16fda27c9fdbf` |
| `spillway-vault` | [`CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ`](https://stellar.expert/explorer/testnet/contract/CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ) | `8bb51e9e69e411666b2c86c0ad79e2ac8d5d7afbaee9054183a46ac3ff57e1c3` |
| `fund-pay` | [`CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR`](https://stellar.expert/explorer/testnet/contract/CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR) | `a5d6101b1610b93e954f987888a060c50fc813e9634b385c725ffe0a6420fa1d` |
| `mock-operator` | [`CDYR3L2ZIS4HUVSVB55675TLJWVA5CNQ223IYDU7RBO2QFQ5G23NWRZC`](https://stellar.expert/explorer/testnet/contract/CDYR3L2ZIS4HUVSVB55675TLJWVA5CNQ223IYDU7RBO2QFQ5G23NWRZC) | `afceb6a0be8b3936132c2607af18ec4957bded33b5ab160263ee8c90fdbf93b6` |

The first vault, [`CCK4GDDU…`](https://stellar.expert/explorer/testnet/contract/CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM), stays on testnet with its history, its test tokens and its first adapter. It had no redemption open and no fund shares when it was replaced.

| Step | Transaction |
|---|---|
| upload mock_operator.wasm | [`a6157e05…`](https://stellar.expert/explorer/testnet/tx/a6157e053f8f0186618139c6e6d2980c097211a6fb38f5ff3608a3eb5d173f07) |
| deploy spiko-adapter → CCWBJY32I2SZ73U4GX2YHQT5ZW47LFF6QFIHBUMFCFF5YDKNPZEXSW5D | [`e8996d64…`](https://stellar.expert/explorer/testnet/tx/e8996d64a0af43b85e3db69e55ede163b6b0bed57e3683f00ea9466187d5fcdf) |
| deploy spillway-vault → CDXLNYHC3PMQJYSFK3BUXFKG3GG6QKHYO4LCL3HGBNURTX5FPO7S6YOQ | [`6005a91c…`](https://stellar.expert/explorer/testnet/tx/6005a91cdd55cabb0c5dcea72a6808fa265dc719b9df7bd9513eecf0c1f6a3f4) |
| token.set_permission_manager | [`5d0c3bfb…`](https://stellar.expert/explorer/testnet/tx/5d0c3bfbfab6da640c928c216ffd119ba728c33114fe6a552b257d461a00ace9) |
| token.set_redemption | [`c7205436…`](https://stellar.expert/explorer/testnet/tx/c7205436028754d0976e1a32ac558b85b2d7358c1bcba99268061e1be04d11fe) |
| redemption.set_permission_manager | [`9d86e203…`](https://stellar.expert/explorer/testnet/tx/9d86e20363b42b8f200202cdb83ef122b8dde795ce4da0bce91a2c935b6f38c1) |
| redemption.add_token | [`5f57deca…`](https://stellar.expert/explorer/testnet/tx/5f57deca0862156c0d74394c30e5798a9430a949c6829a56b02134dd32956f94) |
| grant_role(redemption contract, BURNER) | [`30db6c2e…`](https://stellar.expert/explorer/testnet/tx/30db6c2e88890c8eac3c81148c34acc2c29035cf60b173f78a51b1d885c4fe75) |
| grant_role(issuer, WLISTER) | [`26d5d87e…`](https://stellar.expert/explorer/testnet/tx/26d5d87e3cf5db0f7db122287900d3a55f5e8f06c3933c0609e77ef80d29a3e4) |
| grant_role(issuer, MINTER) | [`8b536519…`](https://stellar.expert/explorer/testnet/tx/8b53651918bf39f0eae7a13de4372232f0f01af55aeedf1631514e1bec2239fb) |
| grant_role(issuer, REXECUTOR) | [`a4892a7f…`](https://stellar.expert/explorer/testnet/tx/a4892a7fbe0d1d1a636c867709d08a280556fce0d73828e4c642b9f05b7fc72d) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`233b313c…`](https://stellar.expert/explorer/testnet/tx/233b313c5ace37ede867eeb9acb99934bd3a5780cd672c3739db703537349caf) |
| adapter.set_vault(vault) | [`f3aed3ad…`](https://stellar.expert/explorer/testnet/tx/f3aed3ade3f23207229e2beecd2fe869b8786b8cb9025430803ac90eb3e6936c) |
| vault.set_reference_feed(reference) | [`b90bf9d0…`](https://stellar.expert/explorer/testnet/tx/b90bf9d083af4d359b53c874fe8d8f7df41a324a50dea726e11f7a978a9adb60) |
| deploy mock-operator → CDYR3L2ZIS4HUVSVB55675TLJWVA5CNQ223IYDU7RBO2QFQ5G23NWRZC | [`8f70c4c8…`](https://stellar.expert/explorer/testnet/tx/8f70c4c825a8f8ad1feead49a54a53e3cef31b75a86e90476fe04d83cb541d97) |
| grant_role(operator, WLISTER) | [`7c4574e8…`](https://stellar.expert/explorer/testnet/tx/7c4574e824ed97dcafb599d62f9f4d37193e564559d52d3a8a70d5f3459bfccc) |
| grant_role(operator, MINTER) | [`4ac96245…`](https://stellar.expert/explorer/testnet/tx/4ac96245d3c3335566f63a949a636604595f747c920795cb2b60983819f4cc9d) |
| grant_role(operator, REXECUTOR) | [`2c8a1c0a…`](https://stellar.expert/explorer/testnet/tx/2c8a1c0a5fe7674db2b81fe5a1fe6015782c2c7c5c462ed6d3bb8ce76f29541b) |
| vault.set_params(max_nav_age 604800) | [`6ce5b8b4…`](https://stellar.expert/explorer/testnet/tx/6ce5b8b4b3fc83299482fab14e0d3c409298a1418b16090a236ee036804a74e9) |
| faucet: 250000 ctEUR to deployer | [`c90c9cf1…`](https://stellar.expert/explorer/testnet/tx/c90c9cf1c092aed213d9f3926a783c1fae205165825ba2d69c5dba371ee6383d) |
| first LP deposit: 250000 ctEUR | [`dba80bdd…`](https://stellar.expert/explorer/testnet/tx/dba80bdd15be2fcc04b13782ecc98e958bee6c07d71404d2da5ddb7c933b72d1) |
| deploy fund-pay → CDTBLXECANBIFMTIR5FDFY75GSEN2MLB3V72ZGL7A2XGSO6QH5DPQGSR | [`d235231f…`](https://stellar.expert/explorer/testnet/tx/d235231ff3483e74b24df97c883660a337186013b35698339b8ac8e3da329b97) |
| extend the new contracts and Wasm files to 45 days (until about 5 February 2027) | [`e76f5c7f…`](https://stellar.expert/explorer/testnet/tx/e76f5c7fcf4e711cb8d84e11f5d01f9cacbaf68012421d6cad29a2024c51061a) |
| extend the last two | [`8e7923bb…`](https://stellar.expert/explorer/testnet/tx/8e7923bb3b6554f55e575a7d0ab4a05efbc93b5995839475ca6174bf30636026) |

First use, from a local build of the app (the browser test) and by the keeper:

| Step | Transaction |
|---|---|
| visitor: 10,000 dEON (`operator.join`) | [`20c4daeb…`](https://stellar.expert/explorer/testnet/tx/20c4daebf0829f308220d319c472773c6b75f3a47f6dc7aa6392f8270b4820a7) |
| visitor sells 1,000 dEON and receives 1,018.20451 ctEUR | [`f83cff03…`](https://stellar.expert/explorer/testnet/tx/f83cff033d901d060a70fa39e6eaa5f40534cb2fd0a46352cace862b98d239f9) |
| a company with 0 XLM pays an invoice of 123.45 ctEUR | [`32cacf2b…`](https://stellar.expert/explorer/testnet/tx/32cacf2bca185f1603a9776c90900937fc26ae14a6261d3335439af3e883d966) |
| the same visitor sends the vault's shares to the issuer (`submit_redemptions`, #1) | [`7dedb9ac…`](https://stellar.expert/explorer/testnet/tx/7dedb9acf8580c06d694f95d3b13167b33247f77d7ef64800dc205c9f1f7bcda) |
| the same visitor has them burned and paid (`operator.pay`, #1) | [`21664c3c…`](https://stellar.expert/explorer/testnet/tx/21664c3ca6dd4c3c650cde4282e0bffc166b94626354aecd14c2ebe0ce875728) |
| the same visitor passes the payment on to the vault (`settle`, #1), 1,143.9424012 ctEUR | [`e94d61db…`](https://stellar.expert/explorer/testnet/tx/e94d61dbce97eb2c153a57fd4d24249ed2413c37d7c5e00d7e8260a0d32e5fd2) |
| keeper: `submit_redemptions` (#2), after a second invoice | [`afec1bc4…`](https://stellar.expert/explorer/testnet/tx/afec1bc4043149627910fba273d33689667ae7efb859cc7b99a0238fcf739fd8) |
| keeper: `operator.pay` (#2) | [`22f14767…`](https://stellar.expert/explorer/testnet/tx/22f1476734b64c314e84f238987661129f727f7f7062f7b545f980d1ad7cf840) |
| keeper: `settle` (#2), 123.6974012 ctEUR | [`74d612b9…`](https://stellar.expert/explorer/testnet/tx/74d612b938680af2bf4dfef5005f3f4d69784ca14c19a7718bdc264057b8837f) |

## Testnet: the official demo with the corrected adapter (2026-12-22, 21:50 to 21:55 UTC)

`npm run demo -- --markdown`: 43 transactions in 303 s, exit code 0, on fresh accounts. This is the run the README quotes. It is the first with the adapter build that closes redemptions oldest first ([decision 0011](decisions/0011-spiko-adapter.md), Wasm hash `dfd81618d3c4…`); every older record that has a `spiko-adapter` used the first build (`d9dcc1c1c005…`, commit `838bd15`). Both NAVs were read live: 1.020245 from Spiko's feed (published 16:52 UTC) and from Chainlink's (13:55 UTC). Network fees, read on Horizon: 33.49 XLM to deploy the adapter ([`950e7c5e…`](https://stellar.expert/explorer/testnet/tx/950e7c5eb6a64b606b5c8bb04e7841bd0438575ba2731b10dc77839f6016cad4)), at most 0.34 for each other transaction (the exit 0.34, the payment 0.07). The fund is ours, has no assets, and is not affiliated with Spiko.

- **The exit:** [`b9962bcc…`](https://stellar.expert/explorer/testnet/tx/b9962bccac4c33f5d9ab903cca75ac314f89a71b3ac864843462eba12c7b5794). 5,000 dEON for 5,091.02255 ctEUR, in a transaction that also opened the holder's ctEUR trustline.
- **The payment:** [`8899e299…`](https://stellar.expert/explorer/testnet/tx/8899e29943517a894d6cd89726755ef5035dc7d3c92401af594d2d4ce9747053). The supplier received exactly 500 ctEUR for 491.06049 dEON; the company held 0 XLM before and after.
- **Refused on chain:** [`01e14cd3…`](https://stellar.expert/explorer/testnet/tx/01e14cd33f4498735bd50738d6bb2f189ccee17c8e493e051e6e3e971dc0c580), `NotEligible` (#2), after the issuer revoked the holder's role. The second payment of the same invoice is refused too (`InvoiceAlreadyPaid`, #103), in a simulation only.
- **The LP** deposited 20,000 ctEUR and withdrew 20,011.204454: the two exit fees.

| Contract | ID |
|---|---|
| Spiko's permission manager | [`CCV2CDKULLQY6Q7XSJBW5JMPPGSSZPUJQPPRB4I53YIVNVJ3QUIWMPFA`](https://stellar.expert/explorer/testnet/contract/CCV2CDKULLQY6Q7XSJBW5JMPPGSSZPUJQPPRB4I53YIVNVJ3QUIWMPFA) |
| Spiko's fund token | [`CBCPE5IA3DQRAVWTVQW4724GTUCWKJCB6EGX5R4IWFRMODEZUSK7SKO5`](https://stellar.expert/explorer/testnet/contract/CBCPE5IA3DQRAVWTVQW4724GTUCWKJCB6EGX5R4IWFRMODEZUSK7SKO5) |
| Spiko's redemption | [`CBX46M4QKR33TW626OCC6NXEEZFOSOVJOVCPUZIXDU2SEON6TY4VYAA3`](https://stellar.expert/explorer/testnet/contract/CBX46M4QKR33TW626OCC6NXEEZFOSOVJOVCPUZIXDU2SEON6TY4VYAA3) |
| ctEUR (SAC) | [`CCMODH7WRQC3WIPYTCPSUUGTZ327CTFNYWCSGBDCL3C6U5VLXBF5C2BQ`](https://stellar.expert/explorer/testnet/contract/CCMODH7WRQC3WIPYTCPSUUGTZ327CTFNYWCSGBDCL3C6U5VLXBF5C2BQ) |
| nav-oracle | [`CB24TYCEF6SKKAUAAE3RUZLBD2XRMSNNRSYKLBVGZVC3OMLV6AFRQ7C5`](https://stellar.expert/explorer/testnet/contract/CB24TYCEF6SKKAUAAE3RUZLBD2XRMSNNRSYKLBVGZVC3OMLV6AFRQ7C5) |
| nav-reference | [`CAFSH6ACFDGOM2CRLBHUIZTVNFAX4ODRYQFLO23IFDXYYRRVOQ5ZRSYH`](https://stellar.expert/explorer/testnet/contract/CAFSH6ACFDGOM2CRLBHUIZTVNFAX4ODRYQFLO23IFDXYYRRVOQ5ZRSYH) |
| sac-faucet | [`CANNHK7JGOI4JVC3MALLMDCZKDSFGXOCQ7TO6FGBQ7743EVRLGV466ET`](https://stellar.expert/explorer/testnet/contract/CANNHK7JGOI4JVC3MALLMDCZKDSFGXOCQ7TO6FGBQ7743EVRLGV466ET) |
| spiko-adapter | [`CB2BB7VV7ARVOXX7G6ZHDHPJ7VNSOROYRJJ2F6HQISOMQKPXW2LKAAH6`](https://stellar.expert/explorer/testnet/contract/CB2BB7VV7ARVOXX7G6ZHDHPJ7VNSOROYRJJ2F6HQISOMQKPXW2LKAAH6) |
| spillway-vault | [`CBQ54ZPTR4BAIWUE556VOXHW65S6I5HB46DKWFYXFSUSDL6ZKI6TALW5`](https://stellar.expert/explorer/testnet/contract/CBQ54ZPTR4BAIWUE556VOXHW65S6I5HB46DKWFYXFSUSDL6ZKI6TALW5) |
| fund-pay | [`CDSNKJJGUEIRZXCLXURRYP2Q2ZV7A2J2T5ZH7TX535ISFHA425DKFPQZ`](https://stellar.expert/explorer/testnet/contract/CDSNKJJGUEIRZXCLXURRYP2Q2ZV7A2J2T5ZH7TX535ISFHA425DKFPQZ) |

| Step | Transaction |
|---|---|
| deploy Spiko's permission manager → CCV2CDKULLQY6Q7XSJBW5JMPPGSSZPUJQPPRB4I53YIVNVJ3QUIWMPFA | [`6ae5f029…`](https://stellar.expert/explorer/testnet/tx/6ae5f02957bbd932344f16a2842796683df6d91e5c07613465a0000685be4156) |
| deploy Spiko's fund token → CBCPE5IA3DQRAVWTVQW4724GTUCWKJCB6EGX5R4IWFRMODEZUSK7SKO5 | [`6ddb9fed…`](https://stellar.expert/explorer/testnet/tx/6ddb9fed99e87f99c0a3af9a4ad1ec297c66e4fe258e3a47078381a8c45aa138) |
| deploy Spiko's redemption → CBX46M4QKR33TW626OCC6NXEEZFOSOVJOVCPUZIXDU2SEON6TY4VYAA3 | [`0ca66e69…`](https://stellar.expert/explorer/testnet/tx/0ca66e69c60c9005a1a2ed5195a06d62f4b1a4a41ff1b3ec88be8350c7679839) |
| deploy the ctEUR Stellar Asset Contract → CCMODH7WRQC3WIPYTCPSUUGTZ327CTFNYWCSGBDCL3C6U5VLXBF5C2BQ | [`907292c4…`](https://stellar.expert/explorer/testnet/tx/907292c468ee3ea969e813bb418c44dfefe47a837b2c169e8c57b17cf0e25643) |
| deploy nav-oracle → CB24TYCEF6SKKAUAAE3RUZLBD2XRMSNNRSYKLBVGZVC3OMLV6AFRQ7C5 | [`08e0232f…`](https://stellar.expert/explorer/testnet/tx/08e0232f0027d40251ab08003ac32d502945b654ec389af6d1ca0fb1cd58db39) |
| deploy nav-reference → CAFSH6ACFDGOM2CRLBHUIZTVNFAX4ODRYQFLO23IFDXYYRRVOQ5ZRSYH | [`57af58c3…`](https://stellar.expert/explorer/testnet/tx/57af58c33ec9ec7955b9f3ca7da8ca162661f3b1c694f389a4cd5683b195fc63) |
| deploy sac-faucet → CANNHK7JGOI4JVC3MALLMDCZKDSFGXOCQ7TO6FGBQ7743EVRLGV466ET | [`f3c01761…`](https://stellar.expert/explorer/testnet/tx/f3c01761d2aa091162a88490e51b2eef9b5d70d61f1ce970e0e8af5ab37d18f5) |
| deploy spiko-adapter → CB2BB7VV7ARVOXX7G6ZHDHPJ7VNSOROYRJJ2F6HQISOMQKPXW2LKAAH6 | [`950e7c5e…`](https://stellar.expert/explorer/testnet/tx/950e7c5eb6a64b606b5c8bb04e7841bd0438575ba2731b10dc77839f6016cad4) |
| deploy spillway-vault → CBQ54ZPTR4BAIWUE556VOXHW65S6I5HB46DKWFYXFSUSDL6ZKI6TALW5 | [`88423eb6…`](https://stellar.expert/explorer/testnet/tx/88423eb6aca1013c60c37d18f155c4e82ee8a2bc852ddcbbbefb0dc94dadea1b) |
| ctEUR issuer makes the faucet the asset's admin | [`b5764320…`](https://stellar.expert/explorer/testnet/tx/b5764320c555a3d1d15c30f4cca2387d7b22e80268d132f530d98773261a6abc) |
| ctEUR issuer locks its account (master key weight 0) | [`bdf59086…`](https://stellar.expert/explorer/testnet/tx/bdf59086170143431231a50572c619bf4c18c97840105be5ee9acc76511db129) |
| token.set_permission_manager | [`181b5e5f…`](https://stellar.expert/explorer/testnet/tx/181b5e5f1312d919fe8edbf00447e17c8e0577d3885b8575784bcb645e943126) |
| token.set_redemption | [`ca4b190b…`](https://stellar.expert/explorer/testnet/tx/ca4b190b89a2be82f08eae0f36a3f101bfa529514ed8264e7e831ee38c88a831) |
| redemption.set_permission_manager | [`d3713010…`](https://stellar.expert/explorer/testnet/tx/d3713010bd9af8fcb2e47ca7efbb201cce50f7ca1e71bbaa2f2dcccf74c47e10) |
| redemption.add_token | [`ca36c62f…`](https://stellar.expert/explorer/testnet/tx/ca36c62f9c475e08ded65e728074259bc65d362fcef93f01302def84daefb9f1) |
| grant_role(redemption contract, BURNER) | [`e5ee5c62…`](https://stellar.expert/explorer/testnet/tx/e5ee5c6200a4a617509df129f3908f48e7ae55cf97f3d3e1d89be79471c3e6e1) |
| grant_role(issuer, WLISTER) | [`3e26f1e1…`](https://stellar.expert/explorer/testnet/tx/3e26f1e1e284ec9c9d8c2b9b45bf1a232651a217b4cd8a1e971743b51af10fbd) |
| grant_role(issuer, MINTER) | [`2c3c241f…`](https://stellar.expert/explorer/testnet/tx/2c3c241ff403e7a18f65b9f928b4563cdd52ba0f7d868dba67924e30634ec0d2) |
| grant_role(issuer, REXECUTOR) | [`7a24bee3…`](https://stellar.expert/explorer/testnet/tx/7a24bee34f17fbea48f21f1ae4c76fa954411165d9d7189e682b5b6fb6ebb22a) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`8ec061e2…`](https://stellar.expert/explorer/testnet/tx/8ec061e272abd9295aa3505c625217f5393f49f57bc75a96bdb146f8b198ee24) |
| adapter.set_vault(vault) | [`ef7f48a8…`](https://stellar.expert/explorer/testnet/tx/ef7f48a83f2de1ab5f9895b28cceeaed58bab4c824e15409cecaaa7f2a4ce8a2) |
| fund NAV feed ← Spiko feed on Arbitrum One: 1.020245 | [`575ed0b1…`](https://stellar.expert/explorer/testnet/tx/575ed0b179bdf706a34a7ce8e7d0bdde3051a2d2e0fc38ab822d6e9d2b06f535) |
| reference NAV feed ← Chainlink feed on Ethereum: 1.020245 | [`ca7aa04f…`](https://stellar.expert/explorer/testnet/tx/ca7aa04f0844e800a717c930eb6cb3e592d58bfca9958865bc254ec6d1c9c320) |
| vault.set_reference_feed(reference) | [`4b0834cd…`](https://stellar.expert/explorer/testnet/tx/4b0834cd9aa983135f8fb3e658d86a5c5fd77c42e7fbe9355898832c9cba1524) |
| deploy fund-pay → CDSNKJJGUEIRZXCLXURRYP2Q2ZV7A2J2T5ZH7TX535ISFHA425DKFPQZ | [`4db5576f…`](https://stellar.expert/explorer/testnet/tx/4db5576fae368fbff52250157cee4a620890513351367f549ed471c58bd5cb00) |
| issuer approves the holder (role WLISTED) | [`1f556116…`](https://stellar.expert/explorer/testnet/tx/1f5561167848a969c4581efa36312cecc83dff31ec65db2976e0a2b8d265847f) |
| issuer issues 100,000.00 dEON to the holder | [`393d825d…`](https://stellar.expert/explorer/testnet/tx/393d825dcad7457733c4d34dea165bfc81cfd64d6856b141cbb202bb6cfce601) |
| LP takes 20,000.00 ctEUR from the faucet | [`2c5c0ecf…`](https://stellar.expert/explorer/testnet/tx/2c5c0ecf8de2dd86b5b4820ef2b09b4fb21d3618c5b1f57901b5e576797ab505) |
| LP deposits 20,000.00 ctEUR into the vault | [`4f43d55f…`](https://stellar.expert/explorer/testnet/tx/4f43d55f17f87fffeefee1eaf0fad794b42014cf5e0a771447c66f2ea67c657a) |
| issuer revokes the holder's WLISTED role | [`937ee319…`](https://stellar.expert/explorer/testnet/tx/937ee3194e858b777fa4ff9a4ac53ae0d11e94af0d4430e1a7724dd50b111db6) |
| holder's exit, sent now: refused on chain | [`01e14cd3…`](https://stellar.expert/explorer/testnet/tx/01e14cd33f4498735bd50738d6bb2f189ccee17c8e493e051e6e3e971dc0c580) |
| issuer approves the holder again | [`16ddb465…`](https://stellar.expert/explorer/testnet/tx/16ddb4650a71841216c43706a05b551c083ce55d13448e8825d3b4c0fa0b643c) |
| holder sells 5,000.00 dEON to the vault (instant_exit) | [`b9962bcc…`](https://stellar.expert/explorer/testnet/tx/b9962bccac4c33f5d9ab903cca75ac314f89a71b3ac864843462eba12c7b5794) |
| platform opens both accounts with 0 XLM and a ctEUR trustline | [`8d63f181…`](https://stellar.expert/explorer/testnet/tx/8d63f1819cd8f9df3d828b433a5b530e34bbc28432f19508af5a3b439351b4f3) |
| issuer approves the company | [`3c3080ec…`](https://stellar.expert/explorer/testnet/tx/3c3080ec216302deeb5db455ef64af78a93cd0204e1173878a0cbc407972104d) |
| issuer issues 10,000.00 dEON to the company | [`77fe3b17…`](https://stellar.expert/explorer/testnet/tx/77fe3b171ce2b398a0b1dbc115ece718b2cca18c027fdd188b1b295dab154089) |
| company sells the shares and pays the supplier (fund-pay), fee paid by the platform | [`8899e299…`](https://stellar.expert/explorer/testnet/tx/8899e29943517a894d6cd89726755ef5035dc7d3c92401af594d2d4ce9747053) |
| keeper sends the vault's dEON to the issuer (submit_redemptions → token.redeem) | [`f4563a3e…`](https://stellar.expert/explorer/testnet/tx/f4563a3e4c164adb30ead31e45a31bcc31bab6a682f5351f5fc1d2a385933084) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`a5058fd2…`](https://stellar.expert/explorer/testnet/tx/a5058fd2063e4e4e7b8d367bfd1d29fd7819cba8faf1c8c61d834e220f89d162) |
| issuer takes 5,602.2270096 ctEUR from the faucet | [`b1652766…`](https://stellar.expert/explorer/testnet/tx/b16527663559b67dfcff0d62d290825640a322dee16afbabab7cd34c34782bda) |
| issuer pays the redemption: a plain transfer of 5,602.2270096 ctEUR to the adapter | [`b7aa448b…`](https://stellar.expert/explorer/testnet/tx/b7aa448bd7356f71bcda08727d93819a8277396c1fd28e3568cb612420e79ba8) |
| keeper passes the payment on to the vault (settle) | [`dd0007cc…`](https://stellar.expert/explorer/testnet/tx/dd0007cc39df73309578372fee44c253c414f24b0cf7ad1e264fa2c436e147b9) |
| LP redeems all its spLP | [`27416325…`](https://stellar.expert/explorer/testnet/tx/274163252517f60acdea9f7ee7893712dd81fd89066732b53ff8532cf23603de) |

### Cancelled redemptions, replayed with the corrected adapter (2026-12-22)

The two sequences that blocked the first adapter ([SECURITY.md](SECURITY.md#known-limits)), replayed against Spiko's bytecode on a throwaway stack: adapter [`CBNWMRG7…`](https://stellar.expert/explorer/testnet/contract/CBNWMRG75XZFQ3TJW5Q6HOR5HXHZUG7HQWRLDFVAUNMLFO3ALX5VAJL2), vault [`CBJ34HWP…`](https://stellar.expert/explorer/testnet/contract/CBJ34HWPOAAGHM74H2FPCFW3IMQM2WAYI2DGOFFBIECCVXY3P6QQ2CNB). Each time every request closed and the adapter ended empty.

| Step | Transaction |
|---|---|
| Sequence 1: the issuer cancels A (5,000 dEON) while B (2,000 dEON) is open | [`123efa0c…`](https://stellar.expert/explorer/testnet/tx/123efa0c02eb6649d561b22a0ba7934a988bcf3c5c3fd1b3c5b472a7b6c49daf) |
| a stranger closes A: its shares go back to the vault (closing B first is refused in simulation, #6) | [`b3f595a2…`](https://stellar.expert/explorer/testnet/tx/b3f595a27829889fea11293856f26728683b44d729c8ac293940727335dd17f8) |
| the issuer pays B, and a stranger closes it | [`3abe1fc5…`](https://stellar.expert/explorer/testnet/tx/3abe1fc53ddf8b537cfce628b06c332d1fa4552da620b4ec563f0ab97761549a) |
| Sequence 2: the issuer pays D (6,000 dEON) first, and a stranger closes the older C with that money | [`83adfe08…`](https://stellar.expert/explorer/testnet/tx/83adfe089679691441864ced8083793cf58830de79355aff7baa7a1f11e4fa8d) |
| the issuer cancels C | [`b1dab008…`](https://stellar.expert/explorer/testnet/tx/b1dab0087110d1104a4f327ab435a229978e472c8b3dc5db9e0c8ddb26145509) |
| a stranger closes D with C's shares and the rest of the money | [`152dfcf9…`](https://stellar.expert/explorer/testnet/tx/152dfcf91a0f733caa2d4fb9fddfb010d7cb1306e38c4e902d148e9d050acb05) |

## Testnet: the official demo at testnet's normal prices (2026-12-22, 19:29 to 19:34 UTC)

`npm run demo -- --markdown`: 43 transactions in 301 s, exit code 0, on fresh accounts, with the builds of that hour. Both NAVs were read live: 1.020245 from Spiko's feed (published 16:52 UTC) and from Chainlink's (13:55 UTC). Every transaction cost between 0.00001 and 0.33 XLM in network fees (read on Horizon): the exit 0.33, the payment 0.07. The fund is ours, has no assets, and is not affiliated with Spiko.

- **The exit:** [`a6520e2c…`](https://stellar.expert/explorer/testnet/tx/a6520e2c0e551c577c421f2822bb0c0270d4d5bffc2a73a370c1cb5f0e25da47). 5,000 dEON for 5,091.02255 ctEUR, in a transaction that also opened the holder's ctEUR trustline.
- **The payment:** [`7aaeb42e…`](https://stellar.expert/explorer/testnet/tx/7aaeb42e49747574248f74c092063e1b257ca37b805be280fd9b202ecd3fd211). The supplier received exactly 500 ctEUR for 491.06049 dEON; the company held 0 XLM before and after.
- **Refused on chain:** [`df0b6708…`](https://stellar.expert/explorer/testnet/tx/df0b6708c3183dc8abd9f0a7ce74ef2ec99b40d682ae4e1021fd18674027d236), `NotEligible` (#2), after the issuer revoked the holder's role. The second payment of the same invoice is refused too (`InvoiceAlreadyPaid`, #103), in a simulation only.
- **The LP** deposited 20,000 ctEUR and withdrew 20,011.204454: the two exit fees.

| Contract | ID |
|---|---|
| Spiko's permission manager | [`CB2B445NYCOO6VSKQ2PHOYXI2QX23XZD7TXFZVND72SCGN3ICPI7JFOG`](https://stellar.expert/explorer/testnet/contract/CB2B445NYCOO6VSKQ2PHOYXI2QX23XZD7TXFZVND72SCGN3ICPI7JFOG) |
| Spiko's fund token | [`CDREPENZ2WMNXIKAESB3YDO7ALBXWT37EDSCAC645GDTN2RFJXDACLKL`](https://stellar.expert/explorer/testnet/contract/CDREPENZ2WMNXIKAESB3YDO7ALBXWT37EDSCAC645GDTN2RFJXDACLKL) |
| Spiko's redemption | [`CDENKRGPO5NMUJTTWSNOGVO346OVWID5VJGQTN47427VBGPQW3EMRMKC`](https://stellar.expert/explorer/testnet/contract/CDENKRGPO5NMUJTTWSNOGVO346OVWID5VJGQTN47427VBGPQW3EMRMKC) |
| ctEUR (SAC) | [`CAU4F2SGW5KYA4QW6AAV3N3JTLEXNHG43EKKZMBNDGWFVZ5HBEEVYNDJ`](https://stellar.expert/explorer/testnet/contract/CAU4F2SGW5KYA4QW6AAV3N3JTLEXNHG43EKKZMBNDGWFVZ5HBEEVYNDJ) |
| nav-oracle | [`CCBYHZPDRSO7TQIUK34ZMXYKTDB3BC5TVBSYRFZVRTTEMLCQJMJIY4ZF`](https://stellar.expert/explorer/testnet/contract/CCBYHZPDRSO7TQIUK34ZMXYKTDB3BC5TVBSYRFZVRTTEMLCQJMJIY4ZF) |
| nav-reference | [`CAMW4CNUSJNSFBKV3ICDAIRJR2L34KDIQTLARTUGCGCGRRFOQFKK5GNU`](https://stellar.expert/explorer/testnet/contract/CAMW4CNUSJNSFBKV3ICDAIRJR2L34KDIQTLARTUGCGCGRRFOQFKK5GNU) |
| sac-faucet | [`CAPFW4NZOMUMEMRCF57W4IAFW4NEWZQO5DSNUZD3OTR2VV4ZFXJFRCDX`](https://stellar.expert/explorer/testnet/contract/CAPFW4NZOMUMEMRCF57W4IAFW4NEWZQO5DSNUZD3OTR2VV4ZFXJFRCDX) |
| spiko-adapter | [`CBPRH7KLEWAVTIDRK6UHGVXYDW7VQPU22MOODG34PYQOF5J4Q4NDGG2Y`](https://stellar.expert/explorer/testnet/contract/CBPRH7KLEWAVTIDRK6UHGVXYDW7VQPU22MOODG34PYQOF5J4Q4NDGG2Y) |
| spillway-vault | [`CDOKVXVHYKP6ZIU6VSO3OIE7KZDG2WMOBR4BG2DX7L6WVCWWCAQPAKEB`](https://stellar.expert/explorer/testnet/contract/CDOKVXVHYKP6ZIU6VSO3OIE7KZDG2WMOBR4BG2DX7L6WVCWWCAQPAKEB) |
| fund-pay | [`CCRPWZMOVPRLRTA6TLES25YNIUXTTW7OOQN2RX5YT3GU4KNKAYHWXU7N`](https://stellar.expert/explorer/testnet/contract/CCRPWZMOVPRLRTA6TLES25YNIUXTTW7OOQN2RX5YT3GU4KNKAYHWXU7N) |

| Step | Transaction |
|---|---|
| deploy Spiko's permission manager → CB2B445NYCOO6VSKQ2PHOYXI2QX23XZD7TXFZVND72SCGN3ICPI7JFOG | [`09caf485…`](https://stellar.expert/explorer/testnet/tx/09caf485b7a9a033da75dbd04faa7afa0b384e516354d87486a7917aeff5584a) |
| deploy Spiko's fund token → CDREPENZ2WMNXIKAESB3YDO7ALBXWT37EDSCAC645GDTN2RFJXDACLKL | [`7dfffd79…`](https://stellar.expert/explorer/testnet/tx/7dfffd796dc9704a68a994905e903b2e1d4933d67a7dca28cc94177bf68313b5) |
| deploy Spiko's redemption → CDENKRGPO5NMUJTTWSNOGVO346OVWID5VJGQTN47427VBGPQW3EMRMKC | [`8d54fae2…`](https://stellar.expert/explorer/testnet/tx/8d54fae2c8916fcd0dfd391916bbea42e88059cfe1331fb957fba341d6b50dc0) |
| deploy the ctEUR Stellar Asset Contract → CAU4F2SGW5KYA4QW6AAV3N3JTLEXNHG43EKKZMBNDGWFVZ5HBEEVYNDJ | [`0a4f65ea…`](https://stellar.expert/explorer/testnet/tx/0a4f65ea6140ad99a04a335e8ef4b885bdb44af088cf3edd342ffaa52102d0f4) |
| deploy nav-oracle → CCBYHZPDRSO7TQIUK34ZMXYKTDB3BC5TVBSYRFZVRTTEMLCQJMJIY4ZF | [`0062b583…`](https://stellar.expert/explorer/testnet/tx/0062b583503b422093fd07c105bc69e8f31c95e952dc39ee9dac8ee9de6193c8) |
| deploy nav-reference → CAMW4CNUSJNSFBKV3ICDAIRJR2L34KDIQTLARTUGCGCGRRFOQFKK5GNU | [`6ed127af…`](https://stellar.expert/explorer/testnet/tx/6ed127af48e826142d24393b2bdbbb017962ee734d153d2351ae3c158837c6f3) |
| deploy sac-faucet → CAPFW4NZOMUMEMRCF57W4IAFW4NEWZQO5DSNUZD3OTR2VV4ZFXJFRCDX | [`f38561f2…`](https://stellar.expert/explorer/testnet/tx/f38561f2afc3a2d3fb0b4e2d9b41321a9c559168e07e7ca4600673f3beee34a6) |
| deploy spiko-adapter → CBPRH7KLEWAVTIDRK6UHGVXYDW7VQPU22MOODG34PYQOF5J4Q4NDGG2Y | [`8e992dce…`](https://stellar.expert/explorer/testnet/tx/8e992dcef191ce244bf92768f57cb8b15ba2a534b910be7a7a914471a274b2f2) |
| deploy spillway-vault → CDOKVXVHYKP6ZIU6VSO3OIE7KZDG2WMOBR4BG2DX7L6WVCWWCAQPAKEB | [`fa8ba52f…`](https://stellar.expert/explorer/testnet/tx/fa8ba52f06485ed53fbcad17e43662dc1ffaab8db5fba4cd4c828a4b31c6074e) |
| ctEUR issuer makes the faucet the asset's admin | [`3f952deb…`](https://stellar.expert/explorer/testnet/tx/3f952deb355d44efa148d06f525946850267e7c0b58103d55ce58326efc8cbea) |
| ctEUR issuer locks its account (master key weight 0) | [`14ecae95…`](https://stellar.expert/explorer/testnet/tx/14ecae9547727f93069eb4cf5fdb1036a64fbc74e759bdba779e85e2311f669f) |
| token.set_permission_manager | [`44484b49…`](https://stellar.expert/explorer/testnet/tx/44484b49bbf96355ea5b3f8f67ec30afdedf9b288b1f6206d88bb54cc09c39a8) |
| token.set_redemption | [`6b0dfe66…`](https://stellar.expert/explorer/testnet/tx/6b0dfe662a88e18291860b3f1d6a37ff61fee0aca9182c53803f0ca9d9f32034) |
| redemption.set_permission_manager | [`7c061c96…`](https://stellar.expert/explorer/testnet/tx/7c061c96762c918d0d494716afb671b59049fa8b3a2be30558f2271617554f49) |
| redemption.add_token | [`9f367176…`](https://stellar.expert/explorer/testnet/tx/9f3671769ac89adca8b8e3ae99269747b3cfe3914803075cc567227f7566b3a7) |
| grant_role(redemption contract, BURNER) | [`120b8b06…`](https://stellar.expert/explorer/testnet/tx/120b8b06b1be8afb40aa66d5a3b366e06d3615c71ef6dc9fda287bab5ba930be) |
| grant_role(issuer, WLISTER) | [`a6d5b177…`](https://stellar.expert/explorer/testnet/tx/a6d5b177e31e4bfd9dcdbaf67c3fd369fa132b4455a87e881df1c45f75dfeafc) |
| grant_role(issuer, MINTER) | [`27617487…`](https://stellar.expert/explorer/testnet/tx/27617487de8f1117f8308a69330d54d36232a0657ea42062d70d3f002a6a69eb) |
| grant_role(issuer, REXECUTOR) | [`56ef387a…`](https://stellar.expert/explorer/testnet/tx/56ef387aee098e866cda1defe9e574566160d627c308f7409d5682630568cf80) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`76632185…`](https://stellar.expert/explorer/testnet/tx/76632185f68e6ec317f6ded7c40ceb5887869463b6d3b50671265681be6118b3) |
| adapter.set_vault(vault) | [`87d0e7c5…`](https://stellar.expert/explorer/testnet/tx/87d0e7c5e43d30ad2a5e471493212534d27d852ee4b957b9e27c5310e5166dd6) |
| fund NAV feed ← Spiko feed on Arbitrum One: 1.020245 | [`1d1c3d3b…`](https://stellar.expert/explorer/testnet/tx/1d1c3d3bc67971865a661ea343793d5887d9ac1cecd49abe20d2254823bc4ba9) |
| reference NAV feed ← Chainlink feed on Ethereum: 1.020245 | [`17e7b87f…`](https://stellar.expert/explorer/testnet/tx/17e7b87f9a500a606ff02d8c7064f199e021447596e654edcdf3627de51d1d72) |
| vault.set_reference_feed(reference) | [`a26b380c…`](https://stellar.expert/explorer/testnet/tx/a26b380ccc14e6c438a2ad00ee5536925b998eadf75f1cdbb1a1fdd874bc1f95) |
| deploy fund-pay → CCRPWZMOVPRLRTA6TLES25YNIUXTTW7OOQN2RX5YT3GU4KNKAYHWXU7N | [`48a6a24f…`](https://stellar.expert/explorer/testnet/tx/48a6a24f6271fb67dfea7c96712ebc3679c4b980aeafa30fd5e47a91093578bf) |
| issuer approves the holder (role WLISTED) | [`cad4daea…`](https://stellar.expert/explorer/testnet/tx/cad4daead7d541102995f0613d940d429d050fb2b70c1e9b9236c9fe0ac5d2bd) |
| issuer issues 100,000.00 dEON to the holder | [`e0027e2e…`](https://stellar.expert/explorer/testnet/tx/e0027e2e49e3077c8c46fa4d6feac5881f9aa62d077421dfaa8d5ca411c3037d) |
| LP takes 20,000.00 ctEUR from the faucet | [`a9d5686a…`](https://stellar.expert/explorer/testnet/tx/a9d5686a48a5b9245654a9fb37cf20e7ca9b31f620351173b3e85644e74c95cf) |
| LP deposits 20,000.00 ctEUR into the vault | [`d927ee79…`](https://stellar.expert/explorer/testnet/tx/d927ee79f479e70fa591fd5fb6073394e1fd06e9a91b47b40ea89c29c2f8372a) |
| issuer revokes the holder's WLISTED role | [`8aa1ccbf…`](https://stellar.expert/explorer/testnet/tx/8aa1ccbf66ae01705fac0a2bc144852cd71346490061ff242613f33c484cc9fd) |
| holder's exit, sent now: refused on chain | [`df0b6708…`](https://stellar.expert/explorer/testnet/tx/df0b6708c3183dc8abd9f0a7ce74ef2ec99b40d682ae4e1021fd18674027d236) |
| issuer approves the holder again | [`27156aab…`](https://stellar.expert/explorer/testnet/tx/27156aabe3a2f8cff1b121f1b9591f4d6f9719d9f496b89fa3d33e388c0bf565) |
| holder sells 5,000.00 dEON to the vault (instant_exit) | [`a6520e2c…`](https://stellar.expert/explorer/testnet/tx/a6520e2c0e551c577c421f2822bb0c0270d4d5bffc2a73a370c1cb5f0e25da47) |
| platform opens both accounts with 0 XLM and a ctEUR trustline | [`1d1021a1…`](https://stellar.expert/explorer/testnet/tx/1d1021a1f2b33d81bca7c8040f4cf297e97898f150331e985c2bb102fcfacc6c) |
| issuer approves the company | [`982b03d1…`](https://stellar.expert/explorer/testnet/tx/982b03d1c4b68597349d8d5a6345e4942d02aa507d226aac892ddde8b17f2da5) |
| issuer issues 10,000.00 dEON to the company | [`11e4c909…`](https://stellar.expert/explorer/testnet/tx/11e4c909dc87c10262543e802a46a9571ba5cf3b6e2844b8a0b2a0b720c92c15) |
| company sells the shares and pays the supplier (fund-pay), fee paid by the platform | [`7aaeb42e…`](https://stellar.expert/explorer/testnet/tx/7aaeb42e49747574248f74c092063e1b257ca37b805be280fd9b202ecd3fd211) |
| keeper sends the vault's dEON to the issuer (submit_redemptions → token.redeem) | [`393f72dd…`](https://stellar.expert/explorer/testnet/tx/393f72dd14c8ddb8a39de7b79f763e1ca5882631524406c825ded38d6ffc98cd) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`af6ca8e3…`](https://stellar.expert/explorer/testnet/tx/af6ca8e3016d3594a14556423bac704160221123cfdee266c1a0c8173f26e56b) |
| issuer takes 5,602.2270096 ctEUR from the faucet | [`eca23091…`](https://stellar.expert/explorer/testnet/tx/eca23091bbeb0833246014642c7261b1cdc3392ea9b941f0b32eca1c48031fdd) |
| issuer pays the redemption: a plain transfer of 5,602.2270096 ctEUR to the adapter | [`5ecce58c…`](https://stellar.expert/explorer/testnet/tx/5ecce58cc2839b98cc12dc2780fc9b90172e2f7c2a92d3770f5a508b7283f902) |
| keeper passes the payment on to the vault (settle) | [`f4dfdc91…`](https://stellar.expert/explorer/testnet/tx/f4dfdc912cbe886061fd5a043019e992db9d9491ad12ec611dd77899cf9c54b4) |
| LP redeems all its spLP | [`5883e465…`](https://stellar.expert/explorer/testnet/tx/5883e4651a8178b48bbb677c1e223b6fff494667be3c4d9e9c6fe8fbabecce20) |

## Testnet: the official demo, with a supplier paid from fund shares (2026-12-22, afternoon)

_Fees up to 223 XLM in this run (16:28 to 16:30 UTC): testnet held more data than its target size, which multiplies the price of storage. They were back to normal the same evening ([known limits](SECURITY.md#known-limits))._

`npm run demo`: 43 transactions in 291 s, exit code 0, on fresh accounts, with the builds of that hour. It adds a step to the run below: a company that holds 0 XLM pays an invoice of 500 ctEUR out of its fund shares with one signature, and its payment platform pays the network fee ([decision 0012](decisions/0012-pay-from-the-fund.md)). Both NAVs were read live: 1.020167 from Spiko's feed, 1.020245 from Chainlink's. The fund is ours, has no assets, and is not affiliated with Spiko.

- **The payment:** [`74407e23…`](https://stellar.expert/explorer/testnet/tx/74407e234d7fd975ce02ddabcf1af372ea314a46ee0216bf398e02ca3349309f). The supplier received exactly 500 ctEUR for 491.09804 dEON; the company held 0 XLM before and after.
- **Refused on chain:** [`21007910…`](https://stellar.expert/explorer/testnet/tx/21007910d539766ad77bc33e69010868a64713c9b3aea28d407f7ebbf4832b8e), `NotEligible` (#2), after the issuer revoked the holder's role. The second payment of the same invoice is refused too (`InvoiceAlreadyPaid`, #103), in a simulation only.

| Contract | ID |
|---|---|
| Spiko's permission manager | [`CCGTDMQUOAEHG7R5TTQI25HP4BSW7NEZDOSPJSEBPLPVODBB6N7L24KA`](https://stellar.expert/explorer/testnet/contract/CCGTDMQUOAEHG7R5TTQI25HP4BSW7NEZDOSPJSEBPLPVODBB6N7L24KA) |
| Spiko's fund token | [`CAWPTZIKSKCGISEYXZIE32TL2VAPDDMQGSOSGVLPUHFYER7C4FV22XEZ`](https://stellar.expert/explorer/testnet/contract/CAWPTZIKSKCGISEYXZIE32TL2VAPDDMQGSOSGVLPUHFYER7C4FV22XEZ) |
| Spiko's redemption | [`CCTNVKMINP33UGTI5UPZ5QBNEOTHIA2L2VEPB5OLE2K64DL7QZQMU2JB`](https://stellar.expert/explorer/testnet/contract/CCTNVKMINP33UGTI5UPZ5QBNEOTHIA2L2VEPB5OLE2K64DL7QZQMU2JB) |
| ctEUR (SAC) | [`CBYF5FOFSN7SAZQWVBIFALTTKDOJ4U5NNHXDLYNYQCGDEV37DPP7ZHOF`](https://stellar.expert/explorer/testnet/contract/CBYF5FOFSN7SAZQWVBIFALTTKDOJ4U5NNHXDLYNYQCGDEV37DPP7ZHOF) |
| nav-oracle | [`CBLKOCFEY6O3YJLJOE4LLHFSRBCPIXF2UBUW2VET2YC373JMVRDFT7US`](https://stellar.expert/explorer/testnet/contract/CBLKOCFEY6O3YJLJOE4LLHFSRBCPIXF2UBUW2VET2YC373JMVRDFT7US) |
| nav-reference | [`CCBGQALBYEII4TROKTWKTVJDJKZQHOZKR53GZVZ5SDYTJVY3FMWW7KYW`](https://stellar.expert/explorer/testnet/contract/CCBGQALBYEII4TROKTWKTVJDJKZQHOZKR53GZVZ5SDYTJVY3FMWW7KYW) |
| sac-faucet | [`CDXP473L6DO3OSAE22UJUDCIVRLDMT3T5C4MFBGU2Z32SPY4Z5GUJB7Q`](https://stellar.expert/explorer/testnet/contract/CDXP473L6DO3OSAE22UJUDCIVRLDMT3T5C4MFBGU2Z32SPY4Z5GUJB7Q) |
| spiko-adapter | [`CCYOOQHA62Z23CW67XJNP53LBCINL77A4X4JH6MIDPR7XTU6HGGYW2WE`](https://stellar.expert/explorer/testnet/contract/CCYOOQHA62Z23CW67XJNP53LBCINL77A4X4JH6MIDPR7XTU6HGGYW2WE) |
| spillway-vault | [`CDQAFZZSZ4WTHM3J7WKNCVJS5FSEG3ARJRRBD4522PZAGAEXRZSTETKH`](https://stellar.expert/explorer/testnet/contract/CDQAFZZSZ4WTHM3J7WKNCVJS5FSEG3ARJRRBD4522PZAGAEXRZSTETKH) |
| fund-pay | [`CC6SIU6PSHQ3P5ZIJLJWF2ARJJD6DT46P4GGZU2NON4DWX2GLF3SZDV5`](https://stellar.expert/explorer/testnet/contract/CC6SIU6PSHQ3P5ZIJLJWF2ARJJD6DT46P4GGZU2NON4DWX2GLF3SZDV5) |

| Step | Transaction |
|---|---|
| deploy Spiko's permission manager → CCGTDMQUOAEHG7R5TTQI25HP4BSW7NEZDOSPJSEBPLPVODBB6N7L24KA | [`a6ef6db8…`](https://stellar.expert/explorer/testnet/tx/a6ef6db8dd4e607106f7eec2cb34f90aedbbc41815053acc6b926d5628f4498e) |
| deploy Spiko's fund token → CAWPTZIKSKCGISEYXZIE32TL2VAPDDMQGSOSGVLPUHFYER7C4FV22XEZ | [`0dc31c30…`](https://stellar.expert/explorer/testnet/tx/0dc31c30f0c66b007e2152d677eec3166087ccd7d426de4df264974381309c33) |
| deploy Spiko's redemption → CCTNVKMINP33UGTI5UPZ5QBNEOTHIA2L2VEPB5OLE2K64DL7QZQMU2JB | [`cb129669…`](https://stellar.expert/explorer/testnet/tx/cb12966985897eb39b59e9fe88e27ca0ccdb430668a1c6c2221be00a1cbb815a) |
| deploy the ctEUR Stellar Asset Contract → CBYF5FOFSN7SAZQWVBIFALTTKDOJ4U5NNHXDLYNYQCGDEV37DPP7ZHOF | [`3980bc08…`](https://stellar.expert/explorer/testnet/tx/3980bc08ff2d6cb143c00c50ec56b59e893faa791ad5e4411217d968640b4cb1) |
| deploy nav-oracle → CBLKOCFEY6O3YJLJOE4LLHFSRBCPIXF2UBUW2VET2YC373JMVRDFT7US | [`b7b8a8d5…`](https://stellar.expert/explorer/testnet/tx/b7b8a8d5308d1deba7d1aa4981651dc5e9ec6bbde8aada62c34ae5e5a305be62) |
| deploy nav-reference → CCBGQALBYEII4TROKTWKTVJDJKZQHOZKR53GZVZ5SDYTJVY3FMWW7KYW | [`5014d86b…`](https://stellar.expert/explorer/testnet/tx/5014d86bbf8e67f5244cc4671a0ac041df34a0cf4ed7379991afa1bc0fa04731) |
| deploy sac-faucet → CDXP473L6DO3OSAE22UJUDCIVRLDMT3T5C4MFBGU2Z32SPY4Z5GUJB7Q | [`9a3ddf0a…`](https://stellar.expert/explorer/testnet/tx/9a3ddf0aa3e0b6d46b9cd0a6066b9c155ba0b355f003f68949dd0ff0131c6e13) |
| deploy spiko-adapter → CCYOOQHA62Z23CW67XJNP53LBCINL77A4X4JH6MIDPR7XTU6HGGYW2WE | [`3f5731d0…`](https://stellar.expert/explorer/testnet/tx/3f5731d0e263e371c4b0646c8bebc0be5b0a4206841a652af8ef552c25bd14d5) |
| deploy spillway-vault → CDQAFZZSZ4WTHM3J7WKNCVJS5FSEG3ARJRRBD4522PZAGAEXRZSTETKH | [`baafc03b…`](https://stellar.expert/explorer/testnet/tx/baafc03b6a68280b7269601a8fd14190f8481dc833ddeec0b5b5d21d363f9d23) |
| ctEUR issuer makes the faucet the asset's admin | [`748a83ac…`](https://stellar.expert/explorer/testnet/tx/748a83ac49feac341cc72ab0df04797300b0a423c12bdc1e9c5f2e690bb77af4) |
| ctEUR issuer locks its account (master key weight 0) | [`72753633…`](https://stellar.expert/explorer/testnet/tx/727536335c88aca4dbab0189f6047a60d836022367470db19c6a4188bdee64be) |
| token.set_permission_manager | [`72961638…`](https://stellar.expert/explorer/testnet/tx/729616383a0a1bb1e45de7faafa3b89b07ea5046f6e26b40898c60feca51494a) |
| token.set_redemption | [`56b645d9…`](https://stellar.expert/explorer/testnet/tx/56b645d9c5087cd02d1fc3b33cbc6db3e75933ee5ae20aad3c19fadc74bbbf29) |
| redemption.set_permission_manager | [`a2b185ac…`](https://stellar.expert/explorer/testnet/tx/a2b185ac6ab06846970a6a602d8ad6ade237c5cfd49423f77ffdbd833bb2a490) |
| redemption.add_token | [`ab985227…`](https://stellar.expert/explorer/testnet/tx/ab985227805422f97fcc80f699446dc9cb4e9e79f150b6313db0efa97a14e7cb) |
| grant_role(redemption contract, BURNER) | [`28d43866…`](https://stellar.expert/explorer/testnet/tx/28d43866f965575d902e727414e492866c426251d3c4b90e8e30d58924c0fae6) |
| grant_role(issuer, WLISTER) | [`0d3c555f…`](https://stellar.expert/explorer/testnet/tx/0d3c555fc61a5648e5dee4a22e6c28e9f76ea1c9e6b512138d083b0d182a52c3) |
| grant_role(issuer, MINTER) | [`30ff7d2b…`](https://stellar.expert/explorer/testnet/tx/30ff7d2bb4c776eca91024ca5d101370a62af252103e5db1209f2a2c19185a88) |
| grant_role(issuer, REXECUTOR) | [`a3feffa6…`](https://stellar.expert/explorer/testnet/tx/a3feffa6a573a7a3b4173920384406e413b4a61324a1142a1cf99606346938f5) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`2dcd9371…`](https://stellar.expert/explorer/testnet/tx/2dcd9371f00ba9ef5b8fb8e5319c453faf32a2d91f6eacdd23edcc1f8f152b56) |
| adapter.set_vault(vault) | [`dadfed94…`](https://stellar.expert/explorer/testnet/tx/dadfed9454b40c6250bf77b9dfda7165c8d1e90777356f42b504f94097acae33) |
| fund NAV feed ← Spiko feed on Arbitrum One: 1.020167 | [`e4e01e3c…`](https://stellar.expert/explorer/testnet/tx/e4e01e3cd5aa85007d84fd60d8f86dc11ddc72e30b01443adabc759bc6c9ea41) |
| reference NAV feed ← Chainlink feed on Ethereum: 1.020245 | [`ee743931…`](https://stellar.expert/explorer/testnet/tx/ee743931e7c340f15d4835c9c2e68b3dc1d5755a0446af77a60555db316aac58) |
| vault.set_reference_feed(reference) | [`3607ca09…`](https://stellar.expert/explorer/testnet/tx/3607ca09e1f8a3188b308584a8a3020116784ef8e6046bbfb7e61cc9843d8c43) |
| deploy fund-pay → CC6SIU6PSHQ3P5ZIJLJWF2ARJJD6DT46P4GGZU2NON4DWX2GLF3SZDV5 | [`289a4629…`](https://stellar.expert/explorer/testnet/tx/289a4629275e134916df50ef8572f8755552c328303ff053e14d9447bf9c583c) |
| issuer approves the holder (role WLISTED) | [`b5e73e25…`](https://stellar.expert/explorer/testnet/tx/b5e73e252eaf189a88ca15d7a0a3fea0d04b1f9c6cd1d42207d66af4c099485f) |
| issuer issues 100,000.00 dEON to the holder | [`b85317d3…`](https://stellar.expert/explorer/testnet/tx/b85317d3249a781dbca4ec4bc223c23be70a9159bf1e62037224db711214fe97) |
| LP takes 20,000.00 ctEUR from the faucet | [`a98dcf11…`](https://stellar.expert/explorer/testnet/tx/a98dcf1170ce3bb7c9930d6bfb28fb042e34f0c003e914e658da21858346a007) |
| LP deposits 20,000.00 ctEUR into the vault | [`5ee2704d…`](https://stellar.expert/explorer/testnet/tx/5ee2704d6852af7922dd23ec30e5f1c9a77405f2dbb7d480bbfb45425a31d69a) |
| issuer revokes the holder's WLISTED role | [`f9c13efd…`](https://stellar.expert/explorer/testnet/tx/f9c13efde221634b6e3bb1d65f06182f9ac75e9bdd2266c000e9d83c98624867) |
| holder's exit, sent now: refused on chain | [`21007910…`](https://stellar.expert/explorer/testnet/tx/21007910d539766ad77bc33e69010868a64713c9b3aea28d407f7ebbf4832b8e) |
| issuer approves the holder again | [`00d75c2b…`](https://stellar.expert/explorer/testnet/tx/00d75c2b40ebdb7d9cce230ddf118ffbced2661850aa68288e54896150b2b7bf) |
| holder sells 5,000.00 dEON to the vault (instant_exit) | [`e0f430ea…`](https://stellar.expert/explorer/testnet/tx/e0f430ead8a22c98474080d54928aa7c96cfb1fdd37b0c9b5d5957c9fbc7d766) |
| platform opens both accounts with 0 XLM and a ctEUR trustline | [`542c8bae…`](https://stellar.expert/explorer/testnet/tx/542c8bae334c45eabe1fbb93581999dc78a0a75935fc5f4c766a019c5a1abe24) |
| issuer approves the company | [`7dbae8e6…`](https://stellar.expert/explorer/testnet/tx/7dbae8e6692d9d5c63b5fb95b09bb42707ccaa1406aa5819e168c267319178e3) |
| issuer issues 10,000.00 dEON to the company | [`4e60ad78…`](https://stellar.expert/explorer/testnet/tx/4e60ad780870ac64a252bbf989b39790bacd289cb07cd40f86eedf42e98bfd71) |
| company sells the shares and pays the supplier (fund-pay), fee paid by the platform | [`74407e23…`](https://stellar.expert/explorer/testnet/tx/74407e234d7fd975ce02ddabcf1af372ea314a46ee0216bf398e02ca3349309f) |
| keeper sends the vault's dEON to the issuer (submit_redemptions → token.redeem) | [`272d249f…`](https://stellar.expert/explorer/testnet/tx/272d249f17a5f222734e19377da13cfc8fd17a8b504af7dd377dfd63914fac46) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`7646f6aa…`](https://stellar.expert/explorer/testnet/tx/7646f6aa798d61de4be3e9bd45f5af97a836fe1743fc2ccb59f30958fb0df2c6) |
| issuer takes 5,601.8370141 ctEUR from the faucet | [`87adca74…`](https://stellar.expert/explorer/testnet/tx/87adca74a4938c3caff8c83121971340d80c90734056d7b9f8cdb77a01b2ea59) |
| issuer pays the redemption: a plain transfer of 5,601.8370141 ctEUR to the adapter | [`5632b2d7…`](https://stellar.expert/explorer/testnet/tx/5632b2d7778ed30ee9ceee3b7710c7c7838fff162f3af19523a5ff790233779e) |
| keeper passes the payment on to the vault (settle) | [`4e9d339e…`](https://stellar.expert/explorer/testnet/tx/4e9d339e3eaa37e89b4fbc6a2a02178fe8cf4a147f8e9d519ec5cb9cd4bf7363) |
| LP redeems all its spLP | [`6ef9964b…`](https://stellar.expert/explorer/testnet/tx/6ef9964b6e9d413131b2bc3b07ae371fe0b6c59ae16d65a809d2ce3d4a8284f8) |

### The official demo, with the payment, from a fresh clone (2026-12-22, evening)

`git clone` of commit `32a2d31` into an empty folder, `npm install` (95 s), then `npm run demo -- --markdown` with Node 26.13.1 and no `.env`: 43 transactions in 297 s, exit code 0. `npm test` and `npm run replay` in the same clone: exit code 0. Vault of that run: [`CCPJFKL25ABABCD2NR2UF5HXNCREAITZHEPUN5MXSKAOZR5HXLXSG74J`](https://stellar.expert/explorer/testnet/contract/CCPJFKL25ABABCD2NR2UF5HXNCREAITZHEPUN5MXSKAOZR5HXLXSG74J), fund-pay: [`CCHFMBJVLDZQSF5Q4CER7TGPQI2K3DBU4Y6WX3AY7GVNUGVOT5COB66V`](https://stellar.expert/explorer/testnet/contract/CCHFMBJVLDZQSF5Q4CER7TGPQI2K3DBU4Y6WX3AY7GVNUGVOT5COB66V).

| Step | Transaction |
|---|---|
| holder's exit, sent now: refused on chain | [`6823a7b1…`](https://stellar.expert/explorer/testnet/tx/6823a7b11059d0127d32be1dfabc3297a5f2d4d83f812b79f72463ff64b2de56) |
| holder sells 5,000.00 dEON to the vault (instant_exit) | [`4f4d0c32…`](https://stellar.expert/explorer/testnet/tx/4f4d0c324e8c25363ceb0dc7ebd669a191cdf4614676a6b0b102ba456e9cf051) |
| company sells the shares and pays the supplier (fund-pay), fee paid by the platform | [`3b838dea…`](https://stellar.expert/explorer/testnet/tx/3b838dea82cb779dd848b5e002e2a1c53d5b1f46673f0c71c02f4c2dc7a6590a) |
| keeper passes the payment on to the vault (settle) | [`336df188…`](https://stellar.expert/explorer/testnet/tx/336df18851e21a4ffddce8c90c5e0c2171132cbdc34713d69fbaf2dc90279eca) |
| LP redeems all its spLP | [`538599fb…`](https://stellar.expert/explorer/testnet/tx/538599fb3f31b17aa087528b2a08408a9e746c701a81a58582d2987806d8cf18) |

## Testnet: the official demo before the payment step (2026-12-22)

38 transactions in 260 s, exit code 0, on fresh accounts, with the builds of that hour. Both NAVs were read live: 1.020167 from Spiko's feed (published 2026-12-21 19:42 UTC) and from Chainlink's (17:49 UTC). The bytecode hashes were those eurSAFO ran on mainnet at that moment. The fund is ours, has no assets, and is not affiliated with Spiko.

Refused on chain: [`45e36bbb…`](https://stellar.expert/explorer/testnet/tx/45e36bbbbe3601fa58b0fa9f9ca3eb0170139aa47a1f7ab1552e83466d836816), `NotEligible` (#2), after the issuer revoked the holder's role.

Two more runs, the same day, tested the demo when things go wrong: one with every NAV source and Stellar mainnet unreachable (it said so, used the NAV recorded on 2026-12-21 and finished with exit code 0), and one with one RPC answer in twelve lost on purpose (29 of 352; 38 transactions, exit code 0). A run before these, stopped by a passing RPC error, is the reason requests are now tried again ([`patience.ts`](../packages/contracts/src/patience.ts)).

| Contract | ID |
|---|---|
| Spiko's permission manager bytecode | [`CDXI5WJ3HCHSOLVFHBOL75TE4YEZOZ62UUK7BZFEXGZWHSUKDL2QNYIG`](https://stellar.expert/explorer/testnet/contract/CDXI5WJ3HCHSOLVFHBOL75TE4YEZOZ62UUK7BZFEXGZWHSUKDL2QNYIG) |
| Spiko's fund token bytecode | [`CCVJHEC2ZF46FEE2UDMYJDXV62VIRDGMSAFOPJEJYEVN5F4J2ARSJFO5`](https://stellar.expert/explorer/testnet/contract/CCVJHEC2ZF46FEE2UDMYJDXV62VIRDGMSAFOPJEJYEVN5F4J2ARSJFO5) |
| Spiko's redemption bytecode | [`CA3D4DBE7BNW7CJKWNFKQXCDTNHMK635VK6SG724HO3CI7GSVLELPNCF`](https://stellar.expert/explorer/testnet/contract/CA3D4DBE7BNW7CJKWNFKQXCDTNHMK635VK6SG724HO3CI7GSVLELPNCF) |
| `ctEUR (SAC)` | [`CBAI2KGUEROZF5ETH5WDW3OVQF55SMGPOU5GPX7I7TEU5JE6DPAXJWVK`](https://stellar.expert/explorer/testnet/contract/CBAI2KGUEROZF5ETH5WDW3OVQF55SMGPOU5GPX7I7TEU5JE6DPAXJWVK) |
| `nav-oracle` | [`CDYJNPBMMETT2HN3ENV2XDS6TOXGGEVP6FKX63SDQ6UNUNJW3Z46JSE6`](https://stellar.expert/explorer/testnet/contract/CDYJNPBMMETT2HN3ENV2XDS6TOXGGEVP6FKX63SDQ6UNUNJW3Z46JSE6) |
| `nav-reference` | [`CCGRPUFW7GUIJBOZD6ITPA27KU2THRLQLA2M5HXUN67GRQMTPHYCSDOW`](https://stellar.expert/explorer/testnet/contract/CCGRPUFW7GUIJBOZD6ITPA27KU2THRLQLA2M5HXUN67GRQMTPHYCSDOW) |
| `sac-faucet` | [`CBJQ6WEQ6QSWL3W47CDB23CIXAIII5AJNNUMY3OEQJ556EL5HTHADODN`](https://stellar.expert/explorer/testnet/contract/CBJQ6WEQ6QSWL3W47CDB23CIXAIII5AJNNUMY3OEQJ556EL5HTHADODN) |
| `spiko-adapter` | [`CBU2ONFDPVHNQFAEV6E3I4KGREJZHL3YFWLI26VCCVBSKMGC2EYX4PTG`](https://stellar.expert/explorer/testnet/contract/CBU2ONFDPVHNQFAEV6E3I4KGREJZHL3YFWLI26VCCVBSKMGC2EYX4PTG) |
| `spillway-vault` | [`CBSTMYR6N52QDZFEQ7T5QTFDX25Q57UAF2F3BKHIULVTDONDNIRGSZQI`](https://stellar.expert/explorer/testnet/contract/CBSTMYR6N52QDZFEQ7T5QTFDX25Q57UAF2F3BKHIULVTDONDNIRGSZQI) |

| Step | Transaction |
|---|---|
| deploy Spiko's permission manager → CDXI5WJ3HCHSOLVFHBOL75TE4YEZOZ62UUK7BZFEXGZWHSUKDL2QNYIG | [`61d8a29b…`](https://stellar.expert/explorer/testnet/tx/61d8a29bbab0aa89dedc3b87fce8a784e510a1f4f6fe27de6d898683925e4636) |
| deploy Spiko's fund token → CCVJHEC2ZF46FEE2UDMYJDXV62VIRDGMSAFOPJEJYEVN5F4J2ARSJFO5 | [`cb6329be…`](https://stellar.expert/explorer/testnet/tx/cb6329be5417edab51da6be96610bda9c8c6283671328b65d6597e4941b9d8ac) |
| deploy Spiko's redemption → CA3D4DBE7BNW7CJKWNFKQXCDTNHMK635VK6SG724HO3CI7GSVLELPNCF | [`e121430f…`](https://stellar.expert/explorer/testnet/tx/e121430f0e86bf256e592d123a3cea10f4af884626190697ecf5fd9aa6279e5e) |
| deploy the ctEUR Stellar Asset Contract → CBAI2KGUEROZF5ETH5WDW3OVQF55SMGPOU5GPX7I7TEU5JE6DPAXJWVK | [`89a3c283…`](https://stellar.expert/explorer/testnet/tx/89a3c2839e542c3bd934baea55d3691bba0142b03ed35aa9208b6c94264b2477) |
| deploy nav-oracle → CDYJNPBMMETT2HN3ENV2XDS6TOXGGEVP6FKX63SDQ6UNUNJW3Z46JSE6 | [`a5ca5ded…`](https://stellar.expert/explorer/testnet/tx/a5ca5ded09b4e3c1a1e4d1ad726b1f3a7666fe4de82a383e11edc730265b882c) |
| deploy nav-reference → CCGRPUFW7GUIJBOZD6ITPA27KU2THRLQLA2M5HXUN67GRQMTPHYCSDOW | [`82f7e133…`](https://stellar.expert/explorer/testnet/tx/82f7e1338e45d8571affce72ba35738fbc59b3e5cd90af6adc0a3425a92c7b4c) |
| deploy sac-faucet → CBJQ6WEQ6QSWL3W47CDB23CIXAIII5AJNNUMY3OEQJ556EL5HTHADODN | [`72d85168…`](https://stellar.expert/explorer/testnet/tx/72d851685bb0e68f210da336c208cb2d4fac8a701c70b785ff31f18081116126) |
| deploy spiko-adapter → CBU2ONFDPVHNQFAEV6E3I4KGREJZHL3YFWLI26VCCVBSKMGC2EYX4PTG | [`ae663de3…`](https://stellar.expert/explorer/testnet/tx/ae663de37faba8a4186b4eb13039ec5d2455a34a568077e63933ad2807786a04) |
| deploy spillway-vault → CBSTMYR6N52QDZFEQ7T5QTFDX25Q57UAF2F3BKHIULVTDONDNIRGSZQI | [`3fda2edc…`](https://stellar.expert/explorer/testnet/tx/3fda2edc4672e740e991584fd1fe8c97145f1cc88b8c86888d8abbd1a4c37bc7) |
| ctEUR issuer makes the faucet the asset's admin | [`27f51f8f…`](https://stellar.expert/explorer/testnet/tx/27f51f8fbd58c65f8c1f2bb3df3568a0f2124c7b933c790bacf7741b7da1a114) |
| ctEUR issuer locks its account (master key weight 0) | [`0c6cab64…`](https://stellar.expert/explorer/testnet/tx/0c6cab64acb388dda395884e3c8d192132d0af662fc1f88d5dfbde3e6e099d64) |
| token.set_permission_manager | [`3f768b2f…`](https://stellar.expert/explorer/testnet/tx/3f768b2f69ed3104e09764f2c95115f16e9d2220f0011b09180e898df4785438) |
| token.set_redemption | [`09017716…`](https://stellar.expert/explorer/testnet/tx/09017716a947a831e7ac662152678db8f064eb725d396716ae1095c2dea77232) |
| redemption.set_permission_manager | [`8dfdc1ca…`](https://stellar.expert/explorer/testnet/tx/8dfdc1ca863d02757847ac10a2cf59cdaecc99d5e91b8e5c192d6674b5359809) |
| redemption.add_token | [`597107a9…`](https://stellar.expert/explorer/testnet/tx/597107a9a7a71d5fac9265e45b14944ba0c0508c06efe9d4faed9045a3072448) |
| grant_role(redemption contract, BURNER) | [`4065bc10…`](https://stellar.expert/explorer/testnet/tx/4065bc10c087d9b6793c5d69e477071cf0f1a9916169227f69d8b6e81d9a7f97) |
| grant_role(issuer, WLISTER) | [`76f180d3…`](https://stellar.expert/explorer/testnet/tx/76f180d394d5591fa17869ee4e28c06bd78288bd47d0cff69b01c153e041275c) |
| grant_role(issuer, MINTER) | [`73e57ed1…`](https://stellar.expert/explorer/testnet/tx/73e57ed1a954d08915eea4e27e7e032387186257fd9e30f9686654ecaa6a8d1c) |
| grant_role(issuer, REXECUTOR) | [`5f4d9d53…`](https://stellar.expert/explorer/testnet/tx/5f4d9d5378e49bf0981e12820a467ea90bef4fc1c0746df57be7bd241264ba44) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`f9d33ebb…`](https://stellar.expert/explorer/testnet/tx/f9d33ebb4072c9d94a4dbf43298519ff1dc47015bf7e16977d198eb2a9b6b443) |
| adapter.set_vault(vault) | [`8530858b…`](https://stellar.expert/explorer/testnet/tx/8530858b0552ce02c4a57b80a7d7d0e88b5675cf30d7a586f76b6ac3dbb06223) |
| fund NAV feed ← Spiko feed on Arbitrum One: 1.020167 | [`c9518a08…`](https://stellar.expert/explorer/testnet/tx/c9518a08cc9fe2598e88eddb29d1741f00e12b58f6f6642eb653454ddbe355db) |
| reference NAV feed ← Chainlink feed on Ethereum: 1.020167 | [`48f06557…`](https://stellar.expert/explorer/testnet/tx/48f06557d8ec7225af40aa833b54f8f3efb5a2564217752779843031679c0d18) |
| vault.set_reference_feed(reference) | [`27759c24…`](https://stellar.expert/explorer/testnet/tx/27759c24a5024a27a03bf43d7f64644e526c67509fcbbef2547e765229c19445) |
| issuer approves the holder (role WLISTED) | [`6f37d850…`](https://stellar.expert/explorer/testnet/tx/6f37d850d63abcb9c54c6d10687954f043be91e008b1076fd38e25ffce029d4c) |
| issuer issues 100,000.00 dEON to the holder | [`d5769cb4…`](https://stellar.expert/explorer/testnet/tx/d5769cb40718c67d0da3810d1fb834c78173f58f1e552bb7b180dede476c0016) |
| LP takes 20,000.00 ctEUR from the faucet | [`2c55a753…`](https://stellar.expert/explorer/testnet/tx/2c55a753b3a6c3147aac378d928b51671e92b7dda6ba168902cf74fc59897e2f) |
| LP deposits 20,000.00 ctEUR into the vault | [`c2e8db8a…`](https://stellar.expert/explorer/testnet/tx/c2e8db8a441c8625b4fd4fe46e2e39e4e1adad9f99c77db96b1f992f0b2cd1b4) |
| issuer revokes the holder's WLISTED role | [`3ad07ee1…`](https://stellar.expert/explorer/testnet/tx/3ad07ee1ebf354b4edecd4235341c7652afa3c63b170f633afec4e48d193208f) |
| holder's exit, sent now: refused on chain | [`45e36bbb…`](https://stellar.expert/explorer/testnet/tx/45e36bbbbe3601fa58b0fa9f9ca3eb0170139aa47a1f7ab1552e83466d836816) |
| issuer approves the holder again | [`e0a2c59d…`](https://stellar.expert/explorer/testnet/tx/e0a2c59de2c9daf8e5c011318baa1d986ae1e4d14c477ce8d5bbbcb631c02ffe) |
| holder sells 5,000.00 dEON to the vault (instant_exit) | [`9f99b701…`](https://stellar.expert/explorer/testnet/tx/9f99b701b119ed740f47fac6e502377d7e4b664af33a8c3565fced7010f6d402) |
| keeper sends the vault's dEON to the issuer (submit_redemptions → token.redeem) | [`47ee5f5c…`](https://stellar.expert/explorer/testnet/tx/47ee5f5ced2c41e985ac62a6856918280c4754a349f256b50a29e1d971ab9e82) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`c1539700…`](https://stellar.expert/explorer/testnet/tx/c1539700b5add9b482d2317d9e6b8ae50645a899e0409bd1d43cfc69a28c64bc) |
| issuer takes 5,100.835 ctEUR from the faucet | [`0e7da599…`](https://stellar.expert/explorer/testnet/tx/0e7da59901b1fe222855622013f0d9833d033b75f67fe9fa482253dc96d9ad63) |
| issuer pays the redemption: a plain transfer of 5,100.835 ctEUR to the adapter | [`787224ca…`](https://stellar.expert/explorer/testnet/tx/787224cab92d8965eda0e4d484aea5223a01cd0dd743869102dd53061e795f89) |
| keeper passes the payment on to the vault (settle) | [`4592224d…`](https://stellar.expert/explorer/testnet/tx/4592224dd6eee6b22400906043e15885025c096b46834340ab18f1dc5a373471) |
| LP redeems all its spLP | [`65080b62…`](https://stellar.expert/explorer/testnet/tx/65080b62e2a333002b0d123f54cd65227f631cdc3632996132abfd6cc23a5785) |

### The official demo from a fresh clone

`git clone --depth 1` of commit `4a0b468` into an empty folder, `npm install` (90 s), then `npm run demo` with Node 26.13.1 and no `.env`: 38 transactions in 274 s, exit code 0. `npm test` in the same clone: exit code 0. Vault of that run: [`CCU6X2U4O4WWDEKNESGDJJDON26RCIJUNWM2CZYIMGEUKVMDJW2B4DFA`](https://stellar.expert/explorer/testnet/contract/CCU6X2U4O4WWDEKNESGDJJDON26RCIJUNWM2CZYIMGEUKVMDJW2B4DFA).

| Step | Transaction |
|---|---|
| holder's exit, sent after the issuer removed the holder: refused on chain | [`07e235eb…`](https://stellar.expert/explorer/testnet/tx/07e235eb3269d54ec53d4a778a4a99e897dbbb7fc44e6c3f14aa4c958c4e0146) |
| holder sells 5,000 dEON to the vault (`instant_exit`) | [`276c5316…`](https://stellar.expert/explorer/testnet/tx/276c53162e4d4b766a3fcbf389c5cbf65a42aae7ac2680e17e5efbda74b1db9e) |
| keeper passes the payment on to the vault (`settle`) | [`2ff75ccb…`](https://stellar.expert/explorer/testnet/tx/2ff75ccb48abfd1607494fe2f8ce6b8256c8164444fedd75ff61babba9bff692) |
| LP redeems all its spLP | [`0e085840…`](https://stellar.expert/explorer/testnet/tx/0e0858408e20d9e112ebb690f3b330038f53ead352f2c01f3b1286f4562d8fbf) |

## Testnet: the web app with two funds (2026-12-22)

From a local build of the app with a new demo account (`GDZSFFFYVAF43EWGD34Q4KIDPRF5XU5XHEOZNP36IL4IJ6RDMHA3ZWBA`), on the long-lived vaults. The dEON redemption was finished from the page alone: neither the keeper key nor an issuer key signed anything.

| Step | Transaction |
|---|---|
| dEON: get 10,000 dEON (`operator.join`) | [`c11809fb…`](https://stellar.expert/explorer/testnet/tx/c11809fb6287ed44b88144c13d40526205287c4cd2953b8e319b14ef722922bc) |
| dEON: sell 10,000 dEON, receive 10,181.26 ctEUR | [`111f0bf8…`](https://stellar.expert/explorer/testnet/tx/111f0bf86c94a896411c2029646cc92dedafa3f56166baaa4ab27bfc9eed2d87) |
| dEON: send the vault's shares to the issuer (`submit_redemptions`, #2) | [`ec31a7ad…`](https://stellar.expert/explorer/testnet/tx/ec31a7ad7ff0d895f818841d1e3f76365d1c373dfa155fec09047e8d3c093c7c) |
| dEON: the simulated issuer burns the shares and pays (`operator.pay`, #2) | [`1ef9bfc4…`](https://stellar.expert/explorer/testnet/tx/1ef9bfc44f02f89021018c5d2968d8733a62bbdb6d6a4b43ceab300452ad4326) |
| dEON: collect the payment (`settle`, #2), 10,201.67 ctEUR | [`854b2e86…`](https://stellar.expert/explorer/testnet/tx/854b2e861a14e798a6fda448716b47faefe659d3e73917e9967191c88b4dd7e8) |
| dOVN: verify me (simulated KYC) | [`91a890c3…`](https://stellar.expert/explorer/testnet/tx/91a890c32f6f2da1cf00e797168076970ad695754deda65a59103937f2bf360b) |
| dOVN: 10,000 tUSD from the faucet | [`dfe305f6…`](https://stellar.expert/explorer/testnet/tx/dfe305f6174cd81c9374c68ab4abf875ec4e3eb460c3ef3b7857e062ab730116) |
| dOVN: subscribe 10,000 tUSD at the desk | [`785f72d1…`](https://stellar.expert/explorer/testnet/tx/785f72d1de2eeaa26b3a9b79bb9c8632ddb8c883e07c8befa1fb4c27fcb0c434) |
| dOVN: sell 100 dOVN | [`b4ee57c4…`](https://stellar.expert/explorer/testnet/tx/b4ee57c4b4d0ba8f0cc665af080ded02d5bc26611eaf65b0600421921b16d467) |
| dOVN: send the vault's shares to the desk (#4, 47.23 dOVN: the rest of the daily gate) | [`e83f08c8…`](https://stellar.expert/explorer/testnet/tx/e83f08c8b98a263809bde428ca1cb1fb5f9c610add0998898219503e93e263e2) |
| dEON: LP deposit of 500 ctEUR | [`489398e3…`](https://stellar.expert/explorer/testnet/tx/489398e39f2e2ffa6ad8f60c7451a574545401f0f62c0d8ff1ef804d4d8fa9dc) |

### Pay from the fund, in the web app (2026-12-22)

From a local build, on the live `fund-pay` and dEON vault. The accounts are those the page creates for its demo company; the platform signs the fee-bump.

| Step | Transaction |
|---|---|
| Company pays 500 ctEUR, network fee 28.53 XLM | [`9643fe27…`](https://stellar.expert/explorer/testnet/tx/9643fe270c2fd9c364afadce64064194ec2808e048d0e7f570610af8f1947502) |
| The same company pays a second invoice of 500 ctEUR, network fee 11.78 XLM | [`aa8fda77…`](https://stellar.expert/explorer/testnet/tx/aa8fda77ec5eefea9cb65b69d9e7d6b64b04b98277f705c1f56033fd32f0e971) |
| Browser test: another company pays 123.45 ctEUR | [`299c9a70…`](https://stellar.expert/explorer/testnet/tx/299c9a70d5532283b543973d34e122e3b70e49fa8293f64509092f72fe16207f) |
| Browser test, before a fix: **failed**, nothing moved | [`c5ee7283…`](https://stellar.expert/explorer/testnet/tx/c5ee728399e7b94fafb392e7c502c7819f0db37a53b1a157d18e6584a7bce1e1) |

The failed one is a payment sent while another visitor was selling to the same vault: the vault's data had grown by 72 bytes since the simulation, more than the transaction had reserved. The app now simulates and sends once more after such a failure.

## Testnet: long-lived deployment (2026-12-15; new vault and reference NAV feed on 2026-12-21)

Made by `npm run deploy` and recorded in [`deployments/testnet.json`](../deployments/testnet.json). The web app and the keeper use it.

- Admin of every contract and simulated issuer (NAV publisher, tUSD minter): `GC4LZSEML34ICUVREAZ3V442DU7K7Z7BQNKTMEBSSOXCUNN4U3T2GJLJ` (testnet only).
- Settings: settlement delay 60 s (T+1 compressed for testnet), daily gate 10% of the fund supply, `self_verify` on (anyone can join the simulated KYC allowlist), vault fee 0.20%, NAV at most 7 days old (26 h until 2026-12-21, [decision 0008](decisions/0008-live-nav-age.md)), within 0.5% of the previous one and (since 2026-12-21) within 0.10% of the reference NAV feed, caps 50,000 / 100,000 / 250,000 tUSD (per exit, per holder per day, per vault per day).

| Contract | ID | Wasm hash |
|---|---|---|
| `mock-kyc` | [`CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB`](https://stellar.expert/explorer/testnet/contract/CD64DS7PHJKQS4PS5FV5CW2LZGNM3PVQYBUX6UBFVL5472V35DNRYKZB) | `68f6cd3a909cbdbc5fd73f2073dccce596a7bcdcb47db99ea71ce3cdce79eb89` |
| `mock-compliance` | [`CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2`](https://stellar.expert/explorer/testnet/contract/CBECQQO4INYZCP5LGTUHWFI65QJLAB2GOIDWQEWW7Z5YJV3NPK3UBMD2) | `5f571831cc486dcf3430292b009005ae50be20c643cdadf5900b3f8568ace816` |
| `mock-fund (dOVN)` | [`CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ`](https://stellar.expert/explorer/testnet/contract/CCJRGYEYN4DPMKJKBJCIN2FQ5KJFOP5Y4HN2J4FYEHCEXJGGB7IALQRJ) | `01f11f9d77a0cb873203e5f9ae75c7b8f193e49f94780b87b156d91ea9b83aaf` |
| `nav-oracle` (the fund's NAV feed) | [`CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G`](https://stellar.expert/explorer/testnet/contract/CDADI3RVTVV7ICC6E5SVBM5TRGF4OCVVI2DFJC7PSPDVXQM7IW5QFK2G) | `0e98efbd6a4e25d668e590be10e192013b7f361585495c45d8c4ef1b272ff815` |
| `nav-oracle` (reference NAV feed, 2026-12-21) | [`CAGL3BMDCXKZZR44PFN2CNRSKY55FBURVFEN2YNCTY63EMEKOEVXME63`](https://stellar.expert/explorer/testnet/contract/CAGL3BMDCXKZZR44PFN2CNRSKY55FBURVFEN2YNCTY63EMEKOEVXME63) | `0e98efbd6a4e25d668e590be10e192013b7f361585495c45d8c4ef1b272ff815` |
| `test-usd (tUSD)` | [`CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX`](https://stellar.expert/explorer/testnet/contract/CABAPDQR3ELMLIZA6YYSVNNV7B7LHYFHC2KBKZXEFEOQKDMSEVLJAQPX) | `99dad24499afcb143a102b678c80f465f6d02edcc4c26409a45e7482c547963c` |
| `redemption-desk` | [`CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE`](https://stellar.expert/explorer/testnet/contract/CBPNKYWK7U5NWDE4BGTXBV2PUM33S4GLH5IX3FFANKESQDPUT2VFL3SE) | `7c62e3d59e5760e665ce03eb93f05c7a0df59ba4bb98cb0b39e9b6e551476034` |
| `spillway-vault` (2026-12-21) | [`CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN`](https://stellar.expert/explorer/testnet/contract/CCLHVMUCAPCCOXJOXF3KLA2CPYXYQMVXU4O3B2JPA7TOTB5JDT34X6EN) | `23542494c55e0b1fbde8791a182842fe1680ae78ed269e19a3b74a873b32a399` |

The first vault (2026-12-15), `CDFQK3FIAUMYTAPJXYTW2QS5XF45TFQCD4HZLQGHUDIXJISSTSI2MJFN` (Wasm `70a5ed97…`), is retired: it stays on testnet with its balances, but the web app and the keeper no longer use it. Its transactions below are kept as evidence of the first runs.

Transactions of 2026-12-15 (`mock_compliance` and `mock_fund` Wasm were already uploaded by the first test on testnet, at the end of this page, with the same hashes):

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

### New vault: custodial payouts and a second NAV source (2026-12-21)

The vault's Wasm changed ([decision 0007](decisions/0007-custodial-payouts-and-second-nav-source.md)), so `npm run deploy` deployed a new vault and a second `nav-oracle` instance as the reference feed, and reused the other five contracts. The new vault Wasm had already been uploaded by a `npm run demo` run of the same code (upload [`cd15fd6e…`](https://stellar.expert/explorer/testnet/tx/cd15fd6e3c7f7214f43f95375385052a8dfe05d7ff5dedd9f2821dd5fd910e75)); uploads are by content hash, so the deployer reused it.

| Step | Transaction |
|---|---|
| deploy nav-reference (the reference feed) | [`3a88900a…`](https://stellar.expert/explorer/testnet/tx/3a88900a6195c329191c3461edf48cd07c940ceee624f2a5138ac85767bd0058) |
| deploy spillway-vault | [`7372b9bd…`](https://stellar.expert/explorer/testnet/tx/7372b9bd80a926d061418fa876929f76dd954f0eecfc8759aeb1078ce09a3ad5) |
| kyc.set_verified(vault) | [`f40d0e67…`](https://stellar.expert/explorer/testnet/tx/f40d0e679d1a03cea8e2245dc7bc6e79ef9c625500d8e16806817c310bd7ff01) |
| reference.publish(NAV 1.0006824), the fund feed's latest NAV | [`3c330e86…`](https://stellar.expert/explorer/testnet/tx/3c330e86377d208cf7b38867c8baac29d476a51645e2642de81619931a38e115) |
| vault.set_reference_feed(reference) | [`6c42c66d…`](https://stellar.expert/explorer/testnet/tx/6c42c66da9843b0080e70cbc98f8a6737f9901a2831a6071ce078b2bd297c7ba) |
| reference.grant_role(keeper, publisher) | [`ff784310…`](https://stellar.expert/explorer/testnet/tx/ff7843101c7e590bba72979e3d7d7ac937e80c897717c1d5c41d37e5d583ebf8) |
| keeper: oracle.publish_accrued (NAV 1.0007230) | [`fcb43235…`](https://stellar.expert/explorer/testnet/tx/fcb432354d81cd19d03ea931044a3417f9e354d10a5734524017e18f34cba208) |

Then from the web app on a local dev server, with the same demo account as in the first run of the web app below (`GDVGY5W34V34PXIVXDXL4O4TFFU54DWVHHY5D5HFFY2MVOJXOOSDJY23`), on the new vault:

| Step | Transaction |
|---|---|
| Get 10,000 test tUSD (faucet) | [`3f6a875f…`](https://stellar.expert/explorer/testnet/tx/3f6a875f41f5f4388fc68df4aabad75390fcce15f56b8079f50d06774f0b53fd) |
| Get 10,000 test tUSD (faucet) | [`e5935c6b…`](https://stellar.expert/explorer/testnet/tx/e5935c6b45aa8772d9a856760cc44745a5fda9e9fde730a145cc9ca598d02e9a) |
| LP deposit: 20,000 tUSD | [`b6db1252…`](https://stellar.expert/explorer/testnet/tx/b6db1252a3f4c4e4335e641687191fcf753c29d71676c4ccb4b57eebfe45c1ea) |
| Instant exit: 1,000 dOVN → 998.72 tUSD (NAV 1.0007230, fee 2.00) | [`f3eea6d4…`](https://stellar.expert/explorer/testnet/tx/f3eea6d4a862ef48fbe9ad5e6be737cc55534763b0d64e9a05ce346bfaafaa82) |
| Instant exit to sub-account 1042: 500 dOVN → 499.36 tUSD, paid to the muxed address `M…` of the same account | [`a77f28c5…`](https://stellar.expert/explorer/testnet/tx/a77f28c57437a927e1c240ee2e72abc147a75892abca236304180117a13186d9) |

### Live NAV age limit (2026-12-21)

GitHub ran the keeper's 30-minute schedule only once in the first 15 hours, so `npm run deploy` now sets the long-lived vault's `max_nav_age` to 7 days, the contract's upper bound ([decision 0008](decisions/0008-live-nav-age.md)). Same vault: only the parameter changed.

| Step | Transaction |
|---|---|
| vault.set_params(max_nav_age 604800) | [`f7b8506e…`](https://stellar.expert/explorer/testnet/tx/f7b8506ef40fbe3506457a0cf9e8436b05217c4ba44f05300082aece95249c60) |
| keeper: oracle.publish_accrued (NAV 1.0007267) | [`a65de698…`](https://stellar.expert/explorer/testnet/tx/a65de698cdf9c04624e3eac3ae72bcdd602b0b9d29637e2be385107a299572d7) |
| keeper: reference.publish_accrued (NAV 1.0006862) | [`4b362ca0…`](https://stellar.expert/explorer/testnet/tx/4b362ca0bc3141eff64a92eef8e3c38157eaf8962694a276e421afa05f8b0cec) |

### Keeper (2026-12-21)

`npm run deploy` gave the oracle's `publisher` role, and nothing else, to a dedicated keeper key, `GA5MG5XV2PP34WTQBSR7LL2PIUU4AXTLO2WWE5TIFSAUJQ3623YTWNMN` (testnet only), so the NAV can be kept fresh from CI without the admin key. `npm run keeper` (scheduled by [`.github/workflows/keeper.yml`](../.github/workflows/keeper.yml)) publishes the next simulated NAV, settles mature redemptions and sends the vault's fund shares to the desk.

| Step | Transaction |
|---|---|
| oracle.grant_role(keeper, publisher) | [`2bef707d…`](https://stellar.expert/explorer/testnet/tx/2bef707dc6ed29c38ce2b58e9d9dcb821942e212ab8f185ca9fd71ad30eac69d) |
| keeper: publish_accrued (NAV 1.0000000 → 1.0006540 after 6 days at 4%) | [`4dd94550…`](https://stellar.expert/explorer/testnet/tx/4dd9455052fd7a5191e038428f998749b36699cc54cd6602c81174296c8d4636) |
| keeper: publish_accrued (NAV 1.0006552) | [`fdb1b6f3…`](https://stellar.expert/explorer/testnet/tx/fdb1b6f39bf93dadea912099e4dd2be3a72118f0978b02459827a43c0edbe232) |
| keeper: vault.settle(#1), 999.3464274 dOVN redeemed for 1,000.0011991 tUSD | [`9a596bda…`](https://stellar.expert/explorer/testnet/tx/9a596bdac5514c94ee2ad6f1fdd626a19b51587efeaa5eda344c0c197f76d3a4) |

### First run of the web app (2026-12-21)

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

### Live web app on GitHub Pages (2026-12-21)

From https://w0lfyo.github.io/spillway/ with a fresh demo account, on the long-lived deployment:

| Step | Transaction |
|---|---|
| Get 10,000 test tUSD (faucet) | [`f1d27fa3…`](https://stellar.expert/explorer/testnet/tx/f1d27fa3578ac4076cddb7affc903202d4b281ccb984a3c2d1d4e083bf6dcacd) |
| LP deposit: 5,000 tUSD | [`2d8da997…`](https://stellar.expert/explorer/testnet/tx/2d8da997d46299e1a9701a1468411204f0362009cd5589e0af35417dd2b47c7f) |
| Verify me (simulated KYC) | [`87e09993…`](https://stellar.expert/explorer/testnet/tx/87e09993f32cced4fbafa4772d04e857e4a7a02b80ab5d865bfb68276187f7d8) |
| Get 10,000 test tUSD (faucet) | [`4069825f…`](https://stellar.expert/explorer/testnet/tx/4069825f25c96114b9cebe760e169b5958fd2b17081788d3fc358fc91f8fd2b1) |
| Subscribe 10,000 tUSD at the desk | [`0484774b…`](https://stellar.expert/explorer/testnet/tx/0484774bf58e47088b814fd82d965aa513e28bd384b1ba07e3f9cc3787bb7212) |
| Instant exit: 3,000 dOVN | [`7d53faac…`](https://stellar.expert/explorer/testnet/tx/7d53faac041081df525f6f8b23df0b0c34200331a2940ac892f1c58a215cc09b) |

### Full redemption cycles on the live vault (2026-12-22)

The desk's daily gate (10% of the fund's supply, counted from 00:00 UTC) was used up on 2026-12-21, so 3,700 dOVN waited in the vault. When the gate reset, they were sent with the web app's "Run keeper" button, from the demo account of our own test session (`GCBIEYWT5KRPVEOR47HIGNQM45T7DM7R3I6RHVBCOWESHDUQ7I7IWLS2`), which has no role on any contract: anyone may do this. The keeper then collected the money:

| Step | Transaction |
|---|---|
| web app, demo account: vault.submit_redemptions (#2), 3,700 dOVN | [`d3e6e777…`](https://stellar.expert/explorer/testnet/tx/d3e6e7778e3437eb66bbd7c44b66dfbb76fd1fc2a43e65b8e8b33ab15b43e99e) |
| keeper: vault.settle(#2), 3,702.8290200 tUSD received | [`2ad86263…`](https://stellar.expert/explorer/testnet/tx/2ad86263a31674790a45bf24dcf5c516949c98460bcbcc87b74bee1b120c942a) |

Since 2026-12-22 one keeper run does the whole cycle. Checked with an exit made in the web app:

| Step | Transaction |
|---|---|
| web app: a demo account sells 150 dOVN (instant_exit) | [`2381c0d2…`](https://stellar.expert/explorer/testnet/tx/2381c0d26abda63baf24f3f6fa2bd05ebe6adf21ccb9c3623f1d7f6fded63a1f) |
| keeper: vault.submit_redemptions (#3) | [`06cfd7ff…`](https://stellar.expert/explorer/testnet/tx/06cfd7ff7b0523f19a72e723aceac98f56b8409e8a79603975f259f1bbad27a2) |
| keeper, one minute later: oracle.publish_accrued (NAV 1.0007653) | [`1c90bc1d…`](https://stellar.expert/explorer/testnet/tx/1c90bc1de4b7e81c997e59c3b28d8a383cd08f63ddd01b3c3e2cd4e993f267a8) |
| keeper: reference.publish_accrued (NAV 1.0007248) | [`813fdda0…`](https://stellar.expert/explorer/testnet/tx/813fdda0ea4c715e559b28c36ff50f71d8dff729392a3b6c6d7f7d0041f00fef) |
| keeper: vault.settle(#3), 150.1147950 tUSD received | [`ce82f726…`](https://stellar.expert/explorer/testnet/tx/ce82f726980e5fe9d7c2db29f7aefb8ee42752ab1f92787e54d17080928a578b) |

## Testnet: long-lived classic-asset deployment (2026-12-22)

Made by the same `npm run deploy`, next to the deployment above, and recorded in the `classic` section of [`deployments/testnet.json`](../deployments/testnet.json). It runs the builds of that day (the vault and desk are kept in [`deployments/wasm/v2`](../deployments/wasm/v2)), has the same admin and settings, and uses the same two NAV feeds. The keeper serves it; the web app does not use it. The run sent nothing to the dOVN vault and desk ("already deployed").

- `dGOV` (fund share, simulated) issuer: `GBU5WSW2HDDUGDR7AY3E6KWPGGEBTWENKNOTZ5W7EZQ2LIVHKE5KVUIH`, flags `AUTH_REQUIRED`, `AUTH_REVOCABLE`, `AUTH_CLAWBACK_ENABLED`.
- `ctUSD` (stablecoin, simulated) issuer: `GDGVJ4LM66JSQTDTH6O3RIRT3I5C6OT6SVFXTOZMQ2JGEP73FUUCEG6G`.
- Both issuer accounts are locked (master key weight 0): only the desk can issue dGOV and only the faucet can issue ctUSD.

| Contract | ID | Wasm hash |
|---|---|---|
| dGOV Stellar Asset Contract | [`CD34KOCIOEJFSJJJNNWJNBW73IYPWHIVMFFBOEP7LDO7FIUX6OORDVAF`](https://stellar.expert/explorer/testnet/contract/CD34KOCIOEJFSJJJNNWJNBW73IYPWHIVMFFBOEP7LDO7FIUX6OORDVAF) | built into Stellar |
| ctUSD Stellar Asset Contract | [`CALS6LKDRYL43M3AD47ZMZBCHVPOKILIB3HHVMQROMS6RH3QEX2X77EA`](https://stellar.expert/explorer/testnet/contract/CALS6LKDRYL43M3AD47ZMZBCHVPOKILIB3HHVMQROMS6RH3QEX2X77EA) | built into Stellar |
| `sac-faucet` | [`CCYVIPBRNHJCMZBMCMBH4MWVNIM7DZTQ6YW5UEIVGXN5P5NCSF6N4YZR`](https://stellar.expert/explorer/testnet/contract/CCYVIPBRNHJCMZBMCMBH4MWVNIM7DZTQ6YW5UEIVGXN5P5NCSF6N4YZR) | `772321555d78a8cd749df7d0fbaeb6699f1d4f780304e88eec7a97ae23acd322` |
| `redemption-desk` | [`CB7B4Z6T2HQ7HEZJ3N24ZQYLIYXNU4QVJUDW55CZVGXD6EKTKNDDGZKI`](https://stellar.expert/explorer/testnet/contract/CB7B4Z6T2HQ7HEZJ3N24ZQYLIYXNU4QVJUDW55CZVGXD6EKTKNDDGZKI) | `4c541e2e709685cec76797338143d8a54d5ac6dc4fc4d2ff3640cb301c5d3b3e` |
| `spillway-vault` | [`CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU`](https://stellar.expert/explorer/testnet/contract/CDIJYN5BMO5NGVCIYI7HJKCPG2PM7G5ONHP72TKWSPYTJCAUHJSX66QU) | `7b9c669b1ab892b1d6aa913069a26e38ea9518458d2fbacb94eb6bd673dcc5f9` |

The Wasm of the desk, vault and faucet was uploaded by demo runs just before: `redemption_desk.wasm` [`37dfb22e…`](https://stellar.expert/explorer/testnet/tx/37dfb22e7f62fb9a9f17caa5e100fa22f40fadd7e147955c83be9362a8ec0153), `spillway_vault.wasm` [`596104d8…`](https://stellar.expert/explorer/testnet/tx/596104d82f0437f523bf41f5152d6fb937709e37acb07db5869c3f9443c7f2e9), `sac_faucet.wasm` [`d8d6e23d…`](https://stellar.expert/explorer/testnet/tx/d8d6e23d491bfbf77f9b5f5c67353cf8c36985bba24f0f510ad4e456673b3943).

| Step | Transaction |
|---|---|
| dGOV issuer sets AUTH_REQUIRED, AUTH_REVOCABLE and AUTH_CLAWBACK_ENABLED | [`69a76a38…`](https://stellar.expert/explorer/testnet/tx/69a76a38aec3a9c401dc5804f2d05642ad3dc3299a3d7bd84d665b71780e4ad3) |
| deploy the dGOV Stellar Asset Contract | [`ce45e4ed…`](https://stellar.expert/explorer/testnet/tx/ce45e4edd8ee38e7d28ef9bb4a401bec4b4c89052aafd645d3af851e448edd9f) |
| deploy the ctUSD Stellar Asset Contract | [`1da93a9a…`](https://stellar.expert/explorer/testnet/tx/1da93a9a4d95e1289a13ce252868991187cc46244e88076d1624cf9167ee4f37) |
| deploy sac-faucet | [`8f2710ef…`](https://stellar.expert/explorer/testnet/tx/8f2710efa0d006fc7be25a9f96b7388f728633b98b893e3e11fbf4ad55c2dab2) |
| deploy redemption-desk | [`5e71a845…`](https://stellar.expert/explorer/testnet/tx/5e71a845d1da6b8469f9af0f99fda82e5814d974d461db7b136fbd720e7a0bf3) |
| deploy spillway-vault | [`00031f4a…`](https://stellar.expert/explorer/testnet/tx/00031f4a6110f244007661092267f3a880fd5a59ae82f97fa1f94b8ac96c781f) |
| dGOV issuer makes the redemption desk the asset's admin | [`27421650…`](https://stellar.expert/explorer/testnet/tx/27421650fe17a8c2b462c10c3baa9e0490a014e97af8fa6b90770f8ae0a96e19) |
| dGOV issuer locks its account (master key weight 0) | [`8a44991f…`](https://stellar.expert/explorer/testnet/tx/8a44991f38a29216baf48c72f72ea92e8a551eff15e9d9ab56dbb42ac7fd9bc4) |
| ctUSD issuer makes the faucet the asset's admin | [`9c0aca7c…`](https://stellar.expert/explorer/testnet/tx/9c0aca7c0c0bdd8838e699dfa900b56ac78b4058abe814beac96a486ba28b7b0) |
| ctUSD issuer locks its account (master key weight 0) | [`d9ec42a0…`](https://stellar.expert/explorer/testnet/tx/d9ec42a0302972267f8a1d7409aab782256df8697d01795b40f844b950f21bc3) |
| desk.set_holder_authorized(desk) | [`e002bd20…`](https://stellar.expert/explorer/testnet/tx/e002bd206d8f787d7fe93b6f40967f496e2b4c8bcc28b2ccbfb771ecba4021c8) |
| desk.set_holder_authorized(vault) | [`06a0c4cc…`](https://stellar.expert/explorer/testnet/tx/06a0c4cc395205c0dd15eac46363ca7d3b4417b831f01e3ea3a63eac9bb04d3c) |
| oracle.publish(NAV 1.0000000) | [`b8ae0a2f…`](https://stellar.expert/explorer/testnet/tx/b8ae0a2fb9ab3b87c09193118d8cdc138c8a1cf4895e6df06b8aaaba19d4b4c2) |
| reference.publish(NAV 1.0000000) | [`14f7be63…`](https://stellar.expert/explorer/testnet/tx/14f7be63e45ed8e539d684524d97838bb0a4f9e52fb630552f979a0d81b2a590) |
| vault.set_reference_feed(reference) | [`494bd187…`](https://stellar.expert/explorer/testnet/tx/494bd1872e411dfad802356373a87433ae7e557dbb57b2da18c72631428ef3d6) |
| desk.set_self_authorize_enabled(true) | [`aeae8d65…`](https://stellar.expert/explorer/testnet/tx/aeae8d65c82ffdbd6488ea2ad8ca9db27cebe5089d4090b84ea151d8c00bf199) |
| vault.set_params(max_nav_age 604800) | [`c6c6be64…`](https://stellar.expert/explorer/testnet/tx/c6c6be6436a697906954deca6ef7d71e289fb5b5545c447a5c3a3b7437f01703) |

**First use of this vault** (2026-12-22, throwaway accounts, then `npm run keeper` twice): the vault bought 1,000 dGOV for 998 ctUSD, and the desk paid 1,000.0003 ctUSD for them.

| Step | Transaction |
|---|---|
| LP takes 10,000 ctUSD from the faucet | [`e23ba8be…`](https://stellar.expert/explorer/testnet/tx/e23ba8be2e20f2c398bbbad3859d4906c1383a794d0031bf80352d8135f3e66e) |
| LP deposits 10,000 ctUSD | [`0bfa179a…`](https://stellar.expert/explorer/testnet/tx/0bfa179ab52d789ce491a90bf8345e30e3b774d7bc49d1895bf842bc59d77ebd) |
| holder takes 20,000 ctUSD from the faucet | [`80df1db9…`](https://stellar.expert/explorer/testnet/tx/80df1db92582a07b71340b4ee286845bedb0dd011bdebd5ce5af45c2abff5edd) |
| holder is approved (self_authorize) | [`c8931bac…`](https://stellar.expert/explorer/testnet/tx/c8931bac2f5768d166670fed02307481201247b048b710afaae7fbd02a4273b6) |
| holder subscribes 20,000 ctUSD | [`86052d3a…`](https://stellar.expert/explorer/testnet/tx/86052d3aa5bdfd8de76965fa5ad1b601a8b229c235fc49a1da6982d7f4cc5b71) |
| holder sells 1,000 dGOV (instant_exit) | [`87e92292…`](https://stellar.expert/explorer/testnet/tx/87e92292fb510a0e99553c4f73b726c6201a76d8c7346ad2a7bd32ceb07a794f) |
| keeper: vault.submit_redemptions | [`642e8ebb…`](https://stellar.expert/explorer/testnet/tx/642e8ebb7efee93375d3668416311f24a33e55433938fa69abaa4dd0589b5e60) |
| keeper: oracle.publish_accrued(dGOV, 4% a year) | [`f774b7ac…`](https://stellar.expert/explorer/testnet/tx/f774b7acf4bb98cb8562f1bf8a21803843b22130a5ad45af73b999bd03c5285a) |
| keeper: reference.publish_accrued(dGOV, 4% a year) | [`b6c54285…`](https://stellar.expert/explorer/testnet/tx/b6c54285ee7fa3057ff57f6637000e3c54cfa17a9cbd29ca8a3dcfce9849fe97) |
| keeper: vault.settle(#1) | [`8f342a26…`](https://stellar.expert/explorer/testnet/tx/8f342a26902709ca43773c0d007f4231d86f12e9e724cab8386698121c310f70) |

## Testnet: long-lived Spiko-type deployment (2026-12-22)

**Its adapter, vault, `fund-pay` and operator were [replaced](#testnet-new-deon-vault-with-the-corrected-adapter-2026-12-22-2202-utc) the same day at 22:02 UTC.** The records of the live dEON vault before that hour are those of the contracts below.

Made by `npm run deploy` next to the two others, which it left as they were. The fund `dEON` is ours and has no assets, but its three contracts run the bytecode of eurSAFO, and its NAV is eurSAFO's official one: the keeper copies it from Spiko's feed on Arbitrum One to the fund's feed, and from Chainlink's on Ethereum to the reference feed, the first time it runs after they publish a new one: that can be many hours later. One keeper key signs both copies. The issuer's operator is a contract, [`mock-operator`](../contracts/mock-operator): anyone can become a holder with 10,000 test shares (`join`) and have a due redemption burned and paid (`pay`). Settlement delay 60 s, payment tolerance 0.50%, vault settings as the dOVN vault. Not affiliated with Spiko.

| Contract | ID | Wasm hash |
|---|---|---|
| Spiko's permission manager bytecode | [`CBBQGS2YIYEBGDUNET7MNFETPGG7WM7YJPIJCFUSCK7UTD3NJJRBYOCL`](https://stellar.expert/explorer/testnet/contract/CBBQGS2YIYEBGDUNET7MNFETPGG7WM7YJPIJCFUSCK7UTD3NJJRBYOCL) | `f4de70f678124ba1f17642e07b7a06355deb468e0df573b8897269258fb0ff1a` |
| Spiko's token bytecode (`dEON`) | [`CCU4WFVTV75DEKIBZHAQMQ7W7RIFIMY3ESBGE32REOELQKHBVTTCB6KG`](https://stellar.expert/explorer/testnet/contract/CCU4WFVTV75DEKIBZHAQMQ7W7RIFIMY3ESBGE32REOELQKHBVTTCB6KG) | `83bf0a7fbe1502271f2e14d2a5a46c9cde1aa213be97616bd7c6b102b342692f` |
| Spiko's redemption bytecode | [`CAYYTKRUIQ5XCIY5FQBIH2XVKD2WRQPB4RL7NLW3IC4LNOMV4X3WCCGN`](https://stellar.expert/explorer/testnet/contract/CAYYTKRUIQ5XCIY5FQBIH2XVKD2WRQPB4RL7NLW3IC4LNOMV4X3WCCGN) | `ebad9a30db7f22f11743c9857b86ba1784600f71fb4dae5236f5139d3e465e59` |
| `ctEUR` (Stellar Asset Contract) | [`CAKY2QR574FMDKDKJBLZT6HXC7UAWCUTBW25LSK4QIWWBKV3XGZGGYU2`](https://stellar.expert/explorer/testnet/contract/CAKY2QR574FMDKDKJBLZT6HXC7UAWCUTBW25LSK4QIWWBKV3XGZGGYU2) | built into Stellar |
| `nav-oracle` (the fund's NAV feed, copies Spiko's) | [`CDAE4ICBHUJKZ3NOHYNBTKRYDMWBMSTM3JFK4NTTFOB2UFUJ2UE2YD52`](https://stellar.expert/explorer/testnet/contract/CDAE4ICBHUJKZ3NOHYNBTKRYDMWBMSTM3JFK4NTTFOB2UFUJ2UE2YD52) | `0e98efbd6a4e25d668e590be10e192013b7f361585495c45d8c4ef1b272ff815` |
| `nav-oracle` (reference feed, copies Chainlink's) | [`CBIPIHGBRVIS5RXWYVPQZIGFFCH7GRSOWMIRGDZGBEO7HZSCFEFPAYB4`](https://stellar.expert/explorer/testnet/contract/CBIPIHGBRVIS5RXWYVPQZIGFFCH7GRSOWMIRGDZGBEO7HZSCFEFPAYB4) | `0e98efbd6a4e25d668e590be10e192013b7f361585495c45d8c4ef1b272ff815` |
| `sac-faucet` | [`CCBJUKWIAMI66N5EUSSE36BNZCMWWQKQLTB2HP5YW6OMXQCXE2WWXW7Y`](https://stellar.expert/explorer/testnet/contract/CCBJUKWIAMI66N5EUSSE36BNZCMWWQKQLTB2HP5YW6OMXQCXE2WWXW7Y) | `772321555d78a8cd749df7d0fbaeb6699f1d4f780304e88eec7a97ae23acd322` |
| `spiko-adapter` | [`CDOXV4QSPJTZKWQUSRDEPVGEBJNXLEAA5VZ7UVUIJ3MPW5EZ3XPUO4AG`](https://stellar.expert/explorer/testnet/contract/CDOXV4QSPJTZKWQUSRDEPVGEBJNXLEAA5VZ7UVUIJ3MPW5EZ3XPUO4AG) | `d9dcc1c1c005f70ce605f29f2d4292641a5c6cfe602a079b23b15cf24ca75d70` |
| `spillway-vault` | [`CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM`](https://stellar.expert/explorer/testnet/contract/CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM) | `8bb51e9e69e411666b2c86c0ad79e2ac8d5d7afbaee9054183a46ac3ff57e1c3` |
| `fund-pay` (added later the same day) | [`CBYN24DLCFTBP7PE3CMM44ZM5ZLUJG7GGA3GJI7FGBKLDFC4MPE2PH7X`](https://stellar.expert/explorer/testnet/contract/CBYN24DLCFTBP7PE3CMM44ZM5ZLUJG7GGA3GJI7FGBKLDFC4MPE2PH7X) | `a5d6101b1610b93e954f987888a060c50fc813e9634b385c725ffe0a6420fa1d` |
| `mock-operator` | [`CA73GHGWYKXJH3NLRBHDUZACLHHGCBPYKNBXTYY3YIT36V7ML6QE3MWV`](https://stellar.expert/explorer/testnet/contract/CA73GHGWYKXJH3NLRBHDUZACLHHGCBPYKNBXTYY3YIT36V7ML6QE3MWV) | `485e422bcfc0cf8db21afa40ad9b8dfc1eb67d7e97221bf30dcdf23db7b5f961` |

| Step | Transaction |
|---|---|
| upload mock_operator.wasm | [`529039c8…`](https://stellar.expert/explorer/testnet/tx/529039c818406a6f29c93df1d866e543a9fea923f9700fbcf3f5f3fe27d3a3f0) |
| deploy Spiko's permission manager → CBBQGS2YIYEBGDUNET7MNFETPGG7WM7YJPIJCFUSCK7UTD3NJJRBYOCL | [`6a516507…`](https://stellar.expert/explorer/testnet/tx/6a516507da0019e0a5e0895fc7d14302bae76a3ffb51f0809b1e4da7fa0d0370) |
| deploy Spiko's fund token → CCU4WFVTV75DEKIBZHAQMQ7W7RIFIMY3ESBGE32REOELQKHBVTTCB6KG | [`59e04228…`](https://stellar.expert/explorer/testnet/tx/59e04228abd496b1d7a4b97406430c0148a3ec46838b265a418be23e240eb6eb) |
| deploy Spiko's redemption → CAYYTKRUIQ5XCIY5FQBIH2XVKD2WRQPB4RL7NLW3IC4LNOMV4X3WCCGN | [`d7b0327c…`](https://stellar.expert/explorer/testnet/tx/d7b0327cec0e815a61264662040bae0b7f0040872e20b7b1158cf8b82cd6fd13) |
| deploy the ctEUR Stellar Asset Contract → CAKY2QR574FMDKDKJBLZT6HXC7UAWCUTBW25LSK4QIWWBKV3XGZGGYU2 | [`62b04f34…`](https://stellar.expert/explorer/testnet/tx/62b04f340a8e44aefc130d362f218a74a82e29d761dcd217a80e573e12b13994) |
| deploy nav-oracle → CDAE4ICBHUJKZ3NOHYNBTKRYDMWBMSTM3JFK4NTTFOB2UFUJ2UE2YD52 | [`ada655c6…`](https://stellar.expert/explorer/testnet/tx/ada655c6daa02f256a0635280d73b79456c2fe6b6d7e5db1f9a2185a2b7229f1) |
| deploy nav-reference → CBIPIHGBRVIS5RXWYVPQZIGFFCH7GRSOWMIRGDZGBEO7HZSCFEFPAYB4 | [`8c38b94e…`](https://stellar.expert/explorer/testnet/tx/8c38b94ed1c78723f86d7f99cb5af529bdc7ec8bfcaff4849a8accfdf2f6df47) |
| deploy sac-faucet → CCBJUKWIAMI66N5EUSSE36BNZCMWWQKQLTB2HP5YW6OMXQCXE2WWXW7Y | [`900b9384…`](https://stellar.expert/explorer/testnet/tx/900b9384c492548c3c411fa0bb2cfbcb16de28a14a5362ee093c910e9d4e1e37) |
| deploy spiko-adapter → CDOXV4QSPJTZKWQUSRDEPVGEBJNXLEAA5VZ7UVUIJ3MPW5EZ3XPUO4AG | [`23cd9a50…`](https://stellar.expert/explorer/testnet/tx/23cd9a505dc50c66813cb0717346fb188067618ff85fa63d05843dbcc22c3672) |
| deploy spillway-vault → CCK4GDDUGO2TXCTZ6CQMND3JZ4M5VF5KCPZXLJGRG25TKQMZPJ33W7AM | [`11c2e392…`](https://stellar.expert/explorer/testnet/tx/11c2e3920f83177e02b70d15dddfd382ec51acdd3b3c7d12726eacb9ee4f8af1) |
| ctEUR issuer makes the faucet the asset's admin | [`0b37a62d…`](https://stellar.expert/explorer/testnet/tx/0b37a62dc0fc4d4787ef9ac2c728cf9334d1bddde826df0f9e706b20d66079b6) |
| ctEUR issuer locks its account (master key weight 0) | [`21d946e3…`](https://stellar.expert/explorer/testnet/tx/21d946e33874c419b7941ee1fe53761d17584a5b393e80e5cab8499cc6683d0b) |
| token.set_permission_manager | [`34bd2466…`](https://stellar.expert/explorer/testnet/tx/34bd2466e18609e91970678e1496d9069179d5cd719bb87990df1daea253590a) |
| token.set_redemption | [`7e1ffa3b…`](https://stellar.expert/explorer/testnet/tx/7e1ffa3bda36cd61ff04bf6ac2decc0d6d74b080f0893de6b1452e90d5db6cc8) |
| redemption.set_permission_manager | [`97b295de…`](https://stellar.expert/explorer/testnet/tx/97b295de4566367926868ad7c9b72d113e22bb74d32df94ba109fb618b24d20d) |
| redemption.add_token | [`a11b3d27…`](https://stellar.expert/explorer/testnet/tx/a11b3d27e1c746575c48be8f55c066ab22efa8af0f443c311eb205b94c0f2e31) |
| grant_role(redemption contract, BURNER) | [`b68f5161…`](https://stellar.expert/explorer/testnet/tx/b68f516150fbe8fd225566d4b0d61cb5bdb13fe55b0657af6ba5bc09e283b70c) |
| grant_role(issuer, WLISTER) | [`30ebace2…`](https://stellar.expert/explorer/testnet/tx/30ebace216e7156baacadb9d7aff90c2f09f80cf76b89ce448d6a304fff40c34) |
| grant_role(issuer, MINTER) | [`dbe0411f…`](https://stellar.expert/explorer/testnet/tx/dbe0411fe890d77dfd44ff294f4a47de4cf04ffca039ac312fd993aef9de366e) |
| grant_role(issuer, REXECUTOR) | [`910ca422…`](https://stellar.expert/explorer/testnet/tx/910ca42257b290745c708a4c4a30d44b48372dc6e57474d23f40e57fd13ad2e9) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`2b6cf144…`](https://stellar.expert/explorer/testnet/tx/2b6cf1446ee313b05c0018f20bea4e205aa653784118293820e777ca7209969d) |
| adapter.set_vault(vault) | [`e8825a77…`](https://stellar.expert/explorer/testnet/tx/e8825a776326b9230f635907793feaf98d0792229f1001c34cf6ad7a2c74e7bb) |
| fund NAV feed ← Spiko's feed: 1.020167 | [`e6b8c5f7…`](https://stellar.expert/explorer/testnet/tx/e6b8c5f7d4a23703dfbf47b507bfad830145d9398c029971fe67fb85b005a27c) |
| reference NAV feed ← Chainlink: 1.020167 | [`a29c5c09…`](https://stellar.expert/explorer/testnet/tx/a29c5c095e1b976693e40cb737758ee7d69dd0d53baaf4df015a25ac36836be9) |
| vault.set_reference_feed(reference) | [`a3bfd613…`](https://stellar.expert/explorer/testnet/tx/a3bfd6135ec6450938c76652bccc83132e9dd02fb0d1239337c71aa86843ac4b) |
| deploy mock-operator → CA73GHGWYKXJH3NLRBHDUZACLHHGCBPYKNBXTYY3YIT36V7ML6QE3MWV | [`1a0d42c3…`](https://stellar.expert/explorer/testnet/tx/1a0d42c33fe0bef16169ddad25c17b02afcfe70423bcd479e187bd775d8e4d72) |
| grant_role(operator, WLISTER) | [`e7bbf57f…`](https://stellar.expert/explorer/testnet/tx/e7bbf57fcd46a8d6150de6d7efaf45494e639350ae68ed8eca85ea515ee2bf20) |
| grant_role(operator, MINTER) | [`9abeba5a…`](https://stellar.expert/explorer/testnet/tx/9abeba5a94284a05289d21a6ffa30e9d7b46cd5e3596aec541cb9d2d4433dffb) |
| grant_role(operator, REXECUTOR) | [`df08025e…`](https://stellar.expert/explorer/testnet/tx/df08025e5f6b0e890fac46e4c981e6ca5f51dba493699ce41ce725aa7ede9acb) |
| oracle.grant_role(keeper, publisher) | [`97cca412…`](https://stellar.expert/explorer/testnet/tx/97cca412be7a3f5510d6f829198fbca29440758dfad6df51caddb31606677337) |
| reference.grant_role(keeper, publisher) | [`dc3b89ea…`](https://stellar.expert/explorer/testnet/tx/dc3b89ea930584455c37c8d67ae529ef6d0a75c8141bab71008f8cf5b368c748) |
| vault.set_params(max_nav_age 604800) | [`920895ec…`](https://stellar.expert/explorer/testnet/tx/920895ec7bfe1e1f9a6c6d930c5f60eef9f03f27baf01b6bd772a88bb1d1d207) |
| faucet: 250000 ctEUR to deployer | [`02a8a237…`](https://stellar.expert/explorer/testnet/tx/02a8a237e9b6a255315ac306da515629c68358c8970e91b9474e4a3f30b2cfd5) |
| first LP deposit: 250000 ctEUR | [`60de9002…`](https://stellar.expert/explorer/testnet/tx/60de90027853b6b3bf28db4c8c8fbf7717d8d280103efc49beb1e6550f5f916f) |

`fund-pay`, added beside the live vault, which did not change:

| Step | Transaction |
|---|---|
| upload fund_pay.wasm | [`a12c2479…`](https://stellar.expert/explorer/testnet/tx/a12c247993e1ad7fc3138e62b91daea74bcac215e7dbf5f3e09f7d549927e53c) |
| deploy fund-pay → CBYN24DLCFTBP7PE3CMM44ZM5ZLUJG7GGA3GJI7FGBKLDFC4MPE2PH7X | [`483b028e…`](https://stellar.expert/explorer/testnet/tx/483b028e18e0fffc99d589f1a92526562f6a75e44d93cb84db2ac938dff7d9a6) |
| extend its code and instance to 21 days (until 12 January 2027) | [`6e933423…`](https://stellar.expert/explorer/testnet/tx/6e933423006446c94ecc3c3cefbcb9c1f2b8af777e432a4f7adf2e5124bd81b7) |

The upload cost 3,803 XLM of testnet money. The night before, `mock_operator.wasm`, half its size, had cost 5.67. Testnet had passed its target of 7 GB of contract data in between (7.18 GB on average when we measured it), and the network then multiplies the price of storage. Throwaway Friendbot accounts paid for the upload and the extension.

On 22 December 2026 in the evening, a throwaway account paid the rent of the dEON contracts in advance, until about 20 February 2027. That changes neither their code nor their state, and anyone may do it for any contract. The price of storage caps what one transaction can extend, so it took 17 of them; this is the last one for each entry:

| Entry | Transaction |
|---|---|
| fund-pay instance: 60.0 days left | [`a04dcc95…`](https://stellar.expert/explorer/testnet/tx/a04dcc95c5a13f4c93ffdaf01bd9a7ef547c7f9b2111c561b4505adfd55531b6) |
| fund-pay code: 60.0 days left | [`0cfe6338…`](https://stellar.expert/explorer/testnet/tx/0cfe6338b2593905ac2ebeeed6fae1aef7a63ad0608ecb07e7e519fca51d5d95) |
| vault instance: 60.0 days left | [`c80a0a44…`](https://stellar.expert/explorer/testnet/tx/c80a0a44fe01ed8de5fe63c3e269b809a82d25b5b6329a37442b49bb8a665f72) |
| vault code: 59.7 days left | [`5dae40c4…`](https://stellar.expert/explorer/testnet/tx/5dae40c43f7b16bcfceb94c08f443b118d554a35f8b552839f80aaff13148d04) |
| adapter instance: 60.0 days left | [`73f2405a…`](https://stellar.expert/explorer/testnet/tx/73f2405a305b1c5fb4f104154744e65e07a060ff36f000d0386265e25be01fdf) |
| adapter code: 60.0 days left | [`34ec274f…`](https://stellar.expert/explorer/testnet/tx/34ec274f511903976ec8bd2967a4f4aaa60a64a75be115f927957f23076ca4cb) |
| operator instance: 60.0 days left | [`44f9c8b0…`](https://stellar.expert/explorer/testnet/tx/44f9c8b094cdf163267003248d97c0578cb318e0f7845ac8d7817b3828c08fea) |
| operator code: 60.0 days left | [`eac3fb83…`](https://stellar.expert/explorer/testnet/tx/eac3fb83edcd765b51b1ca568e047fb17e80dc78b6c406a6a0423617d211c78e) |

The same evening testnet raised its target from 7 to 9 GB and the price fell back. The Wasm of the other live contracts, which had 44 days left, was extended the same way; their instances already had 59:

| Entries | Transaction |
|---|---|
| dOVN kyc code, dOVN compliance code, dOVN fund code, dEON reference code: 60 days left | [`7fd700a9…`](https://stellar.expert/explorer/testnet/tx/7fd700a98374defc1c7f497df30c97deaae035a16397149232adaf3cc08802be) |
| dOVN usd code, dOVN desk code, dOVN vault code, dEON faucet code: 60 days left | [`758496e3…`](https://stellar.expert/explorer/testnet/tx/758496e323f9b18bff63d25dd578a6e051a95efa61628e4f907f23b6c88e84d0) |
| dGOV desk code, dGOV vault code, dEON roles code, dEON fund code: 60 days left | [`98e3008f…`](https://stellar.expert/explorer/testnet/tx/98e3008f408cd91a6a74358fec016f9964715d45070ebf24adf8e0571a781673) |
| dEON redemption code: 60 days left | [`6798c7c3…`](https://stellar.expert/explorer/testnet/tx/6798c7c382aff402eaac2a106176f3600456ef2b5c204b8e17035af0d088e6e4) |

A full cycle, run by a new account and the keeper:

| Step | Transaction |
|---|---|
| visitor: operator.join, 10,000 dEON | [`1c626ba6…`](https://stellar.expert/explorer/testnet/tx/1c626ba6cd33161fa7748e386525122087c3902f925e72a5ba2dde87d2756d27) |
| visitor sells 2,500 dEON and receives 2,545.316665 ctEUR (instant_exit) | [`34332af7…`](https://stellar.expert/explorer/testnet/tx/34332af759acde86c509815e8a6a7c6bf968d933ad1fb65d8d4afd41db118ea0) |
| keeper: vault.submit_redemptions (#1) | [`f6c51151…`](https://stellar.expert/explorer/testnet/tx/f6c511512e14fb643e44419d2cffa293e8a625692f5da713a890fb575a604341) |
| keeper: operator.pay (#1), shares burned, 2,550.4175 ctEUR paid to the adapter | [`0beca57e…`](https://stellar.expert/explorer/testnet/tx/0beca57e70523932a45ce800fca38fc9235ab0dac3750284af410480d3e58afd) |
| keeper: vault.settle (#1), 2,550.4175 ctEUR received | [`13a062f6…`](https://stellar.expert/explorer/testnet/tx/13a062f6c919a775ac82d254e734bc4efb1e167dac3b69d3cb2e11dbfc105658) |

Time to live: seven days after their creation, three simulated contracts of the dOVN stack (fund token, compliance, tUSD) had been archived by the network, as entries nobody extends are. `npm run deploy` now restores such entries and gives every contract and Wasm of the three stacks at least 35 days: restored in [`9d0ea4c2…`](https://stellar.expert/explorer/testnet/tx/9d0ea4c2c222b7a82112b9487f39d13d7680cdcee56741ce74d83049f12ef3cb), extended in [`4eb002c6…`](https://stellar.expert/explorer/testnet/tx/4eb002c6e216e4004221defc8e09e59589c1c76cad1ba6ca71f382689941fd8c) and the five transactions after it. This pays rent only: code, addresses and balances do not change.

### First change of NAV on the live dEON vault (2026-12-22, 19:42 UTC)

`npm run keeper`, by hand: eurSAFO's new official NAV, 1.020245 (published by Spiko at 16:52 UTC), copied to the fund's feed in [`ec5046ad…`](https://stellar.expert/explorer/testnet/tx/ec5046add2c6528bac8d3460e1fd7f38812b81c226a4a7f268fc0059596c3bc3). It replaces 1.020167, so the vault's jump guard now compares two real values: a move of 0.008% for a limit of 0.50%.

## Testnet: `npm run demo:spiko` on eurSAFO's contract code (2026-12-22)

43 transactions in 284 s, exit code 0, on fresh accounts. The fund token, the redemption contract and the permission manager are new instances of the bytecode eurSAFO runs on Stellar mainnet (the demo compared the hashes with mainnet in the same run): token `83bf0a7f…`, redemption `ebad9a30…`, permission manager `f4de70f6…` ([`spiko-stack.ts`](../scripts/lib/spiko-stack.ts)). The fund is ours: `dEON` is not eurSAFO and has no assets. Our own account plays the issuer. Not affiliated with Spiko. NAV: 1.020167, eurSAFO's official value that day on [Spiko's feed](https://arbiscan.io/address/0x385d443ffa5b6fb462b988d023a5dc3b37ef1644) and [Chainlink's](https://etherscan.io/address/0x799fdc55150583b5Baa0b47065E1C901862c95d5), copied by the demo to two `nav-oracle` contracts. Vault Wasm `8bb51e9e69e411666b2c86c0ad79e2ac8d5d7afbaee9054183a46ac3ff57e1c3`, adapter Wasm `d9dcc1c1c005f70ce605f29f2d4292641a5c6cfe602a079b23b15cf24ca75d70`.

Refused on chain: [`8c6c5c71…`](https://stellar.expert/explorer/testnet/tx/8c6c5c715262f7ab6f2af1c3c6675e5863c09c363b5a7806455a4c54d80195ea), `NotEligible` (#2), after the issuer revoked the holder's role. The first five transactions upload Wasm files that testnet did not have; a later run sends 38.

| Contract | ID |
|---|---|
| Spiko's permission manager bytecode | [`CC37OCMKLAPGNRPB7HGVXZQLRELOCKVILHO62F4RG22RV5ASZIUCYZKP`](https://stellar.expert/explorer/testnet/contract/CC37OCMKLAPGNRPB7HGVXZQLRELOCKVILHO62F4RG22RV5ASZIUCYZKP) |
| Spiko's fund token bytecode | [`CBRT3QJNZQ65A762XUNITURYGVXKBVR7E4P5K4J2LCP3R6SPVCHNDIVD`](https://stellar.expert/explorer/testnet/contract/CBRT3QJNZQ65A762XUNITURYGVXKBVR7E4P5K4J2LCP3R6SPVCHNDIVD) |
| Spiko's redemption bytecode | [`CCBERJZE7NPKEWVHYIWTPWRNYVNVZ3M5FRS7WXAWOXSEYD3J2U6GJFZY`](https://stellar.expert/explorer/testnet/contract/CCBERJZE7NPKEWVHYIWTPWRNYVNVZ3M5FRS7WXAWOXSEYD3J2U6GJFZY) |
| `ctEUR (SAC)` | [`CDWJ7FOER2HXWE52O6CWZRS5T5MXPJ6PWVNGAARQSRHOR3V2IXBNQGL6`](https://stellar.expert/explorer/testnet/contract/CDWJ7FOER2HXWE52O6CWZRS5T5MXPJ6PWVNGAARQSRHOR3V2IXBNQGL6) |
| `nav-oracle` | [`CCWB6Y2BA5JN4SY6A2GJZ6PIYINYZCDC6UBQM2XCT77UUED3H5O7MFKZ`](https://stellar.expert/explorer/testnet/contract/CCWB6Y2BA5JN4SY6A2GJZ6PIYINYZCDC6UBQM2XCT77UUED3H5O7MFKZ) |
| `nav-reference` | [`CDTA3PZAH3CN64GGBIVOLFZXNJXZM47WHCCX2ELTIGI2R45EOHTM4MXY`](https://stellar.expert/explorer/testnet/contract/CDTA3PZAH3CN64GGBIVOLFZXNJXZM47WHCCX2ELTIGI2R45EOHTM4MXY) |
| `sac-faucet` | [`CDJEMATC4A2KRRZ77CIYMLQPHVAEBGGEA2CC6356MDASBLC2Y4I5FHRD`](https://stellar.expert/explorer/testnet/contract/CDJEMATC4A2KRRZ77CIYMLQPHVAEBGGEA2CC6356MDASBLC2Y4I5FHRD) |
| `spiko-adapter` | [`CDT73NOLS3S2FIE4YLUDSAPJLX7GYDJR7BV7QQ34LJPIRNOCPHOVF4VR`](https://stellar.expert/explorer/testnet/contract/CDT73NOLS3S2FIE4YLUDSAPJLX7GYDJR7BV7QQ34LJPIRNOCPHOVF4VR) |
| `spillway-vault` | [`CDMT2CJDQZFKAPAAFDAF4JIPBTKCZF3GQ77I6MBALBNOQ7RO2RIBAMYZ`](https://stellar.expert/explorer/testnet/contract/CDMT2CJDQZFKAPAAFDAF4JIPBTKCZF3GQ77I6MBALBNOQ7RO2RIBAMYZ) |

| Step | Transaction |
|---|---|
| upload Spiko's permission manager bytecode, read from mainnet | [`78aa3e08…`](https://stellar.expert/explorer/testnet/tx/78aa3e0891c2dc9c139ccf6cfc7f6ac74e6fe18357a15493e818a8d0b755b07f) |
| upload Spiko's fund token bytecode, read from mainnet | [`fd9341e6…`](https://stellar.expert/explorer/testnet/tx/fd9341e6f7fd5c9bc0af174069dd2c8bd5436c6729135b92ebf8ee2138584b7c) |
| upload Spiko's redemption bytecode, read from mainnet | [`a9735dab…`](https://stellar.expert/explorer/testnet/tx/a9735dabb90916c8e1a270ce0b2b68d4462d3b003c036bd0708ad9191b947b53) |
| upload spiko_adapter.wasm | [`3eca106c…`](https://stellar.expert/explorer/testnet/tx/3eca106cb1177ee2fc05edfc1b380fa86c81672f44ae3515d86e143acff7ef1a) |
| upload spillway_vault.wasm | [`82254d46…`](https://stellar.expert/explorer/testnet/tx/82254d46cdf9f83ec540fd93856323a65b310f82511fe45137efc30b6e9d172a) |
| deploy Spiko's permission manager → CC37OCMKLAPGNRPB7HGVXZQLRELOCKVILHO62F4RG22RV5ASZIUCYZKP | [`4958af8b…`](https://stellar.expert/explorer/testnet/tx/4958af8bdfe920f4a3545068ff5d72be6b041629dbea7a4267704071d44d4f15) |
| deploy Spiko's fund token → CBRT3QJNZQ65A762XUNITURYGVXKBVR7E4P5K4J2LCP3R6SPVCHNDIVD | [`e50e6706…`](https://stellar.expert/explorer/testnet/tx/e50e67068741c2d5380dcae0c246c7feb5f03da6e803123dfb9539b8c34c4fe0) |
| deploy Spiko's redemption → CCBERJZE7NPKEWVHYIWTPWRNYVNVZ3M5FRS7WXAWOXSEYD3J2U6GJFZY | [`c4b0b0b5…`](https://stellar.expert/explorer/testnet/tx/c4b0b0b5a66d881e03f535d315ab5fee099489c390292f3a95ff422f54d87f5f) |
| deploy the ctEUR Stellar Asset Contract → CDWJ7FOER2HXWE52O6CWZRS5T5MXPJ6PWVNGAARQSRHOR3V2IXBNQGL6 | [`1247c57f…`](https://stellar.expert/explorer/testnet/tx/1247c57fccefbdc89860c4a582f0cb4e1c21751c4dcedd4603c7b96f1ed7a123) |
| deploy nav-oracle → CCWB6Y2BA5JN4SY6A2GJZ6PIYINYZCDC6UBQM2XCT77UUED3H5O7MFKZ | [`5faf391e…`](https://stellar.expert/explorer/testnet/tx/5faf391eb291940ce4f00165958f28da0ba417be9ee727cea5b804da71e7e7cc) |
| deploy nav-reference → CDTA3PZAH3CN64GGBIVOLFZXNJXZM47WHCCX2ELTIGI2R45EOHTM4MXY | [`f6ef1b06…`](https://stellar.expert/explorer/testnet/tx/f6ef1b0608e728c154e14f10e9ba94a7d3f10a05272e097753a37e2e68566f91) |
| deploy sac-faucet → CDJEMATC4A2KRRZ77CIYMLQPHVAEBGGEA2CC6356MDASBLC2Y4I5FHRD | [`6489d79e…`](https://stellar.expert/explorer/testnet/tx/6489d79e04e9b773c77845108b0277e4626623a1e382cbc2bfe5cbacfa6bf1d8) |
| deploy spiko-adapter → CDT73NOLS3S2FIE4YLUDSAPJLX7GYDJR7BV7QQ34LJPIRNOCPHOVF4VR | [`994a1455…`](https://stellar.expert/explorer/testnet/tx/994a1455266e7f792e65765085ea5375337cc92b0e1eeae42599cfef064fac6d) |
| deploy spillway-vault → CDMT2CJDQZFKAPAAFDAF4JIPBTKCZF3GQ77I6MBALBNOQ7RO2RIBAMYZ | [`2fbb90bd…`](https://stellar.expert/explorer/testnet/tx/2fbb90bd4e63acfc3720f042cc92e0ccce2392cdb5dc460295b9750fe5fe9663) |
| ctEUR issuer makes the faucet the asset's admin | [`19c78d3d…`](https://stellar.expert/explorer/testnet/tx/19c78d3d6615e07df497f55c3702252657ed6f44566537e303e4c62d35863e52) |
| ctEUR issuer locks its account (master key weight 0) | [`65b39574…`](https://stellar.expert/explorer/testnet/tx/65b39574b8260dbe06c4bc4a6b04e7aa74d82cecbc8e23506e11346e1508ee7b) |
| token.set_permission_manager | [`8a38c94c…`](https://stellar.expert/explorer/testnet/tx/8a38c94ca0002fd18628a243b63e62e186b08aea0e169cccc48b25cc3206d557) |
| token.set_redemption | [`deb4211f…`](https://stellar.expert/explorer/testnet/tx/deb4211f957ed5d0ad363fe6e4905bfae0d08ee671c41cdb78dabeeae901d2e2) |
| redemption.set_permission_manager | [`54deb8a8…`](https://stellar.expert/explorer/testnet/tx/54deb8a8f244c2c1b12f162445e25a60160945319661331b2887eb782e4e3479) |
| redemption.add_token | [`c9f5e92f…`](https://stellar.expert/explorer/testnet/tx/c9f5e92ff95c7921a82225f661dfa470da3f345c9c9d01637996f5df207250e3) |
| grant_role(redemption contract, BURNER) | [`ed3bff19…`](https://stellar.expert/explorer/testnet/tx/ed3bff192d9f4c2411d5e53a380f6ea1056bd2b9eb229c03c24e9fe3733323ec) |
| grant_role(issuer, WLISTER) | [`e7c0da22…`](https://stellar.expert/explorer/testnet/tx/e7c0da220a4dd507a209a22ddd62bc78832bbf0ba7632b75a5bd4ca9bbd5c4d3) |
| grant_role(issuer, MINTER) | [`0f582e53…`](https://stellar.expert/explorer/testnet/tx/0f582e53a46738a0d94ae3b5edbc809101367cee55c9751be7a75aaaad67ba1f) |
| grant_role(issuer, REXECUTOR) | [`7586c408…`](https://stellar.expert/explorer/testnet/tx/7586c4080808675cf7c4a5cff43d6681d80dd9f0cc2fc37c9c2fd42665834bd2) |
| issuer approves the redemption contract, the adapter and the vault as holders | [`7ac9cc96…`](https://stellar.expert/explorer/testnet/tx/7ac9cc96bb3ea2cbe96fa876670c570e5c2775d7a24b8f6cb8e11135a7e7a354) |
| adapter.set_vault(vault) | [`d297c880…`](https://stellar.expert/explorer/testnet/tx/d297c88044bb665fac16caa8d87cf974da46ab85b811dbecc579ba6cbc135664) |
| fund NAV feed ← Spiko's feed: 1.020167 | [`9052963e…`](https://stellar.expert/explorer/testnet/tx/9052963e8b549655358ed08b42a29dd15fcf66f5032912c07e896fa901c96e8a) |
| reference NAV feed ← Chainlink: 1.020167 | [`1e8d5545…`](https://stellar.expert/explorer/testnet/tx/1e8d5545a90b2b3996aec8492892cbccf8ff82e1a9142d13685702bbe66b65d2) |
| vault.set_reference_feed(reference) | [`b2a2a884…`](https://stellar.expert/explorer/testnet/tx/b2a2a8849efc5bd7a5057a29550292d269314ca1da71552ec48615a66bbef5e4) |
| issuer approves the holder (role WLISTED) | [`645e661d…`](https://stellar.expert/explorer/testnet/tx/645e661dc1fb926d932fac9c0794b17698779f525fcdceb1fec89e72f7fc1f8d) |
| issuer issues 100,000.00 dEON to the holder | [`33c3b8f3…`](https://stellar.expert/explorer/testnet/tx/33c3b8f394cb81d8eabf495e63dd95821648ffe73e8ddf47886e1f52dc38797e) |
| LP takes 20,000.00 ctEUR from the faucet | [`03b05953…`](https://stellar.expert/explorer/testnet/tx/03b059532378fc0c085fcc8851cdb864b1c9e736164cfff401dcbac2c782343d) |
| LP deposits 20,000.00 ctEUR into the vault | [`f5be6332…`](https://stellar.expert/explorer/testnet/tx/f5be6332c79609315bc2bb4cd5fbbe2560bf4be5833beacf760ddf6fca2c37f3) |
| issuer revokes the holder's WLISTED role | [`cd392f1c…`](https://stellar.expert/explorer/testnet/tx/cd392f1c85a21f55effa492bb7862173177bde5c9f0cc790160c28f579b44f5e) |
| holder's exit, sent now: refused on chain | [`8c6c5c71…`](https://stellar.expert/explorer/testnet/tx/8c6c5c715262f7ab6f2af1c3c6675e5863c09c363b5a7806455a4c54d80195ea) |
| issuer approves the holder again | [`9bb8528d…`](https://stellar.expert/explorer/testnet/tx/9bb8528dfc039870d9ea2c16ef70ffac02348a1185096282a7da768bc9e08862) |
| holder sells 5,000.00 dEON to the vault (instant_exit) | [`cef5ce16…`](https://stellar.expert/explorer/testnet/tx/cef5ce160c92147b9ee1f5f2d4220e43358913f61a853de9cdc61b5e33cfa748) |
| keeper sends the vault's dEON to the issuer (submit_redemptions → token.redeem) | [`0199a430…`](https://stellar.expert/explorer/testnet/tx/0199a430fc417e057e7f8ddbaa79976fdaabc5c8704f51b762eaeaa01c94b110) |
| issuer executes the redemption: the shares are burned (REDEEM / EXEC) | [`7d968d81…`](https://stellar.expert/explorer/testnet/tx/7d968d818a52e165879f2bf31b6f78fbc4921ab776c3bc1b24e6a34948d4cc89) |
| issuer takes 5,100.835 ctEUR from the faucet | [`129180de…`](https://stellar.expert/explorer/testnet/tx/129180deda8eb309270b86982a07bc016991443dcd2269463102c901f6626fb7) |
| issuer pays the redemption: a plain transfer of 5,100.835 ctEUR to the adapter | [`35a8213e…`](https://stellar.expert/explorer/testnet/tx/35a8213ee73aa450cc327a15770d7d6470fa97c095cf53a4012473eed925d3e3) |
| keeper passes the payment on to the vault (settle) | [`8bc9ba09…`](https://stellar.expert/explorer/testnet/tx/8bc9ba09eff4f588a4f6aee54e918f25d6f37fbb4e813ef7b4f2307d82b104c4) |
| LP redeems all its spLP | [`938954a7…`](https://stellar.expert/explorer/testnet/tx/938954a7e19c4fe4cf02ebbabc73e17fbb471f90fb5c877cdfafed2c0b630520) |

## Testnet: both demos with the vault build of commit `44abbcd` (2026-12-22)

Both run at the same time, exit code 0. Vault Wasm `86b0f3814999935a840137df38ccbcc6898874a0b8d9ccb79ecde6f8be486f42`. Each run has its own accounts, and a separate account for the simulated fund administrator, who runs the second NAV feed. Each sends one exit that was signed while still valid and that the vault must refuse once sent: a failed transaction, with the vault's error code in its diagnostic events.

### `npm run demo`: 29 transactions in 226 s

Refused on chain: [`b27e6cf9…`](https://stellar.expert/explorer/testnet/tx/b27e6cf93e8a1efc28afef7187c3052708413b30b6b5d26f5ade0a5b0e20d03c), `NavDivergence` (#23), the two NAV feeds being 0.5% apart.

| Contract | ID |
|---|---|
| `mock-kyc` | [`CCUDYT5PK4KZTL4I34GBTINDASVWO2W2DOW3EY6QNUDIILYI4K26EZ5L`](https://stellar.expert/explorer/testnet/contract/CCUDYT5PK4KZTL4I34GBTINDASVWO2W2DOW3EY6QNUDIILYI4K26EZ5L) |
| `mock-compliance` | [`CC55RI36GH3UFZHMJPQKVXJBRVRV4WHS4VGZFZPIZ7CVYAP25KFRPEZP`](https://stellar.expert/explorer/testnet/contract/CC55RI36GH3UFZHMJPQKVXJBRVRV4WHS4VGZFZPIZ7CVYAP25KFRPEZP) |
| `mock-fund` | [`CCXOF2XSAA427VDTSL7CVKURNVWLBWAFCZNQMYDVQJC335653V2UBZ2B`](https://stellar.expert/explorer/testnet/contract/CCXOF2XSAA427VDTSL7CVKURNVWLBWAFCZNQMYDVQJC335653V2UBZ2B) |
| `nav-oracle` | [`CDSRVWWKL5SOXUBQ2LFKT4JYAKBUDDFS274FIG66UVIJBSKJE6LXPYNV`](https://stellar.expert/explorer/testnet/contract/CDSRVWWKL5SOXUBQ2LFKT4JYAKBUDDFS274FIG66UVIJBSKJE6LXPYNV) |
| `nav-reference` | [`CDDRCDD62CKUYNQEBQZVK6NHIDL3AHXOX2YSUH5Y72AUWXJKPDYKZ5C6`](https://stellar.expert/explorer/testnet/contract/CDDRCDD62CKUYNQEBQZVK6NHIDL3AHXOX2YSUH5Y72AUWXJKPDYKZ5C6) |
| `test-usd` | [`CDQPPJ5WKQM45TM3ZSV7HGNPYBJCNZNDU7AHSH6NDQJCGTFLXK7AHCRO`](https://stellar.expert/explorer/testnet/contract/CDQPPJ5WKQM45TM3ZSV7HGNPYBJCNZNDU7AHSH6NDQJCGTFLXK7AHCRO) |
| `redemption-desk` | [`CCW5EXN52WPE7TQWVXY4VRGCBDSRW2E6HVSAI3GSDEFZXHNPKRCL56XV`](https://stellar.expert/explorer/testnet/contract/CCW5EXN52WPE7TQWVXY4VRGCBDSRW2E6HVSAI3GSDEFZXHNPKRCL56XV) |
| `spillway-vault` | [`CCBEJ2JRGXEHND6PURYAAHQOPGONQINUGQM664WGYNTS22Z2ZB2FFECM`](https://stellar.expert/explorer/testnet/contract/CCBEJ2JRGXEHND6PURYAAHQOPGONQINUGQM664WGYNTS22Z2ZB2FFECM) |

| Step | Transaction |
|---|---|
| deploy mock-kyc | [`14e791d2…`](https://stellar.expert/explorer/testnet/tx/14e791d224cad5f2323f7e61872f452ee4df7741682db49a259c47ba518b994d) |
| deploy mock-compliance | [`e3e4f94c…`](https://stellar.expert/explorer/testnet/tx/e3e4f94c5ef117a32667f5bd90cb262fe824579e8b6ee2d476f8335ddf8827bc) |
| deploy mock-fund | [`2eec923a…`](https://stellar.expert/explorer/testnet/tx/2eec923a24c3d56ef93ead7b0d294189c0213d41f90518ac956d63e33ed9a9b6) |
| deploy nav-oracle | [`50077393…`](https://stellar.expert/explorer/testnet/tx/500773938938705fc0be7675d1746513a3c0397ea5fe3dc8d8fa0a666695d403) |
| deploy nav-reference | [`c8055cd2…`](https://stellar.expert/explorer/testnet/tx/c8055cd22e43c350d2cc38474e1a0a754588b3e208ff66dd6ef59932fb834d5c) |
| deploy test-usd | [`4e0673b0…`](https://stellar.expert/explorer/testnet/tx/4e0673b0719353273687cf9fc02c2eca0f053080118a2e9c35fbc4dbaa08a843) |
| deploy redemption-desk | [`d2cc2842…`](https://stellar.expert/explorer/testnet/tx/d2cc2842af5b5d65b9187860f2402163ebda23a07e854f9b70163f6e4c96d0e8) |
| deploy spillway-vault | [`3732925e…`](https://stellar.expert/explorer/testnet/tx/3732925e840ab49b602eb6e48a7d58f02b32eb6bc00454aecc439a32ffe61e5c) |
| compliance.bind_token(fund) | [`3b0c687b…`](https://stellar.expert/explorer/testnet/tx/3b0c687bfbacb87ab9910227a1162d530f28697a7424616afcceeafe32483223) |
| kyc.set_verified(desk) | [`169a1160…`](https://stellar.expert/explorer/testnet/tx/169a1160110bffa03fd22f9e68f557e357672e38c294d360c89f7b0e207e600d) |
| kyc.set_verified(vault) | [`7ce292f0…`](https://stellar.expert/explorer/testnet/tx/7ce292f09a27cf816677a29fa4f468cb5b975df765a6e8137ef645fbc56c118c) |
| fund.grant_role(desk, manager) | [`3581c006…`](https://stellar.expert/explorer/testnet/tx/3581c0061ae5bbca53d9c2f8e453339762719dc8e090319d58322e98e6c7eb15) |
| oracle.publish(NAV 1.0000000) | [`4461858d…`](https://stellar.expert/explorer/testnet/tx/4461858de498c1f0240b58674214faf8f73cbf26d3d0cfd83ea9e9f270eee61e) |
| reference.publish(NAV 1.0000000) | [`e48e091d…`](https://stellar.expert/explorer/testnet/tx/e48e091d7d592f5ebd3268ac66aaf6ab57614858d98cf9a2e87fc5eadebe2776) |
| vault.set_reference_feed(reference) | [`fb9042cf…`](https://stellar.expert/explorer/testnet/tx/fb9042cf6764a406732b009cea3764f7c99edabe0a9a6618542b7e7a1c465802) |
| issuer approves the holder's KYC | [`b34b2791…`](https://stellar.expert/explorer/testnet/tx/b34b279143d78f2c858ba4af8f8bef254401f753a4bb08e2ecae647adfe89c09) |
| holder takes 100,000 tUSD from the faucet | [`a301fe28…`](https://stellar.expert/explorer/testnet/tx/a301fe28a67ffcb1e01e1ec9ebff995979b0bf41b81f29b326026070a31f1320) |
| holder subscribes 100,000 tUSD at the fund's desk | [`c65eb0ee…`](https://stellar.expert/explorer/testnet/tx/c65eb0eed6950dcfdf503ecd11b6ce662f8dd42bd122fd644669367caaa02780) |
| LP takes 20,000 tUSD from the faucet | [`224b6006…`](https://stellar.expert/explorer/testnet/tx/224b6006c9750abcd054eadc37adfebac885e2b25d24d028852c48b91965e157) |
| LP deposits 20,000 tUSD into the vault | [`9aed72c8…`](https://stellar.expert/explorer/testnet/tx/9aed72c88dd7cc0b591763db2ff921508e5ac893c205a1667812fccd4184c3e1) |
| second source publishes a NAV 0.5% lower (a simulated fault) | [`74223700…`](https://stellar.expert/explorer/testnet/tx/74223700f9a92f6b3616f9bd3580fe2e120ff4f39a51b86d2723d47624f5e3e1) |
| holder's exit, sent now: refused on chain | [`b27e6cf9…`](https://stellar.expert/explorer/testnet/tx/b27e6cf93e8a1efc28afef7187c3052708413b30b6b5d26f5ade0a5b0e20d03c) |
| second source publishes the right NAV again | [`c2fb9cb7…`](https://stellar.expert/explorer/testnet/tx/c2fb9cb7fb22c373546ea28ba705df4a582cc5adb6ec77abe7d9fd6ec9a940c6) |
| holder sells 5,000 dOVN to the vault (instant_exit) | [`611e11d3…`](https://stellar.expert/explorer/testnet/tx/611e11d3e484a5d20d48dfc87c2b375d31cb47474a22fa3c42163733d79f064d) |
| holder sells 1,000 dOVN for its client #1042 (instant_exit to a muxed address) | [`71ae4f1a…`](https://stellar.expert/explorer/testnet/tx/71ae4f1a4e99e63d42c753b30be84a52cb4cf268a77656cc3f159f9ad08a4dc3) |
| keeper sends the vault's dOVN to the desk (submit_redemptions) | [`815cacc8…`](https://stellar.expert/explorer/testnet/tx/815cacc824ba28302c3ebd84fcd68cdae5aa39194af4b1c1531bcd5ca27b2afe) |
| issuer publishes the next NAV (4% a year, accrued) | [`5a27dce4…`](https://stellar.expert/explorer/testnet/tx/5a27dce4a08a3849d46b12dae163b3f1506ec722ddd11baffaf14b5aad439044) |
| keeper collects the redemption (settle) | [`20871d5a…`](https://stellar.expert/explorer/testnet/tx/20871d5a48fa6474949f9bc2b7241e4d2ede4c6d64bb515d7d2735e3d0f5eed9) |
| LP redeems all its spLP | [`bf62d193…`](https://stellar.expert/explorer/testnet/tx/bf62d1933cba0ce23b1d40a06e4e47c9f6a8cbca2e4421c64e14b775cff1c1a5) |

### `npm run demo:classic`: 34 transactions in 248 s

33, plus the upload of the new vault Wasm, needed once.

Refused on chain: [`1525c19b…`](https://stellar.expert/explorer/testnet/tx/1525c19b4cd191e6a15a5b46621bcc37baf946a79d6969827eef78adb6aca0e5), `NotEligible` (#2), the issuer having frozen Bob one ledger earlier. Refused in simulation: a transfer to Bob, whose trustline the issuer had not approved (`#11`).

| Contract | ID |
|---|---|
| `dGOV (SAC)` | [`CB27JNQ64MBOH2M2R5EP57NGYJR5FIZZAPM4B7MLVSI7XETGWKBXEYOL`](https://stellar.expert/explorer/testnet/contract/CB27JNQ64MBOH2M2R5EP57NGYJR5FIZZAPM4B7MLVSI7XETGWKBXEYOL) |
| `ctUSD (SAC)` | [`CARJOMDTAI5ID4FCMH2IXZCGRHXOJRE2JDRMF6YIZH6L2Y5HJOY6PE2Z`](https://stellar.expert/explorer/testnet/contract/CARJOMDTAI5ID4FCMH2IXZCGRHXOJRE2JDRMF6YIZH6L2Y5HJOY6PE2Z) |
| `nav-oracle` | [`CAASENVLPSVMYI2WUFU43M4VTIGIBJSPJL674XP4HRIKRFWQ4NCZIUCS`](https://stellar.expert/explorer/testnet/contract/CAASENVLPSVMYI2WUFU43M4VTIGIBJSPJL674XP4HRIKRFWQ4NCZIUCS) |
| `nav-reference` | [`CCJZ6NKKO34XRHAQXFTWPLMVUC4UUVCBWHQPWJSUW22ZCI2JHDBS7SIS`](https://stellar.expert/explorer/testnet/contract/CCJZ6NKKO34XRHAQXFTWPLMVUC4UUVCBWHQPWJSUW22ZCI2JHDBS7SIS) |
| `sac-faucet` | [`CDYBFQJ2KJDAPYQXXBFTIETIGKXAH3A4ON6H6W2FPVSS63RPW3BQVKQX`](https://stellar.expert/explorer/testnet/contract/CDYBFQJ2KJDAPYQXXBFTIETIGKXAH3A4ON6H6W2FPVSS63RPW3BQVKQX) |
| `redemption-desk` | [`CDA64LGPZF3LVGSP7F7N4HQP27CQHVIBSH654MAEUVJQK36QF5V5OEIY`](https://stellar.expert/explorer/testnet/contract/CDA64LGPZF3LVGSP7F7N4HQP27CQHVIBSH654MAEUVJQK36QF5V5OEIY) |
| `spillway-vault` | [`CDIWVTDYCBCTNFMPPO6SUDWTFZYKBRQCR3A2XLUVUSCZUFRYJM3WM46A`](https://stellar.expert/explorer/testnet/contract/CDIWVTDYCBCTNFMPPO6SUDWTFZYKBRQCR3A2XLUVUSCZUFRYJM3WM46A) |

| Step | Transaction |
|---|---|
| upload spillway_vault.wasm | [`6761c974…`](https://stellar.expert/explorer/testnet/tx/6761c9746c19ec67b411d001f1363f5a726755fedbb77f6302ecdea979c748a0) |
| dGOV issuer sets AUTH_REQUIRED, AUTH_REVOCABLE and AUTH_CLAWBACK_ENABLED | [`ccc2cee6…`](https://stellar.expert/explorer/testnet/tx/ccc2cee61fcb9b7aa42c48ae194e7d240c57dbef10382233e4f53e05e8be06bc) |
| deploy the dGOV Stellar Asset Contract | [`b9fa57c9…`](https://stellar.expert/explorer/testnet/tx/b9fa57c9d0280fbab93a0d84424ea26ccbc03a0db4afdba72f4fbd3de71b0ef2) |
| deploy the ctUSD Stellar Asset Contract | [`d9084654…`](https://stellar.expert/explorer/testnet/tx/d90846543be7b40253ac21e20362a3483726509ed19eb32f33400b9be3d93a13) |
| deploy nav-oracle | [`c8934905…`](https://stellar.expert/explorer/testnet/tx/c8934905fca1bdd368296950bbd99ea77e38aa8f5bad5faa7c4422b616d29207) |
| deploy nav-reference | [`ce565079…`](https://stellar.expert/explorer/testnet/tx/ce5650797d4a512c36504827ff53c2ec151694804f3c480cfc9c7393ae9f098e) |
| deploy sac-faucet | [`044cb42f…`](https://stellar.expert/explorer/testnet/tx/044cb42f9df254656cd8d9c7bdf74660005254f8c3cb91f9feb41d94333a35eb) |
| deploy redemption-desk | [`29ef3cad…`](https://stellar.expert/explorer/testnet/tx/29ef3cadc779e23957b7e2f604a1aaa160206be43c47b68bc73f81d42252c25c) |
| deploy spillway-vault | [`b0992ee7…`](https://stellar.expert/explorer/testnet/tx/b0992ee70d5cfa2620ca5eaa1aa67b655956cda85333aaf47c942181f5483bc5) |
| dGOV issuer makes the redemption desk the asset's admin | [`924a21bc…`](https://stellar.expert/explorer/testnet/tx/924a21bc625c65051c5741b8807fa052aaf31bac36bfc16399f1b1744d84eb3c) |
| dGOV issuer locks its account (master key weight 0) | [`85ccfea2…`](https://stellar.expert/explorer/testnet/tx/85ccfea29d791c48fec6db3e2443ca2dbc1281e396cff95f74e0bd1f26ca2658) |
| ctUSD issuer makes the faucet the asset's admin | [`7099778e…`](https://stellar.expert/explorer/testnet/tx/7099778efbe785b6108b8440f542a24d037a28a0eed377df993b89157fa3b0a2) |
| ctUSD issuer locks its account (master key weight 0) | [`54715330…`](https://stellar.expert/explorer/testnet/tx/54715330c99936fb1a3d456e981e4630ae5ea1ba927389d0e7941132c3e7de92) |
| desk.set_holder_authorized(desk) | [`f0792245…`](https://stellar.expert/explorer/testnet/tx/f07922452856f92840fdb638e74214403914851878e1246b713c2bfd31728172) |
| desk.set_holder_authorized(vault) | [`ffd801a6…`](https://stellar.expert/explorer/testnet/tx/ffd801a64697d6849e600a1e3346dc2336ea42b831144f8a8cf8b3b959cd700b) |
| oracle.publish(NAV 1.0000000) | [`2fb03646…`](https://stellar.expert/explorer/testnet/tx/2fb0364614fbaf1588ccce2d6d7fd7824907c5e5b8e3a59665b3d4afc8a9c51e) |
| reference.publish(NAV 1.0000000) | [`9fbecd90…`](https://stellar.expert/explorer/testnet/tx/9fbecd90ed32c1017c28c639435447ed6277951c29e867b88f4d314915c57447) |
| vault.set_reference_feed(reference) | [`f6fcb325…`](https://stellar.expert/explorer/testnet/tx/f6fcb325066b1a79dc962ac674e65085793c72779047a2cc6f7bf1f27f43092f) |
| desk.set_self_authorize_enabled(true) | [`f0fb5afd…`](https://stellar.expert/explorer/testnet/tx/f0fb5afd6de3870e3e767f777df0226de2d750bc7aa78d84fd0ab4ca6e1af356) |
| Alice takes 100,000 ctUSD from the faucet (which opens her trustline) | [`b2d14378…`](https://stellar.expert/explorer/testnet/tx/b2d14378748091e3f16ff6c46f22589934cc27181eb99ac1791a0f3072ad2fb4) |
| Alice is approved as a dGOV holder (simulated KYC) | [`9e05dbbd…`](https://stellar.expert/explorer/testnet/tx/9e05dbbd516272fd4d8ea615e007bf1dd5618d69c08ce239688a2acbb88c37d1) |
| Alice subscribes 100,000 ctUSD at the fund's desk | [`727bab4e…`](https://stellar.expert/explorer/testnet/tx/727bab4eccc31301d8fa301408472d72bf42283e3dc764b8fd76801836aa47fd) |
| Bob opens a dGOV trustline (not approved yet) | [`5856310e…`](https://stellar.expert/explorer/testnet/tx/5856310e48d7b9621fbd6d3b044fbf669c25da0dc1fb43bfb8dd1136b9e821f1) |
| Bob is approved as a dGOV holder (simulated KYC) | [`b1b84920…`](https://stellar.expert/explorer/testnet/tx/b1b849206fe27965f17b7ae93c6f9537dc92a96f317ab678c4bf9c26139cd703) |
| Alice transfers 6,000.00 dGOV to Bob | [`e81468d6…`](https://stellar.expert/explorer/testnet/tx/e81468d6d3d765b36d713213c5faa385a4bea3014f65081c63852f2a2e308f9c) |
| LP takes 21,000 ctUSD from the faucet | [`391c207e…`](https://stellar.expert/explorer/testnet/tx/391c207ea71c901056309b64d0f3f18cd7b168883b22fd7a7d62de8f5bee2803) |
| LP deposits 20,000 ctUSD into the vault | [`4de5e6d2…`](https://stellar.expert/explorer/testnet/tx/4de5e6d2ff267d45fd98b205b344c3cd53844048553b4603894d689201ccd678) |
| Bob sells 5,000 dGOV to the vault (instant_exit, opens his ctUSD trustline) | [`304ba314…`](https://stellar.expert/explorer/testnet/tx/304ba3141f7012c0bbaa406c52f254c6a375e58fb50c7a2c88a9ffdf25be0bcd) |
| the issuer freezes Bob (desk.set_holder_authorized false) | [`0aeaeb71…`](https://stellar.expert/explorer/testnet/tx/0aeaeb71d782bb344f60081c0e801d179c0516cd39a8c96768cc4e5189aa62d5) |
| Bob's exit, sent now: refused on chain | [`1525c19b…`](https://stellar.expert/explorer/testnet/tx/1525c19b4cd191e6a15a5b46621bcc37baf946a79d6969827eef78adb6aca0e5) |
| keeper sends the vault's dGOV to the desk (submit_redemptions) | [`27db9838…`](https://stellar.expert/explorer/testnet/tx/27db9838e3967091c972376ee2063ac2409430702926cbcdd8299d09ba5941d9) |
| issuer publishes the next NAV (4% a year, accrued) | [`3534abb0…`](https://stellar.expert/explorer/testnet/tx/3534abb0141485917bbad666efcaeace643a5978a68043aa8167e54b78f0eeea) |
| keeper collects the redemption (settle) | [`c68b02e5…`](https://stellar.expert/explorer/testnet/tx/c68b02e5c92a4f5ff9d93933a069d099c9fe99679ef67461d5f6699310fbbb96) |
| LP redeems all its spLP | [`c057f964…`](https://stellar.expert/explorer/testnet/tx/c057f964dc7c5c63eb50f9574e05023d1d1d6ab8c982d60790312d2ada74f882) |

### Both demos from a fresh clone

Clone of commit `c57c95c` into an empty folder, `npm ci`, then both demos and `npm test` at the same time, all with exit code 0. Key transactions:

`npm run demo` (29 transactions in 225 s), vault [`CD4BFN7HJAGPH3ZNIJL6DP3SIEXQPSWGTKNI5R6XOXL5R5GY4LB6KMAL`](https://stellar.expert/explorer/testnet/contract/CD4BFN7HJAGPH3ZNIJL6DP3SIEXQPSWGTKNI5R6XOXL5R5GY4LB6KMAL)

| Step | Transaction |
|---|---|
| LP deposits 20,000 tUSD into the vault | [`9b42c6ca…`](https://stellar.expert/explorer/testnet/tx/9b42c6ca170f87bc00d63949a82eb250b22a667b1186b4d429b58ee5eaaf8d6b) |
| holder's exit, sent now: refused on chain | [`3494e34b…`](https://stellar.expert/explorer/testnet/tx/3494e34bc319a0203ff43264984f92ef7e7eee1435b444bee68508513223702b) |
| holder sells 5,000 dOVN to the vault (instant_exit) | [`6c0545eb…`](https://stellar.expert/explorer/testnet/tx/6c0545ebb9b8f333c2bd02d615136bfef90b6a8f4a42eb89c9507cf9f262b99b) |
| holder sells 1,000 dOVN for its client #1042 (instant_exit to a muxed address) | [`1a2f90ae…`](https://stellar.expert/explorer/testnet/tx/1a2f90ae9b9e5a530c11b5bd110056c88949e94b40e5ba92d561ab1452630635) |
| keeper sends the vault's dOVN to the desk (submit_redemptions) | [`82349725…`](https://stellar.expert/explorer/testnet/tx/823497255293d61fe04da74ec6c82649f6465a2efb10242fcb14d93a0db960e4) |
| keeper collects the redemption (settle) | [`0b92ee15…`](https://stellar.expert/explorer/testnet/tx/0b92ee153a7cf06d068fa235d49f5c685c085e72a2299895594bc8aae43e4c99) |
| LP redeems all its spLP | [`56a07670…`](https://stellar.expert/explorer/testnet/tx/56a07670d94727ef294d33f1def2b6b4d1b6464321a78e875c7eb8e4af59fcb4) |

`npm run demo:classic` (33 transactions in 240 s), vault [`CDCQCABCP36YZ7DD2JI3DVNJZC6F35CRL3C74TL4W4XZNUAGANWFLXFI`](https://stellar.expert/explorer/testnet/contract/CDCQCABCP36YZ7DD2JI3DVNJZC6F35CRL3C74TL4W4XZNUAGANWFLXFI)

| Step | Transaction |
|---|---|
| LP deposits 20,000 ctUSD into the vault | [`5ae675bd…`](https://stellar.expert/explorer/testnet/tx/5ae675bdc09b8e735e5ad173a88cf7fee23482f54393214915ae5ce8749aad04) |
| Bob sells 5,000 dGOV to the vault (instant_exit, opens his ctUSD trustline) | [`04bb4f91…`](https://stellar.expert/explorer/testnet/tx/04bb4f91c6424ea0a8623b84a68b588b3dfbddad7b8761e5bbbc068113f0d20e) |
| the issuer freezes Bob (desk.set_holder_authorized false) | [`85709814…`](https://stellar.expert/explorer/testnet/tx/85709814b4fddecfb2f262abc5306e217d83aa5262a7715f3c353b3857830f06) |
| Bob's exit, sent now: refused on chain | [`e10ecd22…`](https://stellar.expert/explorer/testnet/tx/e10ecd22a9915f7e48828747a4ce66296300ffc4ec35d5fc8209cc6dd06c65a3) |
| keeper sends the vault's dGOV to the desk (submit_redemptions) | [`244681c8…`](https://stellar.expert/explorer/testnet/tx/244681c8eaa8fb837afa5c7ee1885a76f99942a0905394d3fee19d173e5fc2b4) |
| keeper collects the redemption (settle) | [`06a73615…`](https://stellar.expert/explorer/testnet/tx/06a7361516f8db5f397191e03564b0a21ffcffb26fd83511909c3700d10face5) |
| LP redeems all its spLP | [`e7574f74…`](https://stellar.expert/explorer/testnet/tx/e7574f744be8c4608786522d96c3fab6a0ab1aadcd17e7cc7ca057ebac41b1bb) |

## Testnet: `npm run demo:classic` (2026-12-22)

31 transactions in 231 s, exit code 0.

- **Trustline.** Before the exit, Bob has no ctUSD trustline: a payment from the LP is refused in simulation with `Error(Contract, #13)` (nothing was sent). Horizon lists five effects for [`e18184d0…`](https://stellar.expert/explorer/testnet/tx/e18184d0627ee7af8bc1cfcd81ef5834ead2fff90af0f86f70c614adbcb60bf0): 5,000 dGOV leave Bob's account for the vault, `trustline_created` for ctUSD, and 4,990 ctUSD go from the vault to Bob.
- **Freeze.** After [`77fe590b…`](https://stellar.expert/explorer/testnet/tx/77fe590b78d7fa2a58b65a834c5eff9a06b7eb299393e8312e15258a434f019d), an exit of Bob's last 1,000 dGOV is refused in simulation with `Error(Contract, #2)` (`NotEligible`).

| Contract | ID |
|---|---|
| `dGOV (SAC)` | [`CANVYMR365UVFX6FDTZIOXUUOLP4QGCWQE7DMZBSDA76THOM4M4JGGTJ`](https://stellar.expert/explorer/testnet/contract/CANVYMR365UVFX6FDTZIOXUUOLP4QGCWQE7DMZBSDA76THOM4M4JGGTJ) |
| `ctUSD (SAC)` | [`CCTOPAGQ75HKSMQ5K2BMKHCE3Q4XQLDTK62DFEGPMCTZL3NJBCCCMJZ3`](https://stellar.expert/explorer/testnet/contract/CCTOPAGQ75HKSMQ5K2BMKHCE3Q4XQLDTK62DFEGPMCTZL3NJBCCCMJZ3) |
| `nav-oracle` | [`CDGBI6TQA6VTMOJHTPFYPJRERB5I7R4UOZ74C5VWEGSG3ND2XTPHCZVK`](https://stellar.expert/explorer/testnet/contract/CDGBI6TQA6VTMOJHTPFYPJRERB5I7R4UOZ74C5VWEGSG3ND2XTPHCZVK) |
| `nav-reference` | [`CDY2MA33BWKDPCU32GK3EXRFRBWSVV4HEGTCDBW6QQ5LFTUUTABUXDKY`](https://stellar.expert/explorer/testnet/contract/CDY2MA33BWKDPCU32GK3EXRFRBWSVV4HEGTCDBW6QQ5LFTUUTABUXDKY) |
| `sac-faucet` | [`CBYYFIU2223FDYYGTIF7ZC4KCFQKBQ7E7CPDA45LHNUTJLYRDBVZD4PG`](https://stellar.expert/explorer/testnet/contract/CBYYFIU2223FDYYGTIF7ZC4KCFQKBQ7E7CPDA45LHNUTJLYRDBVZD4PG) |
| `redemption-desk` | [`CB3V2ITZQGVC5XEF2ODSN4JGKEAZ2C23TRJQH2DBJPLHY6EZHWBUQZNB`](https://stellar.expert/explorer/testnet/contract/CB3V2ITZQGVC5XEF2ODSN4JGKEAZ2C23TRJQH2DBJPLHY6EZHWBUQZNB) |
| `spillway-vault` | [`CCCGDM2J5IYKWDEJ4BTVPBFWHCPJXA4FR7NAAFZ7TF4J3S7ZWY72IZAE`](https://stellar.expert/explorer/testnet/contract/CCCGDM2J5IYKWDEJ4BTVPBFWHCPJXA4FR7NAAFZ7TF4J3S7ZWY72IZAE) |

| Step | Transaction |
|---|---|
| dGOV issuer sets AUTH_REQUIRED, AUTH_REVOCABLE and AUTH_CLAWBACK_ENABLED | [`90915a9e…`](https://stellar.expert/explorer/testnet/tx/90915a9e4429f5118ec4a344d472c9526b10e3a95dbff97760932380df712cd9) |
| deploy the dGOV Stellar Asset Contract | [`f4749f32…`](https://stellar.expert/explorer/testnet/tx/f4749f32ff1c775e504fb5421874ce3ecdd694c25928ff2c02c33a644b9a76ab) |
| deploy the ctUSD Stellar Asset Contract | [`f93a2d2a…`](https://stellar.expert/explorer/testnet/tx/f93a2d2a847bbb7eb0c4b481c31fccb2dc63d52b23b93305d6bb71e6042f0e3b) |
| deploy nav-oracle | [`cb57f6c3…`](https://stellar.expert/explorer/testnet/tx/cb57f6c3598ac3686f5d9a75b36da2c242a96a0d207620dbe59a46df80fc8879) |
| deploy nav-reference | [`a332a6bf…`](https://stellar.expert/explorer/testnet/tx/a332a6bfbe55edf0c2f79b48feadeb5496346a169e862aed818dbadbdb94da8f) |
| deploy sac-faucet | [`dc1b43b7…`](https://stellar.expert/explorer/testnet/tx/dc1b43b7544c9fe1200ddf975b974a2482f2a9dccb6bffcb5716856ac17c6867) |
| deploy redemption-desk | [`e451ef10…`](https://stellar.expert/explorer/testnet/tx/e451ef107adfa72c53ebd1a1b6072bbcf56e1882fb19e61d533cf3ffdf8a2d6d) |
| deploy spillway-vault | [`b03289a0…`](https://stellar.expert/explorer/testnet/tx/b03289a0ad91a6782d46c1b1b1e95ab8d510a8b7b3d6827e7d6c3b96da708cb1) |
| dGOV issuer makes the redemption desk the asset's admin | [`1d26cd8a…`](https://stellar.expert/explorer/testnet/tx/1d26cd8ae9f71a83004de8571901fa3dd9256a9d786ba43428230d52a8ae1ea5) |
| dGOV issuer locks its account (master key weight 0) | [`72ce2c35…`](https://stellar.expert/explorer/testnet/tx/72ce2c35bf6fa154891a242a60836ff99a3a2dcbd6b09396bbced25929fa10b7) |
| ctUSD issuer makes the faucet the asset's admin | [`5e6d3dc7…`](https://stellar.expert/explorer/testnet/tx/5e6d3dc75ab0112053b9fbe658d774fe6e2390a4996444b2236a8a3eca850cb3) |
| ctUSD issuer locks its account (master key weight 0) | [`9032cf81…`](https://stellar.expert/explorer/testnet/tx/9032cf81ede44f277b048a1657f0b589ccfde07f16e3443b058cf23f8df8f255) |
| desk.set_holder_authorized(desk) | [`9d704084…`](https://stellar.expert/explorer/testnet/tx/9d704084152dc8f8f3f00267d4fef64231f11ba8d90d2b5977b3bd93d97f9abe) |
| desk.set_holder_authorized(vault) | [`f16e9b3e…`](https://stellar.expert/explorer/testnet/tx/f16e9b3e587b12a8080f97948b581ad09132c70b29489f85e52bee115e3771f8) |
| oracle.publish(NAV 1.0000000) | [`3cafa8d7…`](https://stellar.expert/explorer/testnet/tx/3cafa8d76125e24cdbf0c3a0da10d9f82a249df448a6c616facb1ee0c4ddfb33) |
| reference.publish(NAV 1.0000000) | [`4757f68e…`](https://stellar.expert/explorer/testnet/tx/4757f68e9c7751ad272683a576c8fb30f63fd84a1ecd3f403b9ac5df4510e7cc) |
| vault.set_reference_feed(reference) | [`768a6fef…`](https://stellar.expert/explorer/testnet/tx/768a6fefa14f2a10a839694919266955413424457c23e3220d13f28572f5701b) |
| desk.set_self_authorize_enabled(true) | [`104fdb1a…`](https://stellar.expert/explorer/testnet/tx/104fdb1a75a1502f9c16b7c285ef2d98d8d6c33b1b20f266eafa01ad152d948a) |
| Alice takes 100,000 ctUSD from the faucet (which opens her trustline) | [`626901b3…`](https://stellar.expert/explorer/testnet/tx/626901b35a9c0bd4eca8075c16a1bfa29b881ff484fe903a5084d0271c601062) |
| Alice is approved as a dGOV holder (simulated KYC) | [`a89213a6…`](https://stellar.expert/explorer/testnet/tx/a89213a65459e38515ea498aeafb77c8ecda4c672b12dcc95d4e62c00d8ab24a) |
| Alice subscribes 100,000 ctUSD at the fund's desk | [`61faca1f…`](https://stellar.expert/explorer/testnet/tx/61faca1f074af138d8cc9e2b84797058f5ed3d914d4805a2df9f720cd7e79b7d) |
| Bob is approved as a dGOV holder (simulated KYC) | [`2bf3b6bb…`](https://stellar.expert/explorer/testnet/tx/2bf3b6bbd0f26a7b76bd6312b90e7c64927c8b769189d4a6b5a1015ddf9dafda) |
| Alice transfers 6,000.00 dGOV to Bob | [`93fc2b1d…`](https://stellar.expert/explorer/testnet/tx/93fc2b1da283064b615b790bcfa4e1f92331e010eef399f54ca6812c979a05fe) |
| LP takes 21,000 ctUSD from the faucet | [`ccd94dcd…`](https://stellar.expert/explorer/testnet/tx/ccd94dcd2e8e95795713bf20c860325e7234e4422b67abdf7767bc481dfafbc4) |
| LP deposits 20,000 ctUSD into the vault | [`063fc6d2…`](https://stellar.expert/explorer/testnet/tx/063fc6d2bd1b3a8fd15d692b63c64030972d8c687b06e02b6c81f372eb4d25e8) |
| Bob sells 5,000 dGOV to the vault (instant_exit, opens his ctUSD trustline) | [`e18184d0…`](https://stellar.expert/explorer/testnet/tx/e18184d0627ee7af8bc1cfcd81ef5834ead2fff90af0f86f70c614adbcb60bf0) |
| the issuer freezes Bob (desk.set_holder_authorized false) | [`77fe590b…`](https://stellar.expert/explorer/testnet/tx/77fe590b78d7fa2a58b65a834c5eff9a06b7eb299393e8312e15258a434f019d) |
| keeper sends the vault's dGOV to the desk (submit_redemptions) | [`278b45c3…`](https://stellar.expert/explorer/testnet/tx/278b45c3a63c2a94e71981b59f1f459d3cd2aabda9567a6afe15896df0c0f8de) |
| issuer publishes the next NAV (4% a year, accrued) | [`ba879fcf…`](https://stellar.expert/explorer/testnet/tx/ba879fcf3b8f916b5b977f22ca84fc2a311e7bb5511694036ae71324b42027ed) |
| keeper collects the redemption (settle) | [`3af3a36e…`](https://stellar.expert/explorer/testnet/tx/3af3a36efd1e0aa542ce06123b18b0703b4ff2cab262a9edb3e0c37800c5dc4f) |
| LP redeems all its spLP | [`4486d814…`](https://stellar.expert/explorer/testnet/tx/4486d81426563387c26d732864903df01bad000a182a5ae0761f452bb97f699f) |

## Testnet: both demos from a fresh clone (2026-12-22)

`git clone` of commit `895f2c1` into an empty folder, `npm install`, then `npm run demo` and `npm run demo:classic` at the same time, both with exit code 0. Key transactions:

`npm run demo` (28 transactions in 219 s), vault [`CBTJH7WQ5F7JZ7RWHVASQZ25B6NUBKBOBSBRPVI6SJTPCNMVULQBTPF4`](https://stellar.expert/explorer/testnet/contract/CBTJH7WQ5F7JZ7RWHVASQZ25B6NUBKBOBSBRPVI6SJTPCNMVULQBTPF4), current builds. The LP deposited 20,000 tUSD and withdrew 20,012.0005999 tUSD.

| Step | Transaction |
|---|---|
| LP deposits 20,000 tUSD into the vault | [`d4d3e66c…`](https://stellar.expert/explorer/testnet/tx/d4d3e66c1b6e994cff2e48c78611ba10caa0e83ab4241899fe31227eb4c3f549) |
| holder sells 5,000 dOVN to the vault (instant_exit) | [`689a80e5…`](https://stellar.expert/explorer/testnet/tx/689a80e5172e2601b61841f328b83795e76b39dc5088bac66d7605965c5a4ef0) |
| holder sells 1,000 dOVN for its client #1042 (instant_exit to a muxed address) | [`56cbb520…`](https://stellar.expert/explorer/testnet/tx/56cbb5200688c55bd1dfd05c5f1e6aaee950c6824d08be8f7f1a1f48ef689871) |
| keeper sends the vault's dOVN to the desk (submit_redemptions) | [`ec3edeb4…`](https://stellar.expert/explorer/testnet/tx/ec3edeb4987b9a9a8280649172c633d1d4dbf52731a60c9c5e0fcccd9c464e12) |
| keeper collects the redemption (settle) | [`9fed2b74…`](https://stellar.expert/explorer/testnet/tx/9fed2b74251a32881eb2ab96df082c320679ef0be2d01158dd92a9bea0ae190d) |
| LP redeems all its spLP | [`cd1aa3e0…`](https://stellar.expert/explorer/testnet/tx/cd1aa3e019b6d0f3f84256c8a415b1bebffdf4f7a677f5acdb67033ef65ce9f4) |

`npm run demo:classic` (31 transactions in 238 s), vault [`CBXMTOP76RTXDOPKWLUWBCC62YO7ANNFX5Y6WXJ7HGTBEAROSSKFJ5GC`](https://stellar.expert/explorer/testnet/contract/CBXMTOP76RTXDOPKWLUWBCC62YO7ANNFX5Y6WXJ7HGTBEAROSSKFJ5GC). The LP deposited 20,000 ctUSD and withdrew 20,010.0004999 ctUSD.

| Step | Transaction |
|---|---|
| LP deposits 20,000 ctUSD into the vault | [`3ea5c8d1…`](https://stellar.expert/explorer/testnet/tx/3ea5c8d1349d7fbc5ead07f515be6f9f18804d1314ac0409f3de3ff07c37e62b) |
| Bob sells 5,000 dGOV to the vault (instant_exit, opens his ctUSD trustline) | [`484504bd…`](https://stellar.expert/explorer/testnet/tx/484504bd0a3ba1dda1648373e3c11fbdb6e941e99e6a77e62658e337241503ef) |
| the issuer freezes Bob (desk.set_holder_authorized false) | [`fddec5a5…`](https://stellar.expert/explorer/testnet/tx/fddec5a51fa6833908824617109e6ea3d7103d1262031811020cd05a6a37dd42) |
| keeper sends the vault's dGOV to the desk (submit_redemptions) | [`7d35f1d2…`](https://stellar.expert/explorer/testnet/tx/7d35f1d2db035dc52240afd8ed3998901cb895e0e0689275314ee75baf4fecde) |
| keeper collects the redemption (settle) | [`d90e453f…`](https://stellar.expert/explorer/testnet/tx/d90e453f9fbdc1be8ee032865d92a40775229210968dd96190ccf6e1622718b6) |
| LP redeems all its spLP | [`8114341f…`](https://stellar.expert/explorer/testnet/tx/8114341f21b4b2d8d40de9a1b05a04087221de9228b69e5e8e94cec97298825a) |

## Testnet: `npm run demo` from a fresh clone (2026-12-21)

`git clone https://github.com/W0lfyo/spillway.git` into an empty folder (commit `a507295`), then `npm install` (99 s) and `npm run demo` with Node 26.13.1 and no `.env`: **28 transactions in 215 s, exit code 0**. Selected transactions (the run printed all 28):

| Step | Transaction |
|---|---|
| LP deposits 20,000 tUSD into the vault | [`adfc2ef2…`](https://stellar.expert/explorer/testnet/tx/adfc2ef210c15ab96aa517cedefd8283d2f5ad7e5de1e52e5df3e8c4f9e23bae) |
| Second source publishes a NAV 0.5% lower; the vault then refuses to price an exit (`NavDivergence`, #23) | [`bf8d722f…`](https://stellar.expert/explorer/testnet/tx/bf8d722fdd10e0cd47914b4fe3d6055093e568972de9b0abdd8a4ddc62230da2) |
| Holder sells 5,000 dOVN to the vault (`instant_exit`) | [`2bf4ce49…`](https://stellar.expert/explorer/testnet/tx/2bf4ce49ee5faa8d18e6f7870ac92678405bf8c1b9df0a8e817a802675e3cb73) |
| Holder sells 1,000 dOVN for its client #1042: 998.00 tUSD to a muxed address | [`35f6d14f…`](https://stellar.expert/explorer/testnet/tx/35f6d14f887d9cc4c8becc82b9300c8f6598c666f8b4ae5b6a3931d97842cc83) |
| Keeper sends the vault's dOVN to the desk (`submit_redemptions`) | [`b129c00f…`](https://stellar.expert/explorer/testnet/tx/b129c00fc786e71914d27ce2b4a71c4eb051cf26f7d3a333cac658e36ee727b7) |
| Keeper collects 6,000.0006 tUSD (`settle`) | [`b0907b72…`](https://stellar.expert/explorer/testnet/tx/b0907b72d2fd801fb4650da6e87e40054fd32f75281f00dacf7807cdeef4c17d) |
| LP redeems all its spLP: 20,012.0005999 tUSD for 20,000 deposited | [`0629f8d5…`](https://stellar.expert/explorer/testnet/tx/0629f8d59a7b75304188c84378218aa0a9f14fce21d628aaf8a8ac773261dbce) |

Vault of this run: [`CBGLVRGYIUTSWB2K32ANWAHTDUZ7OYXFMVEJDF43U3IT4QRP5OFG7WBG`](https://stellar.expert/explorer/testnet/contract/CBGLVRGYIUTSWB2K32ANWAHTDUZ7OYXFMVEJDF43U3IT4QRP5OFG7WBG).

## Testnet: `npm run demo` with custodial payouts and two NAV sources (2026-12-21)

`npm run demo -- --markdown` on the code of 2026-12-21: exit code 0, 28 transactions in 214 s. Each demo run deploys its own contracts with throwaway Friendbot accounts, so these IDs belong to this run only.

| Account (throwaway) | Role | Address |
|---|---|---|
| issuer | simulated fund issuer: admin, publisher of both NAV feeds | [`GAXTB2JIOH5LWG3G5IPN7C4DTKXH35WVVDVRTZOIUSHSMHTN3HRHK5KE`](https://stellar.expert/explorer/testnet/account/GAXTB2JIOH5LWG3G5IPN7C4DTKXH35WVVDVRTZOIUSHSMHTN3HRHK5KE) |
| lp | liquidity provider | [`GDYBSIYZX453OFEH3GLWXAJE7BJ37LLH3J4GRKXVDFMHVI7WRQZWZWAG`](https://stellar.expert/explorer/testnet/account/GDYBSIYZX453OFEH3GLWXAJE7BJ37LLH3J4GRKXVDFMHVI7WRQZWZWAG) |
| holder | fund holder with (simulated) KYC, also acting as a custodian | [`GC6CKUO2C2AOFZL73SENNPEWHNESQTTEK73UHCZQSQJ4DS3Q6XPIL2TD`](https://stellar.expert/explorer/testnet/account/GC6CKUO2C2AOFZL73SENNPEWHNESQTTEK73UHCZQSQJ4DS3Q6XPIL2TD) |
| keeper | anyone: calls `submit_redemptions` and `settle` | [`GBL27SZ4HOOPZWNFH34B3FDP7EAUGNKLS64LNDHRWBZP773I67BG4L52`](https://stellar.expert/explorer/testnet/account/GBL27SZ4HOOPZWNFH34B3FDP7EAUGNKLS64LNDHRWBZP773I67BG4L52) |

| Contract | ID |
|---|---|
| `mock-kyc` | [`CDQYIWCQK5FJC3H3JBY7JXBEJBDL5BUW4UXJM3ZVGSJ6EWXY3EBF4GTB`](https://stellar.expert/explorer/testnet/contract/CDQYIWCQK5FJC3H3JBY7JXBEJBDL5BUW4UXJM3ZVGSJ6EWXY3EBF4GTB) |
| `mock-compliance` | [`CAAFXQ4FHORWDZHOQWNN26DHFGZKOWBSY4VELG5DGDDZYBGQXFSTG3AW`](https://stellar.expert/explorer/testnet/contract/CAAFXQ4FHORWDZHOQWNN26DHFGZKOWBSY4VELG5DGDDZYBGQXFSTG3AW) |
| `mock-fund` (dOVN) | [`CBGS7UXEZ5CDK2KIPVSKRVJCFQKAO223YDOWB4NI2GOFIRK4E6MTNJXP`](https://stellar.expert/explorer/testnet/contract/CBGS7UXEZ5CDK2KIPVSKRVJCFQKAO223YDOWB4NI2GOFIRK4E6MTNJXP) |
| `nav-oracle` (the fund's NAV feed) | [`CCHQYRXPODNBMEHBCUF44BPOAXGZT2Q3FYB4ASFTR4A4VQO7QPZ2C27X`](https://stellar.expert/explorer/testnet/contract/CCHQYRXPODNBMEHBCUF44BPOAXGZT2Q3FYB4ASFTR4A4VQO7QPZ2C27X) |
| `nav-oracle` (reference NAV feed) | [`CBYFP2Z2XAPVUFLG7GIJO5MLBL7N3VSU3W767EUVMSYHK7BPVQJDU66P`](https://stellar.expert/explorer/testnet/contract/CBYFP2Z2XAPVUFLG7GIJO5MLBL7N3VSU3W767EUVMSYHK7BPVQJDU66P) |
| `test-usd` (tUSD) | [`CCHH6P74YSDMECBSGSS6LNN6QQMXKEYO5EKJQCBFWTEE2XGSLOGB7RKZ`](https://stellar.expert/explorer/testnet/contract/CCHH6P74YSDMECBSGSS6LNN6QQMXKEYO5EKJQCBFWTEE2XGSLOGB7RKZ) |
| `redemption-desk` | [`CBUSH7UJXO3ULKSWL577D2UPC55GADXHZZQKSDZJZZFT7PSVRG4Q7UBX`](https://stellar.expert/explorer/testnet/contract/CBUSH7UJXO3ULKSWL577D2UPC55GADXHZZQKSDZJZZFT7PSVRG4Q7UBX) |
| `spillway-vault` | [`CAZFWQA3MGK4MOQ2RBBVS4PPACO3I3YNHUUOBL5MCJ3AJZNWG5JLRQJ3`](https://stellar.expert/explorer/testnet/contract/CAZFWQA3MGK4MOQ2RBBVS4PPACO3I3YNHUUOBL5MCJ3AJZNWG5JLRQJ3) |

Outcome:

- **Second NAV source.** The reference feed published a NAV 0.5% below the fund's; `quote_exit` was then refused in simulation with `Error(Contract, #23)` (`NavDivergence`; nothing was sent). After the reference feed published the right NAV again, exits reopened.
- **Exits.** The holder sold 5,000 dOVN for 4,990 tUSD, then 1,000 dOVN for 998 tUSD on behalf of its client #1042, paid to `MC6CKUO2C2AOFZL73SENNPEWHNESQTTEK73UHCZQSQJ4DS3Q6XPIKAAAAAAAAAAECIIJE` (its own account with sub-account 1042). Read back from testnet with `getTransaction`, that transaction's events are a tUSD `transfer` with `to_muxed_id: 1042` and the vault's `instant_exit` with `muxed_id: 1042`.
- **LP.** After the 60 s settlement delay the desk paid 6,000.0006 tUSD for the 6,000 dOVN. The LP deposited 20,000 tUSD and withdrew 20,012.0005999 tUSD: 12 tUSD of fees plus 0.0006 tUSD of fund yield, minus 10⁻⁷ tUSD of rounding in the vault's favour.

| Step | Transaction |
|---|---|
| deploy mock-kyc → CDQYIWCQK5FJC3H3JBY7JXBEJBDL5BUW4UXJM3ZVGSJ6EWXY3EBF4GTB | [`afa7e85b…`](https://stellar.expert/explorer/testnet/tx/afa7e85b1b6c5596452bd289b03db953cd78529501802b39ab3b793313d86e9f) |
| deploy mock-compliance → CAAFXQ4FHORWDZHOQWNN26DHFGZKOWBSY4VELG5DGDDZYBGQXFSTG3AW | [`754a0e44…`](https://stellar.expert/explorer/testnet/tx/754a0e447fb7aa9468570ed10d3f9a4521893ad5b0be349660a1c9de4c6eeba5) |
| deploy mock-fund → CBGS7UXEZ5CDK2KIPVSKRVJCFQKAO223YDOWB4NI2GOFIRK4E6MTNJXP | [`c3bb0caf…`](https://stellar.expert/explorer/testnet/tx/c3bb0caf36043ac5e34adbc073a1ed5fe103988a8cc8f3b80974e960bb18b856) |
| deploy nav-oracle → CCHQYRXPODNBMEHBCUF44BPOAXGZT2Q3FYB4ASFTR4A4VQO7QPZ2C27X | [`a7fdb245…`](https://stellar.expert/explorer/testnet/tx/a7fdb245b632530372a45c10a2329106cbb822cfd45ece6f48c6a2c22d4cb5af) |
| deploy nav-reference → CBYFP2Z2XAPVUFLG7GIJO5MLBL7N3VSU3W767EUVMSYHK7BPVQJDU66P | [`295fb44c…`](https://stellar.expert/explorer/testnet/tx/295fb44cb5d89523156d0bfb63b481b3220cd7b749e74535bb59a49ccfad9c39) |
| deploy test-usd → CCHH6P74YSDMECBSGSS6LNN6QQMXKEYO5EKJQCBFWTEE2XGSLOGB7RKZ | [`77e54327…`](https://stellar.expert/explorer/testnet/tx/77e5432729a62894120387cc3f0501e93a89d2fbc06c0045e38ee828eac28448) |
| deploy redemption-desk → CBUSH7UJXO3ULKSWL577D2UPC55GADXHZZQKSDZJZZFT7PSVRG4Q7UBX | [`bbc5ca4a…`](https://stellar.expert/explorer/testnet/tx/bbc5ca4acc2cc082e3578ba34d9e374d4652036a4f0f9052a0b6990782d4a5bd) |
| deploy spillway-vault → CAZFWQA3MGK4MOQ2RBBVS4PPACO3I3YNHUUOBL5MCJ3AJZNWG5JLRQJ3 | [`95ec622e…`](https://stellar.expert/explorer/testnet/tx/95ec622ebf8744964eb34cab201ace8b9702346adcb8359b5f791095c608bfc1) |
| compliance.bind_token(fund) | [`3ea24e13…`](https://stellar.expert/explorer/testnet/tx/3ea24e13a4d05e6f5035ad5bdc55edc4632a5cf9fe09110ddb47fee9b6161d7d) |
| kyc.set_verified(desk) | [`24d81929…`](https://stellar.expert/explorer/testnet/tx/24d819298786d969c78fee99842e81cffdaa8c8c86a0f234e6abff58725d966b) |
| kyc.set_verified(vault) | [`e682d6e4…`](https://stellar.expert/explorer/testnet/tx/e682d6e48e637d5613337ff78947a9d8078d5e8f7de3a8bb83a3cdf7dbd56eaa) |
| fund.grant_role(desk, manager) | [`e765db3f…`](https://stellar.expert/explorer/testnet/tx/e765db3f73905a1df4771142b5ba95960f64e9f52311e405982be790ab9b5d53) |
| oracle.publish(NAV 1.0000000) | [`c947c1cb…`](https://stellar.expert/explorer/testnet/tx/c947c1cb44d3458483c9d0ec57236f774d61307fd91d67f3142dad78d77bfca5) |
| reference.publish(NAV 1.0000000) | [`813d6535…`](https://stellar.expert/explorer/testnet/tx/813d6535b3c8538aec8d18ee89843ff94c7da190ec92a45ba5e1aaeafdd57965) |
| vault.set_reference_feed(reference) | [`791b0608…`](https://stellar.expert/explorer/testnet/tx/791b0608959f1fb82df3b13c28cb0fb54685b064f1a816b7cce26de829f59046) |
| issuer approves the holder's KYC | [`5ed0e737…`](https://stellar.expert/explorer/testnet/tx/5ed0e73721b60b0cb4c54a7956935ef10ef4b356c257f5a1e0bc1b3776631aa1) |
| holder takes 100,000 tUSD from the faucet | [`15f8479d…`](https://stellar.expert/explorer/testnet/tx/15f8479dba4fe5bf2ad06a23f392d41b6ca6be07ffb3c6f346560d8ef84edc2d) |
| holder subscribes 100,000 tUSD at the fund's desk | [`b20e2aaf…`](https://stellar.expert/explorer/testnet/tx/b20e2aaf63ff9a5a1ebb22429096acd95c3237e9d40dc6d515a5f98fe48ab527) |
| LP takes 20,000 tUSD from the faucet | [`a513c679…`](https://stellar.expert/explorer/testnet/tx/a513c679765080b798281a8d675a7c4b2a94f86dd3bcbe406c5c892f39ac68ad) |
| LP deposits 20,000 tUSD into the vault | [`d41975f4…`](https://stellar.expert/explorer/testnet/tx/d41975f4673c01322bb4c5c81c24f86a5eb8abf0dbeb85c321c422ad6b449491) |
| second source publishes a NAV 0.5% lower (a simulated fault) | [`5b2a97d7…`](https://stellar.expert/explorer/testnet/tx/5b2a97d7943847a2ee0266f68acb5d2faaac73d8d5777864f419e57ef7917b81) |
| second source publishes the right NAV again | [`636cd9f2…`](https://stellar.expert/explorer/testnet/tx/636cd9f27a3774f4ae7945f6bfd5b265493fea00ab6e5018d1209c6372d92c7c) |
| holder sells 5,000 dOVN to the vault (instant_exit) | [`d008fdb6…`](https://stellar.expert/explorer/testnet/tx/d008fdb63f0ea3d0c8cb8849d3179908b020b1b9ad18fb02d1f32dec2e6746e3) |
| holder sells 1,000 dOVN for its client #1042 (instant_exit to a muxed address) | [`b53d7402…`](https://stellar.expert/explorer/testnet/tx/b53d74024e878ecaec32cec6f9e31625de5d0631b6999ce242dff00dbbd7b757) |
| keeper sends the vault's dOVN to the desk (submit_redemptions) | [`964436cd…`](https://stellar.expert/explorer/testnet/tx/964436cd7b78373d9e960456aed50137c2a12eb3e2bda91e932afba581be153b) |
| issuer publishes the next NAV (4% a year, accrued) | [`be814ece…`](https://stellar.expert/explorer/testnet/tx/be814ece2b3b9bd1f945b92c58597a68a9d09877f1c6cfd472cd1e9bb1c6059a) |
| keeper collects the redemption (settle) | [`e4817a95…`](https://stellar.expert/explorer/testnet/tx/e4817a95312714af6a30d5a199f06ab63582e8283c15204e4353ccb5ffeef2e7) |
| LP redeems all its spLP | [`ff12954c…`](https://stellar.expert/explorer/testnet/tx/ff12954cd853533fa96142efe61a88ec83e4693bd413c2b23f5ee6746365ae82) |
exit=0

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

## Testnet: first test of the gated token (2026-12-15, superseded)

Purpose: prove that the OpenZeppelin RWA token builds with `soroban-sdk` 30.0.0 and works on testnet (Protocol 30). These contracts are **simulated** stand-ins for a real fund's infrastructure and are superseded by the deployments above.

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
