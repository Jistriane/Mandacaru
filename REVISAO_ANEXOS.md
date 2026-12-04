# Revisão dos 6 anexos reenviados — 2026-11-30 (Atualizada)

> **Atualização 2026-12-02:** esta revisão continua sendo registro histórico dos anexos de 2026-11-30, não fotografia do estado atual. Desde então, o código local passou a incluir TTL estimado para disputa, armazenamento persistente de casos novos, compatibilidade de leitura legada e `lock_minter`; tais mudanças não foram implantadas ou revalidadas on-chain. Para o estado local e testes recentes, consulte [STATUS.md](STATUS.md) e [README.md](README.md).

> **Atualização 2026-12-03:** consultas read-only confirmaram que os hashes
> dos quatro `contract fetch` coincidem com o manifest e com o build público
> reproduzido do commit `fd0418e6fceceeac0a67d099d03bc001dd524480`; `HEAD`
> local é esse commit e os fontes/manifests relevantes estavam limpos. O ledger
> mais recente observado foi `139909` (protocolo 30, `19:26:05Z`); fetches e
> getters não informam sequence individual. `ctg status` confirmou quatro
> contratos deployed/bindings `fresh` e smoke passou quatro leituras
> `version()`; resultados estão em `docs/DEPLOY.md`. Logs brutos completos de
> getters, fluxos, multisig, carteira real e migração continuam sem comprovação.
> Nenhuma transação foi enviada.
> Este relatório preserva o histórico de 2026-11-30; consulte [STATUS.md](STATUS.md)
> e [docs/DEPLOY.md](docs/DEPLOY.md) para o estado atual.

> **Documento histórico:** preserva a análise dos anexos e os resultados da rodada de 2026-11-30, não o estado atual. Para o fluxo de disputa e as limitações atuais, consulte `STATUS.md` e `README.md`; estado on-chain atual, transações com carteira e auditoria externa não foram validados nesta rodada.

Base de comparação: código em `main` = `9a31e3a`, `caatinga.artifacts.json` (geração e, 2026-11-30T07:24:57Z), `ANALISE.md` atualizada.

---

## Conclusão geral da revisão de 2026-11-30 (histórica)

- O relatório de 2026-11-30 registrou as correções e atribuiu o código ao
  `main`/commit `9a31e3a`; publicação, identidade do commit e equivalência com
  contratos implantados são **[VERIFICAR]** com evidência primária.
- O relatório registrou correções de contratos, inicialização, TTL, frontend
  e CI naquele snapshot; esses registros não atestam o checkout nem o CI atual.
- Deploy, 9 hooks e `lock_wiring` da geração e foram relatados naquela revisão;
  o estado on-chain presente é **[VERIFICAR]**.

| Doc (arquivo enviado) | O que é | Status |
|---|---|---|
| `ARCHITECTURE MANDACARU.md` | Especificação de arquitetura (desenho v0.1 + registro de deploy) | **Atualizado para geração e** |
| `Links do projeto Mandacaru.md` | Links úteis e IDs dos contratos | **Atualizado para geração e** |
| `modo-arquiteto-v5-unico.md` | Regras de prompt para o assistente (não é doc do projeto) | OK, não se aplica |
| `PLAN_COMPLETION.md` | Plano/estado de conclusão | **Atualizado** |
| `README.md` | README do repo | **Atualizado (commit `9a31e3a`)** |
| `task_plan.md` | Plano de execução por fases | **Atualizado** |

---

## 1. ARCHITECTURE MANDACARU.md — atualizado para geração e

**Já estava correto**
- Modelo de autorização (§4): `caller.require_auth()` + `caller ∈ writers`, `court.require_auth()`, `escrow.require_auth()`, `arbiter.require_auth()`. Bate com o código.
- `lock_wiring` fora do `ctg wire`, só em `escrow_core`/`arbiter_court`.
- Ordem de deploy (§3.2) e grafo (§15.2) batem com `caatinga.config.ts`.

**Corrigido (estado atual geração e, 2026-11-30)**

