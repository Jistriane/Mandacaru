## Deploy reportado — Futurenet, 2026-12-03

Os documentos do projeto registram que uma nova geração foi implantada e
wired, sem migração dos contratos anteriores, e listam IDs e hashes em
`caatinga.artifacts.json` e `docs/DEPLOY.md`.

Em 2026-12-03T14:33:41Z, foi consultado o RPC oficial
`https://rpc-futurenet.stellar.org`. `stellar ledger latest --rpc-url
https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future
Network ; October 2022' --output json` retornou ledger `136402`, protocolo
`30` e hash
`2eb2c5b97e0f94ba3a2e65d02f72eadff94fe5e31c0f95d6823a49bf9aa12d6e`.

Na checagem read-only mais recente desta sessão, `date -u` retornou
`2026-12-03T18:56:22Z`. No RPC
`https://rpc-futurenet.stellar.org`, `stellar ledger latest --output json`
retornou sequence `139553`, `protocolVersion` `30` e hash
`761c3f3f0506904e3fda252638f78b169d343498e213c13f8458cd0a7a6a5781`.
Quatro `stellar contract fetch` read-only executados durante essa checagem
retornaram exatamente os hashes do manifest indicados na tabela abaixo.
Como as chamadas de ledger e de fetch não informam um ledger individual para
cada fetch, não se afirma que os fetches ocorreram exatamente na sequence
`139553`.

Essas consultas confirmam os hashes obtidos da rede e os getters descritos
abaixo, mas não validam o wiring completo nem os fluxos com carteira real.
Não presumir que dados da geração anterior foram migrados.

### Estado da evidência on-chain

Nesta sessão, `stellar contract fetch --id <ID> --rpc-url
https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future
Network ; October 2022' | sha256sum` retornou, para cada contrato atual,
hash idêntico ao campo `wasmHash` de `caatinga.artifacts.json`:

| Contrato | ID | SHA-256 obtido da rede |
|---|---|---|
| reputation | `CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ` | `d626881be1e91e5aa5e102d4dc7ff23edfb905c9183f602a04cd6cfeb1f3229f` |
| receipt_token | `CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE` | `6ec63d149da468b05e0d8bf40aefb2af63e993eb2b540f6a479d890a3067df1c` |
| arbiter_court | `CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62` | `4b9391836685e21b8b9013eca2510e935fa5afcd752f845f69cb45b82c2b963a` |
| escrow_core | `CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3` | `17280fa56cf10142ae93a5272cf1977f03bd149fb07fdcea402e7434036f648c` |

Em uma sessão anterior, chamadas explícitas `stellar contract invoke
... --send=no -- ...` retornaram versão `1` para os quatro contratos. Para
`receipt_token`, também retornaram nome `Receipt`, símbolo `RCT`, decimais
`18` e `total_supply` `0`. Esses resultados não são atribuídos a uma sequence
de ledger individual.

### Getters read-only atuais — 2026-12-03

Por volta de `2026-12-03T19:26Z` (sessão atual), foram consultados getters
Futurenet com `stellar contract invoke --id <ID> --rpc-url
https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future
Network ; October 2022' --send=no -- <getter> [argumentos]`. O modo
`--send=no` executa a invocação sem enviar uma transação. Resultados:

| Contrato | Getter | Resultado |
|---|---|---|
| `escrow_core` | `get_fee_bps` | `100` |
| `escrow_core` | `is_paused` | `false` |
| `escrow_core` | `is_wiring_locked` | `true` |
| `escrow_core` | `get_allowed_token_count` | `1` |
| `escrow_core` | `is_token_allowed(XLM SAC CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT)` | `true` |
| XLM SAC `CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT` | `decimals` | `7` |
| `arbiter_court` | `get_arbiters` | [`GCMF6NK66544JE7QM5S7I7M4AR5TXAWGLGAUQS2TLIOPL72WEII3K62`] |
| `arbiter_court` | `get_evidence_window_secs` | `3600` |
| `arbiter_court` | `is_wiring_locked` | `true` |
| `arbiter_court` | `is_escrow_bound` | `true` |

O ledger `latest` observado por volta de `2026-12-03T19:26:05Z` foi a
sequence `139909`; isso é apenas contexto da consulta e não atribui qualquer
getter ou fetch a essa sequence, pois essas chamadas não forneceram ledger
individual. Uma tentativa de consultar `is_arbiter` não foi interpretável:
a CLI tentou resolver o endereço como alias e falhou; não se registra esse
resultado como sucesso.

