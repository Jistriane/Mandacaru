# Mandacaru — plano de conclusão e evolução

> **Data:** 2026-12-03  
> **Estado:** protótipo em Futurenet. Mainnet não autorizada.

## Princípios

- Separar testes locais, CI remoto, evidência on-chain e validação com usuário.
- Não declarar segurança com base apenas em compilação ou cobertura.
- Não migrar dados nem trocar a UI de geração sem plano de reconciliação.
- Não usar fundos reais antes de auditoria independente e aprovação formal.
- Cada etapa tem critérios de saída verificáveis.

## Fase 0 — Reconciliar evidências e documentação

**Objetivo:** estabelecer uma fonte de verdade operacional para a geração atual.

Tarefas:
- [x] reconciliar divergência sobre consulta on-chain de 2026-12-03: hashes dos 4 contratos e getters read-only reconciliados; `ctg status` confirmou quatro deployed/bindings `fresh` e smoke passou quatro leituras `version()`; log original ignorado pelo Git, com cópia integral não ignorada; smoke de negócio on-chain pendente;
- [x] preservados log agregado e 11 recortes de getters Futurenet `--send=no` e executado smoke local de negócio sem transação; `docs/FUTURENET_EVIDENCE.md` registra Rust escrow 26/26, arbiter 17/17, Clippy, app lint/build e flow Vitest 10/10; não é evidência on-chain.
- [BLOQUEADO: responsável [VERIFICAR] | destrava com: identificação do responsável pela execução] registrar rede, horário, ledger, transações e responsável (Futurenet; getters simulados entre `2026-12-04T03:45:55Z` e `03:46:18Z`, 0 transações; ledger `145914`, protocolo 30, hash `b78ed1dd7bef0c74e8444cb9f363bdfcfb84816373c141205e83fdcca5537481`, closeTime `03:46:27Z` observado às `03:46:31Z`; invocações não atribuídas individualmente a esse ledger);
- [x] (chat) fila local classificada, bloqueios e condições de desbloqueio registrados; Node 22: build, lint e teste de fluxos 10/10 passaram;
- [x] (chat) modelo reutilizável de registro preparado em `docs/FUTURENET_EVIDENCE.md`, com responsável [VERIFICAR] sem nome preenchido;
- [x] (chat) log ignorado por `.git/info/exclude:16` (`*.log`); proposta de exceção específica ou cópia com outra extensão registrada em `docs/AUDIT_HANDOFF.md`, sem alterar `.gitignore` nem versionar;
- [x] (chat) log agregado integral preservado byte a byte e 11 recortes de getters em `docs/evidencias/`, incluindo tentativa falha e retry; 12 SHA-256 conferidos e arquivos não ignorados pelo Git; build/lint e Vitest locais Node 22 passaram;
- [x] (chat) README, docs de evidência, segurança e frontend alinhados aos testes Node 22; logs anteriores sem prova permanecem [VERIFICAR]; original ignorado preservado em cópia `.txt` não ignorada;
- [x] registrar commit, toolchain e hashes dos WASMs: reprodução pública do commit `fd0418e6fceceeac0a67d099d03bc001dd524480`, `rustc 1.100.0`/Stellar CLI 28.0.0; quatro hashes no manifest reproduzidos. `HEAD` local coincide com esse commit; fontes dos contratos, `Cargo.toml`, `Cargo.lock` e manifest não tinham alterações locais;
- [x] separar claramente evidências atuais de histórico.
- [x] (chat) preparar smoke local sem transação: `cargo test -p mandacaru-integration-tests --test integration test_happy_path_create_fund_deliver_release --target x86_64-unknown-linux-gnu` passou 1/1; Futurenet permanece só com smoke read-only; lacunas on-chain [VERIFICAR].

**Saída:** documentação consistente e reproduzível; nenhuma afirmação de verificação sem artefato correspondente.

## Fase 1 — Reprodutibilidade e CI

Tarefas:
- [x] fixar toolchain e dependências: `rust-toolchain.toml` fixa Rust 1.100.0, alinhado ao CI; lockfiles existentes; fmt, Clippy, testes e build passaram com `rustc 1.100.0`;
- [x] buildar os quatro WASMs a partir de commit público: o build reproduzível
      no commit público `fd0418e6fceceeac0a67d099d03bc001dd524480` passou e os
      quatro SHA256 coincidiram com `caatinga.artifacts.json` desse commit. Isso
      não comprova igualdade com deploy on-chain;