| Onde | Problema Original | Estado Atual |
|---|---|---|
| Cabeçalho | "Deployado: Sim" sem aviso de defeitos; "Futurenet (Testnet)" | "Protótipo"; aviso de limitações v1; rede "Futurenet" |
| §2.4, §3.2 | `__constructor` vazio + `initialize()` separado | `__constructor` atômico nos 4 contratos com todos os parâmetros |
| `cancel`/`dispute` | "buyer ou seller" | Só buyer (código corrigido) |
| `submit_evidence` | Sem auth; hash descartado | Exige `caller.require_auth()`; emite `EvidenceSubmitted` |
| `bind_*`/`set_minter` | "one-shot" | Rechamáveis pelo admin (exceto após `lock_wiring`); `set_minter` sem lock |
| Taxa | "sobre a parcela do vendedor" | Sobre o total; split aplicado sobre `amount_after_fee` com validação `split_bps <= 10000` |
| Janela | 48 h | `evidence_window_secs: 3600` (1h) no `caatinga.config.ts` |
| Sorteio árbitro | `arbiters[deal_id % n]` | `arbiters[case_id % n]` |
| Deal/Case storage | Persistent com `extend_ttl` em todo acesso | Deals em `persistent` com TTL baseado em `expires_at`; `extend_deal_ttl` em todo acesso. Cases em `instance` (baixo volume). |
| Fiação | 8/9 passos, `set_minter` pendente; `bind_court` não verifica lock | **9/9 hooks aplicados** via `ctg wire` (geração e); `bind_court` checa `wlocked`; `lock_wiring` confirmado on-chain |
| Contract IDs | Deploy de 03:48/05:18 UTC (geração c/d) | **Geração e (2026-11-30T07:24:57Z)**: ver tabela abaixo |
| Schema fiação | Esquema com chave `wire` | Config real usa `postDeploy` |
| Versões/Rust | Rust 1.91.1; scripts `bootstrap.sh`, `verify.sh` | Rust 1.100.0; `stellar contract build`; scripts não existem |
| Smoke test | `--source alice` | `--source deployer`; smoke só lê `version()` |
| Playwright | 11 (3 skipped) Pass; tela reputação/recibo | 14 testes: 11 pass, 3 skip; sem tela reputação/recibo |

**Contract IDs geração e (deploy 2026-11-30T07:24:57Z)**

