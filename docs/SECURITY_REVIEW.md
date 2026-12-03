# Security Review Checklist — Mandacaru Escrow

> **Status:** Draft — revisão interna pré-auditoria, conferida com o código local e o deploy Futurenet de 2026-12-03; sem auditoria independente
>
> **Version:** v0.7 | **Date:** 2026-12-03
>
> **Scope:** 4 Soroban contracts (reputation, receipt_token, arbiter_court, escrow_core) + Frontend + Caatinga orchestration
>
> **Resultado:** nova geração implantada e revalidada parcialmente (status, smoke de versões e configurações). Não houve migração; CI remoto, auditoria externa e fluxos reais com carteira permanecem pendentes.

**Validação 2026-12-03:** Rust 101 testes passaram e 1 foi ignorado; fmt, Clippy com `-D warnings` e `ctg build` passaram. Frontend: 215/215 Vitest e 21/21 E2E Chromium; lint e build passaram; indexador: 17/17 testes. O deploy Futurenet tem hashes registrados em `caatinga.artifacts.json`; smoke leu `version()` dos quatro contratos. Getters de configuração são somente leitura; não houve teste completo com carteira, migração ou auditoria independente.

**Atualização local 2026-12-01:** foram adicionadas estimativas de TTL, storage persistente para casos do tribunal e validação com erro nomeado para caso inexistente. A margem de TTL não garante tempo de disponibilidade. As correções ainda não têm hash WASM implantado e não substituem auditoria externa.

**Bloqueios para implantação:** o código local lê casos de `instance` e
`persistent` no mesmo estado e converte casos legados em operações mutáveis
bem-sucedidas. Isso não comprova upgrade, transferência para outro contrato ou
restauração de entradas arquivadas. Limites de TTL e disputas longas precisam
de verificação na rede-alvo. `lock_minter` é irreversível e aparece no binding
local separado, não no histórico; sua execução na geração implantada não foi
comprovada.

**Registro histórico de 2026-12-01:** foram adicionados lock do minter no receipt, exigência de escrow vinculado antes do lock do tribunal e rejeição de comprador igual ao vendedor. Naquela rodada passaram 80 testes Rust e 130 Vitest; os resultados mais recentes estão registrados acima. Nenhuma implantação foi realizada.

Legenda: **Sim** = confirmado no código; **Não** = o código não faz o que a versão anterior deste documento dizia; **Parcial** = faz em parte; **[VERIFICAR]** = não deu para confirmar sem rede (nenhum item restante marcado com esta tag nesta versão).

---

## 0. Falhas previamente identificadas — correções no código

| # | Severidade | Onde | Status | Correção |
|---|-----------|------|--------|----------|
| F1 | Alta | `contracts/escrow_core/src/lib.rs:215-224` | ✅ **CORRIGIDO** | `release()` grava `Released` + `settled = true` antes de `settle()`. Testes de double-settlement adicionados. |
| F2 | Alta | `contracts/escrow_core/src/lib.rs:433-440` | ✅ **CORRIGIDO** | `get_deal()` lê de `persistent` com chave `(deal, deal_id)`. TTL estendido em leitura. |
| F3 | Alta | `contracts/escrow_core/src/lib.rs:519-521` | ✅ **CORRIGIDO** | Split aplicado sobre `amount_after_fee` com validação `split_bps <= 10000`; `buyer_refund` é o restante por subtração, logo nunca negativo. |
| F4 | Alta | `contracts/escrow_core/src/lib.rs:91-153` | ✅ **CORRIGIDO** | `buyer.require_auth()` adicionado; deals em `persistent` storage com TTL baseado na expiração. |
| F5 | Média | `initialize()` dos 4 contratos | ✅ **CORRIGIDO** | Inicialização movida para `__constructor` (init atômico). |
| F6 | Média | `contracts/arbiter_court/src/lib.rs` (`rule`) | ✅ **CORRIGIDO** | `dispute_deadline` + `expire_dispute()` (regra padrão: 0 bps para seller; líquido após taxa para buyer). |

---

## 1. Smart Contract Security

### 1.1 Access Control & Authorization

