# Deploy & Wire Guide — Mandacaru on Futurenet

> **Rede:** Futurenet (`Test SDF Future Network ; October 2022`)  
> **RPC:** `https://rpc-futurenet.stellar.org`  
> **Explorer:** [Stellar Expert Futurenet](https://stellar.expert/explorer/futurenet)
> **Limite desta rodada:** não houve deploy, migração ou revalidação on-chain das mudanças locais. O contrato implantado pode divergir; os registros abaixo são históricos. CI remoto, transações com carteiras reais e auditoria externa permanecem pendentes.

---

## Pré-requisitos

```bash
# Verificar versões
stellar --version        # 28.0.0+
cargo --version          # 1.100.0+
rustup target list --installed | grep wasm32v1-none
node --version           # 22+
npm --version
ctg --version            # 3.14.0+
```

## Identidade de Deploy

```bash
# Gerar conta financiada no Futurenet (alias usado neste projeto: futurenet-deployer)
stellar keys generate futurenet-deployer --network futurenet --fund

# Verificar endereço
stellar keys address futurenet-deployer

# Verificar saldo (stellar 28 não tem `stellar keys balance`; consulta o Horizon)
curl -s https://horizon-futurenet.stellar.org/accounts/$(stellar keys address futurenet-deployer)
```

---

## Build dos Contratos

```bash
# Na raiz do projeto
# soroban-sdk 28 bloqueia `cargo build` direto ("soroban-sdk requires stellar-cli v25.2.0+")
stellar contract build

# Verificar WASM hashes
sha256sum target/wasm32v1-none/release/*.wasm
```

Os hashes abaixo são registrados para o build de **2026-12-01** da geração implantada, não uma comparação com as mudanças locais atuais.

**WASM Hashes (registro da geração deployada 2026-12-01):**

| Contrato | WASM Hash |
|----------|-----------|
| reputation | `bb48567813a58a2b9534593848389e4736e8a2d7715669bd7389ea99428371a3` |
| receipt_token | `6166c2a0b4bd0efc494ca3a97f95b195f77a6ffb35fc827fcda7bbd0341d7417` |
| arbiter_court | `ae5bda96e4e94a0a9d5a80c2ad45c2d5962ec699a4c45bd39e708948d83c6fa8` |
| escrow_core | `40ea66876e43fc46614773d428f919f81ff3ddd449b98f53d6b9c2cf8667d990` |

---

## Deploy (ctg deploy)

```bash
# Na raiz do projeto (onde está caatinga.config.ts)
ctg deploy --network futurenet --source futurenet-deployer
```

**Saída esperada em uma nova execução sem `--force`:**
```
Deploy complete
[skipped] reputation — already deployed on futurenet
[skipped] receipt_token — already deployed on futurenet
[skipped] arbiter_court — already deployed on futurenet
[skipped] escrow_core — already deployed on futurenet
Artifacts updated: caatinga.artifacts.json
```

**Contratos da geração atual (deployados 2026-12-01, job `emyzemtumg`):** a geração tem admin `GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ`. Os IDs anteriores (geração de 2026-11-30) ficam apenas em `history` de `caatinga.artifacts.json`.

| Contrato | Contract ID |
|----------|-------------|
| reputation | `CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM` |
| receipt_token | `CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL` |
| arbiter_court | `CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR` |
| escrow_core | `CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF` |

---

## Wire (ctg wire)

```bash
ctg wire --network futurenet --source futurenet-deployer
```

**Passos de fiação (`postDeploy` em `caatinga.config.ts`, 9 hooks):**

| # | Contrato | Método | Observação |
|---|----------|--------|------------|
| 1 | receipt_token | `set_minter(escrow_core)` | Escape `\` obrigatório (ID `C...`) |
| 2 | reputation | `add_writer(escrow_core)` | |
| 3 | reputation | `add_writer(arbiter_court)` | |
| 4 | arbiter_court | `bind_escrow(escrow_core)` | |
| 5 | escrow_core | `bind_court(arbiter_court)` | |
| 6 | escrow_core | `set_token_allowed(XLM SAC, true)` | Sem token permitido: "Token not allowed" |
| 7 | arbiter_court | `add_arbiter(G...)` | Sem isso: "No arbiters available" |
| 8 | escrow_core | `lock_wiring()` | Irreversível (`wlocked = true`) |
| 9 | arbiter_court | `lock_wiring()` | Irreversível (`wlocked = true`) |

Os `initialize`/`__constructor` ficam em `deployArgs` (não são hooks). `reputation` recebe `admin` no deploy.

**Armadilhas conhecidas**

- `ctg wire` não é idempotente: após `lock_wiring`, re-executar hooks de `bind_*` falha. Os locks não bloqueiam `add_writer` ou `add_arbiter`. Não re-rodar `ctg wire` depois da primeira fiação completa sem antes validar o estado.
- IDs `C...` em `args` precisam do escape `\` (`"\\${contracts.escrow_core.contractId}"` ou `"\\C..."`), senão o ctg tenta resolver como alias (`CAATINGA_ADDRESS_ALIAS_UNRESOLVED`).
- No código local `lock_wiring` trava os binds e emite `Wired` em `escrow_core` e `arbiter_court`. Em 2026-11-30, leitura on-chain registrou `wlocked = true` na geração anterior; releitura da geração atual está pendente. `UnreachableCodeReached` em simulação de bind é compatível com lock, mas não prova o estado.
- `AdminConfig` armazena signers/threshold, mas `check_admin_auth` usa `admin.require_auth()` sem lê-los. A multisig escolhida é a nativa da conta Stellar admin, distinta e ainda não configurada nem verificada.

---


## Verificação (ctg status + ctg smoke)

```bash
# Status completo
ctg status --network futurenet

# Smoke checks (read-only)
ctg smoke --network futurenet --source futurenet-deployer
```

**Resultado observado em 2026-12-01 (`ctg status --network futurenet`, evidência no plano `memoria/plano.md`):**
```
Project: mandacaru
Network: futurenet
CONTRACT         CONTRACT ID  WASM HASH  DEPLOYED  BINDINGS  DEPS
reputation       CBHNQ…ARFM   bb485678   ✓         fresh     —
receipt_token    CDGVM…SXTL   6166c2a0   ✓         fresh     —
arbiter_court    CBXBP…A2SR   ae5bda96   ✓         fresh     reputation
escrow_core      CBXJH…GFUF   40ea6687   ✓         fresh     receipt_token, reputation, arbiter_court
```

Registro de 2026-12-01: `ctg status` informou os contratos e bindings `fresh`; os 9 hooks foram registrados no job `emyzemtumg`. Isso não substitui releitura do estado on-chain atual nem valida os fluxos reais.

---

## Testes de Integração

```bash
# Testes nativos (x86_64). Sem --target o cargo usa wasm32v1-none (.cargo/config.toml) e falha.
cargo test --workspace --lib --target x86_64-unknown-linux-gnu
cargo test -p mandacaru-integration-tests --target x86_64-unknown-linux-gnu

# Testes específicos
cargo test -p reputation --lib --target x86_64-unknown-linux-gnu
cargo test -p receipt_token --lib --target x86_64-unknown-linux-gnu
cargo test -p arbiter_court --lib --target x86_64-unknown-linux-gnu
cargo test -p escrow_core --lib --target x86_64-unknown-linux-gnu
```

**Executor:** `cargo test --offline --locked -p escrow_core -p mandacaru-integration-tests` em cópia temporária com target isolado: 60 passaram, 1 ignorado. `cargo fmt` check e build offline do escrow com Stellar CLI passaram. Isso não equivale a validação on-chain nem a teste de todos os pacotes.

---

## Frontend

```bash
cd app

# Instalar dependências
npm install

# Configurar variáveis de ambiente (copiar do .env.example)
cp .env.example .env.local
# Editar .env.local com os Contract IDs acima

# Build
npm run build

# Dev server
npm run dev
```

**O frontend agora é configurável por variáveis de ambiente** — não está mais fixo em Testnet. Configure as variáveis no `.env.local`:

```env
# Network Configuration (defaults to Futurenet — where contracts are deployed)
VITE_NETWORK=futurenet
VITE_RPC_URL=https://rpc-futurenet.stellar.org
VITE_HORIZON_URL=https://horizon-futurenet.stellar.org
VITE_NETWORK_PASSPHRASE=Test SDF Future Network ; October 2022

# Contract addresses (populated after caatinga deploy — redeploy Futurenet de 2026-12-01)
VITE_ESCROW_CORE=CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF
VITE_ARBITER_COURT=CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR
VITE_RECEIPT_TOKEN=CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL
VITE_REPUTATION=CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM

# WalletConnect Project ID (get from https://cloud.walletconnect.com)
VITE_WALLETCONNECT_PROJECT_ID=demo-project-id

# Token usado pelo formulário Novo (default: XLM nativo via SAC na Futurenet, CB64D3G7...). Deve estar permitido no escrow_core
VITE_USDC_TOKEN=
```

O frontend usa SDK 16.0.1 e helpers manuais: simula, monta com `assembleTransaction`, assina e consulta a confirmação. O ID de criação vem do retorno confirmado. Sem indexador, eventos são limitados à retenção do RPC e o Tribunal varre IDs 0–49, parando em erro ou leitura indisponível. O Tribunal também abre caso por ID, sujeito à leitura do caso e deal.

No card `Disputed`, **Ver disputa** abre o modal para carteira conectada. O modal consulta caso e horário do último ledger periodicamente e antes da ação: buyer/seller podem enviar hash opcional até o fim da janela inclusive; o árbitro designado pode decidir sem evidência após a janela e até o deadline inclusive. O split é sobre o líquido após taxa, com truncamento e restante ao buyer. Após o deadline, qualquer carteira conectada pode acionar `expire_dispute` na UI, com 0 bps para vendedor. O comprador pode cancelar deal `Created`; ambas ações aguardam confirmação e atualizam dados. O ledger pode avançar antes da execução.

Na criação, a prévia não consulta taxa efetiva nem líquido. No código local, `fund` cunha dois recibos históricos agregados, um para cada parte, cada um pelo bruto; falha em qualquer mint reverte o `fund`. `release`, refund e `resolve` não os alteram, e cancelamento antes de `fund` não cunha. `burn_from` permite queima voluntária com allowance. Unidades brutas de tokens diversos são somadas sem conversão de decimais ou identificação do token; saldo/oferta não comprovam custódia. Taxa e split preservam truncamento inteiro sem overflow intermediário da multiplicação por bps.

## Indexador local opcional

Use Node 22 e dependências instaladas em `app/`; `node:sqlite` é experimental. Para uma coleta ou serviço, configure no ambiente do processo `RPC_URL`, `NETWORK_PASSPHRASE`, `ESCROW_CONTRACT`, `COURT_CONTRACT`, `ORIGIN_LEDGER` e `INDEXER_DB` (arquivo SQLite em disco local persistente). `ORIGIN_LEDGER` é um limite inferior conhecido da criação de ambos os contratos; `START_LEDGER` opcional, padrão igual à origem, deve ser maior ou igual. Rede e IDs devem coincidir com o frontend; não reutilize banco com configuração diferente.

Para `--serve`, configure também `INDEXER_POLL_MS` (inteiro positivo até 2147483647 ms) e `INDEXER_PORT` (0–65535; porta fixa não zero para proxy). Sem revelar ou versionar credenciais:

```bash
cd app
node indexer/indexer.mjs          # uma coleta
node indexer/indexer.mjs --serve  # polling + GET somente leitura em 127.0.0.1
node --test indexer/*.test.mjs  # offline
```

Dev: defina `VITE_INDEXER_ENABLED=true` e `INDEXER_DEV_PROXY_PORT` igual à porta do serviço em `app/.env.local`; reinicie o Vite. Este escuta em `127.0.0.1` e remove `/__indexer` ao encaminhar. Produção: defina `VITE_INDEXER_ENABLED=true` no build e configure no mesmo domínio proxy reverso de `/__indexer/*` para `127.0.0.1:INDEXER_PORT/*`, removendo o prefixo (por exemplo `/__indexer/status` → `/status`). O serviço não possui autenticação própria; não exponha diretamente e controle acesso/carga no proxy. Nunca coloque credenciais em `VITE_*`.

O serviço fornece GET `/status`, `/deals?address=...` e `/cases` (filtros opcionais `dealId` ou `caseId`), páginas de 1–100, offset 0–10000. A UI valida identidade, status e cobertura, rejeita páginas truncadas e busca o estado atual no RPC; falhas não têm fallback silencioso. Com índice ativo, o card de disputa consulta `/cases` pelo deal e pode abrir caso verificado pelo RPC mesmo com cobertura parcial ou atraso, com aviso; ausência não prova inexistência. Sem índice, o card consulta eventos RPC; consulta por ID no Tribunal é alternativa. Índice parcial sinaliza início tardio e lacunas de retenção; mesmo `from_origin` depende da origem correta. Cobertura só até `coveredThrough`: eventos mais recentes podem faltar e eventos já fora da retenção não são recuperados sem outra fonte histórica.

---

## Links Úteis (Stellar Expert)

| Contrato | Link |
|----------|------|
| reputation | https://stellar.expert/explorer/futurenet/contract/CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM |
| receipt_token | https://stellar.expert/explorer/futurenet/contract/CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL |
| arbiter_court | https://stellar.expert/explorer/futurenet/contract/CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR |
| escrow_core | https://stellar.expert/explorer/futurenet/contract/CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF |

---

## Histórico (superado)

Os deploys anteriores (de 2026-11-27, 2026-11-29 e a geração (c)/(d)) foram substituídos pelos Contract IDs da seção "Deploy" acima. Os IDs antigos ficam em `caatinga.artifacts.json` (campo `history`) e no histórico do git.

---

## Troubleshooting

### "Account not found" no upgrade
A conta `futurenet-deployer` precisa ter saldo XLM no Futurenet. Use `stellar keys fund futurenet-deployer --network futurenet`.

### "InvalidAction: Linker(MissingDefinition memory)" no upgrade
O WASM foi compilado com configuração de memória diferente. Re-deploy necessário (não upgrade).

### Contrato já inicializado
O `ctg deploy` pula contratos já registrados em `caatinga.artifacts.json`. O `initialize()` não é idempotente: a segunda chamada falha com `Already initialized`. Se o contrato já existe, ele pula. Use `ctg upgrade` para novo WASM (com mesma config de memória).

### Bindings não aparecem no status
Estado atual (2026-12-01): fiação completa (9 hooks aplicados via `ctg wire` no job `emyzemtumg`, incluindo `lock_wiring` em `escrow_core` e `arbiter_court`). `ctg wire` não é idempotente: não reexecutar sobre esta geração. `lock_wiring` confirmado na geração de 2026-11-30 por `wlocked = true` lido on-chain em `escrow_core` e `arbiter_court` (ver "Armadilhas conhecidas"); releitura desta geração pendente.

---

## Checklist de Deploy Completo

Os itens marcados abaixo são registros históricos, não confirmação de deploy ou verificação on-chain das alterações locais atuais. A validação frontend atual está resumida após o checklist.

- [x] `ctg doctor --network futurenet --source futurenet-deployer` — Sim (2026-12-01, Node 22.23.5, status "ready"; drift de WASM em `receipt_token` e `arbiter_court` corrigido por redeploy no mesmo dia; soroban-sdk não encontrado nos `Cargo.toml` de `contracts/*/`)
- [x] `stellar contract build` — Sim (`cargo build` direto é bloqueado pelo soroban-sdk 28)
- [x] `ctg deploy --network futurenet --source futurenet-deployer` — Sim (geração de 2026-12-01, job `emyzemtumg`)
- [x] `ctg wire --network futurenet --source futurenet-deployer` — Sim (9 hooks, geração atual)
- [x] `ctg status --network futurenet` — Sim (2026-12-01)
- [x] `ctg smoke --network futurenet --source futurenet-deployer` — Sim (só lê `version()` dos 4 contratos)
- [x] `set_token_allowed` e `add_arbiter` — hooks 6 e 7 do `ctg wire` aplicados na geração de 2026-12-01 (job `emyzemtumg`, exit 0). Token permitido = XLM SAC `CB64D3G7…KN7OHT`; árbitro `GCMF6NK…K62Y` mantido
- [x] `lock_wiring()` em `escrow_core` e `arbiter_court` — aplicado na geração de 2026-12-01 (job `emyzemtumg`); wiring completo com `set_minter`, `add_writer`, `bind_escrow`, `bind_court`, `set_token_allowed`, `add_arbiter`, `lock_wiring`
- [x] `cargo test -p reputation -p receipt_token -p arbiter_court -p escrow_core --target x86_64-unknown-linux-gnu` — Sim (36 unit: arbiter_court 5, escrow_core 20, receipt_token 7, reputation 4)
- [x] `cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu` — Sim (16 integration)
- [x] `cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu` — Sim (15 property, 3 ignorados)
- [x] `cd app && npm run build` — passou na rodada de 2026-12-01, com avisos de chunk >500 kB e import dinâmico ineficaz
- [x] `cd app && npm run lint` — passou sem avisos na mesma rodada
- [x] `cd app && npm run test:run` — registro anterior: 129 Vitest
- [x] `cd app && node --test indexer/*.test.mjs` — 17 testes passaram offline
- [x] `cd app && npx playwright test --config e2e/isolated.config.ts` — 7 passaram; requests externos interceptados ou bloqueados e envios rejeitados
- [x] Suite Playwright padrão executada sem namespace de rede — 21 aprovados; nenhum placeholder E2E ignorado. Localhost dedicado (`127.0.0.1:5198`), RPC e Horizon `.invalid` e fixture que bloqueia tráfego externo. Uma rodada anterior de 15 testes usou namespace de rede apenas loopback. Novos testes de expiração e disputa usam mocks que rejeitam envio e não provam confirmação. Rodada anterior com configuração anterior: 13 aprovados, 3 ignorados; não garantia isolamento
- [ ] CI GitHub executado — configuração alterada inclui testes Node do indexador, integração/property, fuzz obrigatório e ambas suites Playwright; execução pendente
- [ ] Multisig da conta Stellar admin configurada e verificada — pendente
- [x] localhost:5173 respondeu HTTP 200 na rodada registrada
- [ ] Revalidar estado on-chain da geração atual e obter auditoria externa
- [ ] Validar fluxos completos com carteira Futurenet e vendedor; seis rotas em 1440 e 390 px foram observadas sem overflow horizontal ou erros JavaScript
- [x] `caatinga.artifacts.json` commitado — Sim
- [x] `.env.local` do frontend — Configurado para Futurenet
- [x] Este documento atualizado com Contract IDs e WASM Hashes da geração de 2026-12-01
- [x] Data Layer: `getDealsForUser`, `getCaseIdByDealId` + cache TTL 30s — código corrigido (`get_deal` usa `expect` com TTL); leitura on-chain ainda não validada pelo frontend
- [x] Security Review: docs/SECURITY_REVIEW.md — Sim

Outro executor validou em `app`, com Node 22.23.5: `npm run test:run` 130/130, lint sem avisos, build passou com avisos de chunk >500 kB e import dinâmico ineficaz, `node --test indexer/*.test.mjs` 17/17, Playwright padrão 21/21 e isolado 7/7. SQLite é experimental. Os registros frontend no checklist são anteriores; E2E usam mocks locais e não provam transações reais. Nenhuma migração, deploy ou revalidação on-chain das mudanças locais foi realizada nesta rodada. CI remoto, auditoria externa e validação real permanecem pendentes.
