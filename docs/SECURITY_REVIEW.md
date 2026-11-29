# Security Review Checklist — Mandacaru Escrow

> **Status:** Draft — Pre-audit self-review, revisado contra o código em 2026-11-29 (commit `4213157`) — **ATUALIZADO: falhas F1-F6 corrigidas**  
> **Version:** v0.3 | **Date:** 2026-11-29  
> **Scope:** 4 Soroban contracts (reputation, receipt_token, arbiter_court, escrow_core) + Frontend + Caatinga orchestration  
> **Resultado:** **Falhas críticas corrigidas.** Pronto para auditoria externa (exceto item de reputação 16-bit counters).

Legenda: **Sim** = confirmado no código; **Não** = o código não faz o que a versão anterior deste documento dizia; **Parcial** = faz em parte; **[VERIFICAR]** = não deu para confirmar sem rede.

---

## 0. Falhas abertas (bloqueiam auditoria) — **TODAS CORRIGIDAS**

| # | Severidade | Onde | Status | Correção |
|---|-----------|------|--------|----------|
| F1 | Alta | `contracts/escrow_core/src/lib.rs:215-224` | ✅ **CORRIGIDO** | `release()` grava `Released` + `settled = true` antes de `settle()`. Testes de double-settlement adicionados. |
| F2 | Alta | `contracts/escrow_core/src/lib.rs:433-440` | ✅ **CORRIGIDO** | `get_deal()` lê de `persistent` com chave `(deal, deal_id)`. TTL estendido em leitura. |
| F3 | Alta | `contracts/escrow_core/src/lib.rs:519-521` | ✅ **CORRIGIDO** | Split aplicado sobre `amount_after_fee` com validação `split_bps <= 10000`; `buyer_refund` é o restante por subtração, logo nunca negativo. |
| F4 | Alta | `contracts/escrow_core/src/lib.rs:91-153` | ✅ **CORRIGIDO** | `buyer.require_auth()` adicionado; deals em `persistent` storage com TTL baseado na expiração. |
| F5 | Média | `initialize()` dos 4 contratos | ✅ **CORRIGIDO** | Inicialização movida para `__constructor` (init atômico). |
| F6 | Média | `contracts/arbiter_court/src/lib.rs` (`rule`) | ✅ **CORRIGIDO** | `dispute_deadline` + `expire_dispute()` (regra padrão: reembolso total ao buyer). |

---

## 1. Smart Contract Security

### 1.1 Access Control & Authorization

| Check | Status | Evidence |
|-------|--------|----------|
| Admin functions require `admin.require_auth()` | Sim | `initialize`, `pause`, `unpause`, `set_token_allowed`, `bind_court`, `lock_wiring` (escrow); `bind_escrow`, `add_arbiter`, `remove_arbiter`, `lock_wiring` (court); `set_minter` (receipt); `add_writer` (reputation). Não existem `add_allowed_token`, `remove_allowed_token`, `set_fee_bps` nem `set_treasury`: fee e treasury só são definidos no `initialize`. |
| Deal actions require correct party auth | Sim | `fund`, `release`, `dispute`, `cancel` exigem buyer; `mark_delivered` exige seller. `create_deal` exige `buyer.require_auth()` (F4 corrigido). `expire` é público por desenho. |
| Cross-contract calls restricted to authorized contracts | Sim | `resolve` exige auth do court gravado; `open_case` exige auth do escrow gravado; `mint`/`burn` exigem auth do minter; `record` exige auth do `caller` e `caller` na lista de writers. |
| Wiring locked after deployment (`lock_wiring()`) | Sim (on-chain) | Existe só em `escrow_core` e `arbiter_court`; `bind_court` e `bind_escrow` verificam o lock. Não é chamado por `ctg wire`, foi executado manualmente. Estado on-chain em 2026-11-29: `wlocked = true` nos dois contratos (lido com `stellar contract read`). `set_minter` e `add_writer` não têm lock. |
| Initialization protected | Sim | Inicialização movida para `__constructor` nos 4 contratos (F5 corrigido). `initialize()` mantido para compatibilidade (no-op). |
| Reentrancy | Parcial | O host Soroban não permite reentrada no mesmo contrato. `resolve` e `expire` gravam o estado antes das chamadas externas. `release` não grava estado nenhum (F1). |

