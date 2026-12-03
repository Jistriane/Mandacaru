# Mandacaru

> Aplicação de escrow com arbitragem na Stellar: contratos Soroban, frontend React e indexador opcional.

**Deploy Futurenet 2026-12-03:** nova geração implantada e wired; `ctg status`, smoke de quatro versões e getters de wiring passaram. A geração anterior permanece separada e nenhum dado foi migrado. IDs e hashes atuais: [docs/DEPLOY.md](docs/DEPLOY.md).

**Continuidade de dados:** o tribunal lê casos legados e persistentes no mesmo estado e converte casos legados em operações mutáveis bem-sucedidas; consultas simuladas não persistem a conversão. Isso não transfere casos para outro contrato nem comprova restauração de dados arquivados. Limites de TTL e disputas longas precisam de validação. Testes mockados não substituem carteiras reais ou auditoria externa.

**Atualização 2026-12-03:** frontend alinhado às referências visuais; `escrow_core` e `arbiter_court` expõem getters públicos somente leitura para a UI. A nova geração foi implantada com esses WASMs; smoke e wiring foram verificados, mas fluxos completos com carteira real ainda não.

Na abertura de disputa, o código local consulta o prazo no tribunal e solicita
TTL para o caso e o deal de `2 × ceil(segundos restantes / 5) + 5000` ledgers,
respeitando mínimos locais e o máximo da rede. A margem é estimativa, não
garantia: ledgers variam e entradas arquivadas podem exigir restauração. O
tribunal precisa oferecer `get_case` compatível; falha nessa leitura reverte a
abertura da disputa. Custos e restauração em rede permanecem não validados.

## Arquitetura e fluxos

Os diagramas refletem o código implantado na geração Futurenet de 2026-12-03.
`ctg status`, as quatro leituras `version()` de `ctg smoke` e getters on-chain
confirmaram o deploy e a fiação; fluxos completos com carteira real e migração
de dados continuam sem validação.

```mermaid
flowchart LR
    U[Comprador, vendedor ou árbitro] --> UI[Frontend React e carteira]
    UI --> RPC[Stellar RPC]
    RPC --> E[escrow_core]
    RPC --> C[arbiter_court]
    RPC --> R[receipt_token]
    RPC --> P[reputation]
    E --> C
    C --> E
    E --> R
    E --> P
    C --> P
    E --> T[Token permitido]
    RPC --> I[Indexador opcional]
    I --> DB[(SQLite local)]
    UI -. descoberta opcional .-> I
```

```mermaid
flowchart LR
    P[Partes e token configurado] --> D[Consultar decimais via RPC]
    D -->|indisponíveis ou inválidos| B[Impedir criação e permitir nova consulta]
    D -->|disponíveis| V[Validar valor e prazo]
    V --> R[Revisar valor bruto]
    R --> C[Reconsultar decimais]
    C -->|inalterados| W[Preparar e assinar com carteira inicial]
    W -->|carteira inalterada| I[Conferir corpo da transação assinada]
    I -->|corpo inalterado| S[Enviar criação]
    I -->|corpo alterado| X
    W -->|mudança detectada| X[Interromper antes do envio]
    C -->|falha ou alteração| B
```

```mermaid
stateDiagram-v2
    [*] --> Created: comprador cria
    Created --> Cancelled: comprador cancela ou qualquer conta chama expire após expires_at
    Created --> Funded: comprador financia
    Funded --> Delivered: vendedor informa entrega
    Delivered --> Released: comprador libera ou expire após expires_at
    Funded --> Refunded: expire após expires_at
    Funded --> Disputed: comprador contesta
    Delivered --> Disputed: comprador contesta
    Disputed --> Resolved: árbitro decide após 1h e até 24h
    Disputed --> Resolved: qualquer conta expira disputa após 24h (split 0 bps)
```