- [x] comparar hashes com a geração implantada: os fetches read-only das quatro instâncias coincidem com o manifest/build público, sem sequence individual por fetch; ledger `136402` foi um ponto anterior, `139553` um ponto intermediário e `139909` o mais recente observado em `2026-12-03T19:26:05Z`, sem atribuir nenhum deles a cada fetch;
- [BLOQUEADO: reteste remoto exige push não autorizado | destrava com: autorização para commit e push da revisão] executar CI remoto na revisão atual (run `47058668192` SHA `fd0418e`: audit falhou por `paste` unmaintained, `heapless` RUSTSEC-2026-0575 e `pin-project-lite` yanked; property passou e fuzz falhou em `lock_wiring`; secret scan acusou 5 falsos positivos de endereços públicos `C...`; localmente audit/property e 4 fuzz targets passaram e Gitleaks com allowlist pública ficou 0; `47058665743` deploy falhou sem jobs/artefatos listados, `ctg doctor` local passou);
- [x] executar auditoria atual de dependências e gerar SBOM (`cargo audit --deny warnings` passou com DB atualizado (1597 advisories) após atualizar `pin-project-lite` de 0.2.18 para 0.2.19; `cargo deny check` passou com avisos não bloqueantes de exceções sem advisory correspondente; seis SBOMs CycloneDX JSON gerados e validados; workflow corrigido; CI remoto não foi reexecutado);
- [BLOQUEADO: download dos ZIPs retornou 401 | destrava com: autenticação e acesso seguro aos artefatos antes da expiração] preservar logs e artefatos do workflow (logs Rust Checks e Property & Fuzz preservados em `session-state/.../files/ci-evidence/`; API confirmou artefatos seguros WASM `15696931337` e frontend `15696875822`, disponíveis até 2026-12-10; tentativa de download direto falhou HTTP 401, sem arquivos parciais; não baixar SARIF `15696965257` nem acessar logs Secret Scan; run deploy sem artefatos [VERIFICAR]).
- [x] (chat) workflow local conferido: `cargo audit --deny warnings` e `cargo deny check` passaram; ignores incluem `paste` e `RUSTSEC-2026-0575`; adicionado `yanked = "deny"` e o lock atual passou; fuzz enumera 4 targets e percorre-os com timeout 420s, com chamadas `lock_wiring` nos targets arbiter/escrow; Gitleaks usa allowlist de endereços Stellar `C...`; falhas do CI remoto `47058668192` não foram repetidas sem push;
- [x] (chat) Node padrão `20.20.2`; com Node `22.23.5`, build/lint passaram, Vitest 215/215, Playwright mockado padrão 21/21 e isolado 7/7, indexador 19/19; repetidos em 2026-12-04 após 02:49 -03:00, logs em `session-state/.../files/ci-evidence/node22-*-20261204-0249.log`;
- [x] (chat) `.nvmrc` e `engines` estavam ausentes; workflows fixam major 22; proposta registrada e posteriormente aplicada conforme etapa seguinte;
- [x] (chat) `.nvmrc` 22, `engines.node >=22` e lockfile sincronizado; Node 22.23.5: build/lint, Vitest 215/215, Playwright mockado 21/21 + 7/7 e indexador 19/19 passaram; CI remoto pendente;
- [x] (chat) frontend `127.0.0.1:5173` e indexador `127.0.0.1:8787` iniciados; frontend, status e proxy HTTP 200; índice Futurenet parcial por retenção (origem conservadora 1); Node 22 build/lint e teste local 10/10 passaram; sem deploy ou transações;
- [x] (chat) workflow mantém audit/Gitleaks corrigidos; retenção segura WASM/frontend ampliada para 30 dias e fuzz tem timeout 420s/alvo (corpus local lento); YAML parse e `git diff --check` passaram; sem deploy/CI remoto.

**Saída:** CI remoto verde, hashes reconciliados ou divergência explicada e aceita formalmente.

## Fase 2 — Validação funcional em Futurenet

