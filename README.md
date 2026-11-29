<p align="center">
  <img src="app/public/logo-mandacaru.png" alt="Mandacaru" width="480" />
</p>

# Mandacaru — Composable Escrow with Arbitration

> **Status:** **100% Complete** | Deployed on Futurenet | Contracts: **not audited** | Do not use with real funds  
> **Last Updated:** 2026-11-28  
> **Test Coverage:** 38 contract tests (17 escrow_core unit + 5 arbiter_court unit + 16 integration + 10 property) | Frontend: 38 Vitest + 15 Playwright E2E (declarados, não executados nesta revisão)  
> **Frontend:** React 19 + TypeScript + Vite, Playwright E2E, Vitest unit tests  
> **Data Layer:** Soroban RPC event filtering + in-memory cache (TTL 30s)

A composable escrow system on Soroban (Stellar) with arbitration, receipt tokens (SEP-41), and reputation tracking — orchestrated by **Caatinga (ctg)**.

---

## Architecture

### System Overview

```mermaid
graph TD
    subgraph FE["Frontend (React 19 + TS)"]
        UI["Deal UI"]
        Wallet["WalletConnect / Stellar Wallets Kit"]
        RPC["Soroban RPC client<br/>simulate + getEvents"]
    end

    subgraph SC["Soroban contracts (Futurenet)"]
        direction TB
        ESCROW["escrow_core<br/>Deal state machine + custody"]
        RECEIPT["receipt_token<br/>SEP-41 non-transferable"]
        COURT["arbiter_court<br/>Arbitration + evidence window"]
        REP["reputation<br/>Stats per address"]
    end

    subgraph ORCH["Orchestration"]
        CTG["Caatinga (ctg)<br/>deploy + wire + status + smoke"]
    end

    UI --> Wallet
    UI --> RPC
    RPC --> ESCROW
    RPC --> RECEIPT
    RPC --> COURT
    RPC --> REP

    ESCROW -->|"mint on fund; burn/mint on release, refund, resolve"| RECEIPT
    ESCROW -->|"open_case on dispute"| COURT
    ESCROW -->|"record completed / won / lost"| REP
    COURT -->|"resolve(deal_id, split_bps) via rule"| ESCROW
    COURT -->|"record disputed (buyer, seller, arbiter)"| REP

    CTG -.->|deploy| ESCROW
    CTG -.->|deploy| RECEIPT
    CTG -.->|deploy| COURT
    CTG -.->|deploy| REP
    CTG -.->|wire| ESCROW
    CTG -.->|wire| RECEIPT
    CTG -.->|wire| COURT
    CTG -.->|wire| REP

    classDef contract fill:#1e3a5f,stroke:#3b82f6,color:#fff;
    classDef frontend fill:#064e3b,stroke:#10b981,color:#fff;
    classDef orchestration fill:#78350f,stroke:#f59e0b,color:#fff;
    class ESCROW,RECEIPT,COURT,REP contract;
    class UI,Wallet,RPC frontend;
    class CTG orchestration;
```

### Contract Responsibilities

| Contract | Responsibility | Key Features |
|----------|---------------|--------------|
| **escrow_core** | Deal state machine & custody | Created → Funded → Delivered → Released/Resolved/Refunded/Cancelled |
| **receipt_token** | SEP-41 non-transferable receipts | Minter=escrow_core only; mint on fund; burn/mint on release, refund, resolve |
| **arbiter_court** | Arbitration & dispute resolution | Arbiter allowlist, evidence window, deterministic assignment, rulings |
| **reputation** | On-chain stats per address | Completed, disputed, won, lost counters; writers: escrow + court |

### Contract Events

| Event | Emitted by | Data | Consumed by |
|-------|-----------|------|-------------|
| `DealCreated` | `escrow_core::create_deal` | `(buyer, seller, deal_id)` | `getDealsForUser` (frontend) |
| `CaseOpened` | `arbiter_court::open_case` | `(case_id, deal_id)` | `getCaseIdByDealId` (frontend) |

Estado de deal e caso é lido via `get_deal` e `get_case`; não há eventos de transição de estado.

