# Caatinga Friction Log — Mandacaru

> **Snapshot histórico de 2026-11-27:** entradas e resoluções preservam os
> relatos daquela rodada, não a situação atual de rede ou CI. Itens abaixo
> foram comparados ao checkout local em 2026-12-03; qualquer validação remota,
> operação on-chain ou comportamento fora dos testes locais é **[VERIFICAR]**.

> **Template from:** ARCHITECTURE MANDACARU.md §11.2 (arquivo local, não versionado)  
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
| Alta | 1 |
| Média | 3 |
| Baixa | 1 |
| **Total** | **8** |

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
| 2026-11-27 | `rand` dev-dependency | Removido de 3 `Cargo.toml`; `contracts/escrow_core/Cargo.toml` ainda declara `rand` em `[dev-dependencies]` (só compila no target nativo) |
| 2026-11-27 | Stellar SDK imports | Corrigidos para entrypoints modulares (`/rpc`, `/contract`, `stellar-base`) |
| 2026-11-27 | `get_deal` ausente | Adicionado ao `escrow_core`, rebuild + re-deploy. Revisão 2026-11-29: `get_deal` foi corrigido (`expect` com TTL estendido, sem `unwrap`) e o contrato foi reimplantado na Futurenet. Falha restante: chave inexistente retorna trap sem mensagem (`deal not found` não chega ao cliente como erro nomeado) |
| 2026-11-27 | Frontend env vars | `.env.local` criado com 4 contract IDs do Futurenet |

---

## Open Items

- [ ] Integrar os bindings TypeScript gerados em `app/src/contracts/generated`
      ao cliente usado por `app/src/lib/contracts.ts`; a configuração local
      aponta para esse diretório, mas o cliente atual não os importa.
- [ ] Validar o caminho de upgrade de `escrow_core` e a compatibilidade com
      estado implantado; exige evidência de rede **[VERIFICAR]**.
- [ ] `getDealsForUser` consulta eventos `DealCreated` via RPC. A consulta
      existe no código local; validar a lista com deals reais na rede e
      carteira conectada continua pendente **[VERIFICAR]**.
- [x] Build local de contratos: `.github/workflows/ci.yml` usa
      `stellar contract build` (confirmado no checkout em 2026-12-03).
      Run `47058668192`: frontend/WASM passaram; audit falhou em três avisos
      (paste sem manutenção, heapless RUSTSEC-2026-0575, pin-project-lite
      yanked); property passou, fuzz de escrow falhou em `lock_wiring`, e
      Secret Scan reportou cinco endereços públicos Stellar. Localmente audit,
      deny, properties, quatro alvos fuzz com orçamento limitado e Gitleaks
      redigido no commit passaram após ajustes. CI remoto não foi reexecutado;
      logs/SARIF do Secret Scan não foram acessados. **[VERIFICAR]**
- [ ] Exercitar `submit_evidence` + `rule` com carteira real em Futurenet;
      testes locais não comprovam execução on-chain **[VERIFICAR]**.