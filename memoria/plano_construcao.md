# Plano de Construção — Mandacaru 100% Completo

> Baseado na análise completa de todos os documentos do projeto (README, DEPLOY.md, COMPOSABILITY_RISKS.md, SECURITY_REVIEW.md, ARCHITECTURE MANDACARU.md, FRONTEND.md, MANDACARU-FRONTEND.md, REVISAO_ANEXOS.md, REVISAO_RODADA3.md, ANALISE.md, STATUS.md, FRICTION_LOG.md) e código dos 4 contratos + frontend.

---

## Resumo do Estado Atual

| Item | Status |
|------|--------|
| **Deploy Futurenet** | 4 contratos deployados, `lock_wiring` executado em todos, `wlocked=true` confirmado |
| **Contratos** | escrow_core, receipt_token, arbiter_court, reputation — todos com `__constructor`, `set_admin_config`, `lock_wiring`, `expire_dispute` |
| **Testes Rust** | 55/55 passam (29 unit + 16 integração + 10 property) |
| **Testes Frontend (Vitest)** | 38/38 passam |
| **Testes E2E (Playwright)** | 10 passam, 1 falha (happy-path), 3 skipped (placeholder) |
| **CI/CD** | `cargo fmt`/`clippy` falham, `cargo audit`/`deny` não instalados |
| **Token USDC** | Testnet token (`CDLZFC3S...`) permitido on-chain — **não existe na Futurenet** |
| **Deals on-chain** | `dcounter = 0` — nenhum deal criado |
| **Código no GitHub** | Branch `fix/revisao-jibso-correcoes` local, **não publicado** — main está defasado |

---

## Issues Críticos (Bloqueiam Funcionamento Real)

### 1. Token USDC Inválido na Futurenet
- **Arquivo**: `caatinga.config.ts` / `app/.env.local` / on-chain `atokens`
- **Problema**: `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` é USDC Testnet
- **Fix**: Adicionar USDC Futurenet real via `set_token_allowed`, atualizar `VITE_USDC_TOKEN`
- **Critério**: `create_deal` + `fund` funcionam end-to-end na Futurenet

### 2. Código Não Publicado no GitHub
- **Branch**: `fix/revisao-jibso-correcoes` local
- **Faltando**: `caatinga.artifacts.json` atualizado, `app/src/contracts/generated/` regenerado
- **Critério**: `main` no GitHub reflete exatamente o que está deployado

### 3. Frontend: Fluxo de Transação Quebrado
- **Arquivos**: `app/src/lib/stellar.ts:37-54`, `app/src/contracts/generated/contracts.ts:154-163`
- **Problemas**: 
  - Conta dummy hardcoded (`GAAAA...`)
  - `prepareTransaction` não implementado
  - RPC aponta para Testnet, contratos são Futurenet
- **Critério**: WalletConnect conecta, assina, envia transação, polling de confirmação funciona

### 4. Escrow Core — 4 Defeitos Críticos (ANALISE.md #1-4)
| # | Defeito | Local | Status |
|---|---------|-------|--------|
| 1 | `release()` não grava `Released`/`Settled` | `lib.rs:215-224` | Parcial (STATUS diz que grava `Released` antes de settle) |
| 2 | `get_deal` lê persistent mas deals em instance | `lib.rs:433-440` | Fixado (usa `expect` + TTL extend) |
| 3 | `buyer_refund` negativo se `split_bps + fee_bps > 10000` | `lib.rs:519-521` | Fixado (regra opção A: split sobre amount_after_fee) |
| 4 | `create_deal` sem `buyer.require_auth()`, usa instance storage | `lib.rs:91-153` | Fixado (exige auth) |

**Verificar no código local** se todos estão realmente corrigidos.

---

## Issues de Alta Prioridade (Segurança/Confiabilidade)

### 5. Initialize No-Op Exposto On-Chain
- **Contratos**: Todos os 4
- **Problema**: `initialize` continua exposto junto com `__constructor`
- **Fix**: Remover `initialize` ou torná-lo `panic` explícito

### 6. Receipt Token — Faltando `transfer_from`/`burn_from`
- **Contrato**: `receipt_token`
- **Risco**: Não permite transferência/queima por terceiros (padrão SEP-41)

### 7. Submit Evidence — Auth Não Verificada
- **Contrato**: `arbiter_court`
- **Risco**: Qualquer um pode submeter evidência em caso alheio

