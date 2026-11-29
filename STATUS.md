# STATUS - Mandacaru

Atualizado em 2026-11-29. Branch de trabalho: `fix/revisao-jibso-correcoes` (local, sem push).

## Deploy atual (Futurenet)

- Código: árvore de trabalho de `fix/revisao-jibso-correcoes` (ainda não commitada no momento do deploy)
- Deploy com `futurenet-deployer` via `ctg deploy --force --no-wire`, depois `ctg wire` (9 hooks) e `ctg smoke`
- Fonte da verdade: `caatinga.artifacts.json`

| Contrato | Contract ID | WASM sha256 |
|---|---|---|
| reputation | `CAB7UENQLQPK34I4FE6CEMYJZBFUHJXJ6BBBSL5JCM5676RME3J5JXMU` | `83675289…d3b312ba` |
| receipt_token | `CAMUAEGK3DIS2IBHT5YRQKBSWBARRZF2LX5RF3F7YCEQBW7A3AKCNU33` | `f5550cbe…65d8d4a` |
| arbiter_court | `CDDOCIOCZSFJJFSM5LTEULDHGYQFPYHSOWFMGJGT7HQOE74RVV5ERVMG` | `06d8ed38…2d04ec66` |
| escrow_core | `CBZDM4LI6QZTFBC2MKNH7BE3KJI5U3TPIZ3FQ2PBAFSSN7SMK4ZBYITZ` | `1f7912bb…b454db` |

Verificação: `wlocked = true` em `escrow_core` e `arbiter_court` (`stellar contract read --output json`). Smoke: 4 leituras `version` = `1`. Os IDs anteriores (geração anterior) estão no `history` de `caatinga.artifacts.json`.

## Concluído

- `lock_wiring` confirmado on-chain em `escrow_core` e `arbiter_court`.
- Smoke ampliado (parcial): os 4 `version` validam `equals "1"`.
- `unwrap()` de produção eliminados em `escrow_core` (`EscrowError` + `panic_with_error!`). Restam apenas em módulos de teste.
- Regra de split unificada (opção A): `split_bps` incide sobre `amount_after_fee` e exige `split_bps <= 10000`. `buyer_refund` é o restante por subtração e nunca fica negativo. Teste: `test_resolve_full_split_after_fee_succeeds`. Já está no deploy atual.
- `get_deal` em `escrow_core` usa `expect` com extensão de TTL (chave inexistente gera erro `DealNotFound`).
- `release()` grava `DealState::Released` antes de `settle`.
- `create_deal` exige `buyer.require_auth()`.
- `caatinga.config.ts`: `constructor` → `deployArgs` (o schema do ctg 3.14.0 descartava `constructor`); escape `\` nos hooks com IDs `C...`.
- Testes Rust (usar `--target x86_64-unknown-linux-gnu`): escrow_core 20/20, arbiter_court 5/5, receipt_token 3/3, reputation 4/4, integração 16/16, propriedades 10/10.
- Frontend: 38/38 testes; build, tsc e lint sem erros (8 avisos).

## Pendente

1. **Smoke sem leituras `reachable`** de `get_case`/`get_deal` (sem casos na Futurenet).
2. **`ctg wire` não é idempotente** após `lock_wiring`; redeploy exige `--force` e novos IDs.
3. **`initialize` no-op** em `escrow_core` (~56).
4. **`receipt_token`** sem `transfer_from`/`burn_from`.
5. **`submit_evidence`** sem verificação de auth (não confirmado).
6. **`parseDealFromScVal`** chama `obj.id()` em `scValToNative` (ANALISE #16); validar no frontend com carteira conectada.
7. **UI de disputa** (`DisputeFlow.tsx`) aceita `split_bps` de 0 a 10000 sem exibir o cálculo da opção A (split sobre `amount − fee`, `buyer_refund` por subtração). Não usa a regra antiga, mas não explica o valor final ao árbitro.
8. **Lint**: 8 avisos. fmt/clippy/CI divergentes.
9. **`@stellar/stellar-sdk`**: app usa 16.0.1 (`app/package.json` e `node_modules`). O `ctg` 3.14.0 avisa que 17.4.0 é mais nova que a última versão testada (16.0.1); não há upgrade pendente no app.
10. **Antes de mainnet**: auditoria externa (mínimo 2 para contratos críticos) e multisig de admin.
11. **`MANDACARU-FRONTEND.md`** reescrito para o frontend atual (React 19, Vite 8, regra de split opção A). Não substitui a leitura do código quando houver divergência.

## Documentação

- Fonte de verdade operacional: este arquivo, `docs/DEPLOY.md`, `docs/FRICTION_LOG.md`, `docs/SECURITY_REVIEW.md`, `docs/COMPOSABILITY_RISKS.md`.
- `MANDACARU-FRONTEND.md`: reescrito para o frontend atual (ver item 11 de Pendente).
- Removidos por estarem desatualizados: `ANALISE.md`, `REVISAO_ANEXOS.md`, `BUILD_PLAN.md`, `TODO.md`.
