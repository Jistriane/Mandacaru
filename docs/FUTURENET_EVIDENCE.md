# Evidência Futurenet e smoke local

## Getters read-only

- Rede: Futurenet (`https://rpc-futurenet.stellar.org`).
- Invocações: 11 getters distintos; 12 tentativas entre `2026-12-04T03:45:55Z` e `2026-12-04T03:46:18Z`. Os 11 getters tiveram retorno bem-sucedido; uma tentativa inicial de `get_allowed_token_count` usou um ID digitado incorretamente, falhou sem transação e foi repetida com o ID correto.
- Envio: `--send=no` em todas; 0 transações submetidas e nenhum hash de transação.
- Responsável pela execução: **[VERIFICAR]**.
- Log bruto completo, incluindo stdout/stderr e códigos de saída: [cópia integral](evidencias/futurenet-getters-2026-12-04.txt), idêntica byte a byte ao arquivo local `futurenet-getters-2026-12-04.log`, ignorado pelo Git.
- Os 11 arquivos individuais abaixo são recortes dos bytes do único log agregado, não logs originalmente independentes. O recorte de `get_allowed_token_count` reúne os dois trechos não contíguos da tentativa falha e da repetição, sem modificar os bytes desses trechos. O cabeçalho e o resumo global permanecem na cópia integral.
- Os 12 arquivos `.txt` foram verificados com `git check-ignore` e não estão ignorados; continuam não rastreados até eventual commit autorizado.

| Arquivo | SHA-256 |
| --- | --- |
| [Log integral](evidencias/futurenet-getters-2026-12-04.txt) | `b39f3e5143531ff262e130c8bd96803507f366c0e486590cc6a644cd0e269166` |
| [escrow_core.get_fee_bps](evidencias/escrow_core.get_fee_bps.txt) | `8703e07efa1b07216f5ea9475a5be03525ddc3deebc665e42ba70a84ad769215` |
| [escrow_core.is_paused](evidencias/escrow_core.is_paused.txt) | `edf03d761b1da74f4105de69fd95529a10ab3ec1edd1960e3504fefd311f4daf` |
| [escrow_core.is_wiring_locked](evidencias/escrow_core.is_wiring_locked.txt) | `7f41cbd30d3aa13f985db558c8d076eb166c9efa099dbb46fdbc5d4c98543392` |
| [escrow_core.get_allowed_token_count](evidencias/escrow_core.get_allowed_token_count.txt) | `deb965524e9e2915f5a2f7580146dab994370929eccedff40a2f62d9d267f34e` |
| [escrow_core.is_token_allowed](evidencias/escrow_core.is_token_allowed.txt) | `64937d8d625795f9cd5a35485929e3ddfa6647a2c15f9fae97fa6934925afd1a` |
| [XLM_SAC.decimals](evidencias/XLM_SAC.decimals.txt) | `362f3eda7c7b4274fc3a580dc8899653f44bf087b804d11c511b1f1822d792d8` |
| [receipt_token.decimals](evidencias/receipt_token.decimals.txt) | `2c76f2a3757d697d7143b5b1f753ec96bdb9b942372214b88bed63205aa80cea` |
| [arbiter_court.get_arbiters](evidencias/arbiter_court.get_arbiters.txt) | `ee7f26f8984b0945c33f8973957a9ff55838a96210af38e4c296412d4b40a77e` |
| [arbiter_court.get_evidence_window_secs](evidencias/arbiter_court.get_evidence_window_secs.txt) | `7658708bd64f4b363cae07f9c61a527d75343769c6e45040985862f7f369338e` |
| [arbiter_court.is_wiring_locked](evidencias/arbiter_court.is_wiring_locked.txt) | `a5f12ace8f569032bb5a9d9e23863f9dc335f68111b76988a676fbe3e7021cca` |
| [arbiter_court.is_escrow_bound](evidencias/arbiter_court.is_escrow_bound.txt) | `aab5836288d970c45a8e4b005f06a7ae5c5ee9672070d0b5d68f9105285e4b26` |

### Modelo para nova observação

Preencher somente com dados verificados; não atribuir um ledger a uma chamada
sem evidência dessa associação.

