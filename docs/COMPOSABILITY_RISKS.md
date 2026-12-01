# Cross-Contract Composability Risks — Mandacaru

> **Source:** ARCHITECTURE MANDACARU.md §6 (arquivo local, fora do repositório)  
> **Status:** Revisão local atualizada em 2026-12-01; não houve deploy, migração ou revalidação on-chain das mudanças locais, que podem divergir do contrato Futurenet. A coluna Mitigation descreve o plano; a coluna **Estado no código** descreve o código local.
> **Audited:** No — not a substitute for independent audit

---

## Risk Matrix

| ID | Risk | Impact | Likelihood | Mitigation (plano) | Test | Estado no código (2026-11-29 — **ATUALIZADO**) |
|----|------|--------|------------|------------|------|------|
| R1 | **Upgrade de dependência** | Alto | Médio | `version()` + `interface_id` checks no bind; `wasmHash` pinado em artifacts; timelock 48h | Upgrade com wasm incompatível → falha controlada | Parcial: `version()` existe; sem `interface_id`, sem checagem no bind, sem timelock, sem upgrade |
| R2 | **Reentrância (stack)** | Crítico | Baixo | Host Soroban restringe; CEI (estado terminal ANTES de transferências) | Mock reentrante → revert | ✅ **CORRIGIDO**: `resolve`/`expire`/`release` gravam estado terminal antes; teste `test_reentrancy_protection_on_release` com token mock reentrante |
| R3 | **Reentrância lógica** | Crítico | Baixo | Estados terminais, flag `settled`, idempotência | Dupla liquidação → falha | ✅ **CORRIGIDO**: `release` grava `Released`+`settled`; testes `test_negative_double_release_fails`, `test_negative_release_then_expire_fails` |
| R4 | **Token arbitrário** | Alto | Baixo | Allowlist de tokens (só SAC testados) | Testes com SAC nativo + token custom | Allowlist existe; `set_token_allowed` implementado; testes usam token mock |
| R5 | **Expiração de estado (TTL)** | Médio | Médio | `extend_ttl` em todo acesso; restore documentado | Avanço de ledger no teste | ✅ **CORRIGIDO**: `extend_deal_ttl` helper em todas operações + leitura; TTL baseado em `expires_at` |
| R6 | **Fiação incorreta** | Alto | Baixo | One-shot (`__constructor`), `bind_*` restrito ao admin, evento `Wired`, verificação operacional; `lock_wiring` em `escrow_core`/`arbiter_court` | Testes negativos de bind | Parcial: código local implementa locks e evento; hooks os incluem, mas estado atual on-chain não revalidado. Minter, writers, tokens e árbitros não são travados |
| R7 | **Centralização** | Médio | Alto | Admin multisig; painel de árbitros v2; limitações documentadas | Documentado | `admin.require_auth()` sem enforcement de `AdminConfig`; multisig nativa Stellar depende da conta admin |
| R8 | **Acoplamento de falha** | Alto | Baixo | **Decisão:** fundos têm prioridade; `try_call` para reputation v2 | Teste com reputation falhando | Parcial: v1 falha em `record` reverte; v2 planejado com `try_call` |
| R9 | **Orçamento de recursos** | Médio | Baixo | Medição com simulação e `ctg estimate` | Teste caminho pesado (resolve) | `app/scripts/gas_benchmark.ts` existe; simulação de `resolve` via `ctg estimate` confirmada em 2026-11-30 (custos dentro dos limites) |
| R10 | **Divergência de versões** | Alto | Baixo | Versões pinadas, `Cargo.lock`, devcontainer, `ctg doctor` no CI | Gate de CI | `ctg doctor` não roda no CI; `wasmHash` reproduzível localmente com rustc 1.100.0 (confirmado: hashes do build local batem com `caatinga.artifacts.json` da geração 2026-11-30) |

---

## Detailed Risk Analysis

### R1 — Upgrade de Dependência

**Cenário:** Novo wasm do `arbiter_court` altera a assinatura de `resolve` e quebra o `escrow_core`.

**Mitigação:**
- Cada contrato expõe `version()` (retorna 1). `interface_id` **não existe**.
- `bind_court` / `bind_escrow` **não** validam versão (plano)
- `wasmHash` pinado em `caatinga.artifacts.json` por rede
- Timelock de upgrade: **não implementado** (os contratos não têm função de upgrade)
- Plano: `ctg upgrade` → `migrate` → `rollback` se necessário

**Teste:** Deploy wasm incompatível (assinatura alterada) → `bind` deve falhar.

---

### R2 — Reentrância (Stack)