Tarefas:
- [x] confirmação somente leitura Futurenet: os quatro `contract read` mostram o admin `GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ` e `AdminConfig` com 1 signer/threshold 1; Horizon do admin mostra 1 signer de peso 1 e thresholds low/med/high 0/0/0. Os contratos continuam usando `admin.require_auth()` (padrão legado); leitura não prova governança segura, nenhuma transação.
- [x] configuração observada por getters read-only em Futurenet: XLM SAC `CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT` permitido (`true`), `decimals=7` e `receipt_token` `decimals=18`; quatro `contract fetch` read-only coincidem com os hashes do manifest; nenhuma transação. Isso não comprova fluxo real nem permissão de carteira;
- [BLOQUEADO: transações Futurenet não autorizadas | destrava com: autorização de transações e carteiras reais] executar create → fund → deliver → release; apenas regressões locais aprovadas.
- [BLOQUEADO: transações Futurenet não autorizadas | destrava com: autorização de transações] testar cancelamento e expiração on-chain; cobertura local executada.
- [BLOQUEADO: transações Futurenet não autorizadas | destrava com: autorização de transações] testar disputa, evidências, decisão e expiração do caso on-chain; cobertura local executada.
- [BLOQUEADO: falta execução on-chain autorizada | destrava com: autorização e execução dos fluxos com carteira real] validar eventos, estado e apresentação no frontend; cobertura de mocks/local não valida rede.
- [BLOQUEADO: sem evidência de transações/rede | destrava com: execução autorizada e registro dos fluxos e falhas] documentar falhas, transações e procedimentos de recuperação; não inventar eventos nem recuperação; runbook indexador local em docs/COMPOSABILITY_RISKS.md.
- [x] (chat) regressões locais permanecem como evidência separada; roteiro preparatório dos fluxos create/fund/deliver/release, cancelamento, expiração, disputa e frontend em `docs/FUTURENET_RUNBOOK.md`; nenhuma transação executada;
- [x] (chat) smoke local documentado em `docs/FUTURENET_EVIDENCE.md`: escrow 26/26, arbiter 17/17, Clippy, app lint/build e flow Vitest 10/10; sem transações.
- [x] (chat) regressões locais sem transação: integração Rust 27/27; frontend Vitest 215/215, Playwright 21/21, lint e build passaram; sem transação on-chain.
- [x] (chat) suíte Playwright isolada de disputa passou 7/7 em Node `22.23.5`, com RPC mockado e sem transação; log em `session-state/.../files/ci-evidence/node22-playwright-isolated-20261204-0238.log`;

**Saída:** fluxos críticos confirmados on-chain, com evidências reproduzíveis e sem dados de teste confundidos com produção.

## Fase 3 — TTL, disponibilidade e operação

