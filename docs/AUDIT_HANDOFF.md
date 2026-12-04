# Pacote preliminar para auditoria independente

**Status:** preparação local; não é auditoria independente, aprovação de release
ou autorização de deploy/transação. Rede de protótipo: Futurenet; mainnet não
autorizada.

## Snapshot

- Branch observada: `main`.
- HEAD: `fd0418e6fceceeac0a67d099d03bc001dd524480`.
- A árvore de trabalho está modificada. O HEAD sozinho não identifica o snapshot
  dos arquivos abaixo; hashes são do conteúdo local observado em 2026-12-04.
- Não há baseline limpa/congelada para o auditor. Confirmar commit, tag e escopo
  aceitos antes de iniciar a revisão: **[VERIFICAR]**.

### Inventário da árvore de trabalho

Varredura de `git status --short --untracked-files=all` e `git diff --stat` em
2026-12-04; sem alterações staged. A classificação indica finalidade provável,
não autorização para remover arquivos:

| Categoria | Arquivos modificados e não rastreados |
|---|---|
| Código/configuração | `.cargo/audit.toml`, `.github/workflows/ci.yml`, `.gitleaks.toml`, `.nvmrc`, `Cargo.lock`, `deny.toml`, `rust-toolchain.toml`, `app/.env.example`, `app/package.json`, `app/package-lock.json`, `app/src/lib/ProductionWalletProvider.tsx` |
| Teste | `contracts/arbiter_court/src/lib.rs` (assertivas de teste), `contracts/arbiter_court/test_snapshots/test/test_archived_persistent_remains_authoritative.1.json` (snapshot gerado), `app/indexer/indexer.test.mjs`, `app/indexer/recovery.test.mjs`, `app/src/lib/contracts.flows.test.ts`, `app/src/lib/stellar.test.ts`, `app/src/test/setup.ts`, `fuzz/fuzz_targets/fuzz_arbiter_invariants.rs`, `fuzz/fuzz_targets/fuzz_escrow_invariants.rs` |
| Docs/planejamento | `README.md`, `app/README.md`, `memoria/plano.md`, `ANALISE.md`, `ARCHITECTURE_MANDACARU.md`, `Links.md`, `MANDACARU-FRONTEND.md`, `PLANO.md`, `REVISAO_ANEXOS.md`, `REVISAO_RODADA3.md`, `STATUS.md`, `docs/COMPOSABILITY_RISKS.md`, `docs/DEPLOY.md`, `docs/FRICTION_LOG.md`, `docs/SECURITY_REVIEW.md`, `docs/AUDIT_HANDOFF.md`, `docs/FUTURENET_EVIDENCE.md`, `docs/FUTURENET_RUNBOOK.md`, `docs/RELEASE_READINESS.md` |
| Docs/evidências | `docs/evidencias/futurenet-getters-2026-12-04.txt`, `docs/evidencias/escrow_core.get_fee_bps.txt`, `docs/evidencias/escrow_core.is_paused.txt`, `docs/evidencias/escrow_core.is_wiring_locked.txt`, `docs/evidencias/escrow_core.get_allowed_token_count.txt`, `docs/evidencias/escrow_core.is_token_allowed.txt`, `docs/evidencias/XLM_SAC.decimals.txt`, `docs/evidencias/receipt_token.decimals.txt`, `docs/evidencias/arbiter_court.get_arbiters.txt`, `docs/evidencias/arbiter_court.get_evidence_window_secs.txt`, `docs/evidencias/arbiter_court.is_wiring_locked.txt`, `docs/evidencias/arbiter_court.is_escrow_bound.txt` |
| Candidatas a remoção preservadas por decisão do usuário (sem referências encontradas em docs/frontend; outros usos [VERIFICAR]) | `012097f3d1a7cae2265a54d347de4fdb362153281710175471cf9897d7210e5b (2).png`, `15b45d625ffc638a505864d6ece9393523ff2db94958337bb3a5827a4641e8cf (2).png`, `532a9ed333a339bdfc093ba96f511add69e596a47cf6b0e969e2c80325d0a284 (2).png`, `6f772648afafeb3fb301361dcc36315e11f954c42871c8fc60a52767aaaafb95 (2).png` |

O log local `docs/futurenet-getters-2026-12-04.log` existe, mas é ignorado por
`.git/info/exclude:16` pela regra `*.log`; não integra a lista normal do
`git status` nem estará automaticamente disponível em outro checkout.
Foi preservada uma cópia integral `.txt` byte a byte, junto com 11 recortes por
getter, em `docs/evidencias/`. Seus hashes e a descrição da tentativa inicial
falha estão em [FUTURENET_EVIDENCE.md](FUTURENET_EVIDENCE.md). As cópias não
são ignoradas, mas ainda não estão versionadas. Nenhuma regra de exclusão foi
alterada e nenhum arquivo foi removido.