```mermaid
sequenceDiagram
    participant B as Comprador
    participant E as Escrow
    participant C as Tribunal
    participant A as Árbitro
    participant S as Vendedor
    actor ANY as Qualquer conta
    B->>E: dispute (buyer; deal Funded ou Delivered)
    E->>C: abre caso e designa árbitro elegível
    B->>C: submit_evidence(hash), dentro de 1h
    S->>C: submit_evidence(hash), dentro de 1h
    Note over C: rule só após 1h e até o deadline de 24h
    alt Árbitro decide até 24h
        A->>C: rule(split_bps)
        C->>E: resolve split sobre valor após taxa
    else Deadline expirado sem decisão
        ANY->>C: expire_dispute (split 0 bps ao vendedor)
        C->>E: resolve(deal_id, 0)
    end
    E->>E: grava estado terminal antes da liquidação
    Note over E: recibos brutos de comprador e vendedor não são queimados
```

```mermaid
flowchart LR
    RPC[Eventos disponíveis no RPC] --> IDX[Indexador opt-in]
    IDX --> SQL[(SQLite e checkpoint)]
    SQL --> API[API local somente leitura]
    API --> UI[Painel e Tribunal]
    UI --> STATE[Estado atual consultado no RPC]
    GAP[Lacunas e cobertura parcial] -. informadas .-> UI
```

O índice não recupera eventos fora da retenção e pode estar atrasado. A
ausência de um registro não comprova sua inexistência. Consulte os
[riscos de composição](docs/COMPOSABILITY_RISKS.md) e o
[status operacional](STATUS.md) antes de usar esses fluxos.

### Fluxo de transação assinada

Este fluxo é compartilhado pelas operações mutáveis da interface. A comparação
do XDR verifica que a carteira não alterou o corpo preparado; ela não valida a
assinatura nem substitui testes com carteiras reais.

```mermaid
sequenceDiagram
    actor U as Usuário
    participant UI as Frontend
    participant H as Horizon
    participant RPC as Soroban RPC
    participant W as Carteira
    U->>UI: Inicia ação e escolhe assinar
    UI->>H: Carrega conta e sequência
    H-->>UI: Conta atual
    UI->>RPC: Simula transação
    RPC-->>UI: Autorização e footprint
    UI->>W: Solicita assinatura do XDR preparado
    W-->>UI: XDR assinado
    UI->>UI: Compara o corpo XDR preparado e assinado
    alt Corpo diferente ou XDR inválido
        UI-->>U: Interrompe sem enviar
    else Corpo correspondente
        UI->>RPC: Envia transação
        RPC-->>UI: Hash e status
        UI->>RPC: Consulta confirmação pelo hash
        RPC-->>UI: SUCCESS, FAILED ou pendente
        UI-->>U: Informa resultado; atualiza dados após confirmação
    end
```

### Fluxo feliz: criação, funding e liberação

`create_deal` apenas registra o deal; a custódia começa em `fund`. Os recibos
são históricos, agregados e não são queimados automaticamente na liquidação.

```mermaid
sequenceDiagram
    actor B as Comprador
    actor S as Vendedor
    participant E as escrow_core
    participant T as Token permitido
    participant R as receipt_token
    participant P as reputation
    B->>E: create_deal (autorizado pelo comprador)
    E-->>B: Deal Created
    B->>E: fund (autorizado pelo comprador)
    E->>T: transfere valor do comprador ao escrow
    E->>R: cunha recibo bruto para o vendedor
    E->>R: cunha recibo bruto para o comprador
    Note over E,R: qualquer falha reverte a transação inteira
    E-->>B: Deal Funded
    S->>E: mark_delivered (autorizado pelo vendedor)
    E-->>S: Deal Delivered
    B->>E: release (autorizado pelo comprador)
    E->>E: grava Released e settled antes das chamadas externas
    E->>T: transfere líquido ao vendedor
    opt Taxa maior que zero
        E->>T: transfere taxa à tesouraria
    end
    E->>P: registra resultado do comprador e do vendedor
    Note over R: release não altera os recibos históricos
```

