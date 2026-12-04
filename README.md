# Mandacaru

Aplicação experimental de escrow com arbitragem na Stellar, construída com contratos Soroban, frontend React e indexador opcional.

> **Status: protótipo em Futurenet.** Contratos sem auditoria externa; fluxos completos com carteiras reais ainda não validados. Não usar com fundos reais.

## O que faz

O comprador cria um deal e pode financiá-lo com um token permitido. O vendedor informa a entrega; o comprador libera o pagamento ou abre uma disputa. Um árbitro designado decide a divisão conforme as regras do contrato. O sistema também prevê cancelamento e expiração.

`create_deal` apenas registra o deal. A custódia começa em `fund`.

## Estado do deploy

Nova geração registrada como implantada na Futurenet em 2026-12-03. Consultas read-only confirmaram que os quatro `contract fetch` retornam hashes iguais ao manifest e ao build público reproduzido do commit `fd0418e6fceceeac0a67d099d03bc001dd524480`. A geração anterior permanece separada e não houve migração de dados.

`getLatestLedger` foi consultado às `2026-12-04T03:46:31Z`: sequência `145914`, protocolo `30`, hash `b78ed1dd7bef0c74e8444cb9f363bdfcfb84816373c141205e83fdcca5537481`, `closeTime` `03:46:27Z`; não é atribuído individualmente às simulações. Uma simulação posterior de `create_deal` reportou `latest_ledger=146037` sem hash/`closeTime` no resultado. Em observação anterior, às `02:45:45Z`, `ctg status` confirmou quatro contratos deployed/fresh e quatro leituras `version()` passaram com Node.js 22.23.5. Getters, custo simulado e smoke local sem transação estão em [docs/FUTURENET_EVIDENCE.md](docs/FUTURENET_EVIDENCE.md); isso não valida fluxos de negócio on-chain, configuração administrativa ou migração.

| Contrato | Contract ID |
|---|---|
| reputation | `CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ` |
| receipt_token | `CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE` |
| arbiter_court | `CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62` |
| escrow_core | `CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3` |

## Arquitetura

```mermaid
flowchart LR
    U[Comprador, vendedor ou árbitro] --> UI[Frontend React]
    UI --> W[Carteira: assinatura]
    UI -->|leitura e envio| RPC[Stellar RPC]
    UI -->|carrega conta/sequência| H[Horizon]
    RPC --> E[escrow_core]
    RPC --> C[arbiter_court]
    RPC --> R[receipt_token]
    RPC --> P[reputation]
    RPC --> T[Token permitido]
    E <-->|open_case / resolve| C
    E -->|fund: mint bruto| R
    E -->|record| P
    C -->|record| P
    E -->|transferências| T
    UI -.->|API same-origin opcional| I[Indexador Node]
    I -->|eventos DealCreated / CaseOpened| RPC
    I --> DB[(SQLite local)]
```

### Componentes e responsabilidades

| Componente | Responsabilidade implementada |
|---|---|
| `escrow_core` | Registra deals; autoriza custódia e transições; transfere token no depósito/liquidação; abre e recebe resolução de disputas; aplica taxa. |
| `arbiter_court` | Abre casos chamados pelo escrow, escolhe árbitro entre os elegíveis, emite eventos de evidência e aplica decisão/expiração. |
| `receipt_token` | Saldo histórico soulbound, cunhado para comprador e vendedor em `fund`; não é transferível e a liquidação não o queima automaticamente. |
| `reputation` | Contadores públicos `Completed`, `Disputed`, `Won`, `Lost`; escritores configurados são os contratos. |
| Frontend (`app/src`) | React/TypeScript/Vite, Wallets Kit, chamadas Soroban por RPC; Horizonte é usado para carregar a conta antes de preparar transações. |
| Indexador opcional (`app/indexer`) | Persiste eventos de criação e abertura de caso em SQLite para descoberta. O estado atual continua vindo do RPC. |

### Fluxos implementados

- **Deal:** somente o comprador autorizado cria um deal com valor positivo,
  vendedor diferente, token permitido e prazo futuro. `cancel` exige o
  comprador e só aceita `Created`. `fund` exige o comprador, transfere o token
  ao escrow e cunha recibos brutos para as duas partes na mesma operação.
- **Entrega e liberação:** o vendedor move `Funded` para `Delivered`; o
  comprador libera `Delivered`. A liquidação transfere ao vendedor o valor
  menos a taxa e envia a taxa à tesouraria; ambos recebem incremento
  `Completed` na reputação.