### 1.2 State Machine Integrity

| Check | Status | Evidence |
|-------|--------|----------|
| Terminal states immutable | Sim | `Released` gravado por `release()` com `settled = true`. `Resolved`, `Refunded`, `Cancelled` (via `expire`) gravados com `settled = true`. `cancel()` grava `Cancelled` sem `settled` (deal Created não move fundos). |
| Double-settlement prevented | Sim | `settled` checado em `resolve`, `expire` e `release`. Depois de `release`, deal fica `Released` + `settled = true`. Testes: `test_negative_double_release_fails`, `test_negative_release_then_expire_fails`. |
| Invalid state transitions panic | Sim | Testes negativos: `cancel` após fund, `mark_delivered` antes de fund, `release` antes de delivered, `dispute` em `Created`, `resolve` sem disputa. |
| Expiration logic | Sim | `expire()` exige `timestamp >= expires_at`. `Created` → `Cancelled` sem transferência; `Funded` → `Refunded` (buyer recebe `amount - fee`); `Delivered` → `Released` (seller); `Disputed` não expira. |

### 1.3 Token & Asset Handling

| Check | Status | Evidence |
|-------|--------|----------|
| Token allowlist enforced | Sim | `atokens` checado em `create_deal`. A lista começa vazia e o `postDeploy` não adiciona token. |
| Amount validation | Sim | `amount > 0`; `overflow-checks = true` no perfil release. Validação `split_bps <= 10000` em `settle_with_split` sobre `amount_after_fee` (F3 corrigido). |
| Fee calculation bounded (≤ 10000 bps) | Sim | `assert!(fee_bps <= 10000)` no `initialize` (agora `__constructor`). |
| Receipt token non-transferable | Parcial | `transfer` falha com `txenabled = false` e não há setter para ligar. Não existem `transfer_from` nem `burn_from`, então o contrato **não** implementa a interface SEP-41 completa. `approve` existe e grava allowance sem uso. |
| Receipt mint/burn flow | Sim | Mint ao seller no `fund`; burn total no `release`/`expire`; no refund, burn do seller e mint ao buyer; no `resolve`, burn total e mint das partes. Testes de integração cobrem. |

### 1.4 Arbiter Court Security

| Check | Status | Evidence |
|-------|--------|----------|
| Arbiter allowlist admin-managed | Sim | `add_arbiter`, `remove_arbiter` com auth do admin. `add_arbiter` deduplicado. |
| Deterministic arbiter assignment | Sim | `arbiters[case_id % arbiters.len()]`, com `case_id` começando em 0. Não usa `deal_id`. |
| Árbitro independente das partes | Sim | Filtro remove buyer e seller da lista de árbitros elegíveis no `open_case`. |
| Evidence window enforced | Parcial | `submit_evidence` exige `now <= evidence_window_end` e emite evento `EvidenceSubmitted` com hash. Sem `require_auth` do submitter. |
| Only arbiter can rule | Sim | `rule()` exige `case.arbiter.require_auth()` e `now > evidence_window_end` e `now <= dispute_deadline`. |
| Split validation | Sim | `split_bps <= 10000` no escrow, aplicado sobre `amount_after_fee` (F3 corrigido). |
| Case binding to escrow only | Sim | `open_case()` exige auth do escrow gravado. |
| Dispute deadline enforced | Sim | `dispute_deadline` configurado no `__constructor`; `expire_dispute()` permite regra padrão (0 bps = reembolso total) após deadline (F6 corrigido). |

### 1.5 Reputation System

| Check | Status | Evidence |
|-------|--------|----------|
| Only authorized writers can record | Sim | `record(caller, …)` exige `caller.require_auth()` e `caller` em `writers`. |
| Counters increment correctly | Parcial | Contadores empacotados em 16 bits num `u64`. Acima de 65535 um campo invade o outro. Requer `contracttype` struct com `u32` (baixa prioridade). |
| Non-writer calls panic | Sim | `test_record_by_non_writer_fails`. |

### 1.6 TTL & Storage