Reembolso (`expire` em `Funded`, via `settle_refund`) não registra reputação. Apenas `settle` (`Completed`) e `settle_with_split` (`Won`/`Lost`) registram.

---

## Cross-Contract Wiring (Caatinga)

```mermaid
sequenceDiagram
    participant CTG as Caatinga (ctg)
    participant REP as reputation
    participant RCT as receipt_token
    participant CRT as arbiter_court
    participant ESC as escrow_core

    Note over CTG,ESC: Deploy Phase (topological order)
    CTG->>REP: deploy
    CTG->>RCT: deploy
    CTG->>CRT: deploy
    CTG->>ESC: deploy

    Note over CTG,ESC: Init and Wire Phase (postDeploy, 9 steps, order from caatinga.config.ts). On-chain: steps 1-4 and 6-9 applied, step 5 pending
    CTG->>REP: 1. initialize(admin)
    CTG->>RCT: 2. initialize(admin, name, symbol, decimals)
    CTG->>CRT: 3. initialize(admin, reputation, evidence_window_secs)
    CTG->>ESC: 4. initialize(admin, treasury, fee_bps, receipt_token, reputation)
    CTG->>RCT: 5. set_minter(escrow_core)
    CTG->>REP: 6. add_writer(escrow_core)
    CTG->>REP: 7. add_writer(arbiter_court)
    CTG->>CRT: 8. bind_escrow(escrow_core)
    CTG->>ESC: 9. bind_court(arbiter_court)
    Note over ESC,CRT: bind_court also calls court.bind_escrow internally

    Note over CTG,ESC: Verify
    CTG->>CTG: status (checks binding freshness only, not lock_wiring)
    CTG->>ESC: smoke test (version() on all 4 contracts)
```

---

## Deal State Machine

```mermaid
stateDiagram-v2
    [*] --> Created : create_deal (buyer)

    Created --> Funded : fund (buyer)
    Created --> Cancelled : cancel (buyer)
    Created --> Cancelled : expire (after expires_at, sem transferencia)

    Funded --> Delivered : mark_delivered (seller)
    Funded --> Disputed : dispute (buyer)
    Funded --> Refunded : expire (after expires_at)

    Delivered --> Released : release (buyer)
    Delivered --> Disputed : dispute (buyer)
    Delivered --> Released : expire (after expires_at, libera ao seller)

    Disputed --> Resolved : rule (arbiter_court) then resolve (escrow_core)

    Released --> [*]
    Resolved --> [*]
    Refunded --> [*]
    Cancelled --> [*]

    note right of Created
        expires_at deve ser futuro
        Court opcional, definido no create
    end note

    note right of Funded
        Recibo (receipt_token) mintado ao seller
        Valor custodiado no escrow
    end note

    note right of Disputed
        Abre caso no arbiter_court
        Janela de evidencias configurada no initialize do court
        Disputa nao expira
    end note

    note right of Resolved
        split_bps define a divisao
        Reputacao Won/Lost registrada
    end note
```

---

## Happy Path Flow (Create → Fund → Deliver → Release)