#### Saída bruta das leituras read-only — 2026-12-04

Observação iniciada em `2026-12-04T00:54:59Z`. O ledger `latest` retornou
sequence `143856`, protocolo `30` e hash
`87c878582e7a90db36560965972c8b51344575c2bcdf30b3bbc0441a66e37e41`.
Isso é apenas contexto; as invocações seguintes não informam a sequence
individual. Origem de simulação: `GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ`
(endereço público resolvido do alias `futurenet-deployer`; não comprova
administração, multisig ou autorização). A forma executada foi
`stellar contract invoke --id <ID> --source-account <ORIGEM> --rpc-url
https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future
Network ; October 2022' --send=no -- <getter> [argumentos]`.

```text
$ stellar ledger latest --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --output json
{"id":"87c878582e7a90db36560965972c8b51344575c2bcdf30b3bbc0441a66e37e41","protocolVersion":30,"sequence":143856}

$ stellar contract invoke --id CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- get_fee_bps
100
$ stellar contract invoke --id CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- is_paused
false
$ stellar contract invoke --id CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- is_wiring_locked
true
$ stellar contract invoke --id CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- get_allowed_token_count
1
$ stellar contract invoke --id CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- is_token_allowed --token CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT
true
$ stellar contract invoke --id CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- decimals
7
$ stellar contract invoke --id CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- decimals
18
$ stellar contract invoke --id CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- get_arbiters
["GCMF6NK66544JE7QM5S7I7M4AR5TXAWGLGAUQS2TLIOPL72WEII3K62"]
$ stellar contract invoke --id CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- get_evidence_window_secs
3600
$ stellar contract invoke --id CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- is_wiring_locked
true
$ stellar contract invoke --id CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62 --source-account GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ --rpc-url https://rpc-futurenet.stellar.org --network-passphrase 'Test SDF Future Network ; October 2022' --send=no -- is_escrow_bound
true
```

As invocações foram somente leitura; nenhuma transação foi enviada.

Esta evidência descreve somente a configuração retornada por esses getters.
Ela não prova multisig da conta, autorização administrativa, caminhos de
negócio ou uso de carteira real. Nenhuma transação, implantação ou escrita foi
realizada nestas consultas.

### `ctg status` e smoke read-only — 2026-12-03

Executado com Node.js `v22.23.5`:

```text
$ npm run status
✔ Project: mandacaru
ℹ Network: futurenet (flag)
ℹ CONTRACT       CONTRACT ID  WASM HASH  DEPLOYED  BINDINGS  DEPS
ℹ reputation     CCIQK…EDFZ   d626881b   ✓         fresh     —
ℹ receipt_token  CDQ7F…W4WE   6ec63d14   ✓         fresh     —
ℹ arbiter_court  CC5YX…EH62   4b939183   ✓         fresh     reputation
ℹ escrow_core    CCGOI…2UM3   17280fa5   ✓         fresh     receipt_token, reputation, arbiter_court

$ npm run smoke -- --source futurenet-deployer
ℹ Network: futurenet (flag)
✔ reputation.version
✔ receipt_token.version
✔ arbiter_court.version
✔ escrow_core.version
✔ Smoke passed (4 reads)
```

O smoke sem `--source` falhou porque o alias padrão `alice` não estava
configurado; com `futurenet-deployer`, as quatro leituras passaram. O
preflight exige Node.js 22 ou superior. Status e smoke não informam sequence
individual do ledger. Nenhuma transação, implantação ou escrita foi realizada.
Fluxos com carteira real e comportamento end-to-end permanecem
[VERIFICAR]/pendentes.

### Revalidação read-only — 2026-12-04T01:25:43Z

`stellar ledger latest --rpc-url https://rpc-futurenet.stellar.org
--network-passphrase 'Test SDF Future Network ; October 2022' --output
json` retornou sequence `144225`, protocolo `30` e hash
`60cbb07dce0861cfc165d470bc52066d68ec5fa4135e70175559f86ba71ebf7a`.
No mesmo horário, `npm run status` confirmou os quatro contratos como
deployed e bindings `fresh`; `npm run smoke -- --source
futurenet-deployer` passou as quatro leituras `version()`. O ledger latest é
contexto e não identifica a sequence individual das invocações. Nenhuma
transação foi enviada. Isso não é smoke de negócio nem valida fluxos on-chain.