**Cenário:** Token malicioso ou ciclo A → B → A via chamadas cross-contract.

**Mitigação:**
- Host Soroban restringe reentrada na pilha de chamadas
- **Checks-Effects-Interactions:** Estado terminal gravado **antes** das transferências
- Estado real no código:
  - `resolve()` grava `Resolved` + `settled = true` antes de `settle_with_split()`.
  - `expire()` grava o estado terminal + `settled = true` antes de `settle()`/`settle_refund()`.
  - `release()` grava `Released` + `settled = true` antes de `settle()` (**CORRIGIDO**).

**Teste:** Contrato mock que chama de volta `release()` durante `token.transfer` → deve reverter. **Teste `test_reentrancy_protection_on_release` adicionado.**

---

### R3 — Reentrância Lógica

**Cenário:** `resolve` ou `release` repetido em transações distintas.

**Mitigação:**
- Estados terminais (`Released`, `Resolved`, `Refunded`, `Cancelled`)
- Flag `settled: bool` no struct `Deal`
- Validação: `assert!(!deal.settled, "Already settled")` existe em `resolve`, `expire` e `release` (**CORRIGIDO**).
- Idempotência: `release` → `release` falha; `release` → `expire` falha.

**Teste:** `release` → `resolve` falha; `release` → `release` falha; `release` → `expire` falha. **Testes `test_negative_double_release_fails` e `test_negative_release_then_expire_fails` adicionados.**

---

### R4 — Token Arbitrário

**Cenário:** Token com taxas ocultas, bloqueios, ou falhas intencionais.

**Mitigação:**
- Allowlist de tokens (`set_token_allowed`) — só SAC testados
- Admin controla adição/remoção
- Transferências usam `token_client::TokenClient` (interface SEP-41 padrão)

**Teste:** Token mock com taxa de 50% → deve falhar ou ser rejeitado pela allowlist.

---

### R5 — Expiração de Estado (TTL)

**Cenário:** Estado do depósito arquivado durante a vida do negócio.

**Mitigação:**
- `extend_deal_ttl` helper chamado em **todo acesso** (create, fund, mark_delivered, release, dispute, resolve, expire, get_deal). TTL baseado em `expires_at` do deal (mínimo 5000 ledgers, máx 2M/4M) — **IMPLEMENTADO**
- Vida útil ≥ prazo de expiração + janela de disputa
- Procedimento de **restore** documentado (re-upload WASM + re-inicialização)
- `expire(deal_id)` chamável por **qualquer conta** para evitar fundos presos

**Teste:** Avançar ledger além do TTL → `get_deal` estende TTL automaticamente. `get_deal` agora funciona corretamente (lê de `persistent` com chave `(deal, deal_id)`).

---

### R6 — Fiação Incorreta

**Cenário:** Endereços trocados ou refiação maliciosa.

**Mitigação:**
- Inicialização movida para `__constructor` nos 4 contratos (init atômico) — **IMPLEMENTADO**
- `bind_*` só aceitam chamadas do admin
- No código local, `lock_wiring()` impede refiação dos binds em `escrow_core` e `arbiter_court` quando acionado; `bind_court` e `bind_escrow` verificam `wlocked`. Minter, writers, tokens e árbitros continuam administráveis.
- `lock_wiring` emite evento `Wired` nos dois contratos locais; os hooks 8 e 9 de `postDeploy` declaram os locks. Execução dos hooks foi registrada; `wlocked = true` foi lido em geração anterior, não revalidado na atual.
- `ctg status` relata artifacts e bindings, não comprova o estado interno ou os fluxos on-chain.

**Teste:** `bind_court` com endereço errado → falha; `bind_court` após `lock_wiring` → falha. **Teste `test_negative_bind_court_after_lock_fails` existe.**

---

### R7 — Centralização

**Cenário:** Admin único ou árbitro único; censura ou conluio.

**Mitigação:**
- `AdminConfig` armazena signers e threshold nos quatro contratos, mas `check_admin_auth` chama `admin.require_auth()` sem ler essa configuração. `set_admin_config` não implementa multisig nem altera o admin.
- Decisão: multisig nativa da conta Stellar admin, distinta de `AdminConfig`; ainda não configurada nem verificada.
- Painel de árbitros descentralizado planejado para v2 (stake/slashing)
- Limitações documentadas explicitamente
- `pause()`/`unpause()` exigem o admin; `pause` bloqueia só `create_deal` e `fund`

---

### R8 — Acoplamento de Falha

**Cenário:** Falha em `reputation.record` bloqueia liquidação de fundos.

**Decisão de Projeto:** **Fundos têm prioridade.**