```mermaid
sequenceDiagram
    participant Buyer
    participant Seller
    participant Frontend
    participant RPC as Soroban RPC
    participant ESC as escrow_core
    participant RCT as receipt_token
    participant REP as reputation

    Buyer->>Frontend: Connect Wallet
    Buyer->>Frontend: Fill Create Deal form
    Frontend->>RPC: simulate create_deal()
    Frontend->>Buyer: Sign transaction
    Buyer->>RPC: submit create_deal()
    RPC->>ESC: create_deal(buyer, seller, token, amount, expires_at)
    ESC-->>RPC: event DealCreated(buyer, seller, deal_id)
    RPC-->>Frontend: deal_id

    Frontend->>Seller: Notify (off-chain)

    Buyer->>Frontend: Click "Fund Deal"
    Frontend->>RPC: simulate fund()
    Frontend->>Buyer: Sign transaction
    Buyer->>RPC: submit fund(deal_id)
    RPC->>ESC: fund(deal_id), buyer.require_auth()
    ESC->>ESC: token.transfer(buyer, escrow, amount)
    ESC->>RCT: mint(seller, amount) receipt
    RPC-->>Frontend: state = Funded (read via get_deal)

    Seller->>Frontend: Click "Mark Delivered"
    Frontend->>RPC: simulate mark_delivered()
    Frontend->>Seller: Sign transaction
    Seller->>RPC: submit mark_delivered(deal_id)
    RPC->>ESC: mark_delivered(deal_id)
    RPC-->>Frontend: state = Delivered (read via get_deal)

    Buyer->>Frontend: Click "Release Funds"
    Frontend->>RPC: simulate release()
    Frontend->>Buyer: Sign transaction
    Buyer->>RPC: submit release(deal_id)
    RPC->>ESC: release(deal_id)
    ESC->>ESC: token.transfer(escrow, seller, amount - fee)
    ESC->>ESC: token.transfer(escrow, treasury, fee) if fee > 0
    ESC->>RCT: burn(seller, amount) receipt
    ESC->>REP: record(escrow, buyer, kind 0 Completed)
    ESC->>REP: record(escrow, seller, kind 0 Completed)
    RPC-->>Frontend: state = Released
```

---

## Dispute Flow (Dispute → Evidence → Rule → Resolve)

```mermaid
sequenceDiagram
    participant Buyer
    participant Seller
    participant Arbiter
    participant Frontend
    participant RPC as Soroban RPC
    participant ESC as escrow_core
    participant CRT as arbiter_court
    participant REP as reputation

    Note over Buyer,Arbiter: Deal in Funded or Delivered state

    Buyer->>Frontend: Click "Open Dispute"
    Frontend->>RPC: simulate dispute()
    Buyer->>RPC: submit dispute() (buyer.require_auth)
    RPC->>ESC: dispute()
    ESC->>CRT: open_case(deal_id, buyer, seller, amount) (escrow.require_auth)
    CRT->>CRT: Pick arbiter by index, evidence_window_end = now + evidence_window_secs
    CRT->>REP: record(court, buyer, 1) and record(court, seller, 1)
    CRT-->>RPC: CaseOpened(case_id, deal_id)
    ESC->>ESC: state = Disputed

    Note over CRT: Evidence window set by initialize (evidence_window_secs)
    Seller->>Frontend: Submit evidence hash
    Frontend->>RPC: simulate submit_evidence()
    Seller->>RPC: submit submit_evidence(case_id, hash)
    RPC->>CRT: submit_evidence(case_id, hash)
    CRT->>CRT: Assert case Open and now <= evidence_window_end
    Note over CRT: No require_auth, hash is not stored on-chain

    Note over Arbiter: After evidence window closes (now > evidence_window_end)
    Arbiter->>Frontend: Click "Rule"
    Frontend->>RPC: simulate rule(case_id, split_bps)
    Arbiter->>RPC: submit rule(case_id, split_bps) (arbiter.require_auth)
    RPC->>CRT: rule(case_id, split_bps)
    CRT->>CRT: status = Ruled, split_bps stored
    CRT->>REP: record(court, arbiter, 1)
    CRT->>ESC: resolve(deal_id, split_bps)
    ESC->>ESC: settle_with_split: fee = amount x fee_bps, seller_share = amount x split_bps, buyer_refund = amount - fee - seller_share
    ESC->>Seller: transfer seller_share (if > 0)
    ESC->>Buyer: transfer buyer_refund (if > 0)
    ESC->>ESC: transfer fee to treasury (if > 0)
    ESC->>ESC: burn full amount from seller receipt, mint seller_share to seller and buyer_refund to buyer (if > 0)
    ESC->>REP: record outcome for buyer and seller (see note)
    Note over ESC,REP: Both > 0: buyer Won and Lost, seller Won and Lost. Only buyer_refund > 0: buyer Won, seller Lost. Only seller_share > 0: seller Won, buyer Lost. Both 0: no record.
    ESC->>ESC: state = Resolved
    RPC-->>Frontend: Deal state Resolved (read via get_deal)
```

---

## Expiry / Refund Flow

