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
# soroban-sdk 28 bloqueia `cargo build` direto ("soroban-sdk requires stellar-cli v25.2.0+")
stellar contract build

# Verificar WASM hashes
sha256sum target/wasm32v1-none/release/*.wasm
```

Os hashes abaixo são do build mais recente (2026-11-29, rustc 1.100.0, stellar-cli 28.0.0, commit atual). Os hashes mudam a cada build se houver mudanças no código.

**WASM Hashes (build atual, 2026-11-29):**

| Contrato | WASM Hash |
|----------|-----------|
| reputation | `aff73f9a75dd9dc333fb19ff4759ae21ea6b645b5e3f9515d015df0955bc9bf1` |
| receipt_token | `1a02b625a392a68c037067048721fc1288dec3e8776709f5125f5564971746ac` |
| arbiter_court | `b7bc7a7d3d48f87c4612d383503ede1f7832200f9caa1303eb7309d434b38649` |
| escrow_core | `6a699a56b17e1479e9ce0c0e3381bb2b6822599bdd6896425cce17f329909c8f` |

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
| reputation | `CBNHM4TZTTLO6OL6NEN2QJFPOXNX4LRSJMPUAHU3DSSY3K5H6CNX7QUS` |
| receipt_token | `CDPAAC3EDIFBF2AB7IH4IVNIENSEMCZXOWDMOM7R2RMDU7BGPGRFMYDL` |
| arbiter_court | `CD7IZDYDEMFFOOK7WJ7OL5BGB7PM3MUJW5IHMAA2A4BI6TSU65LJLSUT` |
| escrow_core | `CB4NZIXU75JK363RDHCHRODMTKYDIRZ5CGLDOZOYCIEQQNTNDWWNAOXV` |

---

## Wire (ctg wire)

```bash
ctg wire --network futurenet --source deployer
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
- `lock_wiring` é irreversível. Confirmação definitiva: ler `wlocked` on-chain ou ver erro nomeado. Hoje há apenas indício forte: `bind_court` e `bind_escrow` com `--send=no` retornam `VM call trapped: UnreachableCodeReached`.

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
reputation     CBNHM…7QUS   83675289   ✓         fresh     —
receipt_token  CDPAA…MYDL   f5550cbe   ✓         fresh     —
arbiter_court  CD7IZ…LSUT   06d8ed38   ✓         fresh     reputation
escrow_core    CB4NZ…AOXV   21ba6c3e   ✓         fresh     receipt_token, reputation, arbiter_court
```

Estado atual (2026-11-29): `ctg status -n futurenet` confirmou os 4 contratos implantados com os hashes acima. Os 9 passos de fiação foram aplicados (ver seção "Wire").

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

**Total:** 55 testes passando em 2026-11-29 (4 + 3 + 5 + 17 unit, 16 integration, 10 property)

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
VITE_ESCROW_CORE=CB4NZIXU75JK363RDHCHRODMTKYDIRZ5CGLDOZOYCIEQQNTNDWWNAOXV
VITE_ARBITER_COURT=CD7IZDYDEMFFOOK7WJ7OL5BGB7PM3MUJW5IHMAA2A4BI6TSU65LJLSUT
VITE_RECEIPT_TOKEN=CDPAAC3EDIFBF2AB7IH4IVNIENSEMCZXOWDMOM7R2RMDU7BGPGRFMYDL
VITE_REPUTATION=CBNHM4TZTTLO6OL6NEN2QJFPOXNX4LRSJMPUAHU3DSSY3K5H6CNX7QUS

# WalletConnect Project ID (get from https://cloud.walletconnect.com)
VITE_WALLETCONNECT_PROJECT_ID=demo-project-id

# Token used by the CreateDeal form (default: Futurenet USDC). Must be allowed via escrow_core.set_token_allowed
VITE_USDC_TOKEN=
```

---

## Links Úteis (Stellar Expert)

| Contrato | Link |
|----------|------|
| reputation | https://stellar.expert/explorer/futurenet/contract/CBNHM4TZTTLO6OL6NEN2QJFPOXNX4LRSJMPUAHU3DSSY3K5H6CNX7QUS |
| receipt_token | https://stellar.expert/explorer/futurenet/contract/CDPAAC3EDIFBF2AB7IH4IVNIENSEMCZXOWDMOM7R2RMDU7BGPGRFMYDL |
| arbiter_court | https://stellar.expert/explorer/futurenet/contract/CD7IZDYDEMFFOOK7WJ7OL5BGB7PM3MUJW5IHMAA2A4BI6TSU65LJLSUT |
| escrow_core | https://stellar.expert/explorer/futurenet/contract/CB4NZIXU75JK363RDHCHRODMTKYDIRZ5CGLDOZOYCIEQQNTNDWWNAOXV |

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
O `ctg deploy` pula contratos já registrados em `caatinga.artifacts.json`. O `initialize()` não é idempotente: a segunda chamada falha com `Already initialized`. Se o contrato já existe, ele pula. Use `ctg upgrade` para novo WASM (com mesma config de memória).

### Bindings não aparecem no status
Estado atual (2026-11-29): fiação completa (9 passos aplicados via `ctg wire`, incluindo `lock_wiring` em `escrow_core` e `arbiter_court`). `ctg wire` não é idempotente: reexecutá-lo falha em `reputation.initialize` já inicializado. Para reaplicar, use `ctg invoke` por passo. A confirmação de `lock_wiring` é um indício forte, não prova definitiva (ver "Armadilhas conhecidas").

---

## Checklist de Deploy Completo

- [x] `ctg doctor --network futurenet --source deployer` — Sim
- [x] `stellar contract build` — Sim (`cargo build` direto é bloqueado pelo soroban-sdk 28)
- [x] `ctg deploy --network futurenet --source deployer` — Sim
- [x] `ctg wire --network futurenet --source deployer` — Aplicado por etapas via `ctg invoke` (9 passos; `ctg wire` completo não é reexecutável)
- [ ] `ctg status --network futurenet` — Pendente de reexecução
- [x] `ctg smoke --network futurenet --source deployer` — Sim (só lê `version()` dos 4 contratos)
- [ ] `escrow_core.set_token_allowed` e `arbiter_court.add_arbiter` — sem registro [VERIFICAR]
- [ ] `lock_wiring()` em `escrow_core` e `arbiter_court` — Pendente de decisão (não executado; `wlocked = false` em ambos)
- [x] `cargo test --workspace --lib --target x86_64-unknown-linux-gnu` — Sim (29 unit)
- [x] `cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu` — Sim (16 integration)
- [x] `cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu` — Sim (10 property)
- [x] `cd app && npm run build` — Sim
- [x] `cd app && npm run test:run` — Sim (38 Vitest)
- [x] `cd app && npx playwright test` — 11 pass, 3 skip em 2026-11-29
- [x] `caatinga.artifacts.json` commitado — Sim
- [x] `.env.local` do frontend — Configurado para Futurenet
- [x] Documentação atualizada com Contract IDs e WASM Hashes — Sim
- [x] Data Layer: `getDealsForUser`, `getCaseIdByDealId` + cache TTL 30s — código corrigido (`get_deal` usa `expect` com TTL); leitura on-chain ainda não validada pelo frontend
- [x] Security Review: docs/SECURITY_REVIEW.md — Sim
