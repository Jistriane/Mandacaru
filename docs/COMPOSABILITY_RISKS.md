# Cross-Contract Composability Risks — Mandacaru

> **Source:** ARCHITECTURE MANDACARU.md §6  
> **Status:** Documented, tested, mitigated where possible  
> **Audited:** No — not a substitute for independent audit

---

## Risk Matrix

| ID | Risk | Impact | Likelihood | Mitigation | Test |
|----|------|--------|------------|------------|------|
| R1 | **Upgrade de dependência** | Alto | Médio | `version()` + `interface_id` checks no bind; `wasmHash` pinado em artifacts; timelock 48h | Upgrade com wasm incompatível → falha controlada |
| R2 | **Reentrância (stack)** | Crítico | Baixo | Host Soroban restringe; CEI (estado terminal ANTES de transferências) | Mock reentrante → revert |
| R3 | **Reentrância lógica** | Crítico | Baixo | Estados terminais, flag `settled`, idempotência | Dupla liquidação → falha |
| R4 | **Token arbitrário** | Alto | Baixo | Allowlist de tokens (só SAC testados) | Testes com SAC nativo + token custom |
| R5 | **Expiração de estado (TTL)** | Médio | Médio | `extend_ttl` em todo acesso; restore documentado | Avanço de ledger no teste |
| R6 | **Fiação incorreta** | Alto | Baixo | One-shot (`__constructor`), `bind_*` restrito ao admin, evento `Wired`, verificação em `ctg status`; `lock_wiring` em **todos os 4 contratos** (`escrow_core`, `arbiter_court`, `receipt_token`, `reputation`) executado no Futurenet | Testes negativos de bind |
| R7 | **Centralização** | Médio | Alto | Admin multisig; painel de árbitros v2; limitações documentadas | Documentado |
| R8 | **Acoplamento de falha** | Alto | Baixo | **Decisão:** fundos têm prioridade; `try_call` para reputation v2 | Teste com reputation falhando |
| R9 | **Orçamento de recursos** | Médio | Baixo | Medição com simulação e `ctg estimate` | Teste caminho pesado (resolve) |
| R10 | **Divergência de versões** | Alto | Baixo | Versões pinadas, `Cargo.lock`, devcontainer, `ctg doctor` no CI | Gate de CI |

---

## Detailed Risk Analysis

### R1 — Upgrade de Dependência

**Cenário:** Novo wasm do `arbiter_court` altera a assinatura de `resolve` e quebra o `escrow_core`.

**Mitigação:**
- Cada contrato expõe `version()` e `interface_id` (hash da interface)
- `bind_court` / `bind_escrow` validam versão esperada
- `wasmHash` pinado em `caatinga.artifacts.json` por rede
- Timelock de upgrade (48h temporário) permite reação da comunidade
- Plano: `ctg upgrade` → `migrate` → `rollback` se necessário

**Teste:** Deploy wasm incompatível (assinatura alterada) → `bind` deve falhar.

---

### R2 — Reentrância (Stack)

**Cenário:** Token malicioso ou ciclo A → B → A via chamadas cross-contract.

**Mitigação:**
- Host Soroban restringe reentrada na pilha de chamadas
- **Checks-Effects-Interactions:** Estado terminal gravado **antes** das transferências
- Em `settle()` e `settle_with_split()`:
  1. Marca `state = Released/Resolved`, `settled = true`
  2. Só então faz `token.transfer`, `receipt.burn`, `reputation.record`

**Teste:** Contrato mock que chama de volta `release()` durante `token.transfer` → deve reverter.

---

### R3 — Reentrância Lógica

**Cenário:** `resolve` ou `release` repetido em transações distintas.

**Mitigação:**
- Estados terminais (`Released`, `Resolved`, `Refunded`, `Cancelled`)
- Flag `settled: bool` no struct `Deal`
- Validação no início de cada função de liquidação:
  ```rust
  if deal.settled { panic!("Already settled"); }
  ```
- Idempotência: segunda chamada falha explicitamente

**Teste:** `release` → `resolve` na mesma deal → segunda falha.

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
- `extend_ttl` em **todo** acesso (read + write) ao storage persistente
- Vida útil ≥ prazo de expiração + janela de disputa (48h)
- Procedimento de **restore** documentado (re-upload WASM + re-inicialização)
- `expire(deal_id)` chamável por **qualquer conta** para evitar fundos presos

**Teste:** Avançar ledger além do TTL → `get_deal` deve restaurar automaticamente.

---

### R6 — Fiação Incorreta

**Cenário:** Endereços trocados ou refiação maliciosa.

**Mitigação:**
- One-shot: `__constructor` inicializa admin atomicamente
- `bind_*` só aceitam chamadas do admin
- `lock_wiring()` impede refiação em **todos os 4 contratos** (`escrow_core`, `arbiter_court`, `receipt_token`, `reputation`); executado no Futurenet (`wlocked = true` confirmado on-chain em todos). `bind_court` (`escrow_core`) e `bind_escrow` (`arbiter_court`) verificam `wlocked` antes de gravar. `receipt_token.set_minter()` e `reputation.add_writer()` também verificam `wlocked`.
- Evento `Wired` emitido em cada passo
- `ctg status` verifica bindings esperados vs atuais