Busca pelos identificadores completos das quatro imagens em `docs/`, `app/` e
`README.md`: nenhuma referência encontrada fora deste inventário. A busca não
exclui usos externos ou referências indiretas; o usuário decidiu manter as
quatro imagens, anteriormente listadas como candidatas à remoção.

### Node local e CI

O `.nvmrc` na raiz indica `22` e `app/package.json` declara
`"engines": { "node": ">=22" }`; o lockfile foi sincronizado. Os workflows
`ci.yml` e `deploy-testnet.yml` selecionam Node `22` via `actions/setup-node`,
sem fixar versão menor. Essas configurações não mudam automaticamente o Node
padrão do shell, observado em `20.20.2`; selecionar Node 22 antes de executar.
CI remoto na revisão atual continua pendente.

## Escopo proposto

Confirmar com o auditor antes do início:

- Contratos: `contracts/escrow_core`, `contracts/arbiter_court`,
  `contracts/receipt_token` e `contracts/reputation`.
- Integrações, propriedades e fuzz: `tests/` e `fuzz/fuzz_targets/`.
- Frontend e indexador: `app/src/` e `app/indexer/`, com foco em conexão de
  carteira, chamadas aos contratos, eventos e consistência dos dados.
- Supply chain e automação: `Cargo.lock`, `app/package-lock.json`,
  `.github/workflows/`, `deny.toml`, `.cargo/audit.toml` e `.gitleaks.toml`.
- Serviços externos, RPC, estado on-chain, dependências de terceiros, requisitos
  legais e decisões de negócio: limites da revisão **[VERIFICAR]** com o auditor.

## Modelo de ameaças e contexto

Usar como entrada, sem tratar suas conclusões como validação independente:
[SECURITY_REVIEW.md](SECURITY_REVIEW.md). O documento registra ativos, fronteiras
de confiança, ameaças e achados; inclui os riscos de administração privilegiada,
wiring, escrow, token, arbitragem e a distinção entre recibos e prova de custódia.
O admin observado é único; configuração `AdminConfig` não prova multisig
operacional. Endereço, custodiantes, threshold e procedimentos de operação devem
ser confirmados pelo auditor/responsáveis: **[VERIFICAR]**.

## Evidências de testes

### Executado nesta continuação

- Em 2026-12-04 com Node.js `22.23.5`: build e lint passaram, Vitest 215/215,
  Playwright Chromium 21/21 com RPC mockado e indexador 19/19. Os logs estão
  em `files/ci-evidence/node22-*-20261204.log` na pasta da sessão; não estão
  versionados. O Node padrão observado é `20.20.2`.
- Varredura posterior em Node `22.23.5`: build/lint, Vitest 215/215,
  Playwright padrão 21/21, suíte isolada de disputa 7/7 e indexador 19/19
  passaram. As suítes Playwright usam mocks; logs em
  `files/ci-evidence/node22-*-20261204-0238.log` na pasta da sessão.
- `cargo audit --deny warnings`: passou.
- `cargo deny check`: passou; registrou avisos de advisories configurados que não
  foram encontrados no lockfile atual; `deny.toml` agora define `yanked = "deny"`,
  e a verificação passou para o lockfile atual.
- `cargo +nightly fuzz list`: passou e enumerou quatro targets; listar targets
  não equivale a executar fuzzing.
- `cargo test -p arbiter_court --lib archived_persistent --target x86_64-unknown-linux-gnu`:
  1/1 passou, incluindo verificação de TTL e rent em auto-restore emulado.
- `cargo test -p arbiter_court --lib missing_and_invalid_persistent --target x86_64-unknown-linux-gnu`:
  1/1 passou. Esses testes não executam um procedimento on-chain de restore.

### Resultados registrados anteriormente

O estado informado para esta revisão registra integração Rust 27/27, Vitest
215/215 e Playwright 21/21. Não foram repetidos nesta continuação; anexar os logs
correspondentes antes de tratar esses números como evidência auditável:
**[VERIFICAR]**. Evidências de CI remoto e atividade on-chain permanecem separadas;
nenhuma transação foi autorizada nesta preparação.

Comandos frontend disponíveis: `npm --prefix app run lint`,
`npm --prefix app run build`, `npm --prefix app run test:run` e
`npm --prefix app run test:e2e`.