| Check | Status | Evidence |
|-------|--------|----------|
| Admin functions require `admin.require_auth()` | Sim | `pause`, `unpause`, `set_token_allowed`, `bind_court`, `lock_wiring` (escrow); `bind_escrow`, `add_arbiter`, `remove_arbiter`, `lock_wiring` (court); `set_minter` (receipt); `add_writer` (reputation). O `__constructor` exige auth e define fee e treasury; `initialize` é no-op. Não existem `add_allowed_token`, `remove_allowed_token`, `set_fee_bps` nem `set_treasury`. |
| Deal actions require correct party auth | Sim | `fund`, `release`, `dispute`, `cancel` exigem buyer; `mark_delivered` exige seller. `create_deal` exige `buyer.require_auth()` (F4 corrigido). `expire` é público por desenho. |
| Cross-contract calls restricted to authorized contracts | Sim | `resolve` exige auth do court gravado; `open_case` exige auth do escrow gravado; `mint`/`burn` exigem auth do minter; `record` exige auth do `caller` e `caller` na lista de writers. |
| Wiring locked after deployment (`lock_wiring()`) | Parcial | Os locks de escrow e tribunal protegem os respectivos binds. A configuração local também inclui `lock_minter` irreversível; writers, tokens e árbitros não são travados por esses locks. A execução histórica registrou nove hooks, antes da adição local de `lock_minter`; o estado atual não foi revalidado nesta rodada. |
| Initialization protected | Sim | Inicialização movida para `__constructor` nos 4 contratos (F5 corrigido). `initialize()` mantido para compatibilidade (no-op). |
| Reentrancy | Parcial | O host Soroban restringe reentrada na pilha. `resolve`, `expire` e `release` gravam o estado terminal antes das chamadas externas. |

### 1.2 State Machine Integrity

| Check | Status | Evidence |
|-------|--------|----------|
| Terminal states immutable | Sim | `Released` gravado por `release()` com `settled = true`. `Resolved`, `Refunded`, `Cancelled` (via `expire`) gravados com `settled = true`. `cancel()` grava `Cancelled` sem `settled` (deal Created não move fundos). |
| Double-settlement prevented | Sim | `settled` checado em `resolve`, `expire` e `release`. Depois de `release`, deal fica `Released` + `settled = true`. Testes: `test_negative_double_release_fails`, `test_negative_release_then_expire_fails`. |
| Invalid state transitions panic | Sim | Testes negativos: `cancel` após fund, `mark_delivered` antes de fund, `release` antes de delivered, `dispute` em `Created`, `resolve` sem disputa. |
| Expiration logic | Sim | `expire()` exige `timestamp >= expires_at`. `Created` → `Cancelled` sem transferência; `Funded` → `Refunded` (buyer recebe `amount - fee`); `Delivered` → `Released` (seller); `Disputed` não é resolvido por `expire`, mas pode ser resolvido via `expire_dispute` após o deadline. |

### 1.3 Token & Asset Handling

| Check | Status | Evidence |
|-------|--------|----------|
| Token allowlist enforced | Sim | `atokens` checado em `create_deal`. A lista começa vazia; `postDeploy` declara XLM SAC. Estado atual on-chain não revalidado. |
| Amount validation | Sim | `amount > 0`; `overflow-checks = true` no perfil release. Taxa e split usam quociente e resto, preservando truncamento inteiro sem overflow intermediário da multiplicação por bps; `split_bps <= 10000` e incide sobre `amount_after_fee`. |
| Fee calculation bounded (≤ 10000 bps) | Sim | `assert!(fee_bps <= 10000)` no `initialize` (agora `__constructor`). |
| Receipt token non-transferable | Sim | `transfer` e `transfer_from` rejeitam sempre ("Soulbound: transfers disabled"). Não há setter para liberar transferência (decisão: recibo soulbound). `burn_from` existe e exige allowance; `approve`/`allowance` implementados. Interface SEP-41 parcial por desenho |
| Receipt mint/burn flow | Sim (código local) | `fund` cunha valor bruto para seller e buyer; falha em qualquer mint reverte a transação inteira. `release`, refund e `resolve` não alteram recibos; cancelamento antes de `fund` não cunha. `burn_from` permite queima voluntária com allowance. |

### 1.4 Arbiter Court Security

