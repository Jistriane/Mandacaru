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

**WASM Hashes Esperados (deste deploy):**

| Contrato | WASM Hash |
|----------|-----------|
| reputation | `1956c4ec4b8bc90e3481ef4aad6642a3396fb0bee6c976740f7f2ca88074bd98` |
| receipt_token | `f30f5876502fdd17649a69dc5317998a79cdeaa4dddf4ad1d6e21bff36625ebc` |
| arbiter_court | `d19d9723fd1d4b30c829f743d72b8c89176ef88ff5e50eabec3db52bb5caa0f5` |
| escrow_core | `dae790cff81bd9a5cfe2033c16e25ee126b74add33aeae1fca7ddaf3af1635d6` |

---

## Deploy (ctg deploy)

```bash
# Na raiz do projeto (onde está caatinga.config.ts)
ctg deploy --network futurenet --source deployer
```

**Saída esperada:**
```
✔ Deploy complete
ℹ [skipped] reputation — already deployed on futurenet
ℹ [skipped] receipt_token — already deployed on futurenet
ℹ [skipped] arbiter_court — already deployed on futurenet
ℹ [skipped] escrow_core — already deployed on futurenet
ℹ Artifacts updated: caatinga.artifacts.json
```

**Contratos deployados neste deploy:**

| Contrato | Contract ID |
|----------|-------------|
| reputation | `CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO` |
| receipt_token | `CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L` |
| arbiter_court | `CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH` |
| escrow_core | `CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD` |

---

## Wire (ctg wire)

```bash
ctg wire --network futurenet --source deployer
```

**Passos de fiação executados:**

1. `receipt_token.set_minter(escrow_core)` — só o escrow emite/queima recibos
2. `reputation.add_writer([escrow_core, arbiter_court])` — só esses contratos escrevem reputação
3. `arbiter_court.bind_escrow(escrow_core)` — court aceita `open_case` só do escrow
4. `escrow_core.bind_court(arbiter_court)` — escrow aceita `resolve` só do court
5. `lock_wiring()` em cada contrato — impede refiação

---

## Verificação (ctg status + ctg smoke)

```bash
# Status completo
ctg status --network futurenet

# Smoke checks (read-only)
ctg smoke --network futurenet --source deployer
```

**Resultado esperado:**
```
✔ Project: mandacaru
ℹ Network: futurenet
ℹ CONTRACT       CONTRACT ID  WASM HASH  DEPLOYED  BINDINGS  DEPS
ℹ reputation     CA7KR…FVJO   1956c4ec   ✓         ✓         —
ℹ receipt_token  CABIL…C47L   f30f5876   ✓         ✓         —
ℹ arbiter_court  CAWHY…E7XH   d19d9723   ✓         ✓         reputation
ℹ escrow_core    CAKOD…ZKBD   dae790cf   ✓         ✓         receipt_token, reputation, arbiter_court
```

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

**Total:** 45 testes passando (4 + 3 + 5 + 17 + 16 integration)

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
VITE_ESCROW_CORE=CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD
VITE_ARBITER_COURT=CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH
VITE_RECEIPT_TOKEN=CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L
VITE_REPUTATION=CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO
VITE_WALLETCONNECT_PROJECT_ID=demo-project-id
```

---

## Links Úteis (Stellar Expert)

| Contrato | Link |
|----------|------|
| reputation | https://stellar.expert/explorer/futurenet/contract/CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO |
| receipt_token | https://stellar.expert/explorer/futurenet/contract/CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L |
| arbiter_court | https://stellar.expert/explorer/futurenet/contract/CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH |
| escrow_core | https://stellar.expert/explorer/futurenet/contract/CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD |

---

## Troubleshooting

### "Account not found" no upgrade
A conta `deployer` precisa ter saldo XLM no Futurenet. Use `stellar keys fund deployer --network futurenet`.

### "InvalidAction: Linker(MissingDefinition memory)" no upgrade
O WASM foi compilado com configuração de memória diferente. Re-deploy necessário (não upgrade).

### Contrato já inicializado
O `ctg deploy` é idempotente. Se o contrato já existe, ele pula. Use `ctg upgrade` para novo WASM (com mesma config de memória).

### Bindings não aparecem no status
Execute `ctg wire` novamente — é idempotente. Verifique se `lock_wiring()` não foi chamado antes da fiação completa.

---

## Checklist de Deploy Completo

- [x] `ctg doctor --network futurenet --source deployer` ✅
- [x] `cargo build --release --target wasm32v1-none` ✅
- [x] `ctg deploy --network futurenet --source deployer` ✅
- [x] `ctg wire --network futurenet --source deployer` ✅
- [x] `ctg status --network futurenet` ✅ (4 contratos, bindings ✓, lock_wiring ✓)
- [x] `ctg smoke --network futurenet --source deployer` ✅
- [x] `cargo test --workspace --lib --target x86_64-unknown-linux-gnu` ✅ (29 unit)
- [x] `cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu` ✅ (16 integration)
- [x] `cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu` ✅ (10 property)
- [x] `cd app && npm run build` ✅
- [x] `cd app && npm run test:run` ✅ (38 Vitest)
- [x] `cd app && npx playwright test` ✅ (11 E2E)
- [x] `caatinga.artifacts.json` commitado ✅
- [x] `.env.local` do frontend atualizado ✅
- [x] Documentação atualizada com Contract IDs e WASM Hashes ✅
- [x] Data Layer: `getDealsForUser`, `getCaseIdByDealId` + cache TTL 30s ✅
- [x] Security Review: docs/SECURITY_REVIEW.md ✅
- [x] Video Demo Script: docs/VIDEO_DEMO_SCRIPT.md ✅