## SHA-256 dos arquivos de referência

Hashes do snapshot local; não substituem commit limpo nem assinatura de release.

| Arquivo | SHA-256 |
|---|---|
| `Cargo.lock` | `fe9ffd39d05ff04a69c9bcd403800e8c2baeb8dfb5a271b5588fabadf7469966` |
| `app/package-lock.json` | `7fcbf26bf3ef95e2fb6e5e1900eab97bffca8b34c62421d48fb682dcaeb1b973` |
| `contracts/escrow_core/src/lib.rs` | `794f896c0ad95e4f9dd5866f4f64fe30ce3fdb00841db4fea99540b8f0a1fc64` |
| `contracts/arbiter_court/src/lib.rs` | `b0e3a33a83dbc5aabb7e8c2fb587fdc8161baeead74af4629e5216ad05f7ca89` |
| `contracts/receipt_token/src/lib.rs` | `ede3b861f6e259026625f5d454e7a1bc1f2fd6f73d9e48d307ab468fd5ba2ba5` |
| `contracts/reputation/src/lib.rs` | `d69ec21a173ffa975ffe91937ded98cfafd7c421ef3472a205835de24be935ea` |
| `tests/integration.rs` | `56876fd1a46078d737305d93b4f4655db90386d2a2e9b9f214455907327dffdf` |
| `tests/property_tests.rs` | `f354c2b7cf750227c8f646728250fa3a5527cd237adca74df48eabb9e6b401ea` |
| `fuzz/fuzz_targets/fuzz_arbiter_invariants.rs` | `7a36bdc63a34e4470374797c3d3a6b8773cabf4d141ae604a6b54b72ebc82314` |
| `fuzz/fuzz_targets/fuzz_escrow_invariants.rs` | `8b8ec11f0fb96fc9bdcf9ef7c6f0de464840ff925fc4ee8dfe72df80e0a3bd39` |
| `fuzz/fuzz_targets/fuzz_receipt_token_invariants.rs` | `57e6026cb84c7444ef0aebcc39e06a2b0d5a4cdd4306820bf0a4e1becdc88df1` |
| `fuzz/fuzz_targets/fuzz_reputation_invariants.rs` | `ab51af658e0ed3cbf6e13573b5f54b06a45e60445ad4f7adf4aaf1dc301a4365` |
| `app/src/lib/ProductionWalletProvider.tsx` | `bfa65e6cd9749b1b739c23891f3290374065b62b7ffda7c62b133d3c721da3ea` |
| `app/src/lib/contracts.flows.test.ts` | `5b4da968316e251f9d400ffff95ff95d9bbdf150a7ac7116a4bd35f4cb55bf10` |
| `app/indexer/recovery.test.mjs` | `8773fd5010b262769d4999ef5f39f32e559d5413369a569ddb1c81e9b064973c` |
| `.github/workflows/ci.yml` | `43abfd10f3370b42b6e25c4cede3784af82f445ba66b7d85b416f431d1477171` |
| `.github/workflows/deploy-testnet.yml` | `8473ea98a39dc7c190d88c3870b50a3e381a0a4c1368d05483bded8df4f14baa` |
| `.cargo/audit.toml` | `e2e1f96d4f00c1079f26c290447af45872ad32a04386de5896c47fbd66b4e3a6` |
| `deny.toml` | `3628d7da38821133bb5525da27770669439592660f54a4c0c386b9a27edd7c46` |
| `.gitleaks.toml` | `c29c19aa77d2467a6148542596f9abe3278512669c774ef39bdf8d3d0048d9bf` |
| `docs/SECURITY_REVIEW.md` | `94b631039493efb9c6c187ce2c05d1719ed060045bfea1d635dedec25711d70b` |
| `docs/COMPOSABILITY_RISKS.md` | `9a9d18bcf862adabb0d8313d61a0ce8d6ff6d26eeafb3102adc53989e6fa997f` |
| `docs/FUTURENET_EVIDENCE.md` | `9ac1075f956702296d6c95475bc1eef692a1c23e109910e9f9f30c0a0719cbae` |
| `docs/FUTURENET_RUNBOOK.md` | `9d1aa9dd6961b6a89918f6c8f445b45f5b96df4f5e376a21a6d65c30a9ad286b` |

## Pendências antes do envio externo

- **[VERIFICAR]** anexar logs dos testes anteriores e acordar o escopo exato.
- **[VERIFICAR]** congelar uma revisão limpa, confirmar hashes e repetir nela os
  comandos acordados com o auditor.
- A auditoria independente continua pendente; este pacote não a substitui.