### Cancelamento e expiração

O contrato usa o timestamp do ledger como autoridade. O relógio local só
habilita a ação na interface; não confirma que a operação será aceita.

```mermaid
flowchart TD
    Q{Estado do deal}
    C[Created]
    F[Funded]
    D[Delivered]
    X[Disputed]
    C -->|Comprador: cancel| CAN[Cancelled, sem transferência]
    C -->|Qualquer conta após expires_at: expire| CAN
    F -->|Qualquer conta após expires_at: expire| REF[Refunded; comprador recebe valor menos taxa]
    D -->|Qualquer conta após expires_at: expire| REL[Released; vendedor recebe valor menos taxa]
    X -->|expire do escrow não resolve| OPEN[Permanece aguardando decisão]
    OPEN -->|Árbitro após janela e até deadline| RULE[rule com split sobre valor líquido]
    OPEN -->|Qualquer conta após deadline| DEFAULT[expire_dispute com split 0 bps ao vendedor]
    Q -->|sem funding| C
    Q -->|fundos em custódia| F
    Q -->|entrega informada| D
    Q -->|caso aberto| X
```

### Autorização por ação

```mermaid
flowchart LR
    B[Comprador assina] --> CREATE[create_deal]
    B --> FUND[fund]
    B --> CANCEL[cancel em Created]
    B --> DISPUTE[dispute em Funded ou Delivered]
    S[Vendedor assina] --> DELIVER[mark_delivered em Funded]
    S --> EVIDENCE[submit_evidence durante a janela]
    B --> EVIDENCE
    A[Árbitro designado assina] --> RULE[rule após a janela e até deadline]
    ANY[Qualquer conta] --> EXPIRE[expire após expires_at; não resolve Disputed]
    ANY --> EXPIRE_CASE[expire_dispute após deadline]
    READ[Consultas] --> RPC[Leituras sem assinatura de carteira]
```

### Build, deploy e fiação

O deploy Futurenet de 2026-12-03 executou os dez hooks de `postDeploy`; status
e leituras on-chain confirmaram os contratos, bindings, token permitido,
árbitro e locks. Se um hook falhar parcialmente, inspecione o estado e aplique
somente os pendentes: `ctg wire` reexecuta a lista inteira e não é idempotente.
`ctg smoke` lê apenas `version()` dos quatro contratos; fluxos com carteira real
continuam pendentes.

```mermaid
flowchart TD
    BUILD[ctg build] --> DEPLOY[ctg deploy --network futurenet --source futurenet-deployer --force]
    R[reputation] --> COURT[arbiter_court]
    RT[receipt_token] --> ESCROW[escrow_core]
    R --> ESCROW
    COURT --> ESCROW
    DEPLOY --> R
    DEPLOY --> RT
    DEPLOY --> COURT
    DEPLOY --> ESCROW
    DEPLOY --> POST[postDeploy: 10 hooks]
    POST --> MINTER[set_minter e lock_minter]
    POST --> WRITERS[add_writer para escrow e tribunal]
    POST --> BINDS[bind_escrow e bind_court]
    POST --> CONFIG[allowlist de token e árbitro]
    POST --> LOCKS[lock_wiring no escrow e tribunal]
    POST -->|falha parcial| RECOVER[Inspecionar estado e aplicar só hooks pendentes; não repetir ctg wire]
    LOCKS --> STATUS[ctg status]
    RECOVER --> STATUS
    STATUS --> SMOKE[ctg smoke: quatro leituras version]
    SMOKE --> READ[Getters on-chain: token, árbitro e locks confirmados]
    READ --> PENDING[Fluxos com carteira real e migração de dados pendentes]
```

## Stack

- **React 19** + **TypeScript** + **Vite 8**
- **Stellar Wallets Kit** + **WalletConnect** for wallet integration
- **@stellar/stellar-sdk 16.0.1** (modular entrypoints: `/rpc`, `/contract`, `stellar-base`)
- **Vitest** + **@testing-library/react** for unit tests
- **Playwright** for E2E tests
- **oxlint** for linting