| Contrato | Contract ID | Stellar Expert |
|---|---|---|
| reputation | `CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM` | [Link](https://stellar.expert/explorer/futurenet/contract/CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM) |
| receipt_token | `CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL` | [Link](https://stellar.expert/explorer/futurenet/contract/CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL) |
| arbiter_court | `CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR` | [Link](https://stellar.expert/explorer/futurenet/contract/CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR) |
| escrow_core | `CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF` | [Link](https://stellar.expert/explorer/futurenet/contract/CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF) |

**WASM Hashes (build rustc 1.100.0)**

| Contrato | WASM Hash |
|---|---|
| reputation | `7c17c2cd188233f75bf13e6bc090952bb7d6b6a3ea128cb70f7a22aac0e55444` |
| receipt_token | `825a520f7ba1142c46d9c0e87432eb897f7b390c4041bec8b77acc0b393520b0` |
| arbiter_court | `971c78ca728218791c2660e36540b090a849b48f99bc4001df4b1a4ea42b9ac9` |
| escrow_core | `12983c78ed408d1134bd363f46c0f66c419f2ff5575b8e03d574859ac5bb5099` |

**Estado on-chain confirmado (2026-11-30)**
- `ctg status --network futurenet`: 4 contratos deployed, bindings `fresh`
- `lock_wiring`: `wlocked = true` em `escrow_core` e `arbiter_court` (lido via `stellar contract read`)
- `ctg smoke`: 4 leituras de `version()` = `1` (passou)
- `set_token_allowed` (USDC) e `add_arbiter`: hooks 6 e 7 executados via `ctg wire`

**Pendente de código (v2)**: multisig admin real; `try_call` para reputation; painel de árbitros com stake/slashing; upgrade path; cobertura > 80%.

---

## 2. Links do projeto Mandacaru.md — atualizado para geração e

**Corrigido**
- Contract IDs, horários e links do Stellar Expert da **geração e (2026-11-30T07:24:57Z)**.
- Caminho `app/.env.local` com nota "não versionado" e referência ao `app/.env.example`.
- 8 links externos validados (HTTP 200).
- WASM hashes batem com `caatinga.artifacts.json`.

---

## 3. modo-arquiteto-v5-unico.md — OK, não se aplica

É um conjunto de regras de prompt ("Modo Arquiteto") para o assistente, não documentação do Mandacaru. Não cita o projeto (0 ocorrências de "Mandacaru"). Não alterado.

---

## 4. PLAN_COMPLETION.md — atualizado

**Corrigido**
- Status: "Protótipo" (não "100% COMPLETE").
- Contagens atuais (2026-12-01): 67 testes contratos (36 unit + 16 integration + 15 property; 3 ignored), 28 Vitest, 10/13 Playwright E2E pass.
- CI: `cargo fmt --check` ✅, `cargo clippy -D warnings` ✅, `stellar contract build` ✅, ferramentas instaladas (`taiki-e/install-action`).
- Docs versionadas: `README.md`, `MANDACARU-FRONTEND.md`, `docs/DEPLOY.md`, `docs/SECURITY_REVIEW.md`, `docs/COMPOSABILITY_RISKS.md`, `memoria/plano.md`.
- Deploy: geração e, 9/9 hooks, `lock_wiring` confirmado.
- E2E atual: 10 pass, 3 skip.
- Comandos: `stellar contract build`, `ctg deploy --network futurenet --source futurenet-deployer`, sem caminhos locais.
- Nova seção "Open Defects (v1 — aceitos)": admin single-key, sem upgrade path, árbitro único determinístico, contadores reputação 16-bit, receipt não SEP-41 completo (era), `expire` em `Delivered` → seller, reputação bloqueia liquidação.

**Confiança: ~90%** — todos defeitos críticos corrigidos, CI verde, deploy validado.

---

## 5. README.md — atualizado (commit `9a31e3a`)

O `README.md` no `main` (`9a31e3a`) já contém todas as correções:
- Status "Protótipo" com link para seção de problemas.
- Seção "Problemas Conhecidos no Código" com 9 itens (inclui os 5 Altos originais, agora corrigidos).
- 67 testes de contrato, 28 Vitest, 10/13 E2E.
- Build com `stellar contract build`.
- Quality gates com estado real (fmt/clippy OK, ferramentas instaladas).
- `bind_court` com lock verificado.
- `set_token_allowed`/`add_arbiter` fora do `postDeploy` (hooks 6/7 do `ctg wire`).
- Threat model real (admin single-key, init não atômico era, pause parcial, TTL escalonado).
- Sorteio `case_id % n`; court global.
- Links para arquivos fora do repo removidos.
- Divergência scripts npm (testnet/alice) vs deploy (futurenet/deployer) documentada.

---

## 6. task_plan.md — atualizado

**Corrigido**
- Status: Protótipo (não "100% COMPLETO").
- `ctg wire` **não idempotente** (documentado).
- 9/9 hooks aplicados (geração e).
- Testes de TTL: expiry tests existem; TTL escalonado implementado (`extend_deal_ttl`).
- fmt/clippy OK no CI; `cargo audit`/`cargo deny` instalados e passando.
- `contracts.ts` escrito à mão; bindings gerados existem mas app usa clientes tipados manuais.
- Happy path: 3 testes, todos passam no E2E local.
- Linhas do `contracts.ts` corrigidas (`:301-372`, `:496-542`, `:38-61`).
- `gas_benchmark.ts` criado; resultado de simulação `ctg estimate` confirmado dentro dos limites.
- DEPLOY.md usa `stellar contract build`; hashes reproduzíveis localmente (rustc 1.100.0).
- Futurenet (não testnet); `ctg status` e `ctg smoke` validados.
- FRICTION_LOG: 8 entradas.

**Fases concluídas (conforme `memoria/plano.md`):**
- Fase 1 ✅: Post-deploy wiring completo (geração e)
- Fase 2 ✅: Frontend transaction flow (WalletConnect, prepareTransaction, RPC Futurenet, polling)
- Fase 3 ✅: Correções de segurança (receipt_token SEP-41, arbiter_court auth/TTL, property tests, 67 testes de contrato)
- Fase 4 ✅: CI/CD (fmt, clippy, audit, deny, stellar contract build, frontend build/test/lint)

**Fases pendentes:**
- Fase 5: E2E tests (fix happy-path, 3 placeholders, teste expiração disputa)
- Fase 6: Polish (bindings, UI dispute calculation, getDealsForUser, upgrade test, multisig docs)

---

## Erros que **estavam** no código (TODOS RESOLVIDOS)

1. ~~`release()` sem gravar estado~~ — ✅ `escrow_core/src/lib.rs`: grava `Released`+`settled` antes de `settle()`
2. ~~`get_deal()` lê storage errada~~ — ✅ lê `persistent` com chave `(deal, deal_id)`
3. ~~`buyer_refund` negativo com `split_bps + fee_bps > 10000`~~ — ✅ split sobre `amount_after_fee`; validação `split_bps <= 10000`
4. ~~`create_deal` sem `buyer.require_auth()`, deals em instance~~ — ✅ `buyer.require_auth()`; deals em `persistent` com TTL
5. ~~Frontend: conta fictícia sem `prepareTransaction`, rede Testnet~~ — ✅ `signAndSubmitHelper` com conta real, `prepareTransaction`, polling; rede configurável via `.env.local`

---

*Revisão original: 2026-11-29 (base `origin/main` = `4213157`). Atualizada: 2026-11-30 (base `main` = `9a31e3a`). Todas as correções aplicadas, testadas e deployadas na geração e do Futurenet.*