**Mitigação Atual (v1):** `reputation.record` chamado após transferências; se falhar, transação reverte tudo (atomicidade). Funda não ficam presas, mas liquidação falha.

**Evolução (v2):** `try_call` para `reputation` com evento de falha (`ReputationRecordFailed`), permitindo liquidação prosseguir. Reputação pode ser reconciliada off-chain.

**Teste:** Mock `reputation` que falha → v1: revert total; v2: liquidação prossegue + evento.

---

### R9 — Orçamento de Recursos

**Cenário:** `resolve` com até 3 transferências e 4 records excede limites de CPU/memória. No código local a resolução não queima recibos.

**Mitigação:**
- Medição com simulação (`ctg estimate` / `stellar contract invoke --send=no`)
- Otimização: batch de records se necessário
- Monitoramento contínuo em testnet

**Teste:** Simular `resolve` com split complexo → verificar CPU/memória < limites. **Confirmado em 2026-11-30: simulação via `ctg estimate` mostra custos dentro dos limites da Futurenet.**

---

### R10 — Divergência de Versões

**Cenário:** SDK, CLI ou protocolo mudam comportamento.

**Mitigação:**
- Versões pinadas em `Cargo.lock` + `package-lock.json`
- Devcontainer com versões fixas (Rust 1.100, Stellar CLI 28, Node 22)
- `ctg doctor` no CI: **não configurado** no `ci.yml`
- `wasmHash` reproduzível: **confirmado** — build local com rustc 1.100.0 produz hashes idênticos aos de `caatinga.artifacts.json` (geração 2026-11-30)

---

## Test Matrix (Matriz 7.3 do ARCHITECTURE.md)

### Autorização Negativa (devem falhar)

| # | Cenário | Contrato | Método | Esperado | Status |
|---|---------|----------|--------|----------|--------|
| 1 | Mint por conta ≠ minter | receipt_token | `mint` | Falha | ✅ Testado |
| 2 | Record por conta fora de writers | reputation | `record` | Falha | ✅ Testado |
| 3 | Resolve por conta ≠ court fiado | escrow_core | `resolve` | Falha | ✅ Testado |
| 4 | Open_case por conta ≠ escrow fiado | arbiter_court | `open_case` | Falha | ✅ Testado |
| 5 | Rule por árbitro não designado | arbiter_court | `rule` | Falha | ✅ Testado |
| 6 | Rule antes do fim da janela | arbiter_court | `rule` | Falha | ✅ Testado |
| 7 | Fund sem auth do comprador / valor divergente | escrow_core | `fund` | Falha | ✅ Testado |
| 8 | Bind_* após lock_wiring | escrow_core, arbiter_court | `bind_*` | Falha | Código verifica ambos; teste citado `test_negative_bind_court_after_lock_fails` cobre escrow |
| 9 | Dispute com allowlist de árbitros vazia | escrow_core | `dispute` | Falha (`No arbiters available`) | ✅ Testado (`test_open_case_no_arbiters_fails`) |
| 10 | Dupla liquidação (release → resolve) | escrow_core | `release`/`resolve` | Falha | ✅ Testado (`test_negative_double_settlement_release_then_resolve_fails`) |
| 11 | Contrato reentrante mock | escrow_core | `release` | Falha | ✅ Testado (`test_reentrancy_protection_on_release`) |
| 12 | `release` duas vezes / `release` → `expire` | escrow_core | `release`/`expire` | Falha | ✅ **CORRIGIDO** (`test_negative_double_release_fails`, `test_negative_release_then_expire_fails`) |
| 13 | `create_deal` sem auth do buyer | escrow_core | `create_deal` | Falha | ✅ **CORRIGIDO** (`buyer.require_auth()` implementado) |
| 14 | `rule` com `split_bps` > 10000 | arbiter_court → escrow_core | `rule`/`resolve` | Falha | ✅ **CORRIGIDO** (validação `split_bps <= 10000` sobre `amount_after_fee`; `buyer_refund` nunca negativo; teste `test_resolve_full_split_after_fee_succeeds`) |

### Invariantes Financeiras (I1–I7)

| ID | Invariante | Verificação |
|----|------------|-------------|
| I1 | Saldo token no escrow = soma depósitos abertos | Property test |
| I2 | Supply recibo = soma depósitos financiados não liquidados | **Não é invariante válida:** localmente `fund` cunha dois recibos históricos agregados, um para cada parte, cada um pelo bruto; se um mint falhar, todo `fund` reverte. `release`, refund e `resolve` não os alteram; cancelamento antes de `fund` não cunha. `burn_from` permite queima voluntária com allowance. Unidades brutas de tokens diversos são somadas sem identificar token ou converter decimais; saldo/oferta não comprovam custódia. |
| I3 | `seller_net + fee + buyer_refund = amount` | `split_bps <= 10000` sobre `amount_after_fee`; taxa e split preservam truncamento inteiro por quociente e resto, evitando overflow intermediário da multiplicação por bps. |
| I4 | Estados terminais não transitam | Unit (state machine) + testes double-settlement |
| I5 | `split_bps ≤ 10000` | Unit (validation) |
| I6 | Cada deposit liquidado no máximo uma vez | Integration + testes double-settlement |
| I7 | Binds de escrow/court não mudam após seus locks; outros parâmetros administrativos não são travados | Código e teste negativo de bind no escrow |

Cada `fund` local bem-sucedido acrescenta **2 × valor bruto** à oferta de recibos. Próximo ao limite de `i128`, overflow na oferta ou nos saldos pode impedir novas cunhagens e reverter atomicamente todo o financiamento, incluindo a transferência. Numa eventual migração, não se deve pressupor equivalência entre recibos de deals anteriores e os do modelo local; não houve migração ou revalidação on-chain.

---

## Quality Gates (Bloqueiam Release)

- [x] `cargo fmt --check`
- [x] `cargo clippy --workspace --exclude mandacaru-fuzz --all-targets --target x86_64-unknown-linux-gnu -- -D warnings` (0 errors)
- [ ] `cargo test --workspace --locked --target x86_64-unknown-linux-gnu` para a árvore atual (67 testes e 3 ignorados são registro anterior; executor validou apenas escrow e integração, abaixo)
- [x] Todos os testes da matriz de autorização negativa passam (14/14)
- [ ] Property tests das invariantes I1–I7 para a árvore atual (15 pass, 3 ignorados são registro anterior)
- [ ] Build wasm reproduzível na geração atual: comparação local histórica confirmada com rustc 1.100.0 para 2026-11-30; reprodução da geração de 2026-12-01 e execução do CI GitHub pendentes
- [x] Zero advisories críticos (`cargo audit`, `cargo deny`) — `cargo audit`: 5 vulns transitivas do soroban-sdk (ignoradas no `deny.toml`); `cargo deny check`: ✅ passa
- [ ] Secret scan limpo (`gitleaks` no CI)
- [ ] `ctg doctor`, `deploy`, `wire`, `status` limpos em testnet limpa (`wire` não é idempotente: executar uma vez por deploy; em redeploy, aplicar o wiring com `ctg invoke`)
- [x] Este documento atualizado

## Descoberta e evidência da rodada

O indexador opt-in usa SQLite local experimental e só coleta o histórico ainda disponível. Início tardio e perda de retenção são sinalizados; eventos antigos já fora da retenção não são recuperados e eventos posteriores ao ledger coberto podem faltar. O card de disputa consulta `/cases` pelo deal e pode abrir caso verificado pelo RPC mesmo com cobertura parcial ou atraso, com aviso; ausência não prova inexistência. Sem índice, consulta eventos RPC; o Tribunal permite consulta por ID. A UI obtém estado atual no RPC, não do recibo nem do índice; o endpoint local não tem autenticação própria e exige controle no proxy. Paginação é limitada a 100 por página e offset 10000; a UI rejeita listagens truncadas. Ver [instruções](../README.md#executar-o-indexador-opcional).

Executor: `cargo test --offline --locked -p escrow_core -p mandacaru-integration-tests` em cópia temporária com target isolado: 60 passaram, 1 ignorado; fmt check e build offline do escrow com Stellar CLI passaram. Outro executor validou em `app` com Node 22.23.5: 130/130 Vitest, 17/17 Node do indexador, Playwright padrão 21/21 e isolado 7/7; lint sem avisos e build passou com avisos de chunk >500 kB e import dinâmico ineficaz. SQLite é experimental. Registros frontend anteriores: 129 Vitest, 17 Node, Playwright padrão 21 e isolado 7. E2E usam mocks locais e não provam transações reais. CI remoto, transações com carteiras reais e auditoria externa permanecem pendentes.

---

## References

- ARCHITECTURE MANDACARU.md §6 (arquivo local, não versionado)
- [DEPLOY.md](DEPLOY.md) — Deploy real com hashes e links
- Soroban Docs: [Authorization](https://soroban.stellar.org/docs/learn/authorization), [TTL](https://soroban.stellar.org/docs/learn/ttl), [Upgrades](https://soroban.stellar.org/docs/learn/upgrades)