- Rede e endpoint: [VERIFICAR]
- Horário UTC de início e fim: [VERIFICAR]
- Operações e modo de envio: [VERIFICAR]
- Ledger, hash, close time e horário da consulta: [VERIFICAR]
- Transações submetidas e hashes, ou ausência delas: [VERIFICAR]
- Responsável pela execução: [VERIFICAR]
- Log bruto e resultado: [VERIFICAR]

Valores observados:

| Getter | Resultado |
| --- | --- |
| `escrow_core.get_fee_bps` | `100` |
| `escrow_core.is_paused` | `false` |
| `escrow_core.is_wiring_locked` | `true` |
| `escrow_core.get_allowed_token_count` | `1` |
| `escrow_core.is_token_allowed(XLM SAC)` | `true` |
| `XLM SAC.decimals` | `7` |
| `receipt_token.decimals` | `18` |
| `arbiter_court.get_arbiters` | `GCMF6NK66544JE7QM5S7I7M4AR5TXAWGLGAUQS2TLIOPL72WEII3K62Y` |
| `arbiter_court.get_evidence_window_secs` | `3600` |
| `arbiter_court.is_wiring_locked` | `true` |
| `arbiter_court.is_escrow_bound` | `true` |

Após o lote de getters, `getLatestLedger` retornou `145914`, protocolo `30`,
hash `b78ed1dd7bef0c74e8444cb9f363bdfcfb84816373c141205e83fdcca5537481`,
com `closeTime` `2026-12-04T03:46:27Z` (RPC consultado às `03:46:31Z`). Esse valor
não é atribuído individualmente às invocações anteriores. O smoke não verificou
operações de negócio on-chain.

## Simulação de custo de `create_deal` (não enviada)

Às `2026-12-04T03:56:43Z`, Futurenet `stellar contract invoke --send=no --auth-mode root --cost`
simulou `create_deal` com valor `1000`, XLM SAC, conta de deploy como comprador,
contrato `receipt_token` como vendedor e `expires_at=1796442387`; o RPC reportou
`latest_ledger=146037`, `min_resource_fee=186013` stroops, `cpu_insns=0` e
`mem_bytes=0`. A simulação retornou evento `DealCreated`, mas não foi assinada nem
submetida; nenhum fee foi pago. CPU/memória zerados são **[VERIFICAR]**, e uma única
simulação não estima o custo do fluxo completo nem custos pagos em rede.

## Smoke de negócio local

Os testes abaixo exercitam lógica local; não submetem transações a Futurenet:

- `cargo test --manifest-path contracts/escrow_core/Cargo.toml`: 26 passaram.
- `cargo test --manifest-path contracts/arbiter_court/Cargo.toml`: 17 passaram.
- Clippy para ambos os contratos com `--all-targets -- -D warnings`: passou.
- `cd app && npm run lint`: passou.
- `cd app && npm run build`: passou; Vite reportou aviso de import dinâmico ineficaz em `DisputeFlow`.
- `cd app && npm run test:run -- src/lib/contracts.flows.test.ts`: 10 passaram; Vitest avisou sobre `__dirname` em `vitest.config.ts`.
- Node.js `22.23.5` `--test app/indexer/*.test.mjs`: 19 passaram; inclui persistência/restart, recuperação de cópia SQLite fechada, reconstrução com eventos de fixture e rejeição de banco corrompido. Node reportou `node:sqlite` experimental.

Os testes locais incluem create/fund/deliver/release, cancelamento, expiração,
disputa/decisão e codificação das chamadas frontend. A execução anterior do
frontend usou Node.js `20.20.2`. Em 2026-12-04, com Node.js `22.23.5`, build e
lint passaram, Vitest passou 215/215, Playwright Chromium passou 21/21 com RPC
mockado e o indexador passou 19/19. Os logs dessa execução estão na pasta de
evidências da sessão (`files/ci-evidence/node22-*-20261204.log`), não no
repositório. Logs completos dos resultados Rust anteriores: **[VERIFICAR]**.
O teste de recuperação cobre somente cópia de banco fechado; backup online,
agendamento e recuperação durante coleta não foram testados.

## Limites da evidência

Esta evidência não comprova fluxo de negócio on-chain, comportamento com carteiras
reais, autorização multisig operacional, segurança ou prontidão para piloto/mainnet.
