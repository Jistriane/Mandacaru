# STATUS — Mandacaru

> **Atualizado:** 2026-12-04
> **Estado:** protótipo em Futurenet. Não usar com fundos reais.

## Resumo

Os artefatos e documentos do projeto registram uma nova geração de quatro
contratos na Futurenet em 2026-12-03. A geração anterior permanece separada;
não houve migração de deals, casos ou reputação. Consulta read-only ao RPC
`https://rpc-futurenet.stellar.org` em 2026-12-03T19:26:05Z reportou latest
ledger sequence 145185, protocolo 30 e hash
`4eceaad3ab5407939524b184c7a84f4254bd07c4babe9f11d98e6ab559f65a2e`
em `2026-12-04T02:45:45Z`. Isso é apenas contexto atual: getters/fetches
não retornam sequence individual.
Quatro fetches read-only dos quatro IDs atuais, executados durante a mesma
checagem, retornaram hashes iguais aos do manifest e do build público no commit
`fd0418e6fceceeac0a67d099d03bc001dd524480` (detalhes em
`docs/DEPLOY.md`). A consulta de ledger e os fetches não informam sequence
individual para cada fetch; não se afirma que ocorreram exatamente no ledger
139909. Consultas anteriores dos quatro getters `version()` retornaram `1`;
os getters de `receipt_token` retornaram nome `Receipt`, símbolo `RCT`,
decimais `18` e `total_supply` `0`. Nenhuma transação foi enviada.

Essa correspondência de hashes verifica os bytes WASM nos IDs atuais; `HEAD`
local coincide com o commit público reproduzido e os fontes/manifests
relevantes estavam limpos. Isso não prova segurança, fluxos de negócio ou
migração. `ctg status` confirmou quatro contratos deployed/bindings `fresh` e
o smoke confirmou quatro leituras `version()`; comandos e resultados estão em
`docs/DEPLOY.md`. Smoke de negócio, logs brutos completos de getters, fluxos,
configuração/admin/multisig, carteiras reais, migração, E2E on-chain, auditoria,
TTL/restore e mainnet permanecem pendentes.

## Estado por ambiente

| Área | Estado | Limite |
|---|---|---|
| Código local | Validado em 2026-12-04 | Resultados não provam segurança nem equivalência com WASMs implantados |
| CI GitHub | Falhou — run `47058668192` | Audit falhou por avisos transitivos; property passou e fuzz de escrow falhou em `lock_wiring`; Secret Scan apontou 5 IDs públicos. Correções locais passaram; CI não reexecutado |
| Deploy-testnet | Falhou — run `47058665743` | Metadados retornaram zero jobs/artefatos; `ctg doctor` local pronto, sem deploy |
| Futurenet | Leituras read-only | Latest ledger em 2026-12-04T02:45:45Z: sequence 145185, protocolo 30, hash `4eceaad3ab5407939524b184c7a84f4254bd07c4babe9f11d98e6ab559f65a2e`; status 4 deployed/fresh e smoke 4 leituras passaram; sem sequence individual por getter/fetch |
| Getters | 4 `version()` = `1`; receipt: `Receipt`, `RCT`, 18, supply 0 | Leituras; não testam fluxos de negócio |
| Carteiras reais | Pendente | E2E executados usam mocks |
| Auditoria externa | Pendente | Revisão automatizada não substitui auditoria |
| Mainnet/uso com valor | Não autorizado | Bloqueado pelas pendências acima |

## Contratos registrados para a geração de 2026-12-03

| Contrato | Contract ID | WASM SHA-256 |
|---|---|---|
| reputation | `CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ` | `d626881be1e91e5aa5e102d4dc7ff23edfb905c9183f602a04cd6cfeb1f3229f` |
| receipt_token | `CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE` | `6ec63d149da468b05e0d8bf40aefb2af63e993eb2b540f6a479d890a3067df1c` |
| arbiter_court | `CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62` | `4b9391836685e21b8b9013eca2510e935fa5afcd752f845f69cb45b82c2b963a` |
| escrow_core | `CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3` | `17280fa56cf10142ae93a5272cf1977f03bd149fb07fdcea402e7434036f648c` |

