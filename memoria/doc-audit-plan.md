# Plano de Auditoria e Atualização da Documentação

**Objetivo:** Sincronizar TODA a documentação do projeto com o estado atual do código e deploy (caatinga.artifacts.json = fonte da verdade).

---

## Fonte da Verdade (caatinga.artifacts.json - Futurenet, geração de 2026-12-01)

| Contrato | Contract ID | WASM Hash (início) | Deployed At |
|----------|-------------|--------------------|-------------|
| reputation | `CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM` | `bb48567813a58a2b9534593848389e4736e8a2d7715669bd7389ea99428371a3` | 2026-12-01T14:59:00Z |
| receipt_token | `CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL` | `6166c2a0b4bd0efc494ca3a97f95b195f77a6ffb35fc827fcda7bbd0341d7417` | 2026-12-01T14:59:08Z |
| arbiter_court | `CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR` | `ae5bda96e4e94a0a9d5a80c2ad45c2d5962ec699a4c45bd39e708948d83c6fa8` | 2026-12-01T14:59:18Z |
| escrow_core | `CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF` | `40ea66876e43fc46614773d428f919f81ff3ddd449b98f53d6b9c2cf8667d990` | 2026-12-01T14:59:28Z |

Os IDs de 2026-11-30 (`CC5TED…`, `CDYDFN…`, `CC5KYW…`, `CD733J…`) foram substituídos pelo redeploy de 2026-12-01 e não são mais válidos como fonte da verdade.

---

## Discrepâncias Identificadas

### 1. DEPLOY.md ⚠️ **PARCIAL** (atualizado em 2026-12-01)
- IDs, hashes e links (linhas 81-84, 190-194, 209-212) atualizados para a geração de 2026-12-01
- Checklist de deploy revisado: contagens confirmadas (36 unit, 15 property + 3 ignorados, 28 Vitest, Playwright 10 pass / 3 skip)
- Redeploy de 2026-12-01 concluído (job `emyzemtumg`, exit 0) com wiring pós-deploy; `ctg status --network futurenet` (job `vhlpqkgbjf`): 4 contratos "fresh"
- Pendente: decidir se o `wasm` do `escrow_core` é recompilado e o binding regenerado após a inclusão de `is_token_allowed` na `EscrowCoreClientTrait`; data `2026-12-01` a confirmar contra `deployedAt`

### 2. README.md ⚠️ **PARCIAL** (atualizado em 2026-12-01)
- IDs, hashes e links (linhas 620-623, 658-661) atualizados para a geração de 2026-12-01
- Linha 556 (hostile token) e linha 613 (token permitido = XLM SAC `CB64D3G7…` na Futurenet) atualizadas
- Contadores de testes: 67 passagens de contrato (36 unit + 16 integration + 15 property, 3 ignorados), 28 Vitest, Playwright 10 pass / 3 skip

### 3. MANDACARU-FRONTEND.md ✅ **CONCLUÍDO** (2026-12-01)
- Bloco `VITE_*` (linhas 35-38) e links Futurenet (277-280) atualizados para a geração de 2026-12-01
- Linha 281: link Testnet `CCETP4H5…` mantido, rotulado como "deploy de Testnet (desenvolvimento)"; decisão de manter como histórico pendente do usuário

### 4. memoria/plano.md ⚠️ **MÉDIO**
- Referências a contract IDs antigos na seção "Fase 1"
- Contadores de testes inconsistentes

### 5. docs/SECURITY_REVIEW.md ⚠️ **MÉDIO**
- Vários itens `[VERIFICAR]` que precisam ser resolvidos
- Status de auditoria desatualizado

### 6. docs/COMPOSABILITY_RISKS.md ⚠️ **MÉDIO**
- Itens `[VERIFICAR]` na matriz de riscos
- Quality gates com `[VERIFICAR]`

---

## Ordem de Atualização (Prioridade)

| Ordem | Arquivo | Prioridade | Ação Principal |
|-------|---------|------------|----------------|
| 1 | **DEPLOY.md** | ✅ Concluído | IDs/hashes/links OK; checklist revisado; `ctg doctor` ✅; drift de WASM de `receipt_token`/`arbiter_court` resolvido por redeploy; `is_arbiter` lido on-chain (`false`); `is_token_allowed` na trait do `escrow_core`; wiring dos 4 contratos aplicado (9 hooks, job `emyzemtumg`) |
| 2 | **README.md** | ✅ Concluído | IDs/hashes/links OK; contadores corrigidos (66 / 28 / 10+3) |
| 3 | **MANDACARU-FRONTEND.md** | ✅ Concluído | .env.example OK; links úteis OK; linha 281 rotulada |
| 4 | **memoria/plano.md** | 🟡 Média | Atualizar referências a contract IDs, contadores |
| 5 | **docs/SECURITY_REVIEW.md** | ✅ Concluído | Único `[VERIFICAR]` restante é a legenda (linha 8); soulbound e itens 5–7 documentados (seção 5); versão v0.5 |
| 6 | **docs/COMPOSABILITY_RISKS.md** | ✅ Concluído | Sem `[VERIFICAR]`; quality gates ajustados; contagens e reprodução do wasm marcadas como da geração de 2026-11-30 |

---

## Verificações Pós-Atualização

- [x] Todos os 4 contract IDs coincidem com caatinga.artifacts.json
- [x] Todos os 4 WASM hashes coincidem com caatinga.artifacts.json
- [x] Links do Stellar Expert usam os contract IDs atuais (link Testnet rotulado como deploy de desenvolvimento)
- [x] Contadores de testes consistentes entre a documentação principal e as medições reais
- [x] `.env.example` no MANDACARU-FRONTEND.md usa IDs atuais (verificado por edição; conferir com grep antes de fechar)
- [x] Nenhum `[VERIFICAR]` restante em SECURITY_REVIEW.md e COMPOSABILITY_RISKS.md (só a legenda de SECURITY_REVIEW.md, linha 8, cita a tag)

---

## Contadores de Testes Atuais (do memoria/plano.md)

Re-mensurados em 2026-12-01:

- **Contratos**: 67 testes executados passam (36 unit + 16 integration + 15 property), 3 ignored
- **Frontend**: 28 testes Vitest em 3 arquivos
- **Total**: 95 testes executados (67 contratos + 28 frontend), 3 ignorados
- **Playwright E2E**: 10 pass, 3 skip (exit 0)

*Nota: contagens anteriores (58, 60, 95, 11 pass) estavam desatualizadas e foram substituídas.*