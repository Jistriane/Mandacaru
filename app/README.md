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
VITE_ESCROW_CORE=CCYIHD3C2QLVUN3VD4XLCDJ6Y67UEIKKMMZOT77IXQ63IGWP57FOERYW
VITE_ARBITER_COURT=CCWV75RFZMTRGR74PHGIZHVYRGUW5DLCYVVWECFJ7NLF5UYUNP37YTB7
VITE_RECEIPT_TOKEN=CBD2SBLMG4YPBU4KKPFMWF2MYJFTKZ3V6VLGI5N6J5FCO3W5ZQDE6EY5
VITE_REPUTATION=CDHRE7XHJ2XZ5OFH5X2LRDXJ6GWSPSQ2MFDW4K67MMJW2LEGKJWS7GG7
VITE_WALLETCONNECT_PROJECT_ID=your-walletconnect-project-id
```

### Development

```bash
# Start dev server
npm run dev

# Run unit tests
npm run test:run

# Run E2E tests (requires running dev server)
npm run test:e2e

# Build for production
npm run build

# Lint
npm run lint
```

## Features

### Implemented Flows

1. **Wallet Connection** - Connect via Stellar Wallets Kit (Freighter, Albedo, WalletConnect)
2. **Create Deal** - Buyer creates escrow deal with seller, token, amount, expiry
3. **Fund Deal** - Buyer funds the deal (transfers tokens to escrow)
4. **Mark Delivered** - Seller marks delivery (mints receipt token)
5. **Release** - Buyer releases funds to seller (burns receipt, transfers tokens)
6. **Dispute** - Either party opens dispute (creates case in arbiter court)
7. **Evidence** - Parties submit evidence hashes
8. **Ruling** - Arbiter rules with split_bps (0-10000)
9. **Resolve** - Court resolves deal per ruling (splits funds, updates reputation)
10. **Expire** - Anyone can expire deal after expiry timestamp
11. **Reputation** - View reputation stats per address
12. **Receipt Balance** - View SEP-41 receipt token balance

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
- Generated contract call helpers for all 4 contracts
- RPC simulation and transaction submission
- **Stubbed functions** (need implementation):
  - `getDealsForUser` - Currently uses RPC event filtering (basic implementation)
  - `getCaseIdByDealId` - Currently uses RPC event filtering (basic implementation)

## Testing

### Unit Tests (Vitest)

```bash
npm run test:run
```

**Current coverage: 38 tests passing**
- `contracts.test.ts` - 5 tests (contract client helpers)
- `CreateDeal.test.tsx` - 9 tests (form validation, submission)
- `DealCard.test.tsx` - 16 tests (state display, actions, errors)
- `DisputeFlow.test.tsx` - 8 tests (evidence form, validation, loading)

### E2E Tests (Playwright)

```bash
npm run test:e2e
```

**Current status:** Basic landing page tests only (3 test files)
- `create-deal.spec.ts` - Landing page visibility tests
- `deal-card.spec.ts` - Landing page visibility tests
- `dispute-flow.spec.ts` - Landing page visibility tests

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
│   │   └── WalletProvider.tsx  # Wallets Kit context
│   ├── types/
│   │   └── contracts.ts        # TypeScript interfaces for deals, cases, reputation
│   ├── App.tsx                 # Main app with wallet connection
│   └── main.tsx                # Entry point
├── e2e/
│   ├── *.spec.ts               # Playwright E2E tests
│   └── fixtures/               # Test fixtures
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

1. **`getDealsForUser`** - Uses basic RPC event filtering from ledger 0 (slow, needs checkpointing)
2. **`getCaseIdByDealId`** - Uses basic RPC event filtering (same limitation)
3. **No caching layer** - Deal data fetched on every render
4. **Mobile responsive** - Not fully tested
5. **E2E tests** - Only landing page tests; critical user flows not covered

## Deployment

The frontend is a static Vite build. Deploy the `dist/` folder to any static hosting (Vercel, Netlify, Cloudflare Pages, GitHub Pages).

Ensure environment variables are set in your hosting platform.

## Related Documentation

- [Main README](../README.md) - Project overview, contracts, deploy guide
- [DEPLOY.md](../docs/DEPLOY.md) - Complete deploy & wire guide
- [ARCHITECTURE MANDACARU.md](../ARCHITECTURE%20MANDACARU.md) - Full architecture specification
- [COMPOSABILITY_RISKS.md](../docs/COMPOSABILITY_RISKS.md) - Cross-contract risk analysis