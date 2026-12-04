# Mandacaru — revisão de segurança

> **Versão:** 1.0 — 2026-12-03
> **Escopo:** revisão defensiva baseada nos registros fornecidos.
> **Não é:** auditoria independente, certificação ou garantia de segurança.

## Resumo

O Mandacaru é um protótipo de escrow e arbitragem com quatro contratos Soroban. Há testes unitários, de integração, propriedades, fuzzing e testes de frontend registrados. A reprodução dos WASMs do commit público e a comparação com os hashes on-chain foram verificadas, mas faltam CI remoto verde, validação com carteiras reais e auditoria externa.

**Decisão:** não liberar para fundos reais nem mainnet até fechar os bloqueios deste documento.

## Ativos e objetivos de segurança

Ativos principais:

- fundos mantidos pelo escrow;
- integridade e terminalidade dos deals;
- elegibilidade e execução da decisão arbitral;
- configuração administrativa e wiring;
- estado persistente e disponibilidade por TTL;
- transações assinadas pelo usuário;
- descoberta e apresentação correta de deals/casos na UI.

Objetivos:

- impedir liquidação duplicada ou não autorizada;
- preservar o valor devido conforme as regras econômicas;
- tornar claras as ações e consequências ao usuário;
- evitar que falhas do indexador sejam apresentadas como ausência de dados;
- recuperar estado arquivado de forma testável e operacional.

## Fronteiras de confiança

| Fronteira | Confiança/dependência | Risco |
|---|---|---|
| Carteira ↔ frontend | Carteira, assinatura e conta selecionada | Assinatura inesperada, conta/rede divergente |
| Frontend ↔ RPC/Horizon | Disponibilidade, retenção, consistência | Confirmação incerta, eventos ausentes, estado atrasado |
| Escrow ↔ tribunal | Chamadas entre contratos e autorização | Falha de integração ou bloqueio de liquidação |
| Contrato ↔ token | Token allowlisted | Semântica, decimais e disponibilidade do token |
| Admin ↔ contratos | Conta administrativa | Comprometimento de chave e mudanças privilegiadas |
| Indexador ↔ UI | Banco local e cobertura de eventos | Descoberta incompleta ou desatualizada |

## Achados priorizados

| ID | Severidade | Achado | Evidência disponível | Mitigação/critério de saída |
|---|---|---|---|---|
| S-01 | Crítica para release | Sem auditoria independente | Pendente nos documentos | Auditoria externa do código, configuração e fluxos; corrigir e retestar achados |
| S-02 | Alta | Fluxos completos com carteira real não validados | E2E usa mocks | Executar create/fund/deliver/release, disputa e expiração em Futurenet com duas partes e evidências |
| S-03 | Alta | Correspondência entre fonte e WASM | Build público do commit `fd0418e6fceceeac0a67d099d03bc001dd524480` reproduzido; hashes dos quatro `contract fetch` coincidem com o manifest | Evidência cobre artefatos e hashes; não valida fluxos, configuração administrativa ou migração |
| S-04 | Alta | Risco operacional de TTL, arquivo e restore | Testes offline não demonstram disponibilidade em rede | Testes de ledger, restore, custo, falhas e runbook; definir monitoramento |
| S-05 | Alta | Administração efetiva depende da conta Stellar | `AdminConfig` não impõe threshold | Configurar multisig real na conta, verificar limiares e testar chamadas privilegiadas |
| S-06 | Média | Wiring não idempotente | Documentado | Procedimento manual com inspeção por hook e bloqueio de repetição automática |
| S-07 | Média | Arbitragem concentrada/determinística | Um árbitro consta em registros anteriores; estado atual deve ser evidenciado | Validar geração atual; documentar seleção, conflito de interesse e fallback |
| S-08 | Média | Indexador sujeito a cobertura parcial | Retenção, início tardio e lacunas documentados | Exibir cobertura, origem e atraso; oferecer consulta direta; monitorar checkpoints |
| S-09 | Média | Recibos não provam custódia | Agregam unidades brutas e não identificam token | Rotular como recibos históricos; não usar como prova de reservas ou saldo custodiado |
| S-10 | Média | Dependências e supply chain | `cargo audit --deny warnings` e `cargo deny check` passaram localmente com exceções transitivas configuradas; `pin-project-lite` atualizado para `0.2.19`. Gitleaks redigido no commit do run `47058668192` não encontrou achados após allowlist restrita a endereços públicos Stellar; o CI remoto segue falho e não foi reexecutado. Logs/SARIF do Secret Scan não foram acessados. | CI remoto verde; revisar exceções transitivas e supply chain, sem tratar build ou scan local como auditoria independente |

## Threat model resumido

### Atacantes e falhas considerados

