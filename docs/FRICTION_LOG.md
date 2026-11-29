# Caatinga Friction Log — Mandacaru

> **Template from:** ARCHITECTURE MANDACARU.md §11.2  
> **Period:** 2026-11-27 (deploy day)

---

## Friction Entries

| Date | Command | Expected | Obtained | Workaround | Severity | Suggestion |
|------|---------|----------|----------|------------|----------|------------|
| 2026-11-27 | `cargo build --target wasm32v1-none --release` | Build success | `soroban-sdk requires stellar-cli v25.2.0+` | Use `stellar contract build` per contract directory | Bloqueante | Detectar versão do stellar-cli no `ctg doctor` e avisar |
| 2026-11-27 | `cargo test --target wasm32v1-none` | Testes passam | `getrandom` build failure (wasm target) | Remover `rand` dev-dependency; usar `soroban_sdk::testutils::Env` para aleatoriedade | Bloqueante | Documentar que `rand` não funciona em wasm32v1-none; sugerir alternativas |
| 2026-11-27 | `ctg wire` | Fiação executada | `required option '-s, --source <source>'` | Adicionar `--source deployer` (ou alice) | Média | Default para identidade configurada no projeto |
| 2026-11-27 | `ctg upgrade -n futurenet -s deployer escrow_core` | Upgrade wasm | `Account not found: GCT7ZVPW...` | Usar identidade que existe (`futurenet-deployer`) | Alta | Validar identidades disponíveis no `ctg doctor` |
| 2026-11-27 | `ctg upgrade -n futurenet -s futurenet-deployer escrow_core` | Upgrade wasm | `Linker(MissingDefinition { name: ImportName { module: "env", field: "memory" } })` | WASM compilado com config de memória diferente do deploy original; re-deploy necessário | Bloqueante | `ctg upgrade` deve validar compatibilidade de memória do WASM antes de tentar |
| 2026-11-27 | `npx caatinga read -n futurenet escrow_core.get_deal` | Read deal | `unrecognized subcommand 'get_deal'` | Função `get_deal` não existia no contrato deployado; adicionar e re-deploy | Média | `ctg status` deveria mostrar métodos disponíveis vs esperados |
| 2026-11-27 | `npm run build` (frontend) | Build success | `SorobanRpc not exported`, `TransactionBuilder` API mudou | Corrigir imports: `@stellar/stellar-sdk/rpc`, `@stellar/stellar-sdk/contract`, `@stellar/stellar-base` | Média | Documentar entrypoints corretos do stellar-sdk v15+ |
| 2026-11-27 | `ctg status` | Mostrar bindings | `Bindings unknown (frontend bindings not configured)` | Adicionar seção `frontend: { bindingsOutput: "./src/contracts/generated" }` no config | Baixa | `ctg generate` para criar bindings TypeScript automaticamente |

---

## Summary

| Severity | Count |
|----------|-------|
| Bloqueante | 3 |
| Alta | 2 |
| Média | 3 |
| Baixa | 1 |
| **Total** | **9** |

---

## Suggestions for Caatinga

1. **`ctg doctor`**: Verificar versão do `stellar-cli` e alertar se < 25.2.0 (requisito do soroban-sdk)
2. **`ctg upgrade`**: Validar compatibilidade de configuração de memória do WASM antes de tentar upload
3. **`ctg wire`**: Usar identidade padrão do projeto se não especificada (ler de config ou env)
4. **`ctg status`**: Mostrar métodos disponíveis no contrato vs métodos esperados (detectar drift)
5. **`ctg generate`**: Comando para gerar bindings TypeScript a partir dos contratos deployados
6. **Documentação**: Exemplos completos de `caatinga.config.ts` com todas as opções (frontend, smoke, etc.)
7. **Devcontainer**: Template oficial com Rust + Stellar CLI + Node versões compatíveis

---

## Resolved Items

| Date | Item | Resolution |
|------|------|------------|
| 2026-11-27 | `rand` dev-dependency | Removido de todos os 4 `Cargo.toml`; testes usam `Env::default()` |
| 2026-11-27 | Stellar SDK imports | Corrigidos para entrypoints modulares (`/rpc`, `/contract`, `stellar-base`) |
| 2026-11-27 | `get_deal` ausente | Adicionado ao `escrow_core`, rebuild + re-deploy |
| 2026-11-27 | Frontend env vars | `.env.local` criado com 4 contract IDs do Futurenet |

---

## Open Items

- [ ] `ctg generate` bindings TypeScript para frontend type-safe
- [ ] Upgrade path testado para escrow_core (requer re-deploy por incompatibilidade de memória)
- [ ] `getDealsForUser` consulta eventos `DealCreated` via RPC, mas só retorna dados após redeploy com os eventos (deploy atual na Futurenet não emite)
- [ ] Dispute flow completo: `submit_evidence` + `rule` testados em produção