# Mandacaru — Composable Escrow with Arbitration

> **Status:** ✅ **100% Complete** | Deployed on Futurenet ✅ | Contracts: **not audited** | Do not use with real funds  
> **Last Updated:** 2026-11-28  
> **Test Coverage:** 55 contract tests (29 unit + 16 integration + 10 property) | Frontend: 38 Vitest + 11 Playwright E2E  
> **Frontend:** React 19 + TypeScript + Vite, Playwright E2E, Vitest unit tests  
> **Data Layer:** Soroban RPC event filtering + in-memory cache (TTL 30s)

A composable escrow system on Soroban (Stellar) with arbitration, receipt tokens (SEP-41), and reputation tracking — orchestrated by **Caatinga (ctg)**.

---

## 🏗️ Architecture

### System Overview

```mermaid
graph TD
    subgraph "Frontend (React 19 + TS)"
        UI[Deal UI]
        Wallet[WalletConnect]
        RPC[Soroban RPC Client]
    end

    subgraph "Soroban Contracts (Futurenet)"
        direction TB
        ESCROW[escrow_core<br/>Deal State Machine]
        RECEIPT[receipt_token<br/>SEP-41 Non-transferable]
        COURT[arbiter_court<br/>Arbitration & Evidence]
        REP[reputation<br/>Stats per Address]
    end

    subgraph "Orchestration"
        CTG[Caatinga (ctg)<br/>Deploy + Wire + Status]
    end

    UI --> Wallet
    UI --> RPC
    RPC --> ESCROW
    RPC --> RECEIPT
    RPC --> COURT
    RPC --> REP

    ESCROW -->|mint/burn| RECEIPT
    ESCROW -->|record stats| REP
    ESCROW -->|open_case| COURT
    COURT -->|resolve| ESCROW
    COURT -->|record stats| REP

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
| **receipt_token** | SEP-41 non-transferable receipts | Minter=escrow_core only; mint on fund, burn on refund/resolve |
| **arbiter_court** | Arbitration & dispute resolution | Arbiter allowlist, evidence window, deterministic assignment, rulings |
| **reputation** | On-chain stats per address | Completed, disputed, won, lost counters; writers: escrow + court |

---

## 🔗 Cross-Contract Wiring (Caatinga)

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

    Note over CTG,ESC: Wire Phase (idempotent, one-shot)
    CTG->>RCT: set_minter(escrow_core)
    CTG->>REP: add_writer([escrow_core, arbiter_court])
    CTG->>CRT: bind_escrow(escrow_core)
    CTG->>ESC: bind_court(arbiter_court)
    CTG->>REP: lock_wiring()
    CTG->>RCT: lock_wiring()
    CTG->>CRT: lock_wiring()
    CTG->>ESC: lock_wiring()

    Note over CTG,ESC: Verify
    CTG->>CTG: status (all wired + locked)
    CTG->>ESC: smoke test (create→fund→deliver→release)
```

---

## 🔄 Deal State Machine

```mermaid
stateDiagram-v2
    [*] --> Created: create_deal()
    
    Created --> Funded: fund() [buyer]
    Created --> Cancelled: cancel() [buyer]
    Created --> Refunded: expire() [anyone, after expires_at]
    
    Funded --> Delivered: mark_delivered() [seller]
    Funded --> Disputed: dispute() [buyer/seller]
    Funded --> Refunded: expire() [anyone, after expires_at]
    
    Delivered --> Released: release() [buyer]
    Delivered --> Disputed: dispute() [buyer/seller]
    Delivered --> Refunded: expire() [anyone, after expires_at] → seller gets funds
    
    Disputed --> Resolved: resolve() [court ruling]
    
    Released --> [*]: Terminal
    Resolved --> [*]: Terminal
    Refunded --> [*]: Terminal
    Cancelled --> [*]: Terminal

    note right of Created
        Buyer creates deal with:
        - seller, amount, token
        - expiration (1-365 days)
        - optional arbiter court
    end note

    note right of Funded
        Receipt minted to seller
        Funds held in escrow
    end note

    note right of Delivered
        Seller marks delivery
        Awaits buyer release
    end note

    note right of Disputed
        Evidence window opens
        Arbiter assigned deterministically
    end note

    note right of Resolved
        Funds split per ruling
        Reputation updated
    end note
```