## Quick Start

### Prerequisites

- Node.js 22+
- Stellar Wallet (Freighter, Albedo, WalletConnect-compatible)
- Contract IDs from Futurenet deployment (see `.env.example`)

> **Rede:** Configurável via variáveis de ambiente (`VITE_NETWORK`, `VITE_RPC_URL`, `VITE_NETWORK_PASSPHRASE`). Default: **Futurenet** (onde os contratos estão deployados).
> O cabeçalho e o rodapé mostram o nome configurado em `VITE_NETWORK`; esse
> rótulo não verifica a rede da carteira, do RPC ou dos contratos. Configure
> também RPC, Horizon, passphrase, IDs e token para a mesma rede.

### Installation

#### Devcontainer

O VS Code pode abrir a configuração em `.devcontainer/devcontainer.json` com
**Reopen in Container**. O pós-criação usa a raiz do workspace, preserva
`.cargo/config.toml` e interrompe a execução se a preparação do alvo, a
formatação, a instalação ou as verificações falharem. Ele executa a checagem
de formato Rust, `npm ci` na raiz (para o CLI Caatinga) e no app, builds e
testes Rust, build do frontend e altera
`safe.directory` no Git global do contêiner; esses comandos podem acessar a
rede e `npm ci` recria `node_modules` na raiz e no app. As saídas dos builds e
testes são exibidas integralmente para preservar diagnósticos de falha.

Para testar apenas o script com comandos simulados, execute
`node --test .devcontainer/post-create.test.mjs`. Esses testes não constroem a
imagem nem validam usuários, ferramentas ou funcionamento real do contêiner.
O Dockerfile fornece Node e npm para todos os usuários, cria `vscode` e verifica
as ferramentas, inclusive Clippy e rustfmt, e o alvo Rust com esse usuário
durante o build. A imagem foi construída; `cargo fmt --all -- --check` e os
testes simulados do pós-criação passaram em contêiner sem rede. A análise
Clippy do workspace não pôde rodar offline porque o cache não contém
`soroban-sdk`. A imagem usa o binário Stellar CLI para x86_64; outras
arquiteturas não foram validadas. A abertura completa no VS Code, as features
e o pós-criação real requerem validação separada.

```bash
cd app
npm install
```

### Environment Configuration

Copy the example environment file and update with your contract IDs:

```bash
cp .env.example .env.local
```

Required variables in `.env.local`:

```env
# Network Configuration (defaults to Futurenet — where contracts are deployed)
VITE_NETWORK=futurenet
VITE_RPC_URL=https://rpc-futurenet.stellar.org
VITE_HORIZON_URL=https://horizon-futurenet.stellar.org
VITE_NETWORK_PASSPHRASE=Test SDF Future Network ; October 2022

# Contract addresses (Futurenet deploy 2026-12-03; previous generation remains separate)
VITE_ESCROW_CORE=CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3
VITE_ARBITER_COURT=CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62
VITE_RECEIPT_TOKEN=CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE
VITE_REPUTATION=CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ

# WalletConnect Project ID (get from https://cloud.walletconnect.com)
VITE_WALLETCONNECT_PROJECT_ID=your-walletconnect-project-id

# Token used by the Novo escrow form (default: Futurenet XLM SAC). Must be allowed via escrow_core.set_token_allowed
VITE_USDC_TOKEN=

# Testnet configuration (uncomment to use Testnet instead)
# VITE_NETWORK=testnet
# VITE_RPC_URL=https://soroban-testnet.stellar.org
# VITE_HORIZON_URL=https://horizon-testnet.stellar.org
# VITE_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
```

O token precisa estar liberado no contrato (`escrow_core.set_token_allowed`), senão `create_deal` falha com `Token not allowed`.
O fallback XLM SAC só é usado quando nome e passphrase configurados são da
Futurenet. Em outra rede ou com configurações divergentes, defina
`VITE_USDC_TOKEN` com um ID de contrato válido. A validação do ID não confirma
rede, permissão no escrow nem decimais do token.

### Development

```bash
# Start dev server
npm run dev

# Run unit tests
npm run test:run

# Run E2E tests (Chromium é instalado pelo post-create; fora do devcontainer, rode `npx playwright install chromium` uma vez)
npm run test:e2e

# Build for production
npm run build

# Lint
npm run lint
```

## Features

### Implemented Flows (UI)

As ações abaixo têm suporte na UI ou nos helpers, conforme indicado; a cobertura com mocks é parcial. Os fluxos completos com carteira Futurenet e vendedor ainda precisam de validação.

1. **Wallet Connection** - Connect via Stellar Wallets Kit (Freighter, Albedo, WalletConnect)
2. **Create Deal** - Buyer creates escrow deal with seller, token, amount, expiry
3. **Fund Deal** - No código local, transfere tokens ao escrow e cunha recibos históricos pelo valor bruto para vendedor e comprador; falha em qualquer mint reverte o `fund`.
4. **Mark Delivered** - Seller marks delivery (não mexe no recibo)
5. **Release** - Buyer releases funds to seller; no código local não altera recibos.
6. **Dispute** - Só o buyer abre disputa (cria case no arbiter court)
7. **Evidence** - Comprador ou vendedor pode enviar hash opcional até o fim da janela inclusive; o hash é emitido em evento, não gravado na storage do caso. O card `Disputed` oferece **Ver disputa** à carteira conectada; o Tribunal também abre caso por ID.
8. **Ruling** - O árbitro designado pode decidir sem enviar evidência, após a janela e até o deadline inclusive. O modal consulta o caso e horário do último ledger periodicamente e antes da ação; o contrato verifica novamente. `split_bps` de 0–10000 incide sobre o líquido após taxa, com truncamento inteiro e restante para o comprador.
9. **Resolve** - A decisão do tribunal aciona a resolução no contrato; não há ação independente de resolve na UI.
10. **Cancel / Expire** - O comprador pode cancelar deal `Created`. A UI oferece `expire` para deal elegível após prazo pelo relógio local; o contrato verifica o ledger. Após o deadline, qualquer carteira conectada pode expirar disputa aberta no modal: usa o último ledger e relê antes da ação; a decisão é 0 bps para o vendedor. Cancelamento e expiração da disputa aguardam confirmação e atualizam dados.
11. **Reputation** - consulta de contadores por endereço
12. **Receipt Balance** - consulta de saldo por endereço

### Components

| Component | Description |
|-----------|-------------|
| `Novo` (`/novo`) | Wizard de 4 passos para criar escrows com validação |
| `DealCard` | Display deal state, actions based on user role/state |
| `DisputeFlow` | Modal de evidência/decisão acessível pelo card ou Tribunal |
| `ErrorBoundary` | React error boundary with fallback UI |
| `WalletProvider` | Stellar Wallets Kit integration context |

Rotas: `/` (`Painel`), `/novo`, `/tribunal`, `/recibos`, `/reputacao` e `/deals/:id` (`DealNaoEncontrado`, que consulta e exibe o deal quando encontrado). `DisputeFlow` é modal, não rota.

No painel, ações em deals diferentes mantêm carregamento independente. Se uma
atualização falhar, o aviso identifica o deal e oferece nova tentativa; isso
não determina o resultado de uma transação cuja confirmação seja desconhecida.
Na página de deal por ID, consultas e atualizações antigas não substituem o
deal da rota atual; uma falha de atualização após ação ou disputa preserva o
card e permite tentar novamente.

### Contract Integration