Quatro `stellar contract fetch` read-only dos IDs atuais, executados durante
a checagem de 2026-12-03T18:56:22Z, retornaram esses mesmos hashes, iguais aos
do manifest e do build público no commit
`fd0418e6fceceeac0a67d099d03bc001dd524480` (detalhes em `docs/DEPLOY.md`).
Na checagem histórica de 2026-12-03, o latest ledger reportou sequence 139909,
protocolo 30 e hash `d1026dbacf7fb848d77b28b17f54fbbc60037c9ddfc0631ec6077d12d5e32921`,
mas o RPC não retornou sequence individual para cada fetch; não se afirma que
os fetches ocorreram exatamente nessa sequence. Isso verifica os bytes WASM
nesses IDs atuais, mas não prova proveniência a partir do checkout local
dirty, segurança, fluxos de negócio ou migração.

## Validação local registrada

- Rust: 101 passaram; 1 ignorado.
- Vitest: 215/215.
- Playwright Chromium: 21/21.
- Indexador: 17/17.
- `ctg build`, build Vite, lint, `cargo fmt` e Clippy: passaram.
- Propriedades: 18 passaram; 1 ignorado. Quatro alvos fuzz terminaram execuções
  limitadas localmente sem crash (não equivalem a auditoria nem eliminam risco).
- Testes E2E usam mocks; não comprovam transações reais.
- O build Vite emite avisos de chunk grande e import dinâmico.
- Após atualizar `pin-project-lite` para `0.2.19` e alinhar exceções transitivas,
  `cargo audit --deny warnings` passou com DB atualizado (1597 advisories);
  `cargo deny check` passou com avisos de exceções não detectadas.
- Seis SBOMs CycloneDX JSON foram gerados e validados localmente; o workflow de
  geração/upload foi corrigido, mas o CI remoto ainda não foi reexecutado.
- CI run `47058668192`: audit reportou paste sem manutenção, heapless
  RUSTSEC-2026-0575 e pin-project-lite yanked; property passou, fuzz de escrow
  falhou em `lock_wiring`; Secret Scan teve cinco falsos positivos de endereços
  públicos. Gitleaks redigido passou para o commit com allowlist do formato de
  contrato público. Logs/SARIF remotos não foram acessados.
- Deploy-testnet run `47058665743` falhou; nenhum job/artefato foi listado.
  `npm run doctor` local terminou ready, com avisos de SDK 17.5.0 (último
  testado 16.0.1) e CLI 3.14.0 (latest 3.14.1); não houve deploy.

## Estado funcional e limitações

- A UI implementa criação e ações de deal, disputa, evidências, decisão e expiração conforme os limites descritos no README.
- `create_deal` registra o deal; a custódia inicia em `fund`.
- Recibos são históricos, agregados e não comprovam custódia.
- O indexador é opcional, pode ter lacunas e não recupera eventos fora da retenção.
- `ctg wire` não é idempotente após a aplicação dos locks.
- `AdminConfig` armazena configuração, mas não impõe um threshold; a segurança administrativa depende da conta Stellar.
- Migração entre gerações não foi feita nem testada.

## Pendências bloqueadoras

1. **Evidência operacional:** `ctg status` e smoke de quatro getters `version()` registrados em `docs/DEPLOY.md`; anexar logs brutos completos dos getters e executar smoke de negócio.
2. **Configuração e admin:** verificar configuração atual e multisig/conta administrativa.
3. **Carteiras reais e E2E on-chain:** validar fluxos de negócio com carteiras distintas.
4. **Migração:** planejar e testar migração de deals, casos e reputação entre gerações.
5. **TTL e recuperação:** validar avanço de ledger, arquivo/restauração, custos e runbook.
6. **Auditoria externa:** concluir revisão independente antes de qualquer uso com valor.
7. **CI:** corrigir e reexecutar os checks falhos; não inferir detalhes da saída do Secret Scan.
8. **Mainnet:** não autorizada até concluir as pendências.

## Histórico

As gerações anteriores permanecem em `caatinga.artifacts.json` e
`docs/DEPLOY.md`, conforme os registros do repositório. Não devem ser
confundidas com os IDs registrados para 2026-12-03; nenhum dado foi migrado.

## Critérios de frontend e aceite

[MANDACARU-FRONTEND.md](MANDACARU-FRONTEND.md) é a referência de aceite.
Associe cada requisito a evidência e identifique o tipo de validação.
Testes com mocks não comprovam comportamento on-chain; não declarar WCAG AA
sem auditoria de acessibilidade documentada.
