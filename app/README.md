# Mandacaru Frontend

> React 19 + TypeScript + Vite frontend for the Mandacaru composable escrow dApp on Soroban (Stellar).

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

# Contract addresses (populated after caatinga deploy; generation of 2026-11-29 17:05 UTC)
VITE_ESCROW_CORE=CBH2YX55J4XOGXCRP5D4X2NFO6QF6J5NG4RDM3FORAVD7ZAZREGG2BRD
VITE_ARBITER_COURT=CAIVT2NOK7U56BJHR5IPIFRF37SHHZFVID2AFTVJSVF5YP6D4GHWWKHT
VITE_RECEIPT_TOKEN=CDQDDAQSPZ47OERY2MXA4MMKP63EVURKJOYSAW2VH7FUERB752MJODPC
VITE_REPUTATION=CDG5DMPOPOGK2PJSMI5QKRTPJCRKKTC3SFTUSFXIEOWZKH2534R3BLJ2

# WalletConnect Project ID (get from https://cloud.walletconnect.com)
VITE_WALLETCONNECT_PROJECT_ID=your-walletconnect-project-id

# Token used by the CreateDeal form (default: Futurenet USDC). Must be allowed via escrow_core.set_token_allowed
VITE_USDC_TOKEN=

# Testnet configuration (uncomment to use Testnet instead)
# VITE_NETWORK=testnet
# VITE_RPC_URL=https://soroban-testnet.stellar.org
# VITE_HORIZON_URL=https://horizon-testnet.stellar.org
# VITE_NETWORK_PASSPHRASE=Test SDF Network ; September 2015
```

O token precisa estar liberado no contrato (`escrow_core.set_token_allowed`), senão `create_deal` falha com `Token not allowed`.

### Development

```bash
# Start dev server
npm run dev

# Run unit tests
npm run test:run

# Run E2E tests (o Playwright sobe o dev server em :5173; rode `npx playwright install chromium` na primeira vez)
npm run test:e2e

# Build for production
npm run build

# Lint
npm run lint
```

## Features

### Implemented Flows (UI)

Os fluxos abaixo existem na UI e nos testes com mocks. Contra a rede, o envio de transações ainda não funciona (ver "Known Limitations").

1. **Wallet Connection** - Connect via Stellar Wallets Kit (Freighter, Albedo, WalletConnect)
2. **Create Deal** - Buyer creates escrow deal with seller, token, amount, expiry
3. **Fund Deal** - Buyer funds the deal (transfers tokens to escrow; mints receipt token to seller)
4. **Mark Delivered** - Seller marks delivery (não mexe no recibo)
5. **Release** - Buyer releases funds to seller (burns receipt, transfers tokens)
6. **Dispute** - Só o buyer abre disputa (cria case no arbiter court)
7. **Evidence** - Qualquer conta pode chamar `submit_evidence`; o hash não é gravado on-chain
8. **Ruling** - Arbiter rules with split_bps (0-10000), após o fim da janela de evidência
9. **Resolve** - Court resolves deal per ruling (splits funds, updates reputation)
10. **Expire** - Anyone can expire deal after expiry timestamp
11. **Reputation** - não implementado na UI (só texto na landing page)
12. **Receipt Balance** - não implementado na UI

### Components

| Component | Description |
|-----------|-------------|
| `CreateDeal` | Form to create new escrow deals with validation |
| `DealCard` | Display deal state, actions based on user role/state |
| `DisputeFlow` | Modal for evidence submission and arbiter ruling |
| `ErrorBoundary` | React error boundary with fallback UI |
| `WalletProvider` | Stellar Wallets Kit integration context |

### Contract Integration

Located in `src/lib/contracts.ts`:
- Helpers escritos à mão para os 4 contratos. Os bindings gerados em `src/contracts/generated/` não são importados.
- RPC simulation and transaction submission
- `getDealsForUser` e `getCaseIdByDealId` usam filtro de eventos (`DealCreated`, `CaseOpened`) via RPC, com `startLedger: 0` e `limit: 100`

## Testing

### Unit Tests (Vitest)

```bash
npm run test:run
```

**Current coverage: 37 tests passing**
- `contracts.test.ts` - 5 tests (contract client helpers)
- `CreateDeal.test.tsx` - 9 tests (form validation, submission)
- `DealCard.test.tsx` - 16 tests (state display, actions, errors)
- `DisputeFlow.test.tsx` - 7 tests (evidence form, validation, loading)

### E2E Tests (Playwright)

```bash
npm run test:e2e
```

**Current status (2026-11-29):** 14 testes em 6 arquivos; 3 são placeholders em `describe.skip`. Resultado local: 10 pass, 1 fail (`happy-path.spec.ts:31`, mensagem "invalid seller address" não aparece), 3 skip.
- `create-deal.spec.ts` (5), `deal-card.spec.ts` (2), `dispute-flow.spec.ts` (2) - landing page e formulário
- `happy-path.spec.ts` (3) - formulário com carteira mock; criação/fund/release não são exercitados
- `dispute-flow-e2e.spec.ts`, `expiry-flow.spec.ts` - placeholders (skip)

**Pending E2E implementation:**
- Happy path: Create → Fund → Deliver → Release
- Dispute flow: Dispute → Evidence → Rule → Resolve
- Expiry flow: Expire before fund (refund) / Expire after delivered (auto-release)

## Project Structure

```
app/
├── src/
│   ├── components/
│   │   ├── CreateDeal.tsx      # Deal creation form
│   │   ├── DealCard.tsx        # Deal display + actions
│   │   ├── DisputeFlow.tsx     # Dispute evidence/ruling modal
│   │   ├── ErrorBoundary.tsx   # React error boundary
│   │   └── *.test.tsx          # Vitest unit tests
│   ├── lib/
│   │   ├── contracts.ts        # Contract call helpers (RPC)
│   │   ├── stellar.ts          # Stellar SDK helpers (sign, simulate, submit)
│   │   ├── network.ts          # passphrase (fixo em Testnet)
│   │   ├── e2e.ts              # carteira mock do modo e2e
│   │   ├── WalletProvider.tsx  # Wallets Kit context
│   │   └── ProductionWalletProvider.tsx # carteira real (carregada sob demanda)
│   ├── contracts/generated/    # bindings gerados pelo ctg (não usados pelo app)
│   ├── types/
│   │   └── contracts.ts        # TypeScript interfaces for deals, cases, reputation
│   ├── App.tsx                 # Main app with wallet connection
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

