# Mandacaru — análise técnica consolidada

> **Data:** 2026-12-03  
> **Status recomendado:** protótipo em Futurenet. Não autorizado para mainnet.  
> **Escopo:** análise baseada no README, STATUS, plano de conclusão e demais
> registros fornecidos, além da página pública do repositório consultada.
> Esta análise não substitui revisão direta de cada linha de código, auditoria
> independente ou verificação on-chain reproduzível.

## Resumo executivo

Mandacaru é uma aplicação de escrow com arbitragem na Stellar, composta por
contratos Soroban, frontend React e indexador opcional.

A proposta e a decomposição do sistema são coerentes para um protótipo. Há
evidências registradas de desenvolvimento e validação local: testes Rust,
Vitest, Playwright, testes do indexador, lint, build e Clippy. Os documentos
também registram uma nova geração de contratos implantada na Futurenet em
2026-12-03.

Ainda existem bloqueios para declarar o sistema operacional de ponta a ponta:

- há fetch read-only dos quatro WASMs nos IDs Futurenet, com hashes
  correspondentes ao manifest e ao build do commit público
  `fd0418e6fceceeac0a67d099d03bc001dd524480`, e getters registrados para a
  configuração atual; `ctg status` e smoke de quatro leituras `version()`
  passaram e foram registrados em `docs/DEPLOY.md`; faltam logs brutos completos
  dos getters e smoke de negócio;
- fluxos com carteiras reais e transações confirmadas continuam pendentes;
- `HEAD` local coincide com o commit público e fontes/manifests/Cargo
  relevantes estavam limpos, embora o worktree contenha alterações documentais;
- auditoria externa, validação de TTL/restauração e configuração operacional
  de multisig não estão concluídas;
- não há migração de deals, casos ou reputação da geração anterior.

**Conclusão:** tratar o projeto como protótipo de testnet. Não usar fundos reais
nem anunciar prontidão para mainnet.

## O que está correto ou bem encaminhado

### Arquitetura e escopo

- A separação entre `escrow_core`, `arbiter_court`, `receipt_token` e
  `reputation` torna as responsabilidades identificáveis.
- O frontend conversa com Soroban RPC e a camada de descoberta pode usar um
  indexador opcional.
- A documentação distingue descoberta de dados pelo indexador da leitura do
  estado atual no RPC.
- A documentação alerta que dados ausentes do índice não provam que um deal
  ou caso não existe.
- O ciclo de vida do deal, a disputa e as permissões por ação estão descritos
  com diagramas úteis.
- O projeto distingue teste com mocks de validação com carteira e rede reais.

### Engenharia e QA

Os registros fornecidos relatam validações locais em 2026-12-03:

- 101 testes Rust passaram e 1 foi ignorado;
- 215 testes Vitest passaram;
- 21 testes Playwright Chromium passaram;
- 17 testes do indexador passaram;
- build, lint, formatação e Clippy passaram;
- `ctg build` compilou os contratos.

Esses resultados são evidência útil de qualidade local, desde que permaneçam
identificados como **validação local**, com branch/commit e comandos
registrados. Eles não comprovam execução de CI remoto nem equivalência com os
WASM implantados.

### Transparência sobre limitações

É correto documentar que:

- recibos agregados não comprovam custódia ou solvência;
- o indexador tem limites de retenção e pode ter lacunas;
- SQLite é experimental no contexto descrito;
- testes com RPC mockado não validam uma transação real;
- `AdminConfig` não impõe, por si só, um threshold de multisig;
- a revisão automatizada não substitui auditoria independente.

## O que está errado, inconsistente ou precisa de evidência

### 1. Evidência on-chain em 2026-12-03

Há fetch read-only dos quatro WASMs nos IDs Futurenet, com hashes
correspondentes ao manifest e ao build do commit público
`fd0418e6fceceeac0a67d099d03bc001dd524480`. Os getters registrados em
`docs/DEPLOY.md` confirmam versões, metadata de `receipt_token`, XLM SAC
allowed e decimals, fee, pause, lock/wiring e arbiter. `ctg status` confirmou
quatro contratos deployed/bindings `fresh`, e o smoke passou em quatro leituras
`version()`. Os resultados estão registrados em `docs/DEPLOY.md`; faltam logs
brutos completos de getters e smoke de negócio.

