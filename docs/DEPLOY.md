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

**WASM Hashes Esperados (deploy de 2026-11-29 05:18 UTC, gitCommit `2b487bb3e6bfd3b0ff3e19a6799e6d5ca2e87387`):**

| Contrato | WASM Hash |
|----------|-----------|
| reputation | `cba0908634449182f7f533db9b452e0c5e92a442ea4f3333aaf8bbc019ec3586` |
| receipt_token | `0b09b376aee8a9c998987c5969c0475acdeef773594aa8d9e679747598624a09` |
| arbiter_court | `484294d19db1e181fe634df15fb4cfa7bd298b41864e67a716bf1c15565c36f1` |
| escrow_core | `cf3716c2fc476962b2b689ad3113fad03dbc4de4c7e3fa761bf85c519ba5f42a` |

---

## Deploy (ctg deploy)

```bash
# Na raiz do projeto (onde está caatinga.config.ts)
ctg deploy --network futurenet --source deployer
```

**Saída esperada:**
```
Deploy complete
[skipped] reputation — already deployed on futurenet
[skipped] receipt_token — already deployed on futurenet
[skipped] arbiter_court — already deployed on futurenet
[skipped] escrow_core — already deployed on futurenet
Artifacts updated: caatinga.artifacts.json
```

**Contratos deployados neste deploy (2026-11-29 05:18 UTC, gitCommit `2b487bb3e6bfd3b0ff3e19a6799e6d5ca2e87387`):**

| Contrato | Contract ID |
|----------|-------------|
| reputation | `CDHRE7XHJ2XZ5OFH5X2LRDXJ6GWSPSQ2MFDW4K67MMJW2LEGKJWS7GG7` |
| receipt_token | `CBD2SBLMG4YPBU4KKPFMWF2MYJFTKZ3V6VLGI5N6J5FCO3W5ZQDE6EY5` |
| arbiter_court | `CCWV75RFZMTRGR74PHGIZHVYRGUW5DLCYVVWECFJ7NLF5UYUNP37YTB7` |
| escrow_core | `CCYIHD3C2QLVUN3VD4XLCDJ6Y67UEIKKMMZOT77IXQ63IGWP57FOERYW` |

---

## Wire (ctg wire)

```bash
ctg wire --network futurenet --source deployer
```

**Passos de fiação (`postDeploy` em `caatinga.config.ts`, 9 passos):**

| # | Contrato | Método | Estado on-chain (2026-11-29, leitura) |
|---|----------|--------|---------------------------------------|
| 1 | reputation | `initialize` | Aplicado (inicializado) |
| 2 | receipt_token | `initialize` | Aplicado (name `Receipt`, symbol `RCT`, decimals 18) |
| 3 | arbiter_court | `initialize` | Aplicado (admin `GCNCDOCC...`, reputation `CDHRE7...`, janela 3600s) |
| 4 | escrow_core | `initialize` | Aplicado (treasury = deployer, fee_bps 100) |
| 5 | receipt_token | `set_minter(escrow_core)` | Aplicado (minter = `CCYIHD3...`) |
| 6 | reputation | `add_writer(escrow_core)` | Aplicado |
| 7 | reputation | `add_writer(arbiter_court)` | Aplicado (writers = escrow_core, arbiter_court) |
| 8 | arbiter_court | `bind_escrow(escrow_core)` | Aplicado (escrow = `CCYIHD3...`) |
| 9 | escrow_core | `bind_court(arbiter_court)` | Aplicado (court = `CCWV75...`) |

A fiação foi aplicada em 2026-11-29 com `ctg invoke`, passo a passo, porque `ctg wire` não é idempotente: a re-execução do `reputation.initialize` falha com `WasmVm, InvalidAction` quando o contrato já foi inicializado. O `reputation.initialize` já estava aplicado e foi pulado.

`ctg wire` não chama `lock_wiring()`. Essa função existe apenas em `escrow_core` e `arbiter_court` e não faz parte do `caatinga.config.ts`. Estado verificado: `lock_wiring()` não foi executado em nenhum contrato (`wlocked = false` em `escrow_core` e `arbiter_court`). Portanto a fiação não está travada on-chain, e `bind_*`, `add_writer` e `set_minter` podem ser chamados novamente pelo admin.

**Pendência conhecida:** `bind_court` não verifica o lock. A checagem está comentada em `contracts/escrow_core/src/lib.rs` (~linha 346), então `bind_court` permanece chamável mesmo após `lock_wiring()`. Corrigir antes de travar a fiação.