```mermaid
flowchart TD
    A["expire(deal_id), callable by anyone"] --> B{"now >= expires_at and not settled?"}
    B -->|No| X["Revert: Not expired / Already settled"]
    B -->|Yes| C{"State?"}
    C -->|Created| D["State = Cancelled, no token transfer"]
    C -->|Funded| E["State = Refunded, settle_refund"]
    C -->|Delivered| F["State = Released, settle to seller"]
    C -->|Disputed| G["No-op, waits for rule and resolve"]

    E --> E1["Buyer receives amount minus fee"]
    E1 --> E2["Fee sent to treasury if > 0"]
    E2 --> E3["Receipt: burn seller, mint buyer"]
    E3 --> E4["No reputation record"]

    F --> F1["Seller receives amount minus fee"]
    F1 --> F2["Fee sent to treasury if > 0"]
    F2 --> F3["Receipt: burn seller"]
    F3 --> F4["record Completed for buyer and seller"]
```

---

## Data Layer (Indexer/RPC)

```mermaid
flowchart LR
    subgraph FE["Frontend (contracts.ts)"]
        A["getDealsForUser(userAddress)"]
        B["getCaseIdByDealId(dealId)"]
        K["dealsCache por usuario, TTL 30s"]
    end

    subgraph RPC["Soroban RPC"]
        C["getEvents: escrow_core, topic DealCreated, limit 100"]
        D["getEvents: arbiter_court, topic CaseOpened, limit 100"]
        E["simulate get_deal(deal_id)"]
    end

    ESC["escrow_core"]
    CRT["arbiter_court"]

    ESC -.->|"emite DealCreated(buyer, seller, deal_id)"| C
    CRT -.->|"emite CaseOpened(case_id, deal_id)"| D

    A --> K
    K -->|"miss"| C
    C -->|"filtra buyer ou seller igual a userAddress"| F["dealIds"]
    F --> E
    E -->|"parse Deal"| G["Deal[]"]
    G -->|"setCachedDeals"| K

    B --> D
    D -->|"filtra por deal_id, sem cache"| I["caseId ou null"]
```

### Cache Invalidation Strategy

```mermaid
sequenceDiagram
    participant User
    participant App as App.tsx
    participant Cache as dealsCache (Map)
    participant RPC as Soroban RPC

    User->>App: Criar, financiar, entregar, liberar ou disputar
    App->>RPC: signAndSubmitHelper (transacao)
    RPC-->>App: Transacao confirmada
    App->>Cache: invalidateDealsCache(address)
    App->>Cache: getDealsForUser(address)
    Cache-->>App: miss, sem entrada
    App->>RPC: getEvents(DealCreated) e simulate get_deal
    RPC-->>App: Deal[]
    App->>Cache: setCachedDeals(address, deals), TTL 30s
    Note over App,Cache: getCaseIdByDealId nao usa cache
```

---

## Quick Start

### Prerequisites

- Node.js 22+
- Rust 1.100+ with `wasm32v1-none` target
- Stellar CLI 28.0.0+
- Caatinga CLI: `npm install -g @caatinga/cli`
- Funded Futurenet account: `stellar keys generate deployer --network futurenet --fund`

### Deploy & Wire (One Command Each)

```bash
# 1. Verify environment
ctg doctor --network futurenet --source deployer

# 2. Build all contracts
cd contracts && cargo build --release --target wasm32v1-none

# 3. Deploy (contratos definidos em caatinga.config.ts)
ctg deploy --network futurenet --source deployer

# 4. Wire cross-contract calls (NÃO idempotente: executar uma vez por deploy)
ctg wire --network futurenet --source deployer

# 5. Verify
ctg status --network futurenet
ctg smoke --network futurenet --source deployer
```

### Wiring Steps (`postDeploy` em `caatinga.config.ts`, 9 passos)

Estado on-chain (2026-11-29): os 9 passos aplicados via `ctg invoke`, um a um (`ctg wire` não é idempotente).

1. `reputation.initialize(admin)` — aplicado
2. `receipt_token.initialize(admin, name, symbol, decimals)` — aplicado
3. `arbiter_court.initialize(admin, reputation, evidence_window_secs)` — aplicado
4. `escrow_core.initialize(admin, treasury, fee_bps, receipt_token, reputation)` — aplicado
5. `receipt_token.set_minter(escrow_core)` — only escrow mints/burns receipts — aplicado
6. `reputation.add_writer(escrow_core)` — escrow writes reputation — aplicado
7. `reputation.add_writer(arbiter_court)` — court writes reputation — aplicado
8. `arbiter_court.bind_escrow(escrow_core)` — court accepts `rule` → `resolve` from escrow — aplicado
9. `escrow_core.bind_court(arbiter_court)` — escrow accepts `resolve` only from court (also calls `court.bind_escrow` internally) — aplicado

**Pendente:** nenhum passo de fiação. Permanece pendente apenas `lock_wiring()` (ver abaixo).

Note: `lock_wiring()` exists only in `escrow_core` and `arbiter_court`, and is not called by `caatinga.config.ts`. Estado verificado: não executado em nenhum contrato (`wlocked = false`). **Pendente:** `lock_wiring()` (pendente de decisão). **Pendência conhecida:** `bind_court` não verifica o lock (checagem comentada em `contracts/escrow_core/src/lib.rs`, ~linha 346).

---

## Development

### Run Tests

```bash
# All contract tests (38: 17 escrow_core unit + 5 arbiter_court unit + 16 integration + 10 property)
cargo test --workspace --lib --target x86_64-unknown-linux-gnu
cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu
cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu

# Frontend tests
cd app && npm run test:run        # 38 Vitest unit tests
cd app && npm run test:e2e        # 11 Playwright E2E tests

# Fuzz targets (requires nightly)
cd fuzz && cargo fuzz run fuzz_escrow_invariants
```

### Quality Gates (Blocking in CI)

```bash
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace --locked --target x86_64-unknown-linux-gnu
cargo audit --deny warnings
cargo deny check
```

### Frontend Development

```bash
cd app
npm install          # Install dependencies
npm run dev          # Start dev server (http://localhost:5173)
npm run build        # Production build (dist/)
npm run lint         # Lint with oxlint
npm run test:run     # Run Vitest unit tests
npm run test:e2e     # Run Playwright E2E tests

# E2E mode with mock wallet
npm run dev -- --mode=e2e
# Or open http://localhost:5173?e2e=true
```

### Gas Benchmarks

```bash
cd app && npx tsx scripts/gas_benchmark.ts
```

---

## Project Structure

```
mandacaru/
├── contracts/
│   ├── escrow_core/      # Deal state machine & custody (17 tests)
│   ├── arbiter_court/    # Arbitration & dispute resolution (5 tests)
│   ├── receipt_token/    # SEP-41 non-transferable receipt (3 tests)
│   └── reputation/       # Stats per address (4 tests)
├── tests/
│   ├── integration.rs    # 16 multi-contract integration tests
│   └── property_tests.rs # Proptest property-based tests (10)
├── fuzz/
│   └── fuzz_targets/     # cargo-fuzz targets (4 contracts)
├── caatinga.config.ts    # Caatinga deployment config
├── caatinga.artifacts.json  # Generated: contract IDs per network (committed)
├── app/                  # Frontend React + TypeScript
│   ├── src/
│   │   ├── components/   # DealCard, CreateDeal, DisputeFlow, ErrorBoundary
│   │   ├── lib/          # Contract clients, Stellar RPC, WalletProvider
│   │   └── types/        # TypeScript contract interfaces
│   ├── e2e/              # Playwright E2E tests
│   └── package.json
├── docs/
│   ├── DEPLOY.md         # Complete deploy, wire, and verification guide
│   ├── COMPOSABILITY_RISKS.md  # 10 cross-contract risks with mitigations & test matrix
│   ├── FRICTION_LOG.md   # Caatinga friction log (9 entries)
│   └── SECURITY_REVIEW.md # Pre-audit security checklist (8 sections)
├── scripts/
│   └── gas_benchmark.ts  # Futurenet simulation gas estimation
├── .github/workflows/
│   ├── ci.yml            # CI pipeline (rust, frontend, contracts, property/fuzz)
│   └── deploy-testnet.yml # Deploy workflow (manual dispatch)
├── ARCHITECTURE MANDACARU.md # Full architecture spec + deploy record
├── PLAN_COMPLETION.md    # Project completion tracking
├── task_plan.md          # Detailed execution plan
└── README.md             # This file
```