- **Disputa:** apenas o comprador pode disputar deals `Funded` ou `Delivered`.
  O tribunal exclui comprador e vendedor da lista de árbitros elegíveis.
  Comprador e vendedor podem submeter hash de evidência até o fim da janela,
  inclusive; o contrato emite o hash em evento, não armazena o conteúdo.
  Somente o árbitro selecionado pode decidir depois do fim da janela e até o
  deadline, inclusive. A parcela `split_bps` do vendedor é calculada sobre o
  valor após a taxa; o restante líquido volta ao comprador. Depois do deadline,
  qualquer conta pode chamar `expire_dispute`, que resolve com `0` bps ao
  vendedor. O código de configuração fixa janela de evidência de 3.600 s e
  deadline de 86.400 s; os contratos verificam o timestamp do ledger.
- **Expiração do deal:** qualquer conta pode chamar `expire` a partir de
  `expires_at`: `Created` vira `Cancelled` sem transferência; `Funded` vira
  `Refunded`, com taxa deduzida; `Delivered` vira `Released`, pagando ao
  vendedor após taxa. `Disputed` não é liquidado por essa função e aguarda o
  fluxo próprio do tribunal.
- **Pausa e recibos:** a pausa impede `create_deal` e `fund`, mas não o início
  de disputa. Recibos não representam custódia atual: valores brutos de tokens
  distintos podem ser agregados e os decimais não são normalizados.

Rotas atuais: `/` (Painel), `/novo`, `/tribunal`, `/recibos`,
`/reputacao` e `/deals/:id`. O E2E seleciona carteira simulada; isso não
representa assinatura ou confirmação real.

## Limites importantes

- A validação local não substitui testes de transação com carteiras reais.
- E2E usa mocks e não comprova confirmação on-chain.
- Smoke de `version()` não valida liquidação, disputa ou recuperação.
- `ctg build` compilou os quatro contratos; os SHA-256 locais coincidem com os
  `wasmHash` do manifest, com os hashes retornados por `contract fetch` e com
  o build público reproduzido do commit informado acima. Isso não valida os
  fluxos de negócio, a configuração administrativa ou uma migração.
- Não houve migração de deals, casos ou reputação da geração anterior.
- A multisig administrativa não está comprovada; `AdminConfig` não impõe threshold.
- TTL e restauração precisam de validação operacional na rede.
- `receipt_token` é soulbound. Os recibos agregam unidades brutas, não identificam o token nem provam custódia.
- A ausência de um item no indexador não prova que ele não exista; retenção e cobertura podem ser parciais.

## Stack

- Contratos: Rust e Soroban.
- Frontend: React, TypeScript e Vite.
- Carteiras: Stellar Wallets Kit e integrações configuráveis.
- Testes: Rust, Vitest e Playwright.
- Indexador opcional: Node.js e SQLite experimental.
- Integração: Stellar RPC; Horizon é usado pelo frontend conforme configuração.

## Configuração local

Requisitos: Node.js 22 (fixado em `.nvmrc`; Node 22+), toolchain Rust
`1.100.0` com `rustfmt`, `clippy` e alvo `wasm32v1-none` para os contratos.
Uma carteira Stellar compatível é necessária somente para validação manual.

```bash
cd app
npm ci
cp .env.example .env.local
```

Configure `VITE_NETWORK`, RPC, Horizon, passphrase, IDs de contratos e token
para a **mesma rede**. O rótulo exibido pela UI não confirma que carteira,
RPC e contratos correspondem à mesma rede. Os valores do `.env.example` são
configuração da geração Futurenet ali registrada; a existência dos contratos
não prova que uma ação de negócio foi testada. Não coloque segredos em
variáveis `VITE_*`.

```bash
npm run dev
npm run test:run
npm run test:e2e
npm run lint
npm run build
```

Os comandos acima são executados em `app/`. Para contratos, instale as
dependências da raiz (`npm ci`) e use `npm run build` (`ctg build`). Depois
dos comandos em `app/`, retorne à raiz com `cd ..`; o workspace também permite
validar os testes nativos e a formatação:

```bash
# Na raiz do repositório
cd ..
npm ci
npm run build
cargo fmt --all -- --check
cargo test --workspace --exclude mandacaru-fuzz --target x86_64-unknown-linux-gnu
cargo clippy --workspace --exclude mandacaru-fuzz --all-targets --target x86_64-unknown-linux-gnu -- -D warnings

# Em app/
cd app
node --test indexer/*.test.mjs
npx playwright test --config e2e/isolated.config.ts
```

`npm run build` da raiz compila contratos; não é deploy. Deploy, configuração
de relações entre contratos e operações de rede estão descritos em
[`docs/DEPLOY.md`](docs/DEPLOY.md). `npm run deploy` e `npm run wire` da raiz
podem enviar transações e não fazem parte do setup local.

## Indexador opcional

O indexador persiste eventos e checkpoints em SQLite local. Pode iniciar tarde, ter lacunas de cobertura e não recuperar eventos fora da retenção do RPC. O estado atual é consultado no RPC; o índice serve à descoberta.