Located in `src/lib/contracts.ts`:
- Helpers escritos à mão para os 4 contratos. Os bindings históricos em `app/src/contracts/generated/` não são importados. O [binding local do receipt](app/src/contracts/generated-local/receipt_token/README.md) é separado, inclui `lock_minter` e não comprova implantação; também não é usado pela UI.
- RPC simulation and transaction submission
- Transações usam conta Horizon, `simulateTransaction`, `assembleTransaction` com a simulação, assinatura e polling do RPC. Antes do envio, o corpo XDR devolvido pela carteira é comparado ao corpo preparado; assinaturas podem ser adicionadas, mas qualquer alteração do corpo interrompe o fluxo. Essa comparação não verifica assinaturas nem comprova compatibilidade com carteiras reais. `createDeal` usa o ID do retorno confirmado, não da simulação.
- Sem indexador, `getDealsForUser` e `getCaseIdByDealId` consultam eventos desde `getHealth().oldestLedger`, em páginas de até 200; eventos fora da retenção não aparecem. O Tribunal varre IDs 0–49 e pode interromper em erro ou leitura indisponível.
- Com indexador opt-in, Painel e Tribunal descobrem IDs por eventos persistidos e leem estado atual no RPC. O card consulta `/cases` pelo deal e verifica o caso no RPC; pode abri-lo com aviso mesmo com cobertura parcial ou atraso. Ausência no índice não prova inexistência; o Tribunal permite consulta direta por ID. Sem índice, o card consulta eventos RPC. Falhas do índice não fazem fallback silencioso.
- `Novo` valida chaves públicas G distintas, carteira do comprador, valor positivo dentro do limite i128 e prazo inteiro de 1–365 dias baseado no relógio local. Consulta os decimais do token configurado via RPC (0–255), bloqueia a criação se indisponíveis e reconsulta antes de enviar; conversão usa `BigInt` e rejeita casas excedentes. A consulta não garante que os metadados permaneçam imutáveis nem confirma a rede ou permissão do token. Cards exibem unidades mínimas enquanto os decimais não estão disponíveis e permitem repetir a consulta após falha, sem bloquear ações do deal. Prévia da taxa efetiva e do líquido indisponível.
- Na criação, ações do deal e disputa, mudanças de carteira observadas pela interface durante revalidação, preparação ou assinatura interrompem o fluxo antes do envio. Isso não cancela uma transação já enviada nem comprova que a carteira reporte todas as mudanças; fluxos com carteiras reais permanecem pendentes.

### Executar o indexador opcional

Node 22 usa `node:sqlite` experimental. No ambiente do serviço configure `RPC_URL`, `NETWORK_PASSPHRASE`, `ESCROW_CONTRACT`, `COURT_CONTRACT`, `ORIGIN_LEDGER` e `INDEXER_DB`; `START_LEDGER` é opcional. Para `--serve`, configure também `INDEXER_POLL_MS` e `INDEXER_PORT`. Origem deve ser limite inferior conhecido da criação de ambos os contratos; use SQLite local em disco persistente.

```bash
# Em app/, após configurar o ambiente:
node indexer/indexer.mjs          # uma coleta
node indexer/indexer.mjs --serve  # serviço em 127.0.0.1
node --test indexer/*.test.mjs
```

Em `.env.local`, habilite `VITE_INDEXER_ENABLED=true` e defina `INDEXER_DEV_PROXY_PORT` igual à porta do serviço; reinicie o Vite. O proxy de desenvolvimento usa apenas loopback e remove `/__indexer`. Na produção, compile com a flag e configure proxy reverso no mesmo domínio de `/__indexer/*` para os caminhos sem prefixo no serviço local. Não exponha o serviço diretamente nem inclua credenciais em `VITE_*`.

O índice sinaliza início tardio e lacunas de retenção e informa cobertura até um ledger: eventos mais recentes podem faltar, e eventos já fora da retenção não são recuperados. Mesmo cobertura desde a origem depende da origem correta. A API limita páginas a 100 e offset a 10000; a UI rejeita listagem truncada, cobertura inconsistente e IDs de caso fora do inteiro seguro JavaScript. O estado atual vem do RPC, não do SQLite.