| Check | Status | Evidence |
|-------|--------|----------|
| Arbiter allowlist admin-managed | Sim | `add_arbiter`, `remove_arbiter` com auth do admin. `add_arbiter` deduplicado. |
| Deterministic arbiter assignment | Sim | `arbiters[case_id % arbiters.len()]`, com `case_id` começando em 0. Não usa `deal_id`. |
| Árbitro independente das partes | Sim | Filtro remove buyer e seller da lista de árbitros elegíveis no `open_case`. |
| Evidence window enforced | Sim | `submit_evidence` exige caso aberto, `caller.require_auth()`, caller buyer ou seller e `now <= evidence_window_end`; emite evento `EvidenceSubmitted` com hash. |
| Only arbiter can rule | Sim | `rule()` exige `case.arbiter.require_auth()` e `now > evidence_window_end` e `now <= dispute_deadline`. |
| Split validation | Sim | `split_bps <= 10000` no escrow, aplicado sobre `amount_after_fee` (F3 corrigido). |
| Case binding to escrow only | Sim | `open_case()` exige auth do escrow gravado. |
| Dispute deadline enforced | Sim | `dispute_deadline` configurado no `__constructor`; `expire_dispute()` permite regra padrão (0 bps ao seller, líquido ao buyer) após deadline. Na UI qualquer carteira conectada pode acioná-lo; consulta último ledger, aguarda confirmação e atualiza dados. |

### 1.5 Reputation System

| Check | Status | Evidence |
|-------|--------|----------|
| Only authorized writers can record | Sim | `record(caller, …)` exige `caller.require_auth()` e `caller` em `writers`. |
| Counters increment correctly | Sim (código) | `ReputationStats` usa campos `u32`, não contadores empacotados de 16 bits. |
| Non-writer calls panic | Sim | `test_record_by_non_writer_fails`. |

### 1.6 TTL & Storage

| Check | Status | Evidence |
|-------|--------|----------|
| `extend_ttl` nos caminhos de deal e caso | Parcial | O deal usa `expires_at`; ao abrir disputa recebe extensão adicional baseada no prazo obtido de `get_case`. O caso usa o prazo da disputa. Para disputa: `2 × ceil(segundos restantes / 5) + 5000`, respeitando mínimos locais e máximo da rede. |
| Storage de deals e casos | Parcial | Deals usam `persistent`; casos novos também. No mesmo estado, casos legados são lidos de `instance` e convertidos por operação mutável bem-sucedida. Transferência entre contratos e restauração de arquivos não foram demonstradas. |
| TTL budget adequado | Não comprovado | A margem depende de estimativa de 5 s por ledger e é limitada pelo máximo da rede; pode não cobrir toda a disputa. Custos, arquivamento/restauração e disputas longas precisam de validação. |

### 1.7 Emergency Controls

| Check | Status | Evidence |
|-------|--------|----------|
| Pause/unpause | Parcial | `pause()` bloqueia só `create_deal` e `fund`. `release`, `dispute`, `resolve`, `expire` continuam. Política documentada. |
| Upgrade path | Não existe | Sem `update_current_contract_wasm`; mudança exige redeploy. |
| Multisig admin | Não pelo `AdminConfig` | Nos quatro contratos `AdminConfig` armazena signers/threshold, mas `check_admin_auth` lê `admin` e chama `admin.require_auth()` sem consultar essa configuração. A multisig escolhida é a nativa da conta Stellar admin, ainda não configurada nem verificada. |

---

## 2. Cross-Contract Composition Risks

| Risk | Mitigation (real) | Test Coverage |
|------|------------|---------------|
| Reentrância | Host Soroban bloqueia reentrada no mesmo contrato; CEI (estado terminal antes de transferências); `release` grava `Released`+`settled` antes de `settle` | Teste `test_reentrancy_protection_on_release` com token mock reentrante |
| Authorization bypass | `bind_*` restritos ao admin; locks incluídos nos hooks declarados, estado on-chain atual pendente | `test_negative_bind_court_after_lock_fails` |
| Reputation failure blocks settlement | Não mitigado v1: falha em `record` reverte tudo. v2: `try_call` + evento `ReputationRecordFailed` planejado | Não há teste com reputation falhando |
| Fee divergence | Fee só no `escrow_core`; split aplicado sobre `amount_after_fee` | Property test I3 checa aritmética; teste `test_resolve_full_split_after_fee_succeeds` |
| Oracle | N/A — no oracles | — |
| Front-running | Inicialização atômica via `__constructor` (F5 corrigido). Janela deploy→init eliminada | — |

---

## 3. Frontend Security

### 3.1 Wallet & Transaction Security

