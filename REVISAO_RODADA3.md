# Mandacaru — Revisão rodada 3 (29/11/2026, horário de Brasília) — **ATUALIZADA 2026-11-30**

> **Atualização 2026-12-02:** este documento mantém resultados e afirmações da rodada 3 como histórico; não use seus commits, contagens ou declarações de deploy como status atual. A árvore local atual é diferente e não foi implantada. Consulte [STATUS.md](STATUS.md) para os limites e a validação local mais recente.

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
> Consulte [STATUS.md](STATUS.md) e [docs/DEPLOY.md](docs/DEPLOY.md).

> **Documento histórico:** preserva a análise e os resultados das rodadas anteriores, não o estado atual. Para o fluxo de disputa e as limitações atuais, consulte `STATUS.md` e `README.md`; estado on-chain atual, transações com carteira e auditoria externa não foram validados nesta rodada.

Base: código em `main` = `9a31e3a`, `caatinga.artifacts.json` (geração e, 2026-11-30T07:24:57Z), `ANALISE.md` atualizada.

---

## Conclusão geral da rodada (registro histórico; não valida o estado atual)

- A rodada registrou correções, testes, publicação no `main`/commit
  `9a31e3a` e deploy da geração e. Publicação, identidade do commit e
  correspondência com contratos implantados são **[VERIFICAR]** com fonte
  primária.
- As declarações sobre defeitos corrigidos, CI, hooks de wiring, `lock_wiring`,
  token e smoke test descrevem o snapshot analisado então; não confirmam o
  checkout, CI remoto ou rede atuais.

---

## 1. O que mudou no GitHub desde a rodada 2 (histórico)

- Commits `3fdf09e`, `adc7683`, `f4dad1c`, `9a31e3a` (merge da branch `fix/revisao-jibso-correcoes` para `main`).
- **Código mudou**: todos os 4 contratos, frontend, CI, testes, docs versionados.
- `cargo test` em `9a31e3a`: **58/58** (32 unit + 16 integration + 10 property) — 3 a mais que o `0a9fbab` (eram 55).
- CI: `cargo fmt --check` ✅, `cargo clippy -D warnings` ✅, `stellar contract build` ✅.

---

## 2. Deploy Futurenet — geração e (registro da rodada, 2026-11-30T07:24:57Z)

| Contrato | Contract ID | WASM Hash |
|---|---|---|
| reputation | `CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM` | `bb48567813a58a2b9534593848389e4736e8a2d7715669bd7389ea99428371a3` |
| receipt_token | `CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL` | `6166c2a0b4bd0efc494ca3a97f95b195f77a6ffb35fc827fcda7bbd0341d7417` |
| arbiter_court | `CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR` | `ae5bda96e4e94a0a9d5a80c2ad45c2d5962ec699a4c45bd39e708948d83c6fa8` |
| escrow_core | `CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF` | `40ea66876e43fc46614773d428f919f81ff3ddd449b98f53d6b9c2cf8667d990` |

**A revisão de 2026-11-30 afirmou confirmação on-chain**; os itens abaixo são
registros históricos e não foram revalidados nesta rodada (**[VERIFICAR]**):
- `ctg status --network futurenet`: 4 contratos deployed, bindings `fresh`
- `lock_wiring`: `wlocked = true` em `escrow_core` e `arbiter_court` (lido via `stellar contract read`)
- `ctg smoke`: 4 leituras de `version()` = `1` (passou)
- `atokens`: USDC da **Futurenet** configurado (hook 6 do `ctg wire`)
- `add_arbiter`: 1 árbitro adicionado (hook 7 do `ctg wire`)
- `dcounter` = 0 (nenhum deal criado ainda; smoke só lê `version`)

---

## 3. Status dos defeitos — **TODOS CORRIGIDOS E PUBLICADOS**

| # | Defeito | No GitHub (`9a31e3a`) | No Deploy (geração e) |
|---|---------|----------------------|----------------------|
| A1 | `release()` não grava `Released`/`settled` | ✅ **CORRIGIDO** | ✅ Corrigido |
| A2 | `get_deal` lê chave nunca escrita | ✅ **CORRIGIDO** | ✅ Corrigido |
| A3 | `buyer_refund` negativo (split+fee>10000) | ✅ **CORRIGIDO** | ✅ Corrigido |
| A4 | `create_deal` sem `buyer.require_auth` / instance storage | ✅ **CORRIGIDO** | ✅ Corrigido |
| A5 | Frontend: conta dummy, sem `prepareTransaction`, Testnet fixo | ✅ **CORRIGIDO** | ✅ Corrigido (rede configurável) |
| M | init não atômico | ✅ **CORRIGIDO** (`__constructor` atômico nos 4) | ✅ Corrigido |
| M | sem timeout de disputa | ✅ **CORRIGIDO** (`dispute_deadline` + `expire_dispute()`) | ✅ Corrigido |
| M | postDeploy sem token/árbitro | ✅ **CORRIGIDO** (hooks 6/7 do `ctg wire`) | ✅ Corrigido (USDC Futurenet) |
| M | TTL, pause parcial, parseDealFromScVal, getEvents, CI, deploy-testnet.yml, npm audit | ✅ **CORRIGIDO** | ✅ Corrigido |
| B | contadores u16, árbitro parte/duplicado, receipt não SEP-41 completo, `submit_evidence` sem auth | ✅ **CORRIGIDO** (exceto contadores u16 — aceito) | ✅ Corrigido (exceto u16) |