**Limite:** não há prova de business flow, uso de carteira real, migração,
multisig ou autorização administrativa. Não atribuir esses resultados a um
ledger individual quando as consultas não o informam.

### 2. Hashes, commit e reprodutibilidade

O fetch read-only dos quatro WASMs nos IDs Futurenet corresponde aos hashes do
manifest e aos do build do commit público imutável
`fd0418e6fceceeac0a67d099d03bc001dd524480`. Isso sustenta a equivalência dos
quatro artefatos desse build com os WASMs obtidos da rede. `HEAD` local
coincide com o commit público e os fontes/manifests/Cargo relevantes estavam
limpos, apesar de alterações documentais. A correspondência não valida fluxos
de negócio ou operação administrativa.

**Limite atual:** a equivalência de artefatos está demonstrada; prontidão
operacional, autorização administrativa e fluxos completos permanecem
pendentes.

### 3. Fluxos reais não foram comprovados

O happy path Playwright usa mocks. O próprio README informa que os fluxos com
carteira real permanecem pendentes.

**Correção recomendada:** classificar os fluxos como “implementados na UI” ou
“testados com mocks”, não como “validados on-chain”. Validar separadamente:

- create → fund → deliver → release;
- cancelamento e expiração;
- disputa, envio de evidências, decisão e expiração do caso;
- leitura dos eventos e atualização da interface após confirmação.

### 4. TTL, armazenamento e restauração

Os documentos descrevem margens locais de TTL como estimativas, não garantias,
e indicam que custos, arquivo e restauração ainda precisam ser demonstrados
em rede.

**Correção recomendada:** não declarar disponibilidade temporal garantida.
Documentar e testar em testnet o ciclo completo de extensão, arquivamento,
restore, falha de restore e recuperação operacional, incluindo custos e
procedimentos.

### 5. Administração e multisig

O STATUS afirma que `AdminConfig` não impõe threshold; a multisig depende da
configuração da conta Stellar e ainda precisa ser configurada e verificada.

**Correção recomendada:** não chamar a configuração atual de “multisig” sem
prova da configuração efetiva da conta. Antes de qualquer piloto com valor,
definir signatários, threshold, processo de recuperação e responsabilidades
operacionais.

### 6. Continuidade e migração

A geração anterior permanece separada e nenhum dado foi migrado.

**Correção recomendada:** tratar a nova geração como um sistema sem migração
automática. Criar um plano explícito de reconciliação para deals, casos,
reputação, recibos, eventos e links antigos. Não sugerir que compatibilidade de
leitura dentro de um contrato equivale à migração entre gerações.

### 7. Acessibilidade e UX

O README classifica a acessibilidade como parcial, enquanto documentos
anteriores mencionam auditoria WCAG AA. A validação atual deve prevalecer e
deixar claro o que foi realmente auditado.

**Correção recomendada:** registrar a acessibilidade como parcial até existir
uma avaliação documentada por fluxo, teclado, leitor de tela, contraste e
dispositivos móveis.

### 8. Auditoria e mainnet

Auditoria externa, CI remoto atual, carteira real, recuperação de TTL e
aprovação formal de mainnet permanecem pendentes.

**Correção recomendada:** preservar a classificação de protótipo e os bloqueios
de mainnet. Testes, builds e smoke não são substitutos de auditoria nem de
aprovação operacional.

## Matriz resumida

| Área | Estado baseado nos documentos | Próxima evidência necessária |
|---|---|---|
| Contratos | Quatro WASMs e checkout relevante correspondem ao build público do commit identificado | Validar fluxos e comportamento com carteiras reais |
| Deploy Futurenet | Fetch read-only, status (4 deployed/fresh) e smoke (4 leituras) registrados | Logs brutos completos de getters e smoke de negócio |
| Frontend | Fluxos implementados; parte coberta por mocks | Testes com carteiras reais e transações confirmadas |
| Indexador | Implementado como opção | Retenção, lacunas, reconstrução e operação |
| TTL/restore | Lógica e estimativas documentadas | Teste real de arquivo, extensão e restauração |
| Admin/multisig | Limitação reconhecida | Configuração de conta verificada e processo operacional |
| Migração | Não realizada | Plano e reconciliação por tipo de dado |
| Segurança | Checklist e análise disponíveis | Auditoria independente e remediações |
| Mainnet | Não autorizada | Go/no-go formal após os bloqueios |