| Check | Status | Evidence |
|-------|--------|----------|
| Simulação antes de assinar | **Sim (código)** | `signAndSubmitHelper` usa `rpc.simulateTransaction` e `assembleTransaction` com a simulação, conta real via `horizon.loadAccount` e polling `getTransaction`. Fluxo real com carteira ainda não validado. |
| Corpo da transação após assinatura | Sim (código) | O corpo XDR retornado pela carteira deve coincidir com o preparado; assinaturas adicionadas não alteram a comparação. Isso não valida a assinatura nem a compatibilidade das carteiras reais. |
| Network passphrase | **Sim** | Configurável via `VITE_NETWORK`, `VITE_RPC_URL`, `VITE_NETWORK_PASSPHRASE` no `.env`. Default: Futurenet. |
| User confirms each transaction | Sim | A carteira pede assinatura por transação. |
| No private keys in frontend | Sim | Assinatura pela carteira. |
| Simulation errors surfaced | Sim (código) | O helper de envio rejeita erro de simulação ou necessidade de restauração; chamadas de leitura também tratam esses retornos. |
| Deal ID retornado | Parcial | `createDeal` extrai 32 bytes de `returnValue` da transação confirmada; retorno ausente ou inválido gera erro. Validação real pendente. |

### 3.2 Input Validation

| Check | Status | Evidence |
|-------|--------|----------|
| Seller address format | Sim (UI) | `Novo.tsx` valida chave pública Stellar G com `StrKey`; valida também comprador. A falha E2E de 2026-11-29 pertence à rodada anterior. |
| Seller ≠ buyer | Sim (só UI) | O contrato aceita buyer = seller. |
| Amount > 0, expiração 1-365 dias | Sim (UI) | `Novo.tsx` consulta decimais do token via RPC (0–255), limita casas e valor i128 e reconsulta antes de publicar; isso não garante imutabilidade do token nem prova sua rede ou permissão. Prazo inteiro calculado a partir do relógio local, não do ledger. |
| Troca de carteira nas ações | Parcial (UI) | Na criação, ações do deal e disputa, mudanças de endereço observadas pela interface durante revalidação, preparação ou assinatura interrompem antes do envio; depende do provedor, não cancela envio já realizado e carece de validação com carteiras reais. |
| XSS | Sim | Sem `dangerouslySetInnerHTML`. |

Sem índice, o card de disputa consulta eventos RPC desde `oldestLedger`, limitados à retenção; Tribunal varre IDs 0–49 e pode interromper em erro. Com índice SQLite experimental opt-in, Painel e Tribunal validam identidade e cobertura, descobrem IDs e leem estado atual no RPC, sem fallback silencioso. O card consulta `/cases` pelo deal e pode abrir caso verificado pelo RPC mesmo com cobertura parcial ou atraso, com aviso; ausência não prova inexistência. Consulta por ID no Tribunal é alternativa. O serviço local não tem autenticação própria: restringir acesso e carga no proxy reverso do mesmo domínio. Limites: 100 itens/página, offset 10000 e IDs seguros JavaScript na UI; cobertura parcial e mais recente podem omitir eventos, e eventos já fora da retenção não são recuperados.

O modal consulta caso e tempo do último ledger periodicamente e antes da ação: buyer/seller podem enviar evidência opcional até o fim da janela inclusive; o árbitro designado pode decidir sem evidência após a janela e até o deadline inclusive; depois, qualquer carteira conectada pode expirar o caso com 0 bps ao vendedor. O comprador pode cancelar deal `Created`. Ambas as ações aguardam confirmação e atualizam dados. O ledger pode avançar antes da execução. O split incide sobre o líquido após taxa, com truncamento; o restante vai ao buyer. A prévia não consulta taxa efetiva nem líquido.

Recibos são históricos e agregados: saldo e oferta não provam custódia atual; unidades brutas de diferentes tokens são somadas sem conversão de decimais nem identificação do token. A queima voluntária também pode reduzir saldo e oferta.

### 3.3 Dependencies

| Check | Status | Evidence |
|-------|--------|----------|
| `cargo audit` | **Sim** | 5 vulnerabilidades transitivas do `soroban-sdk` (ignoras no `deny.toml`); nenhuma vulnerabilidade direta no código do projeto. |
| `cargo deny` | **Sim** | `cargo deny check` passa — `deny.toml` configurado com advisories ignorados e licenças permitidas. |
| `npm audit` (`app/`, deps de produção) | Não | 14 vulnerabilidades (13 high, 1 moderate) em 2026-11-29: `axios`, `zod`, `@reown/appkit*`, via `stellar-wallet-kit` e `@stellar/stellar-sdk`. |
| Lockfiles | Sim | `Cargo.lock`, `app/package-lock.json`. O `pnpm-lock.yaml` da raiz não é usado pelo CI. |

---

## 4. Deployment & Operational Security

