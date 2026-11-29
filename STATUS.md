# STATUS - Mandacaru

Atualizado em 2026-11-29. Branch de trabalho: `fix/revisao-jibso-correcoes` (local, sem push).

## Deploy atual (Futurenet)

- Commit de referência: `4213157`
- Deploy: 2026-11-29 11:23 UTC, com `postDeploy` completo (9 hooks) e smoke test
- Fonte da verdade: `caatinga.artifacts.json`

| Contrato | Contract ID | WASM sha256 |
|---|---|---|
| reputation | `CBNHM4TZTTLO6OL6NEN2QJFPOXNX4LRSJMPUAHU3DSSY3K5H6CNX7QUS` | `83675289…d3b312ba` |
| receipt_token | `CDPAAC3EDIFBF2AB7IH4IVNIENSEMCZXOWDMOM7R2RMDU7BGPGRFMYDL` | `f5550cbe…65d8d4a` |
| arbiter_court | `CD7IZDYDEMFFOOK7WJ7OL5BGB7PM3MUJW5IHMAA2A4BI6TSU65LJLSUT` | `06d8ed38…2d04ec66` |
| escrow_core | `CB4NZIXU75JK363RDHCHRODMTKYDIRZ5CGLDOZOYCIEQQNTNDWWNAOXV` | `21ba6c3e…3f65ec71` |

Verificação: hashes on-chain batem com `sha256sum` dos WASM e com `caatinga.artifacts.json`.

## Concluído

- `get_deal` em `escrow_core` usa `expect` com extensão de TTL (chave inexistente ainda gera trap sem mensagem).
- `release()` grava `DealState::Released` antes de `settle`.
- `create_deal` exige `buyer.require_auth()`.
- `caatinga.config.ts`: `constructor` → `deployArgs` (o schema do ctg 3.14.0 descartava `constructor`); escape `\` nos hooks com IDs `C...` (evita `CAATINGA_ADDRESS_ALIAS_UNRESOLVED`).
- Testes Rust (usar `--target x86_64-unknown-linux-gnu`): escrow_core 20/20, arbiter_court 5/5, receipt_token 3/3, reputation 4/4, integração 16/16, propriedades 10/10.
- Frontend: 38/38 testes; build, tsc e lint sem erros (8 avisos).
- Docs e scripts com IDs atuais: `README.md`, `docs/DEPLOY.md`, `docs/FRICTION_LOG.md`, `scripts/gas_benchmark.ts`, `app/scripts/gas_benchmark.ts`, `app/README.md`.

## Pendente

1. **Confirmar `lock_wiring` de forma definitiva.** `invoke --send=no` em `bind_court`/`bind_escrow` retornou `UnreachableCodeReached` (indício forte, não prova). Falta ler `wlocked` ou ter erro nomeado.
2. **Ampliar `smoke.reads`.** Hoje só checa `version` dos 4 contratos.
3. **`ctg wire` não é idempotente** após `lock_wiring`; reexecutar falha.
4. **`unwrap()` restantes** em `escrow_core` (~200, 214, 250, 264, 281, 314, 333).
5. **`initialize` no-op** em `escrow_core` (~56).
6. **Cálculo `split_bps + fee_bps`** em `buyer_refund` (~596–626) pode exceder 10000 após a taxa.
7. **`receipt_token`** sem `transfer_from`/`burn_from`.
8. **`submit_evidence`** sem verificação de auth (não confirmado).
9. **`parseDealFromScVal`** chama `obj.id()` em `scValToNative` (ANALISE #16); validar no frontend com carteira conectada.
10. **Lint**: 8 avisos. fmt/clippy/CI divergentes.
11. **Antes de mainnet**: auditoria externa (mínimo 2 para contratos críticos) e multisig de admin.

## Documentação

- Fonte de verdade operacional: este arquivo, `docs/DEPLOY.md`, `docs/FRICTION_LOG.md`.
- `MANDACARU-FRONTEND.md` descreve outro frontend (Next.js 16 + Tailwind v4) e está desatualizado em relação ao `app/` (React 19 + Vite 8). Aguarda decisão.
- Documentos desatualizados, candidatos a remoção (aguardando confirmação): `ANALISE.md`, `REVISAO_ANEXOS.md`, `BUILD_PLAN.md`, `TODO.md`.