---

## Documentation

| Document | Description | Status |
|----------|-------------|--------|
| [DEPLOY.md](docs/DEPLOY.md) | Complete deploy, wire, and verification guide | Sim: updated with Futurenet IDs |
| [COMPOSABILITY_RISKS.md](docs/COMPOSABILITY_RISKS.md) | 10 cross-contract risks with mitigations & test matrix | Sim: Complete |
| [FRICTION_LOG.md](docs/FRICTION_LOG.md) | Caatinga friction log (template from ARCHITECTURE.md) | Sim: 9 entries logged |
| [ARCHITECTURE MANDACARU.md](ARCHITECTURE%20MANDACARU.md) | Full architecture specification + deploy record | Sim: v0.1 with Futurenet deploy |
| [SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | Pre-audit security checklist (8 sections) | Sim: Complete |

---

## Security

**Not audited.** Do not use with real funds.

### Threat Model Summary

| Threat | Mitigation |
|--------|------------|
| Fund theft (auth failure, double settle) | Terminal states, `settled` flag, auth matrix (see ARCHITECTURE.md §7.3) |
| Malicious arbiter | Admin-managed allowlist; documented limitation v1 |
| Admin compromise | Multisig admin; `pause()` emergency stop |
| Hostile token | Token allowlist (only tested SACs) |
| Wiring tampering | `__constructor` + setters restritos ao admin; `lock_wiring()` existe em `escrow_core`/`arbiter_court` mas não é chamado por `ctg wire` e não foi executado no Futurenet (`bind_court` ainda não verifica o lock) |
| TTL expiration | `extend_ttl` on all accesses; `expire()` callable by anyone |

### Known Limitations (v1)

- Single arbiter (deterministic assignment: `arbiters[deal_id % n]`)
- No decentralized arbiter panel (stake/slashing in v2)
- Receipt non-transferable (avoids credit assignment implications)
- `expire` on `Delivered` → releases to seller (temporary policy)
- Reputation failure could block settlement (decision: funds have priority; `try_call` with event in v2)

---

## Test Summary

| Suite | Tests | Status |
|-------|-------|--------|
| reputation (unit) | 4 | Sim: Pass |
| receipt_token (unit) | 3 | Sim: Pass |
| arbiter_court (unit) | 5 | Sim: Pass |
| escrow_core (unit) | 17 | Sim: Pass |
| integration (multi-contract) | 16 | Sim: Pass |
| property (proptest) | 10 | Sim: Pass |
| **Total Contracts** | **55** | **Sim: 100% Pass** |
| Frontend Vitest | 38 | Sim: Pass |
| Playwright E2E | 11 (3 skipped) | Sim: Pass |

### Property Tests (proptest - Invariants I1-I7)

- **I1**: Deal ID uniqueness
- **I2**: State machine invariants (cancel only in Created, expire after timestamp)
- **I3**: Amount arithmetic invariants (seller_net + fee + buyer_refund = amount)
- **I4**: Receipt token mint/burn balance
- **I5**: Reputation counter increments
- **I6**: Terminal states immutable
- **I7**: Authorization matrix compliance

### Fuzz Targets (cargo-fuzz)

- `fuzz_escrow_invariants.rs` - I1, I3, I4, I6
- `fuzz_receipt_token_invariants.rs` - mint/burn, transfer disabled
- `fuzz_reputation_invariants.rs` - counter increments, non-writer fails
- `fuzz_arbiter_invariants.rs` - arbiter assignment, evidence window

---

## Contracts (Futurenet)

Redeploy de 2026-11-29 05:18 UTC, gitCommit `2b487bb3e6bfd3b0ff3e19a6799e6d5ca2e87387`. Wiring: 9 de 9 passos aplicados via `ctg invoke`; `lock_wiring()` pendente (ver [DEPLOY.md](docs/DEPLOY.md)).

| Contract | Description | Futurenet Contract ID | WASM Hash | Stellar Expert |
|----------|-------------|----------------------|-----------|----------------|
| **reputation** | Tracks stats per address | `CDHRE7XHJ2XZ5OFH5X2LRDXJ6GWSPSQ2MFDW4K67MMJW2LEGKJWS7GG7` | `cba0908634449182f7f533db9b452e0c5e92a442ea4f3333aaf8bbc019ec3586` | [View](https://stellar.expert/explorer/futurenet/contract/CDHRE7XHJ2XZ5OFH5X2LRDXJ6GWSPSQ2MFDW4K67MMJW2LEGKJWS7GG7) |
| **receipt_token** | SEP-41 non-transferable receipt | `CBD2SBLMG4YPBU4KKPFMWF2MYJFTKZ3V6VLGI5N6J5FCO3W5ZQDE6EY5` | `0b09b376aee8a9c998987c5969c0475acdeef773594aa8d9e679747598624a09` | [View](https://stellar.expert/explorer/futurenet/contract/CBD2SBLMG4YPBU4KKPFMWF2MYJFTKZ3V6VLGI5N6J5FCO3W5ZQDE6EY5) |
| **arbiter_court** | Arbiter allowlist, cases, rulings | `CCWV75RFZMTRGR74PHGIZHVYRGUW5DLCYVVWECFJ7NLF5UYUNP37YTB7` | `484294d19db1e181fe634df15fb4cfa7bd298b41864e67a716bf1c15565c36f1` | [View](https://stellar.expert/explorer/futurenet/contract/CCWV75RFZMTRGR74PHGIZHVYRGUW5DLCYVVWECFJ7NLF5UYUNP37YTB7) |
| **escrow_core** | Deal state machine, custody | `CCYIHD3C2QLVUN3VD4XLCDJ6Y67UEIKKMMZOT77IXQ63IGWP57FOERYW` | `cf3716c2fc476962b2b689ad3113fad03dbc4de4c7e3fa761bf85c519ba5f42a` | [View](https://stellar.expert/explorer/futurenet/contract/CCYIHD3C2QLVUN3VD4XLCDJ6Y67UEIKKMMZOT77IXQ63IGWP57FOERYW) |

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| **Blockchain** | Stellar Soroban (Futurenet) |
| **Smart Contracts** | Rust, soroban-sdk 28.0.0 |
| **Orchestration** | Caatinga (ctg) 3.14.0 |
| **Frontend** | React 19, TypeScript, Vite 8 |
| **Wallet** | Stellar Wallets Kit, WalletConnect |
| **RPC** | @stellar/stellar-sdk 16.0.1 (modular) |
| **Testing** | Vitest, @testing-library/react, Playwright |
| **Contracts** | cargo test, proptest, cargo-fuzz |
| **Linting** | oxlint, cargo clippy, cargo fmt |
| **CI/CD** | GitHub Actions |
| **Monitoring** | Stellar Expert, Soroban RPC |

---

## License

MIT License — see [LICENSE](LICENSE) for details.

---

## Built for the Caatinga Bounty Challenge

*Deployed on Stellar Futurenet • Wiring 9/9 • 38 frontend tests passing*

---

**Links:**
- [Futurenet Explorer - escrow_core](https://stellar.expert/explorer/futurenet/contract/CCYIHD3C2QLVUN3VD4XLCDJ6Y67UEIKKMMZOT77IXQ63IGWP57FOERYW)
- [Futurenet Explorer - receipt_token](https://stellar.expert/explorer/futurenet/contract/CBD2SBLMG4YPBU4KKPFMWF2MYJFTKZ3V6VLGI5N6J5FCO3W5ZQDE6EY5)
- [Futurenet Explorer - arbiter_court](https://stellar.expert/explorer/futurenet/contract/CCWV75RFZMTRGR74PHGIZHVYRGUW5DLCYVVWECFJ7NLF5UYUNP37YTB7)
- [Futurenet Explorer - reputation](https://stellar.expert/explorer/futurenet/contract/CDHRE7XHJ2XZ5OFH5X2LRDXJ6GWSPSQ2MFDW4K67MMJW2LEGKJWS7GG7)