Tarefas:
- [x] avanço/expiração local de deals e casos testados em Soroban Env: escrow 26/26 e arbiter 17/17; avanço de ledger/TTL em Futurenet permanece [VERIFICAR], sem transação.
- [BLOQUEADO: restore e falha representativos em rede não validados | destrava com: transações Futurenet autorizadas e ensaio de restore] arquivo/TTL/extensão e auto-restore de caso emulados em `docs/COMPOSABILITY_RISKS.md`; indexer SQLite restore de cópia fechada/rejeição de DB corrompido passou 2/2 em Node 22.
- [BLOQUEADO: métricas CPU/memória zeradas e fees pagos não observados | destrava com: evidência representativa de fluxos e medições autorizadas] medir custos em cenários representativos; `create_deal` simulado com `--send=no` reportou `min_resource_fee=186013` stroops e CPU/memória `0/0` (docs/FUTURENET_EVIDENCE.md).
- [x] suíte local do indexador em Node 22: 19/19 passou, cobrindo paginação, gaps de retenção simulados, restart, reconstrução com eventos de fixture e recuperação de DB; retenção/replay histórico real em Futurenet [VERIFICAR].
- [BLOQUEADO: metas, limiares, backup e responsáveis [VERIFICAR] | destrava com: definição e aprovação operacional por responsáveis] definir SLI/SLO, alertas, runbooks, backup e resposta a incidentes; indicadores/alertas candidatos documentados em `docs/COMPOSABILITY_RISKS.md`.
- [BLOQUEADO: sem ensaio de restore/replay representativo | destrava com: autorização das transações necessárias e ensaio em rede] testar recuperação sem repetir transações perigosamente.
- [BLOQUEADO: harness local não fornece restore on-chain | destrava com: autorização de transações e definição dos parâmetros e responsáveis] (chat) harness cobriu entrada arquivada e leitura persistente ausente/inválida (2/2); parâmetros SLI/SLO e de alerta/backup/RTO/RPO listados como [VERIFICAR] em `docs/COMPOSABILITY_RISKS.md`;
- [x] (chat) lacunas locais examinadas: teste de auto-restore emulado ampliado, roteiro preparatório mantido e inventário/hashes do auditor atualizados; falha de restore e recuperação representativa permanecem bloqueadas;
- [x] (chat) cobertura local de recuperação conferida: replay/restart, rollback de checkpoint, cópia SQLite fechada e corrupção já têm testes; não identificado teste adicional que demonstre falha de restore Soroban em rede sem transação;
- [x] (chat) teste de caso persistente arquivado verificou TTL de 39.560 ledgers e rent após auto-restore emulado pelo SDK; build, Clippy e teste 1/1 passaram; restore/falha em rede não testados;
- [x] (chat) evidências locais atualizadas em docs/COMPOSABILITY_RISKS.md: TTL/arquivo simulados, suíte indexer Node 22 19/19 (replay/restart/restore local), simulação `create_deal` Futurenet `--send=no` e indicadores SLI/alerta candidatos; restore Soroban, métricas completas, limiares e responsáveis permanecem [VERIFICAR].

**Saída:** disponibilidade e recuperação demonstradas em rede de teste; custos e limites documentados.

## Fase 4 — Segurança independente

Tarefas:
- [x] threat model/escopo registrado em docs/SECURITY_REVIEW.md: ativos, fronteiras, administração, frontend, CI/dependências e lacunas; sem alegação de segurança.
- [BLOQUEADO: auditor independente e revisão congelada ausentes | destrava com: autorização, contratação e escopo/revisão aceitos] auditoria independente dos contratos e integrações.
- [x] revisão local frontend/supply chain/permissões documentada em docs/SECURITY_REVIEW.md; npm audit 0, build/lint/Vitest 215/215/Playwright 21/21 passaram; E2E mockado e Node local 20 fora do mínimo atual 22.
- [x] dependências locais atualizadas (SDK 16.4.1, wallet kit 2.0.3, Vitest 4.1.12); npm audit 0 e build/lint/Vitest 215/215/Playwright 21/21 passaram. Auditoria externa e CI remoto não substituídos.
- [BLOQUEADO: requer programa ou terceiro e divulgação não autorizada | destrava com: decisão sobre programa/revisão, autorização e participação externa] executar bug bounty ou revisão adicional conforme risco.
- [x] (chat) pacote preliminar em `docs/AUDIT_HANDOFF.md` reúne escopo, HEAD, hashes, threat model e resultados locais; árvore suja, logs anteriores [VERIFICAR] e auditoria externa continuam pendentes;
- [x] (chat) `git status` e `git diff --stat` conferidos; arquivos alterados classificados em `docs/AUDIT_HANDOFF.md`, imagens sem referência direta em docs/frontend, outros usos [VERIFICAR]; inventário conferido contra status; sem commit ou push;
- [x] (chat) quatro imagens classificadas como sobra para docs/frontend após busca sem referências fora do inventário; outros usos [VERIFICAR]; nenhuma imagem apagada; inventário em `docs/AUDIT_HANDOFF.md`;
- [x] (chat) quatro imagens preservadas e registradas como candidatas a remoção em `docs/AUDIT_HANDOFF.md`, para decisão do usuário; build/lint e teste local Node 22 passaram;
- [x] (chat) usuário decidiu manter as quatro imagens candidatas; nenhuma imagem removida;
- [x] revisão read-only registrada: admin único `GCNCDOCC...`, `AdminConfig` 1/1 em 4 contratos, Horizon 1 signer peso 1 e thresholds 0/0/0; `is_paused=false`, wiring locked. Multisig operacional e resposta a incidentes seguem [VERIFICAR].
- [x] (chat) contexto, escopo, revisão local de frontend/supply chain e limites documentados em docs/SECURITY_REVIEW.md; auditoria independente externa permanece [BLOQUEADO].