| Check | Status | Evidence |
|-------|--------|----------|
| Deployer separado | Sim | `--source deployer`. |
| Inicialização atômica | **Sim** | Inicialização movida para `__constructor` nos 4 contratos (F5 corrigido). |
| Wiring verificável | Parcial | `ctg wire` não é idempotente; execução dos 9 hooks foi registrada para 2026-12-01. `ctg status` registrou bindings `fresh`, não valida os fluxos; releitura on-chain da geração atual pendente. |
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
| AdminConfig sem enforcement multisig | Medium | Multisig escolhida na conta Stellar admin; configuração e verificação ainda pendentes antes de uso com valor |
| No upgrade path | Low | Redeploy |
| Single arbiter (deterministic) | Medium | v2: painel com stake/slashing |
| **Dispute deadline implementado** ✅ | — | `dispute_deadline` + `expire_dispute()` com regra padrão (0 bps ao seller, líquido ao buyer); ação disponível na UI após deadline |
| Receipt soulbound (intransferível) | Low | Por desenho: `transfer` e `transfer_from` rejeitam com "Soulbound: transfers disabled"; `burn_from` com allowance mantido. Não há `set_transfers_enabled`. Interface SEP-41 parcial (sem transferência) |
| `arbiter_court.expire_dispute` sem auth | Baixo | Intencional: qualquer um pode disparar a expiração após o prazo; o desfecho é fixo (reembolso ao comprador), sem ganho para o chamador |
| `arbiter_court.add_arbiter` / `remove_arbiter` após `lock_wiring` | Médio | Intencional: o quadro de árbitros ajusta-se sem redeploy; a segurança depende da autorização do admin |
| `escrow_core.dispute` sem checagem de `paused` | Baixo | Intencional: abrir disputa protege o comprador durante pausa de emergência |
| `expire` em `Delivered` → seller recebe | Medium | Política temporária (documentada) |
| Reputation failure bloqueia liquidação | Medium | `try_call` + evento em v2 |
| **Rate limit em `create_deal`** ✅ | — | `buyer.require_auth()` + deals em `persistent` storage com TTL |
| Contadores de reputação | — | A implementação atual usa campos `u32` em `ReputationStats`, não contadores empacotados de 16 bits. |

---

## 6. Audit Readiness

| Item | Status |
|------|--------|
| Testes | **Mais recente (2026-12-03):** Rust 101 passaram/1 ignorado; Vitest 215/215; indexador 17/17; Playwright padrão 21/21 e isolado 7/7; lint, build Vite, `ctg build`, fmt e Clippy passaram. Inclui getters públicos de configuração (somente leitura) e mantém as propriedades financeiras, locks e imutabilidade terminal. E2E usam mocks locais e não comprovam transações reais. SQLite é experimental; CI remoto e auditoria externa pendentes. |
| Code coverage > 80% (contracts) | **Não** — nenhuma medição de cobertura no repo ou no CI (recomendado: `cargo tarpaulin` ou `grcov`) |
| Property tests (proptest) | Representativa: 17 passaram/1 ignorado em `property_tests.rs`; integração exercita I1 e I3–I7, incluindo tentativas de liquidação duplicada e locks. I2 é uma invariante inválida; cobertura de combinações adicionais e outros controles de autorização ainda está pendente. |
| Fuzz targets | Sim, 4 targets; corrigidos para os constructors atuais |
| Static analysis (clippy -D warnings) | **Sim** — `cargo clippy --workspace --all-targets -- -D warnings` passa sem warnings |
| `cargo fmt --check` | **Sim** — passa |
| Dependency audit | **Sim** — `cargo audit` (5 vulns transitivas ignoradas), `cargo deny check` ✅; `npm audit` (14 vulns transitivas em deps frontend, sem fix sem breaking changes) |
| Architecture documentation | Não versionada (`ARCHITECTURE MANDACARU.md` está no `.gitignore`) |
| Deployment guide (DEPLOY.md) | Sim |
| Composability risks (COMPOSABILITY_RISKS.md) | Sim |
| Friction log (FRICTION_LOG.md) | Sim |
| Threat model in README | Sim |

---

## 7. Recommended External Audit Scope

1. **escrow_core** — máquina de estados, custódia, liquidação (F1-F4)
2. **arbiter_court** — sorteio, janela, prazo de decisão
3. **receipt_token** — mint/burn; recibo soulbound (transferência bloqueada por desenho; interface parcial, não SEP-41 completa)
4. **reputation** — autorização de writers e contadores `u32`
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