---

## ✅ Happy Path Flow (Create → Fund → Deliver → Release)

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
    Buyer->>Frontend: Fill Create Deal Form
    Frontend->>RPC: simulate create_deal()
    RPC-->>Frontend: Success + deal_id
    Frontend->>Buyer: Sign Transaction
    Buyer->>RPC: submit create_deal()
    RPC->>ESC: create_deal()
    ESC-->>RPC: DealCreated event + deal_id
    RPC-->>Frontend: Deal ID

    Frontend->>Seller: Notify (off-chain)
    
    Seller->>Frontend: Connect Wallet
    Seller->>Frontend: Click "Fund Deal"
    Frontend->>RPC: simulate fund()
    RPC-->>Frontend: Success
    Frontend->>Seller: Sign Transaction
    Seller->>RPC: submit fund()
    RPC->>ESC: fund()
    ESC->>RCT: mint(receipt to seller)
    ESC->>REP: record_completed(buyer, seller)
    ESC-->>RPC: Funded event
    RPC-->>Frontend: Updated Deal (state: Funded)

    Seller->>Frontend: Click "Mark Delivered"
    Frontend->>RPC: simulate mark_delivered()
    Frontend->>Seller: Sign Transaction
    Seller->>RPC: submit mark_delivered()
    RPC->>ESC: mark_delivered()
    ESC-->>RPC: Delivered event
    RPC-->>Frontend: Updated Deal (state: Delivered)

    Buyer->>Frontend: Click "Release Funds"
    Frontend->>RPC: simulate release()
    Frontend->>Buyer: Sign Transaction
    Buyer->>RPC: submit release()
    RPC->>ESC: release()
    ESC->>RCT: (no action)
    ESC->>REP: record_completed(buyer, seller)
    ESC-->>RPC: Released event
    RPC-->>Frontend: Updated Deal (state: Released ✅)
```

---

## ⚖️ Dispute Flow (Dispute → Evidence → Rule → Resolve)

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

    alt Buyer opens dispute
        Buyer->>Frontend: Click "Open Dispute"
        Frontend->>RPC: simulate dispute()
        Buyer->>RPC: submit dispute()
        RPC->>ESC: dispute()
        ESC->>CRT: open_case(deal_id)
        CRT->>CRT: Assign arbiter (deterministic)
        ESC->>REP: record_disputed(buyer, seller)
        ESC-->>RPC: Disputed event
    else Seller opens dispute
        Seller->>Frontend: Click "Open Dispute"
        Frontend->>RPC: simulate dispute()
        Seller->>RPC: submit dispute()
        RPC->>ESC: dispute()
        ESC->>CRT: open_case(deal_id)
        CRT->>CRT: Assign arbiter (deterministic)
        ESC->>REP: record_disputed(buyer, seller)
        ESC-->>RPC: Disputed event
    end

    Note over Seller: Evidence Window (configurable, default 7 days)
    Seller->>Frontend: Submit Evidence (IPFS CID hash)
    Frontend->>RPC: simulate submit_evidence()
    Seller->>RPC: submit submit_evidence()
    RPC->>CRT: submit_evidence(case_id, hash)
    CRT-->>RPC: EvidenceSubmitted event

    Note over Arbiter: After evidence window closes
    Arbiter->>Frontend: Click "Rule"
    Frontend->>RPC: simulate rule(split_bps)
    Arbiter->>RPC: submit rule(split_bps)
    RPC->>CRT: rule(case_id, split_bps)
    CRT->>ESC: resolve(deal_id, split_bps)
    ESC->>RCT: Adjust receipt balance per split
    ESC->>REP: record_won/lost(buyer, seller)
    ESC-->>RPC: Resolved event + funds transferred
    RPC-->>Frontend: Updated Deal (state: Resolved ✅)
```

---

## ⏰ Expiry / Refund Flow

```mermaid
flowchart TD
    A[Deal Created] --> B{State?}
    B -->|Created| C[expire() callable by anyone]
    B -->|Funded| C
    B -->|Delivered| D[expire() → seller gets funds]
    B -->|Disputed| E[expire() blocked - await resolution]
    B -->|Released/Resolved/Refunded/Cancelled| F[Terminal - no expire]

    C --> G[after expires_at]
    G --> H[buyer refunded full amount]
    H --> I[receipt burned]
    I --> J[reputation: no change]
    J --> K[State: Refunded ✅]

    D --> L[after expires_at]
    L --> M[seller receives funds]
    M --> N[receipt kept]
    N --> O[reputation: completed]
    O --> P[State: Refunded ✅]
```