### 8. Dispute Timeout / Expire Dispute
- **Contrato**: `escrow_core` / `arbiter_court`
- **Status**: `expire_dispute` existe mas não testado em produção
- **Critério**: Teste E2E de expiração de disputa funcional

### 9. TTLs e Extend TTL
- **Verificar**: Todos acessos a storage persistente têm `extend_ttl`
- **Vida útil**: ≥ prazo expiração + janela disputa (48h)

---

## Issues de Média Prioridade (Qualidade/CI)

### 10. CI Pipeline Quebrado
- `cargo fmt --check` falha
- `cargo clippy -- -D warnings` falha  
- `cargo audit` / `cargo deny` não instalados
- Build usa `cargo build` em vez de `stellar contract build`
- **Critério**: CI verde no GitHub Actions

### 11. Cargo Audit — Vulnerabilidades
- 3 vulnerabilidades, 12 avisos em dependências Rust
- **Critério**: Zero advisories críticos

### 12. NPM Audit — 14 Vulnerabilidades (13 High)
- `axios`, `zod`, `@reown/appkit*` 
- **Critério**: Zero high/critical

### 13. Lint Frontend — 8 Avisos
- **Critério**: Zero warnings

### 14. ctg wire Não Idempotente
- Após `lock_wiring`, redeploy exige `--force` e novos IDs
- **Fix**: Documentar workflow ou tornar idempotente

---

## Issues de Baixa Prioridade (Polimento/Documentação)

### 15. ParseDealFromScVal — `obj.id()` em scValToNative
- **Arquivo**: Frontend bindings gerados
- **Risco**: Parsing falha com structs complexos

### 16. UI Disputa — Não Exibe Cálculo Split Opção A
- **Arquivo**: `DisputeFlow.tsx`
- **Fix**: Mostrar `seller_net`, `fee`, `buyer_refund` calculados

### 17. getDealsForUser — Eventos Não Emitidos no Deploy Atual
- **Fix**: Re-deploy com eventos `DealCreated` funcionando

### 18. Dispute Flow Completo — Submit Evidence + Rule
- **Critério**: Testado em produção na Futurenet

### 19. Upgrade Path Testado
- **Critério**: `ctg upgrade` validado com WASM compatível

### 20. Multisig Admin Real (Pré-Mainnet)
- **Atual**: 1 signer, threshold 1
- **Necessário**: Multisig Stellar threshold > 1

---

## Fases de Execução

### Fase 0 — Preparação (Pré-requisitos)
- [ ] Publicar branch `fix/revisao-jibso-correcoes` no GitHub
- [ ] Regenerar `caatinga.artifacts.json` e bindings TypeScript
- [ ] Atualizar README com contract IDs corretos
- **Entregável**: Main no GitHub = código deployado

### Fase 1 — Correções Críticas On-Chain (Bloqueiam Tudo)
- [ ] **1.1** Adicionar USDC Futurenet real via `set_token_allowed` (admin multisig)
- [ ] **1.2** Atualizar `VITE_USDC_TOKEN` no frontend
- [ ] **1.3** Verificar/fixar 4 defeitos escrow_core no código local
- [ ] **1.4** Re-deploy contratos se necessário (novo WASM)
- [ ] **1.5** Executar `ctg wire` + `lock_wiring` + `ctg smoke`
- **Entregável**: `create_deal` → `fund` → `deliver` → `release` funciona na Futurenet

### Fase 2 — Frontend: Fluxo Real de Transação
- [ ] **2.1** Remover conta dummy, usar WalletConnect real
- [ ] **2.2** Implementar `prepareTransaction` + assinatura + envio
- [ ] **2.3** Corrigir RPC para Futurenet (`https://rpc-futurenet.stellar.org`)
- [ ] **2.4** Implementar polling de confirmação (até `tx.status === SUCCESS`)
- [ ] **2.5** Testar fluxo completo: connect → create → fund → deliver → release
- **Entregável**: Usuário real consegue criar e liquidar deal via UI

### Fase 3 — Segurança/Confiabilidade Contratos
- [ ] **3.1** Remover/tornar `initialize` no-op com panic explícito (4 contratos)
- [ ] **3.2** Adicionar `transfer_from`/`burn_from` no `receipt_token`
- [ ] **3.3** Adicionar verificação de auth em `submit_evidence`
- [ ] **3.4** Testar `expire_dispute` end-to-end na Futurenet
- [ ] **3.5** Auditar TTLs: `extend_ttl` em todos acessos persistentes
- [ ] **3.6** Re-deploy + wire + smoke
- **Entregável**: Todos contratos seguros, sem funções perigosas expostas

