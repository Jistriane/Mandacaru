# Deploy & Wire Guide — Mandacaru on Futurenet

> **Rede:** Futurenet (`Test SDF Future Network ; October 2022`)  
> **RPC:** `https://rpc-futurenet.stellar.org`  
> **Explorer:** [Stellar Expert Futurenet](https://stellar.expert/explorer/futurenet)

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

Os hashes abaixo são do build de 2026-11-29 (rustc 1.100.0, stellar-cli 28.0.0). Os hashes mudam a cada build se houver mudanças no código.

**WASM Hashes (build de 2026-11-29):**

| Contrato | WASM Hash |
|----------|-----------|
| reputation | `83675289c315e74cdea8f0a2f29ecc43ceecafaa241ccacf1152d8c4d3b312ba` |
| receipt_token | `f5550cbe720b50fd3d5b7e15394ab4923c7c34de82bc889f918c2687f65d8d4a` |
| arbiter_court | `06d8ed3867b9b3cb9d73c3063202344606f9523a785cef50cb17c5982d04ec66` |
| escrow_core | `1f7912bb09b6fe3f76c438878a3e027e4f143a0a69f9031abd5a0b11c8b454db` |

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

**Contratos da geração atual (2026-11-29):** a geração foi produzida com `ctg deploy --force --no-wire` seguido de `ctg wire`. Os IDs anteriores ficam apenas em `history` de `caatinga.artifacts.json`.

| Contrato | Contract ID |
|----------|-------------|
| reputation | `CAB7UENQLQPK34I4FE6CEMYJZBFUHJXJ6BBBSL5JCM5676RME3J5JXMU` |
| receipt_token | `CAMUAEGK3DIS2IBHT5YRQKBSWBARRZF2LX5RF3F7YCEQBW7A3AKCNU33` |
| arbiter_court | `CDDOCIOCZSFJJFSM5LTEULDHGYQFPYHSOWFMGJGT7HQOE74RVV5ERVMG` |
| escrow_core | `CBZDM4LI6QZTFBC2MKNH7BE3KJI5U3TPIZ3FQ2PBAFSSN7SMK4ZBYITZ` |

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
| 6 | escrow_core | `set_token_allowed(USDC, true)` | Sem isso: "Token not allowed" |
| 7 | arbiter_court | `add_arbiter(G...)` | Sem isso: "No arbiters available" |
| 8 | escrow_core | `lock_wiring()` | Irreversível (`wlocked = true`) |
| 9 | arbiter_court | `lock_wiring()` | Irreversível (`wlocked = true`) |

Os `initialize`/`__constructor` ficam em `deployArgs` (não são hooks). `reputation` recebe `admin` no deploy.

**Armadilhas conhecidas**

- `ctg wire` não é idempotente: após `lock_wiring`, re-executar hooks de `bind_*`/`add_*` falha. Não re-rodar `ctg wire` depois da primeira fiação completa sem antes validar o estado.
- IDs `C...` em `args` precisam do escape `\` (`"\\${contracts.escrow_core.contractId}"` ou `"\\C..."`), senão o ctg tenta resolver como alias (`CAATINGA_ADDRESS_ALIAS_UNRESOLVED`).
- `lock_wiring` é irreversível. Confirmado on-chain em 2026-11-29: `stellar contract read --id <ID> --network futurenet --output json` mostra `wlocked = true` em `escrow_core` e `arbiter_court`. O `UnreachableCodeReached` que `bind_court`/`bind_escrow` retornam com `--send=no` é compatível com o lock, mas o erro não é nomeado e não prova o estado; a evidência é a leitura de `wlocked`.

---


## Verificação (ctg status + ctg smoke)

```bash
# Status completo
ctg status --network futurenet

# Smoke checks (read-only)
ctg smoke --network futurenet --source futurenet-deployer
```

**Resultado observado em 2026-11-29 (`ctg status --network futurenet`):**
```
Project: mandacaru
Network: futurenet
CONTRACT       CONTRACT ID  WASM HASH  DEPLOYED  BINDINGS  DEPS
reputation     CAB7U…JXMU   83675289   ✓         fresh     —
receipt_token  CAMUA…NU33   f5550cbe   ✓         fresh     —
arbiter_court  CDDOC…RVMG   06d8ed38   ✓         fresh     reputation
escrow_core    CBZDM…YITZ   1f7912bb   ✓         fresh     receipt_token, reputation, arbiter_court
```

Estado atual (2026-11-29): os 4 contratos estão implantados com os hashes acima. Os 9 hooks de fiação foram aplicados via `ctg wire` (ver seção "Wire"). `ctg smoke` passou (4 leituras de `version()` iguais a `1`).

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

**Total:** 58 testes passando em 2026-11-29 (32 unit: 4 + 3 + 5 + 20; 16 integration; 10 property).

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

# Contract addresses (populated after caatinga deploy)
VITE_ESCROW_CORE=CBZDM4LI6QZTFBC2MKNH7BE3KJI5U3TPIZ3FQ2PBAFSSN7SMK4ZBYITZ
VITE_ARBITER_COURT=CDDOCIOCZSFJJFSM5LTEULDHGYQFPYHSOWFMGJGT7HQOE74RVV5ERVMG
VITE_RECEIPT_TOKEN=CAMUAEGK3DIS2IBHT5YRQKBSWBARRZF2LX5RF3F7YCEQBW7A3AKCNU33
VITE_REPUTATION=CAB7UENQLQPK34I4FE6CEMYJZBFUHJXJ6BBBSL5JCM5676RME3J5JXMU

# WalletConnect Project ID (get from https://cloud.walletconnect.com)
VITE_WALLETCONNECT_PROJECT_ID=demo-project-id

# Token used by the CreateDeal form (default: Futurenet USDC). Must be allowed via escrow_core.set_token_allowed
VITE_USDC_TOKEN=
```

---

## Links Úteis (Stellar Expert)

| Contrato | Link |
|----------|------|
| reputation | https://stellar.expert/explorer/futurenet/contract/CAB7UENQLQPK34I4FE6CEMYJZBFUHJXJ6BBBSL5JCM5676RME3J5JXMU |
| receipt_token | https://stellar.expert/explorer/futurenet/contract/CAMUAEGK3DIS2IBHT5YRQKBSWBARRZF2LX5RF3F7YCEQBW7A3AKCNU33 |
| arbiter_court | https://stellar.expert/explorer/futurenet/contract/CDDOCIOCZSFJJFSM5LTEULDHGYQFPYHSOWFMGJGT7HQOE74RVV5ERVMG |
| escrow_core | https://stellar.expert/explorer/futurenet/contract/CBZDM4LI6QZTFBC2MKNH7BE3KJI5U3TPIZ3FQ2PBAFSSN7SMK4ZBYITZ |

---

## Histórico (superado)

Os deploys anteriores (de 2026-11-27 e a geração (c)) foram substituídos pelos Contract IDs da seção "Deploy" acima. Os IDs antigos ficam em `caatinga.artifacts.json` (campo `history`) e no histórico do git.

---

## Troubleshooting

### "Account not found" no upgrade
A conta `futurenet-deployer` precisa ter saldo XLM no Futurenet. Use `stellar keys fund futurenet-deployer --network futurenet`.

### "InvalidAction: Linker(MissingDefinition memory)" no upgrade
O WASM foi compilado com configuração de memória diferente. Re-deploy necessário (não upgrade).

### Contrato já inicializado
O `ctg deploy` pula contratos já registrados em `caatinga.artifacts.json`. O `initialize()` não é idempotente: a segunda chamada falha com `Already initialized`. Se o contrato já existe, ele pula. Use `ctg upgrade` para novo WASM (com mesma config de memória).

### Bindings não aparecem no status
Estado atual (2026-11-29): fiação completa (9 hooks aplicados via `ctg wire`, incluindo `lock_wiring` em `escrow_core` e `arbiter_court`). `ctg wire` não é idempotente: não reexecutar sobre esta geração. `lock_wiring` confirmado: `wlocked = true` lido on-chain em `escrow_core` e `arbiter_court` (ver "Armadilhas conhecidas").

---

## Checklist de Deploy Completo

- [ ] `ctg doctor --network futurenet --source futurenet-deployer` — não reexecutado nesta revisão
- [x] `stellar contract build` — Sim (`cargo build` direto é bloqueado pelo soroban-sdk 28)
- [x] `ctg deploy --network futurenet --source futurenet-deployer` — Sim (geração atual com `--force --no-wire`)
- [x] `ctg wire --network futurenet --source futurenet-deployer` — Sim (9 hooks, geração atual)
- [x] `ctg status --network futurenet` — Sim (2026-11-29)
- [x] `ctg smoke --network futurenet --source futurenet-deployer` — Sim (só lê `version()` dos 4 contratos)
- [ ] `set_token_allowed` e `add_arbiter` — hooks 6 e 7 do `ctg wire` executados; estado on-chain não lido nesta revisão
- [x] `lock_wiring()` em `escrow_core` e `arbiter_court` — executado; `wlocked = true` confirmado on-chain
- [x] `cargo test --workspace --lib --target x86_64-unknown-linux-gnu` — Sim (32 unit)
- [x] `cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu` — Sim (16 integration)
- [x] `cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu` — Sim (10 property)
- [x] `cd app && npm run build` — Sim
- [x] `cd app && npm run test:run` — Sim (38 Vitest)
- [x] `cd app && npx playwright test` — 11 pass, 3 skip em 2026-11-29
- [x] `caatinga.artifacts.json` commitado — Sim
- [x] `.env.local` do frontend — Configurado para Futurenet
- [x] Este documento atualizado com Contract IDs e WASM Hashes da geração de 2026-11-29
- [x] Data Layer: `getDealsForUser`, `getCaseIdByDealId` + cache TTL 30s — código corrigido (`get_deal` usa `expect` com TTL); leitura on-chain ainda não validada pelo frontend
- [x] Security Review: docs/SECURITY_REVIEW.md — Sim