## Plano prioritário

1. **Completar o registro do deploy:** preservar saída integral de `ctg
   status`, smoke e getters, com rede, horário, ledger, IDs e hashes.
2. **Registrar a proveniência local:** verificar e documentar se o checkout
   de trabalho corresponde ao commit público identificado.
3. **Validar funções reais em Futurenet:** executar os fluxos críticos com
   carteiras reais e registrar hashes/transações.
4. **Testar TTL e recuperação:** demonstrar extensão, archive, restore,
   recuperação e custos.
5. **Concluir segurança operacional:** verificar multisig, executar CI remoto,
   auditoria atual de dependências e auditoria externa.
6. **Manter mainnet bloqueada** até aprovação formal de todos os critérios.

## Decisão

**GO:** continuar o desenvolvimento e testes em Futurenet.

**NO-GO:** mainnet, fundos reais, alegações de auditoria ou de fluxo completo
validado enquanto os bloqueios acima permanecerem abertos.## Classificação das afirmações e evidências

Esta análise separa três categorias:

1. **Fatos observados nesta análise:** resultados para os quais há artefato
   primário disponível, como log completo, hash de transação ou saída de
   ferramenta com contexto suficiente para identificar rede, ledger e
   contratos.
2. **Registros documentais:** afirmações presentes em README, STATUS, planos
   ou relatórios, mas sem os artefatos primários correspondentes anexados.
   Devem ser citadas como “registradas nos documentos do projeto”, não como
   verificação independente.
3. **Itens sem evidência verificável:** afirmações contraditórias, incompletas
   ou não reproduzidas. Permanecem pendentes até serem sustentadas por
   evidência datada e revisável.

### Deploy Futurenet de 2026-12-03

Há evidência de fetch read-only dos quatro WASMs nos IDs Futurenet, com hashes
correspondentes ao manifest e ao build do commit público
`fd0418e6fceceeac0a67d099d03bc001dd524480`. Os getters atuais registrados em
`docs/DEPLOY.md` confirmam versões, metadata de `receipt_token`, XLM SAC
allowed e decimals, fee, pause, lock/wiring e arbiter. Para hashes,
timestamps/ledgers e comandos, consultar `docs/DEPLOY.md`.

Os resultados de `ctg status` e smoke de versão estão em `docs/DEPLOY.md`;
logs brutos completos de getters ainda não estão disponíveis. Esta evidência
não prova business flow, carteira real, migração, multisig ou autorização.
`HEAD` local coincide com o commit público reproduzido e os arquivos
relevantes estavam limpos. Não inferir um ledger individual para consultas que
não o informam.

### Validações locais

As contagens de testes e os resultados de build, lint, fmt e Clippy reportados
para 2026-12-03 são **resultados locais registrados**. Não são evidência de
CI remoto nem de transações reais. E2E com RPC mockado não comprova execução
ou estado on-chain.

Nesta revisão local foram reexecutados: 101 testes Rust aprovados e 1
ignorado; 215 Vitest; 21 Playwright Chromium; 17 testes Node do indexador
(duas execuções consecutivas); `ctg build`, build e lint frontend, fmt e
Clippy offline. O build Vite ainda avisa sobre chunk acima de 500 kB e import
dinâmico ineficaz; Node avisa que SQLite é experimental. Essas validações não
representam CI remoto, transações reais ou confirmação on-chain.

### Equivalência entre fonte e artefatos implantados

O fetch read-only dos quatro WASMs nos IDs Futurenet corresponde ao manifest
e ao build do commit público `fd0418e6fceceeac0a67d099d03bc001dd524480`.
Essa equivalência dos artefatos está demonstrada. `HEAD` local coincide com
esse commit e os fontes/manifests/Cargo relevantes estavam limpos, apesar de
alterações documentais no worktree.