## Accessibility (WCAG AA)

- Semantic HTML structure
- ARIA labels on interactive elements
- Keyboard navigation support
- Color contrast compliance
- Focus indicators
- Screen reader friendly error messages

**Status:** Partial - ErrorBoundary and basic ARIA labels implemented. Full audit pending.

## Known Limitations

1. **Reputação: contadores 16-bit** - Struct `ReputationStats` usa `u32` agora (corrigido overflow 65535)
2. **Deal ID** - `createDeal` devolve o ID da simulação; o ID real depende do ledger em que a transação entra
3. **Mobile responsive** - Not fully tested
4. **E2E tests** - fluxos críticos não cobertos (placeholders em `describe.skip`)
5. **`npm audit`** - 14 vulnerabilidades em dependências de produção (13 high), via `stellar-wallet-kit`/`@reown/appkit` e `axios`
6. **Receipt token não é SEP-41 completo** - não tem `transfer_from`/`burn_from`
7. **Admin multisig** - suportado via `AdminConfig` mas default é single-key
7. **Wiring travada** - `lock_wiring()` executado em `escrow_core` e `arbiter_court` (`wlocked = true` confirmado on-chain em 2026-11-29)

### Corrigidos (2026-11-29)
- ~~Rede fixa em Testnet~~ → Configurável via `VITE_NETWORK`, `VITE_RPC_URL`, etc.
- ~~Envio de transações quebrado~~ → `signAndSubmitHelper` usa `prepareTransaction`, conta real, polling
- ~~`getDeal` falha~~ → Corrigido: lê `persistent` com chave `(deal, deal_id)` + TTL
- ~~`getDealsForUser` vazio~~ → Funcionando (eventos + `get_deal` corrigido)
- ~~Parse deal quebrado~~ → Corrigido: usa campos (`obj.id`) + enum via `Object.keys()`
- ~~Contadores reputação 16-bit~~ → `ReputationStats` com `u32`
- ~~Dispute sem deadline~~ → `dispute_deadline` + `expire_dispute()` (reembolso padrão)
- ~~Árbitro podia ser buyer/seller~~ → Filtra partes no sorteio

## Deployment

The frontend is a static Vite build. Deploy the `dist/` folder to any static hosting (Vercel, Netlify, Cloudflare Pages, GitHub Pages).

Ensure environment variables are set in your hosting platform.

## Related Documentation

- [Main README](../README.md) - Project overview, contracts, deploy guide
- [DEPLOY.md](../docs/DEPLOY.md) - Complete deploy & wire guide
- [COMPOSABILITY_RISKS.md](../docs/COMPOSABILITY_RISKS.md) - Cross-contract risk analysis