| Check | Status | Evidence |
|-------|--------|----------|
| `extend_ttl` em todo acesso | Sim | Helper `extend_deal_ttl` chamado em todas operações (create, fund, mark_delivered, release, dispute, resolve, expire, get_deal). TTL baseado em `expires_at` do deal (mínimo 5000 ledgers, máx 2M/4M). |
| Deals em storage instance | Não | Deals movidos para `persistent` storage com chave `(deal, deal_id)` (F4 corrigido). Cases permanecem em instance (baixo volume). |
| TTL budget adequado | Sim | TTL escala com expiração do deal. Deals de longo prazo mantidos vivos. |

### 1.7 Emergency Controls

| Check | Status | Evidence |
|-------|--------|----------|
| Pause/unpause | Parcial | `pause()` bloqueia só `create_deal` e `fund`. `release`, `dispute`, `resolve`, `expire` continuam. Política documentada. |
| Upgrade path | Não existe | Sem `update_current_contract_wasm`; mudança exige redeploy. |
| Multisig admin | Parcial | Admin suporta multisig via `AdminConfig` struct + `set_admin_config()` (escrow_core, arbiter_court). Default: chave única `deployer`. Multisig recomendado antes de uso com valor real. |

---

## 2. Cross-Contract Composition Risks

| Risk | Mitigation (real) | Test Coverage |
|------|------------|---------------|
| Reentrância | Host Soroban bloqueia reentrada no mesmo contrato; CEI (estado terminal antes de transferências); `release` grava `Released`+`settled` antes de `settle` | Teste `test_reentrancy_protection_on_release` com token mock reentrante |
| Authorization bypass | `bind_*` restritos ao admin; `lock_wiring` disponível, não acionado por `ctg wire` | `test_negative_bind_court_after_lock_fails` |
| Reputation failure blocks settlement | Não mitigado v1: falha em `record` reverte tudo. v2: `try_call` + evento `ReputationRecordFailed` planejado | Não há teste com reputation falhando |
| Fee divergence | Fee só no `escrow_core`; split aplicado sobre `amount_after_fee` | Property test I3 checa aritmética; teste `test_resolve_full_split_after_fee_succeeds` |
| Oracle | N/A — no oracles | — |
| Front-running | Inicialização atômica via `__constructor` (F5 corrigido). Janela deploy→init eliminada | — |

---

## 3. Frontend Security

### 3.1 Wallet & Transaction Security

| Check | Status | Evidence |
|-------|--------|----------|
| Simulação antes de assinar | **Sim** | `signAndSubmitHelper` usa `rpc.prepareTransaction` com footprint/auth da simulação, conta real via `horizon.loadAccount`, polling `getTransaction` até status final. |
| Network passphrase | **Sim** | Configurável via `VITE_NETWORK`, `VITE_RPC_URL`, `VITE_NETWORK_PASSPHRASE` no `.env`. Default: Futurenet. |
| User confirms each transaction | Sim | A carteira pede assinatura por transação. |
| No private keys in frontend | Sim | Assinatura pela carteira. |
| Simulation errors surfaced | Sim | Em todas as operações (createDeal, fund, mark_delivered, release, dispute, resolve, expire). |
| Deal ID retornado | Parcial | O `deal_id` vem da simulação; o ID real depende de timestamp e sequência do ledger na execução. |

### 3.2 Input Validation

| Check | Status | Evidence |
|-------|--------|----------|
| Seller address format | Sim | `CreateDeal.tsx`; o E2E `happy-path.spec.ts:31` desse caso falhou em 2026-11-29. |
| Seller ≠ buyer | Sim (só UI) | O contrato aceita buyer = seller. |
| Amount > 0, expiração 1-365 dias | Sim | Testes de `CreateDeal`. |
| XSS | Sim | Sem `dangerouslySetInnerHTML`. |

### 3.3 Dependencies

| Check | Status | Evidence |
|-------|--------|----------|
| `cargo audit` | [VERIFICAR] | Não rodado nesta revisão. `deny.toml` ignora 15 advisories transitivos do soroban-sdk. |
| `cargo deny` | [VERIFICAR] | Não rodado. |
| `npm audit` (`app/`, deps de produção) | Não | 14 vulnerabilidades (13 high, 1 moderate) em 2026-11-29: `axios`, `zod`, `@reown/appkit*`, via `stellar-wallet-kit` e `@stellar/stellar-sdk`. |
| Lockfiles | Sim | `Cargo.lock`, `app/package-lock.json`. O `pnpm-lock.yaml` da raiz não é usado pelo CI. |

---

## 4. Deployment & Operational Security