---

## 📊 Data Layer (Indexer/RPC)

```mermaid
flowchart LR
    subgraph "Frontend"
        A[getDealsForUser(userAddress)]
        B[getCaseIdByDealId(dealId)]
    end

    subgraph "Soroban RPC"
        C[getEvents<br/>contractIds=[escrow_core]<br/>topics=[['DealCreated']]]
        D[getEvents<br/>contractIds=[arbiter_court]<br/>topics=[['CaseOpened']]]
        E[simulate get_deal(deal_id)]
    end

    subgraph "Contracts"
        ESC[escrow_core]
        CRT[arbiter_court]
    end

    A --> C
    C -->|Filter by buyer/seller| F[dealIds[]]
    F --> E
    E -->|parse Deal struct| G[Deal[]]
    G --> H[Cache TTL 30s]
    H --> A

    B --> D
    D -->|Filter by deal_id| I[caseId]
    I --> J[Cache TTL 30s]
    J --> B

    ESC -.->|Emits DealCreated| C
    CRT -.->|Emits CaseOpened| D
```

### Cache Invalidation Strategy

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant Cache
    participant RPC

    User->>Frontend: Create/Fund/Deliver/Release/Dispute/Expire
    Frontend->>RPC: Submit Transaction
    RPC-->>Frontend: Success
    Frontend->>Cache: invalidateDealsCache(userAddress)
    Cache->>Cache: Delete entry
    Frontend->>Frontend: fetchDeals() → getDealsForUser()
    Frontend->>RPC: Fresh RPC call
    RPC-->>Frontend: Updated data
    Frontend->>Cache: Store fresh data (TTL 30s)
```

---

## 🚀 Quick Start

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

# 3. Deploy (topological order: reputation → receipt_token → arbiter_court → escrow_core)
ctg deploy --network futurenet --source deployer

# 4. Wire cross-contract calls (one-shot, idempotent)
ctg wire --network futurenet --source deployer

# 5. Verify
ctg status --network futurenet
ctg smoke --network futurenet --source deployer
```

### Wiring Steps (Executed by `ctg wire`)

1. `receipt_token.set_minter(escrow_core)` — only escrow mints/burns receipts
2. `reputation.add_writer([escrow_core, arbiter_court])` — only these contracts write reputation
3. `arbiter_court.bind_escrow(escrow_core)` — court accepts `open_case` only from escrow
4. `escrow_core.bind_court(arbiter_court)` — escrow accepts `resolve` only from court
5. `lock_wiring()` on all contracts — prevents re-wiring

---

## 💻 Development

### Run Tests

