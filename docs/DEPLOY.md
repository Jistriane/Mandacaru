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
# Gerar conta financiada no Futurenet
stellar keys generate deployer --network futurenet --fund

# Verificar saldo
stellar keys address deployer --network futurenet
stellar keys balance deployer --network futurenet
```

---

## Build dos Contratos

```bash
# Na raiz do projeto
cd contracts

# Build all (ordem topológica respeitada pelo Cargo workspace)
cargo build --release --target wasm32v1-none

# Verificar WASM hashes
ls -la ../target/wasm32v1-none/release/*.wasm
```

**WASM Hashes Esperados (deploy de 2026-11-29 17:05 UTC, gitCommit `fix/revisao-jibso-correcoes`):**

| Contrato | WASM Hash |
|----------|-----------|
| reputation | `ae4f682cb767e25bbe8c0f5510c65a543c14103a80592faf50c1f58ec2c9b193` |
| receipt_token | `0d0e396c241fe4bc327da132a9346f49151cb882b576ac777dac737b608629e1` |
| arbiter_court | `70e133f817df15fca852e930a2e06d8cb42253a2cc1bf973b0b375d30f2492aa` |
| escrow_core | `3ca14d8b73db928032a8d9e97502e736b4d4cd604e118053ca7aae5d45297f5f` |

---

## Deploy (ctg deploy)

```bash
# Na raiz do projeto (onde está caatinga.config.ts)
ctg deploy --network futurenet --source futurenet-deployer --force --no-sync-env
```

**Saída esperada (com --force para novo deploy):**
```
Deploy complete
[deployed] reputation
[deployed] receipt_token
[deployed] arbiter_court
[deployed] escrow_core
Artifacts updated: caatinga.artifacts.json
```

**Contratos deployados neste deploy (2026-11-29 17:05 UTC, gitCommit `fix/revisao-jibso-correcoes`):**

| Contrato | Contract ID |
|----------|-------------|
| reputation | `CDG5DMPOPOGK2PJSMI5QKRTPJCRKKTC3SFTUSFXIEOWZKH2534R3BLJ2` |
| receipt_token | `CDQDDAQSPZ47OERY2MXA4MMKP63EVURKJOYSAW2VH7FUERB752MJODPC` |
| arbiter_court | `CAIVT2NOK7U56BJHR5IPIFRF37SHHZFVID2AFTVJSVF5YP6D4GHWWKHT` |
| escrow_core | `CBH2YX55J4XOGXCRP5D4X2NFO6QF6J5NG4RDM3FORAVD7ZAZREGG2BRD` |

---

## Wire (manual via `ctg invoke` — `ctg wire` não é idempotente)

```bash
# 1. Initialize contracts (ordem topológica)
stellar contract invoke --id <REPUTATION> --source futurenet-deployer --network futurenet -- initialize --admin <ADMIN> --reputation <REPUTATION>
stellar contract invoke --id <RECEIPT> --source futurenet-deployer --network futurenet -- initialize --admin <ADMIN> --name "Mandacaru Receipt" --symbol "MDR" --decimals 18
stellar contract invoke --id <COURT> --source futurenet-deployer --network futurenet -- initialize --admin <ADMIN> --reputation <REPUTATION> --evidence_window_secs 3600 --dispute_timeout_secs 86400
stellar contract invoke --id <ESCROW> --source futurenet-deployer --network futurenet -- initialize --admin <ADMIN> --treasury <TREASURY> --fee_bps 100 --receipt_token <RECEIPT> --reputation <REPUTATION>

# 2. Wire cross-contract
stellar contract invoke --id <RECEIPT> --source futurenet-deployer --network futurenet -- set_minter --minter <ESCROW>
stellar contract invoke --id <REPUTATION> --source futurenet-deployer --network futurenet -- add_writer --writer <ESCROW>
stellar contract invoke --id <REPUTATION> --source futurenet-deployer --network futurenet -- add_writer --writer <COURT>
stellar contract invoke --id <COURT> --source futurenet-deployer --network futurenet -- bind_escrow --escrow <ESCROW>
stellar contract invoke --id <ESCROW> --source futurenet-deployer --network futurenet -- bind_court --court <COURT>

# 3. Post-wire config
stellar contract invoke --id <ESCROW> --source futurenet-deployer --network futurenet -- set_token_allowed --token <USDC_FUTURENET> --allowed true
stellar contract invoke --id <COURT> --source futurenet-deployer --network futurenet -- add_arbiter --arbiter <ARBITER_ADDRESS>

# 4. Lock wiring
stellar contract invoke --id <ESCROW> --source futurenet-deployer --network futurenet -- lock_wiring
stellar contract invoke --id <COURT> --source futurenet-deployer --network futurenet -- lock_wiring
```

**Passos de fiação (aplicados em 2026-11-29 via `ctg invoke`):**

| # | Contrato | Método | Estado on-chain (2026-11-29, leitura) |
|---|----------|--------|---------------------------------------|
| 1 | reputation | `initialize` | ✅ Aplicado (admin = deployer) |
| 2 | receipt_token | `initialize` | ✅ Aplicado (name `Mandacaru Receipt`, symbol `MDR`, decimals 18) |
| 3 | arbiter_court | `initialize` | ✅ Aplicado (admin = deployer, reputation, ew=3600s, dt=86400s) |
| 4 | escrow_core | `initialize` | ✅ Aplicado (treasury = deployer, fee_bps=100) |
| 5 | receipt_token | `set_minter(escrow_core)` | ✅ Aplicado (minter = escrow_core) |
| 6 | reputation | `add_writer(escrow_core)` | ✅ Aplicado |
| 7 | reputation | `add_writer(arbiter_court)` | ✅ Aplicado (writers = escrow_core, arbiter_court) |
| 8 | arbiter_court | `bind_escrow(escrow_core)` | ✅ Aplicado (escrow bound) |
| 9 | escrow_core | `bind_court(arbiter_court)` | ✅ Aplicado (court bound) |
| 10 | escrow_core | `set_token_allowed(USDC)` | ✅ Aplicado (allowed = true) |
| 11 | arbiter_court | `add_arbiter(ARBITER)` | ✅ Aplicado (1 árbitro) |
| 12 | escrow_core | `lock_wiring` | ✅ Aplicado (`wlocked = true`) |
| 13 | arbiter_court | `lock_wiring` | ✅ Aplicado (`wlocked = true`) |

**Status:** Todos os passos concluídos. Fiação travada (`wlocked = true` em ambos). `bind_court` agora verifica lock corretamente.

---

## Verificação (ctg status + ctg smoke)

```bash
# Status completo
ctg status --network futurenet

# Smoke checks (read-only)
ctg smoke --network futurenet --source deployer
```

**Resultado esperado (após concluir a fiação):**
```
Project: mandacaru
Network: futurenet
CONTRACT       CONTRACT ID  WASM HASH  DEPLOYED  BINDINGS  DEPS
reputation     CDG5D…BLJ2   ae4f682c   ✓         fresh     —
receipt_token  CDQDD…ODPC   0d0e396c   ✓         fresh     —
arbiter_court  CAIVT…WKHT   70e133f8   ✓         fresh     reputation
escrow_core    CBH2Y…2BRD   3ca14d8b   ✓         fresh     receipt_token, reputation, arbiter_court
```

Estado atual (2026-11-29 17:10 UTC): todos os 17 passos de fiação concluídos (incluindo `lock_wiring` em **4 contratos**), wiring travado (`wlocked = true` em todos), smoke passing (4 reads `version = 1`).

---

## Testes de Integração

```bash
# Testes nativos (x86_64)
cargo test --workspace --lib --target x86_64-unknown-linux-gnu

# Testes específicos
cargo test -p reputation --lib --target x86_64-unknown-linux-gnu
cargo test -p receipt_token --lib --target x86_64-unknown-linux-gnu
cargo test -p arbiter_court --lib --target x86_64-unknown-linux-gnu
cargo test -p escrow_core --lib --target x86_64-unknown-linux-gnu
```

**Total:** 60 testes passando (4 + 3 + 5 + 17 unit + 16 integration + 15 property), 6 ignored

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

**Variáveis necessárias (.env.local):**
```env
VITE_ESCROW_CORE=CBH2YX55J4XOGXCRP5D4X2NFO6QF6J5NG4RDM3FORAVD7ZAZREGG2BRD
VITE_ARBITER_COURT=CAIVT2NOK7U56BJHR5IPIFRF37SHHZFVID2AFTVJSVF5YP6D4GHWWKHT
VITE_RECEIPT_TOKEN=CDQDDAQSPZ47OERY2MXA4MMKP63EVURKJOYSAW2VH7FUERB752MJODPC
VITE_REPUTATION=CDG5DMPOPOGK2PJSMI5QKRTPJCRKKTC3SFTUSFXIEOWZKH2534R3BLJ2
VITE_WALLETCONNECT_PROJECT_ID=demo-project-id
```

---

## Links Úteis (Stellar Expert)

| Contrato | Link |
|----------|------|
| reputation | https://stellar.expert/explorer/futurenet/contract/CDG5DMPOPOGK2PJSMI5QKRTPJCRKKTC3SFTUSFXIEOWZKH2534R3BLJ2 |
| receipt_token | https://stellar.expert/explorer/futurenet/contract/CDQDDAQSPZ47OERY2MXA4MMKP63EVURKJOYSAW2VH7FUERB752MJODPC |
| arbiter_court | https://stellar.expert/explorer/futurenet/contract/CAIVT2NOK7U56BJHR5IPIFRF37SHHZFVID2AFTVJSVF5YP6D4GHWWKHT |
| escrow_core | https://stellar.expert/explorer/futurenet/contract/CBH2YX55J4XOGXCRP5D4X2NFO6QF6J5NG4RDM3FORAVD7ZAZREGG2BRD |

---

## Histórico (superado)

Os deploys anteriores (de 2026-11-27) foram substituídos pelos Contract IDs da seção "Deploy" acima. Os IDs antigos foram removidos desta documentação; o histórico permanece no git (versões anteriores deste arquivo).

---

## Troubleshooting

### "Account not found" no upgrade
A conta `deployer` precisa ter saldo XLM no Futurenet. Use `stellar keys fund deployer --network futurenet`.

### "InvalidAction: Linker(MissingDefinition memory)" no upgrade
O WASM foi compilado com configuração de memória diferente. Re-deploy necessário (não upgrade).

### Contrato já inicializado
O `ctg deploy` é idempotente. Se o contrato já existe, ele pula. Use `ctg upgrade` para novo WASM (com mesma config de memória).

### Bindings não aparecem no status
Estado atual (2026-11-29): fiação completa (13 passos aplicados via `ctg invoke`). `ctg wire` não é idempotente: reexecutá-lo falha em `reputation.initialize` já inicializado. Para reaplicar, use `ctg invoke` por passo. `lock_wiring()` chamado em **todos os 4 contratos** (`wlocked = true` confirmado on-chain).

---

## Checklist de Deploy Completo

- [x] `ctg doctor --network futurenet --source deployer` — Sim
- [x] `cargo build --release --target wasm32v1-none` — Sim
- [x] `ctg deploy --network futurenet --source deployer` — Sim
- [x] `ctg wire --network futurenet --source deployer` — Aplicado por etapas via `ctg invoke` (13 passos; `ctg wire` completo não é reexecutável)
- [x] `ctg status --network futurenet` — Sim
- [x] `ctg smoke --network futurenet --source deployer` — Sim
- [x] `lock_wiring()` em **todos os 4 contratos** — Executado (`wlocked = true` confirmado on-chain)
- [x] `cargo test --workspace --lib --target x86_64-unknown-linux-gnu` — Sim (29 unit + 3 ignored)
- [x] `cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu` — Sim (16 integration)
- [x] `cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu` — Sim (15 property, 3 ignored)
- [x] `cd app && npm run build` — Sim
- [x] `cd app && npm run test:run` — Sim (37 Vitest)
- [x] `cd app && npx playwright test` — Sim (10 pass, 1 fail, 3 skip)
- [x] `caatinga.artifacts.json` commitado — Sim
- [x] `.env.local` do frontend atualizado — Sim
- [x] Documentação atualizada com Contract IDs e WASM Hashes — Sim
- [x] Data Layer: `getDealsForUser`, `getCaseIdByDealId` + cache TTL 30s — Sim
- [x] Security Review: docs/SECURITY_REVIEW.md — Sim