No código local, `release`, refund e `resolve` não alteram os recibos; cancelamento antes de `fund` não cunha. `burn_from` permite queima voluntária com allowance. Recibos agregam unidades brutas de tokens diversos sem conversão de decimais ou identificação do token; saldo e oferta não comprovam custódia atual. Taxa e split preservam truncamento inteiro sem overflow intermediário da multiplicação por bps. A multisig escolhida é a da conta Stellar admin, ainda não configurada nem verificada; `AdminConfig` não impõe threshold.

## Testing

### Unit Tests (Vitest)

```bash
npm run test:run
```

**Validação local em 2026-12-03 (working tree, não commit):** `cd app && npm run test:run` 215/215 (17 arquivos), `npm run test:e2e -- --project=chromium` 21/21, lint, build e `node --test indexer/*.test.mjs` 17/17 passaram. Rust: 101 testes passaram, 1 ignorado; `cargo fmt --all -- --check` e Clippy com `-D warnings` passaram. Propriedades cobrem saldo de depósitos, split inválido, liquidação/recibos e locks administrativos; release, expiração e resolução repetidos falham após qualquer estado terminal. `ctg build` compilou os quatro contratos. O build Vite mantém avisos de chunk >500 kB e import dinâmico ineficaz; SQLite é experimental. A auditoria de dependências não foi executada nesta atualização; contagens históricas de `npm audit` não devem ser tratadas como atuais. Deploy Futurenet, status, smoke e getters foram verificados; testes com carteira real e migração de dados não foram realizados.

### E2E Tests (Playwright)

```bash
npm run test:e2e
```

**Validação local em 2026-12-03:** suite padrão 21/21 e isolada 7/7; happy path cobre financiamento, entrega e liberação com confirmação RPC mockada. A padrão usa localhost dedicado (`127.0.0.1:5198`), RPC e Horizon `.invalid` e fixture que bloqueia tráfego externo. E2E usam mocks locais e não provam transações reais.

```bash
npx playwright test --config e2e/isolated.config.ts
```

**Registro histórico anterior ao deploy de 2026-12-03 (`6788ad0`):** `cargo test --workspace` 76 passaram, 1 ignorado; fmt e clippy limpos. Naquela rodada não houve deploy nem migração; o estado on-chain foi apenas relido. CI remoto, transações com carteiras reais e auditoria externa permanecem pendentes.
- `create-deal.spec.ts` — título e etapas da página `/novo`, sem carteira
- `deal-card.spec.ts` — comportamento sem carteira
- `happy-path.spec.ts` — cards e tentativas de ações com RPC mockado; não comprova transações confirmadas
- `navigation.spec.ts` — navegação e largura das páginas em desktop e celular
- `dispute-flow-e2e.spec.ts` — fluxos de disputa isolados com requests mockados e envios rejeitados
- `expiry-flow.spec.ts` — expiração com mocks e envios rejeitados, sem confirmação

**Validação real pendente:**
- Happy path: Create → Fund → Deliver → Release
- Dispute flow: Dispute → Evidence → Rule → Resolve
- Expiry flow: `Created` cancela sem transferência; `Funded` reembolsa após taxa; `Delivered` libera ao vendedor após taxa.

## Project Structure