### Revalidação read-only — 2026-12-04T02:45:45Z

`stellar ledger latest --rpc-url https://rpc-futurenet.stellar.org
--network-passphrase 'Test SDF Future Network ; October 2022' --output
json` retornou sequence `145185`, protocolo `30` e hash
`4eceaad3ab5407939524b184c7a84f4254bd07c4babe9f11d98e6ab559f65a2e`.
`npm run status` confirmou os quatro contratos deployed com bindings `fresh`;
`npm run smoke -- --source futurenet-deployer` passou as quatro leituras
`version()`. O ledger latest é contexto e não identifica a sequence individual
das invocações. Nenhuma transação foi enviada; smoke de negócio segue pendente.

### CI e preflight de deploy — run 47058665743

O run do workflow `deploy-testnet.yml` terminou com falha. A consulta de
metadados retornou zero jobs e zero artefatos; a causa remota permanece
**[VERIFICAR]** e o workflow não foi repetido. Localmente,
`npm run doctor` terminou `Status: ready` em Node.js `22.23.5`, Stellar CLI
`28.0.0` e rustc `1.100.0`; confirmou quatro contratos deployados, bindings
`fresh` e `.env.local` alinhado com o manifest. O doctor também avisou que
`@stellar/stellar-sdk 17.5.0` excede a última versão testada (`16.0.1`) e que
Caatinga CLI `3.14.0` está atrás de `3.14.1`. Preflight não executa deploy nem
prova sucesso do workflow.

No run CI `47058668192`, os jobs Rust Checks e Property & Fuzz falharam; os
logs desses dois jobs foram preservados fora do repositório, em arquivos de
evidência da sessão. Os artefatos não sensíveis `wasm-contracts`
(`15696931337`) e `frontend-dist` (`15696875822`) constavam disponíveis; não
foram baixados. O SARIF do Secret Scan (`15696965257`) e seus logs não foram
abertos. A causa do Secret Scan foi reproduzida localmente em cinco
correspondências `generic-api-key` que eram IDs públicos de contrato
Stellar; `.gitleaks.toml` agora exclui somente esse formato, e a varredura
redigida do commit exato passou sem achados. CI remoto não foi reexecutado.

### Tentativa de acesso ao Raven MCP — 2026-12-03

A tentativa de busca de operações no MCP em `https://raven.stellar.org/mcp`
retornou HTTP 401 (desafio OAuth) antes de apresentar resultados; a operação
`execute` não foi invocada. Não foi solicitado nem obtido token. O MCP não
acrescenta evidência sobre ledger, contratos ou getters; as consultas read-only
descritas acima foram feitas separadamente pelo Stellar CLI. Não foram enviados
dados de carteira, segredos ou transações.

### Estado da evidência e reprodução

O build público do commit `fd0418e6fceceeac0a67d099d03bc001dd524480` foi
reproduzido. Os hashes dos quatro WASMs coincidem com o manifest e com os
retornados por `contract fetch` read-only. `HEAD` local é esse mesmo commit;
os fontes dos contratos, `Cargo.toml`, `Cargo.lock` e manifest não tinham
alterações locais. Isso confirma a correspondência dos artefatos, não os
fluxos de negócio, a configuração administrativa ou a migração de dados.

### Comparação local de hashes

Em validação local anterior, `npm run build` executou `ctg build` com Node
22.23.5 e compilou os quatro contratos. O `sha256sum` dos WASM resultantes
coincidiu com os campos `wasmHash` correspondentes em
`caatinga.artifacts.json`:

| Contrato | SHA-256 local e registrado |
|---|---|
| reputation | `d626881be1e91e5aa5e102d4dc7ff23edfb905c9183f602a04cd6cfeb1f3229f` |
| receipt_token | `6ec63d149da468b05e0d8bf40aefb2af63e993eb2b540f6a479d890a3067df1c` |
| arbiter_court | `4b9391836685e21b8b9013eca2510e935fa5afcd752f845f69cb45b82c2b963a` |
| escrow_core | `17280fa56cf10142ae93a5272cf1977f03bd149fb07fdcea402e7434036f648c` |

Os hashes do build local coincidem com os do build público reproduzido, os
metadados locais e os bytes retornados por `contract fetch`. O checkout tem
alterações documentais, mas os arquivos de código e manifest relevantes para
essa comparação estavam limpos.