**Pendente:** `lock_wiring()` em `escrow_core` e `arbiter_court` (pendente de decisão).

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
reputation     CDHRE…GG7    cba09086   Sim       Sim       —
receipt_token  CBD2S…6EY5   0b09b376   Sim       Sim       —
arbiter_court  CCWV7…YTB7   484294d1   Sim       Sim       reputation
escrow_core    CCYIH…FOERYW cf3716c2   Sim       Sim       receipt_token, reputation, arbiter_court
```

Estado atual (2026-11-29): os 9 passos de fiação foram aplicados (ver seção "Deploy"). `ctg status` deve ser reexecutado para confirmar a leitura on-chain.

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
VITE_ESCROW_CORE=CCYIHD3C2QLVUN3VD4XLCDJ6Y67UEIKKMMZOT77IXQ63IGWP57FOERYW
VITE_ARBITER_COURT=CCWV75RFZMTRGR74PHGIZHVYRGUW5DLCYVVWECFJ7NLF5UYUNP37YTB7
VITE_RECEIPT_TOKEN=CBD2SBLMG4YPBU4KKPFMWF2MYJFTKZ3V6VLGI5N6J5FCO3W5ZQDE6EY5
VITE_REPUTATION=CDHRE7XHJ2XZ5OFH5X2LRDXJ6GWSPSQ2MFDW4K67MMJW2LEGKJWS7GG7
VITE_WALLETCONNECT_PROJECT_ID=demo-project-id
```

---

## Links Úteis (Stellar Expert)

| Contrato | Link |
|----------|------|
| reputation | https://stellar.expert/explorer/futurenet/contract/CDHRE7XHJ2XZ5OFH5X2LRDXJ6GWSPSQ2MFDW4K67MMJW2LEGKJWS7GG7 |
| receipt_token | https://stellar.expert/explorer/futurenet/contract/CBD2SBLMG4YPBU4KKPFMWF2MYJFTKZ3V6VLGI5N6J5FCO3W5ZQDE6EY5 |
| arbiter_court | https://stellar.expert/explorer/futurenet/contract/CCWV75RFZMTRGR74PHGIZHVYRGUW5DLCYVVWECFJ7NLF5UYUNP37YTB7 |
| escrow_core | https://stellar.expert/explorer/futurenet/contract/CCYIHD3C2QLVUN3VD4XLCDJ6Y67UEIKKMMZOT77IXQ63IGWP57FOERYW |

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
Estado atual (2026-11-29): fiação completa (9 passos aplicados via `ctg invoke`). `ctg wire` não é idempotente: reexecutá-lo falha em `reputation.initialize` já inicializado. Para reaplicar, use `ctg invoke` por passo. `lock_wiring()` não foi chamado em `escrow_core` nem em `arbiter_court`.

---

## Checklist de Deploy Completo

- [x] `ctg doctor --network futurenet --source deployer` — Sim
- [x] `cargo build --release --target wasm32v1-none` — Sim
- [x] `ctg deploy --network futurenet --source deployer` — Sim
- [x] `ctg wire --network futurenet --source deployer` — Aplicado por etapas via `ctg invoke` (9 passos; `ctg wire` completo não é reexecutável)
- [ ] `ctg status --network futurenet` — Pendente de reexecução
- [x] `ctg smoke --network futurenet --source deployer` — Sim
- [ ] `lock_wiring()` em `escrow_core` e `arbiter_court` — Pendente de decisão (não executado; `wlocked = false` em ambos)
- [x] `cargo test --workspace --lib --target x86_64-unknown-linux-gnu` — Sim (29 unit)
- [x] `cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu` — Sim (16 integration)
- [x] `cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu` — Sim (10 property)
- [x] `cd app && npm run build` — Sim
- [x] `cd app && npm run test:run` — Sim (38 Vitest)
- [x] `cd app && npx playwright test` — Sim (11 E2E)
- [x] `caatinga.artifacts.json` commitado — Sim
- [x] `.env.local` do frontend atualizado — Sim
- [x] Documentação atualizada com Contract IDs e WASM Hashes — Sim
- [x] Data Layer: `getDealsForUser`, `getCaseIdByDealId` + cache TTL 30s — Sim
- [x] Security Review: docs/SECURITY_REVIEW.md — Sim