**Teste:** `bind_court` com endereço errado → falha; `bind_court` após `lock_wiring` → falha; `set_minter` após `lock_wiring` → falha; `add_writer` após `lock_wiring` → falha.

---

### R7 — Centralização

**Cenário:** Admin único ou árbitro único; censura ou conluio.

**Mitigação:**
- Admin **multisig Stellar (threshold)** — não chave única
- Painel de árbitros descentralizado planejado para v2 (stake/slashing)
- Limitações documentadas explicitamente
- `pause()`/`unpause()` só multisig

---

### R8 — Acoplamento de Falha

**Cenário:** Falha em `reputation.record` bloqueia liquidação de fundos.

**Decisão de Projeto:** **Fundos têm prioridade.**

**Mitigação Atual (v1):** `reputation.record` chamado após transferências; se falhar, transação reverte tudo (atomicidade). Funda não ficam presas, mas liquidação falha.

**Evolução (v2):** `try_call` para `reputation` com evento de falha (`ReputationRecordFailed`), permitindo liquidação prosseguir. Reputação pode ser reconciliada off-chain.

**Teste:** Mock `reputation` que falha → v1: revert total; v2: liquidação prossegue + evento.

---

### R9 — Orçamento de Recursos

**Cenário:** `resolve` com 3 transferências + burn + 4 records excede limites de CPU/memória.

**Mitigação:**
- Medição com simulação (`ctg estimate` / `stellar contract invoke --send=no`)
- Otimização: batch de records se necessário
- Monitoramento contínuo em testnet

**Teste:** Simular `resolve` com split complexo → verificar CPU/memória < limites.

---

### R10 — Divergência de Versões

**Cenário:** SDK, CLI ou protocolo mudam comportamento.

**Mitigação:**
- Versões pinadas em `Cargo.lock` + `package-lock.json`
- Devcontainer com versões fixas (Rust 1.100, Stellar CLI 28, Node 22)
- `ctg doctor` no CI valida ambiente
- `wasmHash` reproduzível: CI = local

---

## Test Matrix (Matriz 7.3 do ARCHITECTURE.md)

### Autorização Negativa (devem falhar)

| # | Cenário | Contrato | Método | Esperado |
|---|---------|----------|--------|----------|
| 1 | Mint por conta ≠ minter | receipt_token | `mint` | Falha |
| 2 | Record por conta fora de writers | reputation | `record` | Falha |
| 3 | Resolve por conta ≠ court fiado | escrow_core | `resolve` | Falha |
| 4 | Open_case por conta ≠ escrow fiado | arbiter_court | `open_case` | Falha |
| 5 | Rule por árbitro não designado | arbiter_court | `rule` | Falha |
| 6 | Rule antes do fim da janela | arbiter_court | `rule` | Falha |
| 7 | Fund sem auth do comprador / valor divergente | escrow_core | `fund` | Falha |
| 8 | Bind_*/set_minter/add_writer após lock_wiring | escrow_core, arbiter_court, receipt_token, reputation | `bind_*`, `set_minter`, `add_writer` | Falha |
| 9 | Dispute com allowlist de árbitros vazia | escrow_core | `dispute` | Falha |
| 10 | Dupla liquidação (release → resolve) | escrow_core | `release`/`resolve` | Falha |
| 11 | Contrato reentrante mock | escrow_core | `release` | Falha |

### Invariantes Financeiras (I1–I7)

| ID | Invariante | Verificação |
|----|------------|-------------|
| I1 | Saldo token no escrow = soma depósitos abertos | Property test |
| I2 | Supply recibo = soma depósitos financiados não liquidados | Property test |
| I3 | `seller_net + fee + buyer_refund = amount` | Unit + integration |
| I4 | Estados terminais não transitam | Unit (state machine) |
| I5 | `split_bps ≤ 10000` | Unit (validation) |
| I6 | Cada deposit liquidado no máximo uma vez | Integration |
| I7 | Fiação só muda antes de lock_wiring (**todos os 4 contratos**) | Unit (wiring) |

---

## Quality Gates (Bloqueiam Release)

- [ ] `cargo fmt --check`
- [ ] `cargo clippy -- -D warnings`
- [ ] `cargo test --locked` (60 testes passing, 6 ignored)
- [ ] Todos os testes da matriz de autorização negativa passam
- [ ] Property tests das invariantes I1–I7 verdes
- [ ] Build wasm reproduzível: `wasmHash` CI = `wasmHash` local
- [ ] Zero advisories críticos (`cargo audit`, `cargo deny`)
- [ ] Secret scan limpo
- [ ] `ctg doctor`, `deploy`, `wire`, `status` limpos em testnet limpa (`wire` não é idempotente: executar uma vez por deploy; em redeploy, aplicar o wiring com `ctg invoke`)
- [ ] Este documento atualizado

---

## References

- [ARCHITECTURE MANDACARU.md](../ARCHITECTURE%20MANDACARU.md) §6
- [DEPLOY.md](DEPLOY.md) — Deploy real com hashes e links
- Soroban Docs: [Authorization](https://soroban.stellar.org/docs/learn/authorization), [TTL](https://soroban.stellar.org/docs/learn/ttl), [Upgrades](https://soroban.stellar.org/docs/learn/upgrades)