**Saída:** nenhum achado crítico/alto aberto sem aceitação formal; relatório e correções rastreáveis.

## Fase 5 — Piloto controlado em testnet

Pré-requisitos:
- fases 0–4 concluídas;
- critérios de UX e acessibilidade aprovados;
- termos, limites e elegibilidade definidos;
- processo de suporte e incidentes ativo.

Tarefas:
- [BLOQUEADO: piloto não autorizado | destrava com: autorização do piloto e definição dos limites] convidar participantes e limitar valores de teste; checklist apenas preparado.
- [BLOQUEADO: sem piloto e instrumentação validados | destrava com: piloto autorizado e instrumentação validada] acompanhar sucesso de transação, falhas, abandono e compreensão.
- [BLOQUEADO: sem piloto e casos reais de teste | destrava com: piloto autorizado e casos de teste] testar suporte, disputas e reconciliação.
- [BLOQUEADO: responsáveis e parâmetros do piloto [VERIFICAR] | destrava com: definição de responsáveis e aprovação de parâmetros] rever riscos de árbitro, token e concentração.
- [BLOQUEADO: publicação externa não autorizada; conteúdo, canal e responsáveis [VERIFICAR] | destrava com: definição do conteúdo/canal/responsáveis e autorização de publicação] publicar limitações e canal de reporte.
- [x] (chat) checklists em `docs/RELEASE_READINESS.md` ligados aos materiais preparatórios; piloto/mainnet continuam explicitamente não autorizados;
- [x] (chat) checklist de prontidão do piloto preparado em docs/RELEASE_READINESS.md; não houve convite nem início de piloto.

**Saída:** piloto encerrado com métricas observadas, incidentes analisados e decisão documentada sobre próxima fase.

## Fase 6 — Avaliação de eventual mainnet

Mainnet é uma decisão futura, não consequência automática do piloto.

Checklist:
- [BLOQUEADO: auditoria independente pendente | destrava com: auditoria externa, remediações e aprovação] auditoria e remediações aprovadas.
- [BLOQUEADO: deploy não autorizado | destrava com: autorização de deploy e verificação dos artefatos] reprodução do deploy e verificação de artefatos.
- [BLOQUEADO: custodiantes e teste operacional não definidos | destrava com: definição de custodiantes/responsabilidades e autorização das transações de teste] multisig operacional, testada e com custodiante/responsabilidades definidos.
- [BLOQUEADO: decisões de negócio [VERIFICAR] | destrava com: definição e aprovação das políticas de negócio] economia, taxa, token e política de disputa aprovadas.
- [BLOQUEADO: avaliação profissional externa pendente | destrava com: avaliação por profissionais jurídicos e de compliance] requisitos jurídicos e de compliance avaliados por profissionais qualificados.
- [BLOQUEADO: testes operacionais e responsáveis [VERIFICAR] | destrava com: definição de responsáveis e execução dos testes operacionais autorizados] monitoração, incidentes, continuidade e comunicação testados.
- [BLOQUEADO: parâmetros e aprovação formal [VERIFICAR] | destrava com: definição de limites e aprovação formal] limites de exposição e mecanismo de pausa aprovados.
- [BLOQUEADO: estratégia e evidência de continuidade [VERIFICAR] | destrava com: definição da estratégia e validação de continuidade] migração/continuidade de dados tratadas explicitamente.
- [BLOQUEADO: responsáveis e aprovações formais não registrados | destrava com: identificação e aprovação dos responsáveis técnicos e de negócio] aprovação formal de responsáveis técnicos e de negócio.
- [x] (chat) checklist de go/no-go e evidências preparado em docs/RELEASE_READINESS.md; mainnet não autorizada.

**Saída:** decisão explícita de go/no-go. Qualquer bloqueio não resolvido mantém o projeto fora de mainnet.

## Priorização imediata

1. Reconciliar os registros on-chain e publicar evidências verificáveis.
2. Reproduzir hashes a partir de commit público e executar CI remoto.
3. Validar fluxos reais, TTL/restore, multisig e auditoria independente.