```
app/
├── src/
│   ├── components/
│   │   ├── DealCard.tsx        # Deal display + actions
│   │   ├── DisputeFlow.tsx     # Dispute evidence/ruling modal
│   │   ├── ErrorBoundary.tsx   # React error boundary
│   │   └── *.test.tsx          # Vitest unit tests
│   ├── lib/
│   │   ├── contracts.ts        # Contract call helpers (RPC)
│   │   ├── stellar.ts          # Stellar SDK helpers (sign, simulate, submit)
│   │   ├── network.ts          # rede e RPC configuráveis (padrão Futurenet)
│   │   ├── e2e.ts              # carteira mock do modo e2e
│   │   ├── WalletProvider.tsx  # Wallets Kit context
│   │   └── ProductionWalletProvider.tsx # carteira real (carregada sob demanda)
│   ├── contracts/generated/    # bindings gerados pelo ctg (não usados pelo app)
│   ├── types/
│   │   └── contracts.ts        # TypeScript interfaces for deals, cases, reputation
│   ├── pages/                  # telas e rotas do frontend
│   └── main.tsx                # Entry point
├── e2e/
│   ├── *.spec.ts               # Playwright E2E tests
├── .env.example                # Environment template
├── package.json
├── vite.config.ts
├── vitest.config.ts
├── playwright.config.ts
└── .oxlintrc.json
```

## Accessibility

- Semantic HTML structure
- ARIA labels on interactive elements
- Há indicadores de foco e mensagens com ARIA em partes da interface.

**Status:** Parcial; auditoria completa de acessibilidade e conformidade WCAG pendente.

## Known Limitations

1. **Reputação** - Os contadores usam `u32`; a consulta real com carteira ainda precisa de validação.
2. **Deal ID** - `createDeal` usa o retorno da transação confirmada; a recuperação exige que o RPC forneça esse retorno.
3. **Mobile responsive** - verificado em 390 px nas seis rotas em 2026-12-01; isso não cobre todos os dispositivos ou estados.
4. **E2E tests** - rodada anterior da suite padrão executada sem namespace de rede; mocks e envios rejeitados não validam transações reais.
5. **`npm audit`** - há registros históricos divergentes de vulnerabilidades; executar uma nova auditoria antes da liberação, sem presumir contagens atuais.
6. **Receipt token soulbound** - `transfer`/`transfer_from` bloqueados por desenho; `burn_from` com allowance
7. **Admin** - `AdminConfig` armazena signers/threshold, mas `check_admin_auth` usa `admin.require_auth()` sem lê-los; multisig nativa Stellar depende da configuração da conta e é distinta.
8. **Wiring travada** - `wlocked = true` lido on-chain em `escrow_core` e `arbiter_court` na geração Futurenet de 2026-12-03.

### Corrigidos (2026-11-29)
- ~~Rede fixa em Testnet~~ → Configurável via `VITE_NETWORK`, `VITE_RPC_URL`, etc.
- ~~Envio de transações quebrado~~ → hoje `signAndSubmitHelper` usa `simulateTransaction` e `assembleTransaction`, conta real e polling; validação real pendente
- ~~`getDeal` falha~~ → Corrigido: lê `persistent` com chave `(deal, deal_id)` + TTL
- ~~`getDealsForUser` vazio~~ → código usa eventos + `get_deal`; histórico é limitado pela retenção do RPC e leitura real ainda precisa de validação
- ~~Parse deal quebrado~~ → usa campos (`obj.id`) e decodifica o enum Soroban como vetor
- ~~Contadores reputação 16-bit~~ → `ReputationStats` com `u32`
- ~~Dispute sem deadline~~ → `dispute_deadline` + `expire_dispute()` (reembolso padrão)
- ~~Árbitro podia ser buyer/seller~~ → Filtra partes no sorteio

## Deployment

The frontend is a static Vite build. Deploy the `dist/` folder to any static hosting (Vercel, Netlify, Cloudflare Pages, GitHub Pages).

Ensure environment variables are set at build time. Com índice habilitado, hospedagem estática sozinha não basta: configure o proxy reverso no mesmo domínio conforme acima.

## Related Documentation

- [Frontend](app/README.md)
- [Deploy e fiação](docs/DEPLOY.md)
- [Riscos de composição](docs/COMPOSABILITY_RISKS.md)
- [Revisão de segurança](docs/SECURITY_REVIEW.md)
- [Status e pendências](STATUS.md)
- [Plano de construção](memoria/plano.md)