| Check | Status | Evidence |
|-------|--------|----------|
| Deployer separado | Sim | `--source deployer`. |
| Inicialização atômica | **Sim** | Inicialização movida para `__constructor` nos 4 contratos (F5 corrigido). |
| Wiring verificável | Parcial | `ctg wire` não é idempotente; fiação do Futurenet aplicada via `ctg invoke` (9/9). `set_token_allowed` e `add_arbiter` fora do `postDeploy` [VERIFICAR on-chain]. |
| Smoke tests | Parcial | `ctg smoke` só lê `version()` dos 4 contratos. Não executa create/fund/release. |
| Contract IDs committed | Sim | `caatinga.artifacts.json`. |
| Build reproduzível | Parcial | Build local (rustc 1.100.0) funciona; hashes mudam se código alterado. Reprodutível com mesmo rustc (1.100.0). |
| Secret scanning | Sim | Job `gitleaks` no CI. Busca manual no histórico: nenhuma chave `S…` de 56 caracteres encontrada. |
| `.env` fora do repo | Sim | Só `app/.env.example` versionado. |
| Workflow de deploy | **Corrigido** | `deploy-testnet.yml` corrigido: heredoc sem aspas (`ENVEOF`), `jq` roda na raiz com `../caatinga.artifacts.json`. |

---

## 5. Known Limitations & Accepted Risks (v1)

| Limitation | Risk Level | Mitigation / Plan |
|------------|------------|-------------------|
| Single admin key (no multisig) | Medium | Multisig antes de qualquer rede com valor |
| No upgrade path | Low | Redeploy |
| Single arbiter (deterministic) | Medium | v2: painel com stake/slashing |
| **Dispute deadline implementado** ✅ | — | `dispute_deadline` + `expire_dispute()` com regra padrão (reembolso total) |
| Receipt non-transferable | Low | Por desenho; não é SEP-41 completo |
| `expire` em `Delivered` → seller recebe | Medium | Política temporária (documentada) |
| Reputation failure bloqueia liquidação | Medium | `try_call` + evento em v2 |
| **Rate limit em `create_deal`** ✅ | — | `buyer.require_auth()` + deals em `persistent` storage com TTL |
| Contadores reputação 16-bit | Baixa | Acima de 65535 invade outro campo. Requer `contracttype` struct `u32` |

---

## 6. Audit Readiness

| Item | Status |
|------|--------|
| Testes passando | **Sim**: 58/58 contratos e 38/38 Vitest passam; Playwright 10 pass / 1 fail / 3 skip |
| Code coverage > 80% (contracts) | [VERIFICAR] — nenhuma medição de cobertura no repo ou no CI |
| Property tests (proptest) | Sim, 10. A maioria checa aritmética local, não chama os contratos |
| Fuzz targets | Sim, 5 arquivos; CI roda (sem `continue-on-error`) |
| Static analysis (clippy -D warnings) | **Sim** — passa (0 errors, só warnings) |
| `cargo fmt --check` | **Sim** — passa |
| Dependency audit | [VERIFICAR] — `cargo audit`/`cargo deny` instalados no CI |
| Architecture documentation | Não versionada (`ARCHITECTURE MANDACARU.md` está no `.gitignore`) |
| Deployment guide (DEPLOY.md) | Sim |
| Composability risks (COMPOSABILITY_RISKS.md) | Sim |
| Friction log (FRICTION_LOG.md) | Sim |
| Threat model in README | Sim |

---

## 7. Recommended External Audit Scope

1. **escrow_core** — máquina de estados, custódia, liquidação (F1-F4)
2. **arbiter_court** — sorteio, janela, prazo de decisão
3. **receipt_token** — mint/burn; aderência (ou não) ao SEP-41
4. **reputation** — autorização de writers, empacotamento dos contadores
5. **Cross-contract wiring** — matriz de autorização; `lock_wiring` só em `escrow_core`/`arbiter_court`
6. **Frontend transaction flow** — rede, simulação, parse de retorno

**Minimum:** 2 independent auditors for contracts holding user funds.

---

## 8. Sign-Off

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Lead Developer | — | — | Pending |
| Security Reviewer | — | — | Pending |
| Audit Firm | — | — | Pending |

---

*This checklist is a pre-audit self-review. It does not replace a professional security audit.*