Consulte [README do frontend — executar o indexador](app/README.md#indexador-opcional)
para configurar `RPC_URL`, `NETWORK_PASSPHRASE`, `ESCROW_CONTRACT`,
`COURT_CONTRACT`, `ORIGIN_LEDGER` e `INDEXER_DB`. O serviço opcional usa
`INDEXER_POLL_MS` e `INDEXER_PORT`, escuta somente em `127.0.0.1` e oferece
rotas read-only `/status`, `/deals` e `/cases`. Para a UI, habilite
`VITE_INDEXER_ENABLED=true` e configure o proxy local ou reverso same-origin.
O indexador só coleta `DealCreated` e `CaseOpened`; não lê o estado atual nem
substitui o RPC. Não exponha o serviço diretamente.

## Qualidade registrada

Validação local registrada em 2026-12-03:

- Rust: 101 testes passaram; 1 ignorado.
- Vitest: 215/215.
- Playwright Chromium: 21/21.
- Indexador: 17/17.
- Build, lint, `ctg build`, fmt e Clippy passaram.

O run CI `47058668192` no commit `fd0418e6fceceeac0a67d099d03bc001dd524480` falhou: frontend/WASM passaram; Rust Checks falhou no `cargo audit` por `paste` sem manutenção, `heapless` RUSTSEC-2026-0575 e `pin-project-lite` yanked; Property & Fuzz passou os testes de propriedade e falhou no fuzz de escrow em `lock_wiring`; Secret Scan apontou cinco IDs públicos Stellar como `generic-api-key`. Localmente, `pin-project-lite` está em `0.2.19`, os advisories transitivos são exceções alinhadas entre audit/deny, `cargo audit --deny warnings` e `cargo deny check` passaram; os testes de propriedade passaram (18, 1 ignorado), quatro fuzz targets completaram execuções limitadas sem crash, e Gitleaks redigido passou para o commit com allowlist somente do formato de contrato público. Isso não é uma auditoria de segurança. Logs de Secret Scan e SARIF não foram acessados.

Verificação local em 2026-12-04 com Node.js `v22.23.5`: oxlint/build passaram; Vitest passou 215 testes em 17 arquivos, Playwright 21 e indexador Node 17. Rust fmt/Clippy e 101 testes nativos passaram (1 ignorado); Stellar CLI `28.0.0` construiu os quatro WASMs com hashes iguais ao manifest. `ctg status`, smoke read-only (4 leituras `version()`) e `ctg doctor` passaram; doctor avisou que SDK `17.5.0` excede a última versão testada `16.0.1`, e Caatinga CLI `3.14.0` está atrás de `3.14.1`. O run deploy-testnet `47058665743` falhou sem jobs/artefatos listados; não foi repetido. Nada disso substitui smoke de negócio ou validação com carteiras reais; nenhuma transação foi enviada.

Na varredura posterior de 2026-12-04, Node.js `v22.23.5`: build e lint passaram,
Vitest 215/215, Playwright Chromium padrão 21/21 e suíte isolada de disputa 7/7
com RPC mockado, além do indexador 19/19.
Logs dessa execução ficam na sessão, não no repositório; logs completos dos
resultados locais anteriores não anexados: **[VERIFICAR]**. Nenhum novo CI remoto
ou fluxo on-chain foi executado.
O teste local do caso persistente também verificou extensão do TTL após
auto-restore emulado pelo SDK; restore e falhas em rede continuam pendentes.

Validação local desta atualização documental (2026-12-04): `cargo fmt` e
Clippy passaram; `cargo test --workspace --exclude mandacaru-fuzz` passou com
101 testes e 1 ignorado. No frontend passaram lint/build, Vitest 215/215 e
Playwright 21/21; o indexador passou 19/19 com Node.js `v22.23.5`. O build
reportou aviso de import dinâmico ineficaz em `DisputeFlow.tsx`. A checagem
estática encontrou 10 blocos Mermaid em quatro documentos e `git diff
--check` passou; não há renderer Mermaid instalado para validar a renderização.
Os E2E usam mocks. Não houve consulta on-chain, deploy, transação ou teste com
carteira real.

## Documentação

- [Status operacional](STATUS.md)
- [Deploy e evidências](docs/DEPLOY.md)
- [Evidência Futurenet read-only e smoke local](docs/FUTURENET_EVIDENCE.md)
- [Roteiro funcional preparatório](docs/FUTURENET_RUNBOOK.md)
- [Pacote preliminar para auditoria](docs/AUDIT_HANDOFF.md)
- [Revisão de segurança](docs/SECURITY_REVIEW.md)
- [Riscos de composição](docs/COMPOSABILITY_RISKS.md)
- [Gates de prontidão para piloto/mainnet](docs/RELEASE_READINESS.md) — checklist apenas; não constitui autorização.
- [Especificação do frontend](MANDACARU-FRONTEND.md)
- [Roadmap](PLANO.md)
