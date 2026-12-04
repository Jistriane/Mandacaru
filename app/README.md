# Mandacaru Frontend

> React 19 + TypeScript + Vite frontend for the Mandacaru composable escrow dApp on Soroban (Stellar).

**Deploy reportado — Futurenet, 2026-12-03:** os documentos do projeto
registram uma nova geração e seu wiring, sem migração da geração anterior.
Também registram smoke e getters, mas faltam logs completos e datados para
reprodução independente; consulte [STATUS](../STATUS.md) e
[DEPLOY](../docs/DEPLOY.md). Fluxos completos com carteiras reais permanecem
pendentes.

Painel e Tribunal consultam getters públicos somente leitura. Testes E2E usam
mocks e não comprovam transações reais nem equivalência com o deploy.

## Stack

- **React 19** + **TypeScript** + **Vite 8**
- **Stellar Wallets Kit 2.0.3** for Freighter and Albedo wallet integration
- **@stellar/stellar-sdk 16.4.1** (modular entrypoints: `/rpc`, `/contract`, `stellar-base`)
- **Vitest** + **@testing-library/react** for unit tests
- **Playwright** for E2E tests
- **oxlint** for linting

### Frontend and acceptance criteria

Use [the frontend specification](../MANDACARU-FRONTEND.md) as the acceptance
reference. Record the type of evidence for each requirement; mocked tests do
not prove on-chain behavior. Accessibility is partial, and WCAG conformance
must not be claimed without a documented audit.

## Quick Start

### Prerequisites

- Node.js 22+
- Stellar Wallet (Freighter or Albedo; WalletConnect/LOBSTR are not currently supported)
- Contract IDs from Futurenet deployment (see `.env.example`)

> **Rede:** Configurável via variáveis de ambiente (`VITE_NETWORK`, `VITE_RPC_URL`, `VITE_NETWORK_PASSPHRASE`). Default: **Futurenet** (onde os contratos estão deployados).
> O nome mostrado no cabeçalho e no rodapé é apenas o valor configurado de
> `VITE_NETWORK`: ele não verifica carteira, RPC nem contratos. Configure RPC,
> Horizon, passphrase, IDs e token para a mesma rede.

### Installation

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

1. **Wallet Connection** - Connect via Stellar Wallets Kit 2.0.3 (Freighter or Albedo; WalletConnect/LOBSTR disabled)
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

Na página de deal por ID, consultas e atualizações antigas não substituem o
deal da rota atual; uma falha de atualização após ação ou disputa preserva o
card e permite tentar novamente. Isso não determina o resultado de uma
transação cuja confirmação seja desconhecida.

### Contract Integration

Located in `src/lib/contracts.ts`:
- Helpers escritos à mão para os 4 contratos. Os bindings gerados em `src/contracts/generated/` não são importados.
- RPC simulation and transaction submission
- Transações usam conta Horizon, `simulateTransaction`, `assembleTransaction` com a simulação, assinatura e polling do RPC. Antes do envio, o corpo XDR devolvido pela carteira é comparado ao corpo preparado; assinaturas podem ser adicionadas, mas qualquer alteração do corpo interrompe o fluxo. Essa comparação não verifica assinaturas nem comprova compatibilidade com carteiras reais. `createDeal` usa o ID do retorno confirmado, não da simulação.
- Sem indexador, `getDealsForUser` e `getCaseIdByDealId` consultam eventos desde `getHealth().oldestLedger`, em páginas de até 200; eventos fora da retenção não aparecem. O Tribunal varre IDs 0–49 e pode interromper em erro ou leitura indisponível.
- Com indexador opt-in, Painel e Tribunal descobrem IDs por eventos persistidos e leem estado atual no RPC. O card consulta `/cases` pelo deal e verifica o caso no RPC; pode abri-lo com aviso mesmo com cobertura parcial ou atraso. Ausência no índice não prova inexistência; o Tribunal permite consulta direta por ID. Sem índice, o card consulta eventos RPC. Falhas do índice não fazem fallback silencioso.
- `Novo` valida chaves públicas G distintas, carteira do comprador, valor positivo dentro do limite i128 e prazo inteiro de 1–365 dias baseado no relógio local. Consulta os decimais do token configurado via RPC (0–255), bloqueia a criação se indisponíveis e reconsulta antes de enviar; conversão usa `BigInt` e rejeita casas excedentes. A consulta não garante que os metadados permaneçam imutáveis nem confirma a rede ou permissão do token. Cards exibem unidades mínimas enquanto os decimais não estão disponíveis e permitem repetir a consulta após falha, sem bloquear ações do deal. Prévia da taxa efetiva e do líquido indisponível.
- Na criação, ações do deal e disputa, mudanças de carteira observadas pela interface durante revalidação, preparação ou assinatura interrompem o fluxo antes do envio. Isso não cancela uma transação já enviada nem comprova que a carteira reporte todas as mudanças; fluxos com carteiras reais permanecem pendentes.