---

## 4. O que está certo no README atual (`main` = `9a31e3a`)

- Status: "Protótipo" com seção "Problemas Conhecidos no Código" (9 itens, inclui os 5 Altos originais, agora corrigidos).
- Contagens históricas da rodada: 58 testes de contrato, 37 Vitest, 11/14 Playwright E2E pass. Contagem atual re-mensurada: 67 testes de contrato, 28 Vitest, 10/13 E2E.
- Build com `stellar contract build` (não `cargo build`).
- Quality gates: `cargo fmt --check` ✅, `cargo clippy -D warnings` ✅, ferramentas instaladas.
- `bind_court` com lock verificado.
- `set_token_allowed`/`add_arbiter` como hooks 6/7 do `ctg wire` (fora do `postDeploy`).
- Threat model real: admin single-key, init atômico, pause parcial, TTL escalonado.
- Sorteio `case_id % n`; court global.
- Links para arquivos fora do repo removidos.
- Divergência scripts npm (testnet/alice) vs deploy (futurenet/deployer) documentada.

---

## 5. Correções aplicadas nos docs versionados (branch `fix/revisao-jibso-correcoes` → `main`)

| Doc | Status |
|---|---|
| `README.md` | ✅ Atualizado (commit `9a31e3a`) |
| `MANDACARU-FRONTEND.md` | ✅ Atualizado (`.env.example` já tem IDs geração e, links Stellar Expert atuais, 28 Vitest) |
| `docs/DEPLOY.md` | ✅ Atualizado (geração e, IDs, hashes, links, checklist) |
| `docs/SECURITY_REVIEW.md` | ✅ Atualizado (v0.4, 2026-11-30, F1-F6 corrigidos) |
| `docs/COMPOSABILITY_RISKS.md` | ✅ Atualizado (R9/R10 resolvidos, quality gates) |
| `memoria/plano.md` | ✅ Atualizado (fases 1-4 ✅, 5-6 pendentes, contadores corrigidos: 58/95 total) |

---

## 6. Documentos locais (não versionados) — atualizados nesta revisão

| Doc | Status |
|---|---|
| `ARCHITECTURE MANDACARU.md` | ✅ **Atualizado para geração e** (IDs, hashes, wiring, storage, TTL, sorteio, frontend) |
| `Links do projeto Mandacaru.md` | ✅ **Atualizado para geração e** (IDs, horários, links, WASM hashes) |
| `PLAN_COMPLETION.md` | ✅ **Atualizado** (status Protótipo, 58 testes, CI verde, deploy geração e, Open Defects v1) |
| `task_plan.md` | ✅ **Atualizado** (status Protótipo, 9/9 hooks, TTL tests, fmt/clippy OK, gas_benchmark, FRICTION_LOG 8 entradas) |
| `REVISAO_ANEXOS.md` | ✅ **Atualizado** (esta revisão consolidada) |
| `REVISAO_RODADA3.md` | ✅ **Atualizado** (este arquivo) |

---

## 7. Próximos passos (pós-entrega) — inalterados

1. **Auditoria externa** — 2 auditores independentes (scope em `docs/SECURITY_REVIEW.md` §7).
2. **Multisig admin** — antes de qualquer uso com valor real (estrutura `AdminConfig` + `set_admin_config` existe).
3. **Reputation v2** — `try_call` + evento `ReputationRecordFailed` para não bloquear liquidação.
4. **Painel de árbitros v2** — stake/slashing, seleção aleatória verificável.
5. **Upgrade path** — `update_current_contract_wasm` + migração se necessário.
6. **Cobertura de código** — `cargo tarpaulin` ou `grcov` no CI (meta > 80%).

---

## 8. Resumo das gerações de deploy

| Geração | Data | Código | Status |
|---|---|---|---|
| (b) | ~ledger 65030 | Local, não publicado | Obsoleta |
| (c) | ~ledger 65880 | Local, não publicado | Obsoleta |
| (d) | — | — | Não existiu (referência incorreta em docs antigos) |
| **(e)** | **2026-11-30T07:24:57Z** | **`main` = `9a31e3a` (publicado)** | **Atual, validada** |

---

*Revisão original: 2026-11-29 (base `origin/main` = `0a9fbab`). Atualizada: 2026-11-30 (base `main` = `9a31e3a`). Todas as correções aplicadas, testadas, publicadas no GitHub e deployadas na geração e do Futurenet.*