### Fase 4 — CI/CD e Qualidade
- [ ] **4.1** Fix `cargo fmt` / `cargo clippy` (rodar local, corrigir)
- [ ] **4.2** Instalar `cargo audit` / `cargo deny` no CI
- [ ] **4.3** Migrar build para `stellar contract build` por contrato
- [ ] **4.4** Fix `npm audit` — atualizar `axios`, `zod`, `@reown/appkit`
- [ ] **4.5** Fix 8 warnings lint frontend
- [ ] **4.6** CI verde no GitHub Actions
- **Entregável**: Pipeline CI/CD passa 100%

### Fase 5 — Testes E2E Completos
- [ ] **5.1** Fix teste falhando: `happy-path.spec.ts:31`
- [ ] **5.2** Implementar 3 testes placeholder (skip → real)
- [ ] **5.3** Adicionar teste E2E: expiração de disputa
- [ ] **5.4** Adicionar teste E2E: dispute flow completo (evidence + rule)
- [ ] **5.5** 14/14 testes Playwright passam
- **Entregável**: Suite E2E 100% verde

### Fase 6 — Polimento e Documentação
- [ ] **6.1** Fix `parseDealFromScVal` / bindings TypeScript
- [ ] **6.2** UI Disputa: exibir cálculo split opção A
- [ ] **6.3** `getDealsForUser` funcional (re-deploy com eventos)
- [ ] **6.4** Testar upgrade path (`ctg upgrade` com WASM compatível)
- [ ] **6.5** Documentar multisig admin para mainnet
- [ ] **6.6** Atualizar todos docs (STATUS.md, DEPLOY.md, etc.)
- **Entregável**: Projeto 100% completo, documentado, pronto para mainnet

---

## Dependências Entre Fases

```
Fase 0 → Fase 1 → Fase 2
                ↓
           Fase 3 → Fase 4
                ↓
           Fase 5 → Fase 6
```

- Fase 1 **deve** completar antes de Fase 2 (token válido necessário para testar frontend)
- Fase 3 pode rodar em paralelo com Fase 2 após Fase 1 (contratos independentes do frontend)
- Fase 4 (CI) pode começar a qualquer momento após Fase 0
- Fase 5 requer Fase 2 + Fase 3 concluídas
- Fase 6 é finalização

---

## Critérios de Aceitação Global (100% Completo)

| Critério | Verificação |
|----------|-------------|
| ✅ Código publicado no GitHub | `main` branch = deploy Futurenet |
| ✅ Token USDC Futurenet válido | `create_deal` + `fund` on-chain |
| ✅ Fluxo frontend completo | WalletConnect → tx → confirmação |
| ✅ Contratos seguros | Sem `initialize`, auth correta, TTLs |
| ✅ CI/CD verde | GitHub Actions passa |
| ✅ Testes Rust | 55/55 passam |
| ✅ Testes Frontend | 38/38 passam |
| ✅ Testes E2E | 14/14 passam |
| ✅ Deal real na Futurenet | `dcounter > 0` confirmado |
| ✅ Documentação atualizada | STATUS.md, DEPLOY.md, README sincronizados |

---

## Estimativa de Esforço

| Fase | Dias Estimados | Paralelizável |
|------|----------------|---------------|
| 0 | 0.5 | Não |
| 1 | 1-2 | Não |
| 2 | 2-3 | Parcial (com Fase 3) |
| 3 | 1-2 | Parcial (com Fase 2) |
| 4 | 1 | Sim (independente) |
| 5 | 1-2 | Não |
| 6 | 1 | Não |
| **Total** | **7-11 dias** | |

---

## Próximos Passos Imediatos

1. **Confirmar**: Quer que eu inicie pela Fase 0 (publicar código no GitHub)?
2. **Verificar**: O código local em `fix/revisao-jibso-correcoes` já tem todas as correções dos 4 defeitos do escrow_core?
3. **Decidir**: Fazer re-deploy completo (novos contract IDs) ou apenas `set_token_allowed` no deploy atual?

---

> **Nota**: Este plano segue as regras do projeto (memoria/plano.md, agentes orquestrador/executor, skills). Cada fase será delegada ao executor com critérios de pronto verificáveis.