- usuário tentando agir sem autorização;
- comprador/vendedor malicioso ou em conluio;
- árbitro parcial, indisponível ou comprometido;
- admin comprometido;
- token com comportamento incompatível;
- RPC/indexador atrasado ou incompleto;
- erro de rede, expiração ou restore;
- frontend/carteira apresentando conta ou rede divergente;
- dependência comprometida.

### Controles existentes ou registrados

- verificações de autorização e matriz de testes;
- estados terminais e testes contra ações repetidas;
- allowlist de tokens;
- simulação, preparação e comparação do corpo XDR antes do envio;
- mocks isolados nos E2E;
- limites de cobertura do indexador expostos na documentação.

Esses controles precisam ser confirmados no commit efetivamente implantado e não substituem auditoria.

## Quality gates antes de release

- [x] Build dos quatro WASMs reproduzível a partir de commit público.
- [x] Hashes comparados com os implantados.
- [ ] Testes Rust, propriedades, fuzz e integração em CI remoto.
- [ ] Auditoria de dependências atual, secret scan e SBOM.
- [ ] Matriz negativa de autorização validada sem `mock_all_auths` mascarar falhas.
- [ ] Testes com carteiras reais em rede de teste.
- [ ] Cenários de reorg/timeout, falha de RPC, transação pendente e confirmação incerta.
- [ ] Testes de TTL, arquivo, restauração e operação prolongada.
- [ ] Multisig efetiva da conta administrativa confirmada.
- [ ] Auditoria externa concluída e achados críticos/altos resolvidos.
- [ ] Plano de incidente e comunicação revisados.

## Fase 4 — escopo e revisão local (2026-12-04)

Este registro delimita a revisão de contexto e as verificações locais; não é
auditoria independente nem afirma segurança. O escopo cobre fundos e estado do
escrow, casos e hashes de evidência, recibos/reputação, chamadas entre os quatro
contratos, autorização de carteira, RPC/Horizon, indexador opcional e a cadeia
de build/deploy.

### Administração observada

Leituras read-only dos quatro contract instances em Futurenet mostraram o mesmo
endereço `admin` (`GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ`) e
`AdminConfig` com um signer e threshold 1 em cada contrato. A consulta
read-only do Horizon para essa conta retornou um signer de peso 1 e thresholds
low/medium/high `0/0/0`. O ledger `latest` observado como contexto foi
sequence `145667`, protocolo 30, hash
`b804dcf87a068ac87f7bd8c13f67839cd27d8cb24a1133cc21daf1dd8841b9ab`; não se
atribui essa sequence individualmente às leituras. No código, os helpers
`check_admin_auth` dos quatro contratos chamam `require_auth` no endereço
legado `admin`; `AdminConfig.signers/threshold` não substituem essa checagem.
Esses dados não comprovam uma multisig operacional, e nenhuma transação foi
enviada.

### Frontend e supply chain

- O frontend está em `stellar-wallet-kit 2.0.3`, `@stellar/stellar-sdk 16.4.1`,
  React/ReactDOM `19.2.3`, Vitest/`@vitest/ui` `4.1.12`. O kit atual expõe
  Freighter e Albedo; WalletConnect/LOBSTR foram removidos da configuração e
  não são suportados nesta versão.
- Build, lint, Vitest (215 testes) e Playwright (21 testes) passaram localmente.
  Os E2E usam mocks e não validam assinatura real. O build emitiu aviso de
  import dinâmico ineficaz em `DisputeFlow`.
- `npm audit --audit-level=high` terminou com zero vulnerabilidades após a
  atualização. `cargo audit --deny warnings` passou; `cargo deny check` passou
  com avisos de 12 ignores de advisory não encontrados no lockfile.
- O Node padrão é `20.20.2`, abaixo do requisito de Node 22+; com Node
  `22.23.5`, build e lint passaram, Vitest passou 215/215, Playwright 21/21
  com mocks e o indexador 19/19 em 2026-12-04. Logs dessa execução estão na
  pasta de evidências da sessão; resultados anteriores sem logs completos
  anexados permanecem **[VERIFICAR]**.
- As actions do workflow usam tags (`@v4`, `@v2`, `@v7`, `@next`) e o workflow
  de deploy instala `@caatinga/cli@latest`. A revisão remota não foi repetida:
  isso exige push, que continua proibido. Logs/SARIF de Secret Scan não foram
  acessados.

### Escopo ainda pendente

Auditoria independente, chamadas com carteiras reais, verificação do threshold
da conta administrativa em configuração autorizada, compatibilidade do token,
restore/arquivo em rede e reprodução do workflow remoto permanecem pendentes.
Build, lint, cobertura e `npm audit` não fecham esses itens nem constituem
declaração de segurança.

## Bloqueio de mainnet

Mainnet deve permanecer bloqueada até S-01 a S-05 serem fechados, os quality gates serem aprovados e o responsável técnico aceitar formalmente os riscos residuais.