### Indexador opcional

Veja [instruções completas](../README.md#executar-o-indexador-opcional). Node 22 usa `node:sqlite` experimental. No ambiente do serviço configure `RPC_URL`, `NETWORK_PASSPHRASE`, `ESCROW_CONTRACT`, `COURT_CONTRACT`, `ORIGIN_LEDGER` e `INDEXER_DB`; `START_LEDGER` é opcional. Para `--serve`, configure também `INDEXER_POLL_MS` e `INDEXER_PORT`. Origem deve ser limite inferior conhecido da criação de ambos os contratos; use SQLite local em disco persistente.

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

Em 2026-12-03, `npm run test:run` passou com 215 testes; `node --test indexer/*.test.mjs` passou com 17. `npm run lint` passou sem avisos e `npm run build` passou com avisos de chunk >500 kB e import dinâmico ineficaz. SQLite é experimental.

Em 2026-12-04, com Node.js `22.23.5`, build e lint passaram, Vitest passou
215/215, Playwright Chromium padrão 21/21, suíte isolada de disputa 7/7 com mocks
e o indexador 19/19. Os logs dessas execuções ficam na pasta de evidências da
sessão; logs completos da execução
anterior não anexados: **[VERIFICAR]**. Nenhum fluxo on-chain foi executado.

### E2E Tests (Playwright)

```bash
npm run test:e2e
```

**Validação local em 2026-12-03:** suite Chromium padrão 21/21 e isolada 7/7. A padrão usa localhost dedicado (`127.0.0.1:5198`), RPC e Horizon `.invalid` e fixture que bloqueia tráfego externo. E2E usam mocks locais e não provam transações reais.

```bash
npx playwright test --config e2e/isolated.config.ts
```

O executor relatou `cargo test --offline --locked -p escrow_core -p mandacaru-integration-tests` em cópia temporária com target isolado: 60 passaram, 1 ignorado; fmt check e build offline do escrow com Stellar CLI passaram. Não houve deploy, migração ou revalidação on-chain das mudanças locais. CI run `47058668192` falhou: audit apontou advisories transitivos, Property & Fuzz passou propriedades mas o fuzz de escrow falhou em `lock_wiring`, e Secret Scan apontou cinco IDs públicos Stellar. Localmente, `cargo audit --deny warnings`, `cargo deny check`, propriedades (18 passaram, 1 ignorado), quatro fuzz targets limitados e Gitleaks redigido no commit passaram com exceções transitivas/allowlist de endereço público; isso não comprova segurança. O CI remoto não foi reexecutado; não foram acessados logs/SARIF do Secret Scan. O deploy-testnet `47058665743` falhou sem jobs/artefatos listados; `npm run doctor` local passou com avisos de versão, mas não houve deploy. Transações com carteiras reais e auditoria externa permanecem pendentes.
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
5. **`npm audit`** - 14 vulnerabilidades em dependências de produção (13 high), via `stellar-wallet-kit`/`@reown/appkit` e `axios`
6. **Receipt token soulbound** - `transfer`/`transfer_from` bloqueados por desenho; `burn_from` com allowance
7. **Admin** - `AdminConfig` armazena signers/threshold, mas `check_admin_auth` usa `admin.require_auth()` sem lê-los; multisig nativa Stellar depende da configuração da conta e é distinta.
8. **Wiring travada** - `wlocked = true` foi registrado on-chain para geração anterior; releitura da geração atual pendente.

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

- [Main README](../README.md) - Project overview, contracts, deploy guide
- [DEPLOY.md](../docs/DEPLOY.md) - Complete deploy & wire guide
- [COMPOSABILITY_RISKS.md](../docs/COMPOSABILITY_RISKS.md) - Cross-contract risk analysis