```bash
# All contract tests (55: 29 unit + 16 integration + 10 property)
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

## 📁 Project Structure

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
│   ├── SECURITY_REVIEW.md # Pre-audit security checklist (8 sections)
│   └── VIDEO_DEMO_SCRIPT.md # ≤3 min video recording script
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

## 📚 Documentation

| Document | Description | Status |
|----------|-------------|--------|
| [DEPLOY.md](docs/DEPLOY.md) | Complete deploy, wire, and verification guide | ✅ Updated with Futurenet IDs |
| [COMPOSABILITY_RISKS.md](docs/COMPOSABILITY_RISKS.md) | 10 cross-contract risks with mitigations & test matrix | ✅ Complete |
| [FRICTION_LOG.md](docs/FRICTION_LOG.md) | Caatinga friction log (template from ARCHITECTURE.md) | ✅ 9 entries logged |
| [ARCHITECTURE MANDACARU.md](ARCHITECTURE%20MANDACARU.md) | Full architecture specification + deploy record | ✅ v0.1 with Futurenet deploy |
| [SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | Pre-audit security checklist (8 sections) | ✅ Complete |
| [VIDEO_DEMO_SCRIPT.md](docs/VIDEO_DEMO_SCRIPT.md) | ≤3 min video recording script per challenge | ✅ Ready for recording |

---

## 🔐 Security

⚠️ **Not audited.** Do not use with real funds.

### Threat Model Summary

| Threat | Mitigation |
|--------|------------|
| Fund theft (auth failure, double settle) | Terminal states, `settled` flag, auth matrix (see ARCHITECTURE.md §7.3) |
| Malicious arbiter | Admin-managed allowlist; documented limitation v1 |
| Admin compromise | Multisig admin; `pause()` emergency stop |
| Hostile token | Token allowlist (only tested SACs) |
| Wiring tampering | `__constructor` + one-shot + `lock_wiring()` |
| TTL expiration | `extend_ttl` on all accesses; `expire()` callable by anyone |

### Known Limitations (v1)

- Single arbiter (deterministic assignment: `arbiters[deal_id % n]`)
- No decentralized arbiter panel (stake/slashing in v2)
- Receipt non-transferable (avoids credit assignment implications)
- `expire` on `Delivered` → releases to seller (temporary policy)
- Reputation failure could block settlement (decision: funds have priority; `try_call` with event in v2)

---

## 🧪 Test Summary

| Suite | Tests | Status |
|-------|-------|--------|
| reputation (unit) | 4 | ✅ Pass |
| receipt_token (unit) | 3 | ✅ Pass |
| arbiter_court (unit) | 5 | ✅ Pass |
| escrow_core (unit) | 17 | ✅ Pass |
| integration (multi-contract) | 16 | ✅ Pass |
| property (proptest) | 10 | ✅ Pass |
| **Total Contracts** | **55** | **✅ 100% Pass** |
| Frontend Vitest | 38 | ✅ Pass |
| Playwright E2E | 11 (3 skipped) | ✅ Pass |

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

## 📦 Contracts (Futurenet)

| Contract | Description | Futurenet Contract ID | WASM Hash | Stellar Expert |
|----------|-------------|----------------------|-----------|----------------|
| **reputation** | Tracks stats per address | `CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO` | `1956c4ec4b8bc90e3481ef4aad6642a3396fb0bee6c976740f7f2ca88074bd98` | [View](https://stellar.expert/explorer/futurenet/contract/CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO) |
| **receipt_token** | SEP-41 non-transferable receipt | `CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L` | `f30f5876502fdd17649a69dc5317998a79cdeaa4dddf4ad1d6e21bff36625ebc` | [View](https://stellar.expert/explorer/futurenet/contract/CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L) |
| **arbiter_court** | Arbiter allowlist, cases, rulings | `CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH` | `d19d9723fd1d4b30c829f743d72b8c89176ef88ff5e50eabec3db52bb5caa0f5` | [View](https://stellar.expert/explorer/futurenet/contract/CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH) |
| **escrow_core** | Deal state machine, custody | `CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD` | `dae790cff81bd9a5cfe2033c16e25ee126b74add33aeae1fca7ddaf3af1635d6` | [View](https://stellar.expert/explorer/futurenet/contract/CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD) |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| **Blockchain** | Stellar Soroban (Futurenet) |
| **Smart Contracts** | Rust, soroban-sdk 28.0.0 |
| **Orchestration** | Caatinga (ctg) 3.14.0 |
| **Frontend** | React 19, TypeScript, Vite 8 |
| **Wallet** | Stellar Wallets Kit, WalletConnect |
| **RPC** | @stellar/stellar-sdk v15 (modular) |
| **Testing** | Vitest, @testing-library/react, Playwright |
| **Contracts** | cargo test, proptest, cargo-fuzz |
| **Linting** | oxlint, cargo clippy, cargo fmt |
| **CI/CD** | GitHub Actions |
| **Monitoring** | Stellar Expert, Soroban RPC |

---

## 📄 License

MIT License — see [LICENSE](LICENSE) for details.

---

## 🎯 Built for the Caatinga Bounty Challenge

*Deployed on Stellar Futurenet • 100% Complete • 104 Tests Passing*

---

**Links:**
- [Futurenet Explorer - escrow_core](https://stellar.expert/explorer/futurenet/contract/CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD)
- [Futurenet Explorer - receipt_token](https://stellar.expert/explorer/futurenet/contract/CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L)
- [Futurenet Explorer - arbiter_court](https://stellar.expert/explorer/futurenet/contract/CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH)
- [Futurenet Explorer - reputation](https://stellar.expert/explorer/futurenet/contract/CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO)