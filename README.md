<p align="center">
  <img src="app/public/logo-mandacaru.png" alt="Mandacaru" width="480" />
</p>

# Mandacaru — Composable Escrow with Arbitration

> **Status:** Deployed on Futurenet (wired and locked; no deal created yet) | Contracts: **not audited** | Core defects fixed in code | Do not use with real funds  
> **Last Updated:** 2026-11-29  
> **Test Coverage:** 60 contract tests passing (29 unit + 16 integration + 15 property), 6 ignored | Frontend: 37 Vitest | E2E: 14 Playwright (10 pass, 1 fail, 3 skip)  
> **Frontend:** React 19 + TypeScript + Vite, Playwright E2E, Vitest unit tests  
> **Data Layer:** Soroban RPC event filtering + in-memory cache (TTL 30s, auto-invalidation on mutation)

A composable escrow system on Soroban (Stellar) with arbitration, receipt tokens (SEP-41), and reputation tracking — orchestrated by **Caatinga (ctg)**.

---

## Architecture

### System Overview

```mermaid
graph TD
    subgraph FE["Frontend (React 19 + TS)"]
        UI["Deal UI"]
        Wallet["WalletConnect / Stellar Wallets Kit"]
        RPC["Soroban RPC client<br/>prepareTransaction + getEvents"]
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
| **escrow_core** | Deal state machine & custody | Created → Funded → Delivered → Released/Resolved/Refunded/Cancelled; `__constructor` init; `lock_wiring` with `Wired` event; multisig admin |
| **receipt_token** | SEP-41 non-transferable receipts | Minter=escrow_core only; mint on fund; burn/mint on release, refund, resolve; `__constructor` init; multisig admin |
| **arbiter_court** | Arbitration & dispute resolution | Arbiter allowlist (deduplicated), evidence window, deterministic assignment (`case_id % n`), `rule`/`expire_dispute`; `__constructor` init; `lock_wiring` with `Wired` event; multisig admin |
| **reputation** | On-chain stats per address | Completed, disputed, won, lost counters (u32); writers: escrow + court; `__constructor` init; multisig admin |

### Contract Events

| Event | Emitted by | Data | Consumed by |
|-------|-----------|------|-------------|
| `DealCreated` | `escrow_core::create_deal` | `(buyer, seller, deal_id)` | `getDealsForUser` (frontend) |
| `CaseOpened` | `arbiter_court::open_case` | `(case_id, deal_id, arbiter)` | `getCaseIdByDealId` (frontend) |
| `Wired` | `lock_wiring()` | `(contract_address)` | Observability / `ctg status` |
| `AdminConfigUpdated` | `set_admin_config()` | `(admin, threshold)` | Observability |

Deal/case state read via `get_deal` / `get_case`; no state-transition events emitted.  
Refund (`expire` in `Funded`, via `settle_refund`) does not record reputation. Only `settle` (`Completed`) and `settle_with_split` (`Won`/`Lost`) do.

---

## Cross-Contract Wiring (Caatinga)

```mermaid
sequenceDiagram
    participant CTG as Caatinga (ctg)
    participant REP as reputation
    participant RCT as receipt_token
    participant CRT as arbiter_court
    participant ESC as escrow_core

    Note over CTG,ESC: Deploy Phase (topological order, via __constructor)
    CTG->>REP: deploy(__constructor: admin)
    CTG->>RCT: deploy(__constructor: admin, name, symbol, decimals)
    CTG->>CRT: deploy(__constructor: admin, reputation, evidence_window_secs, dispute_timeout_secs)
    CTG->>ESC: deploy(__constructor: admin, treasury, fee_bps, receipt_token, reputation)

    Note over CTG,ESC: Wire Phase (postDeploy, 5 steps from caatinga.config.ts)
    CTG->>RCT: 1. set_minter(escrow_core)
    CTG->>REP: 2. add_writer(escrow_core)
    CTG->>REP: 3. add_writer(arbiter_court)
    CTG->>CRT: 4. bind_escrow(escrow_core)
    CTG->>ESC: 5. bind_court(arbiter_court)  (also calls court.bind_escrow internally)

    Note over CTG,ESC: Lock Wiring (manual, outside ctg wire)
    CTG->>ESC: lock_wiring()  -- emits Wired event
    CTG->>CRT: lock_wiring()  -- emits Wired event

    Note over CTG,ESC: Post-Wire Config (manual, outside postDeploy)
    CTG->>ESC: set_token_allowed(USDC_TOKEN, true)
    CTG->>CRT: add_arbiter(ARBITER_ADDRESS)

    Note over CTG,ESC: Verify
    CTG->>CTG: status (bindings fresh + lock_wiring confirmed)
    CTG->>ESC: smoke test (version() on all 4 contracts)
```

---

## Deal State Machine

```mermaid
stateDiagram-v2
    [*] --> Created : create_deal (buyer, requires auth)

    Created --> Funded : fund (buyer, requires auth)
    Created --> Cancelled : cancel (buyer, requires auth)
    Created --> Cancelled : expire (after expires_at, anyone)

    Funded --> Delivered : mark_delivered (seller, requires auth)
    Funded --> Disputed : dispute (buyer, requires auth)
    Funded --> Refunded : expire (after expires_at, anyone)

    Delivered --> Released : release (buyer, requires auth)
    Delivered --> Disputed : dispute (buyer, requires auth)
    Delivered --> Released : expire (after expires_at, anyone, releases to seller)

    Disputed --> Resolved : rule (arbiter, after evidence window) then resolve (court)

    Released --> [*]
    Resolved --> [*]
    Refunded --> [*]
    Cancelled --> [*]

    note right of Created
        expires_at must be future
        Court global (bind_court), not per deal
        Deal.court stays None
    end note

    note right of Funded
        Receipt minted to seller
        Amount held in escrow
    end note

    note right of Disputed
        Opens case in arbiter_court
        Evidence window from initialize
        Dispute deadline = now + dispute_timeout_secs
        expire_dispute() after deadline → default ruling (0 bps to seller)
    end note

    note right of Resolved
        split_bps defines division of amount_after_fee (validated: split_bps <= 10000; buyer_refund = remainder, never negative)
        Reputation Won/Lost recorded
        Terminal state + settled flag written BEFORE external calls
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

    Buyer->>Frontend: Connect Wallet (Futurenet)
    Buyer->>Frontend: Fill Create Deal form
    Frontend->>RPC: simulate create_deal()
    Frontend->>Buyer: Sign transaction (wallet)
    Buyer->>RPC: submit create_deal()
    RPC->>ESC: create_deal(buyer, seller, token, amount, expires_at)
    ESC-->>RPC: event DealCreated(buyer, seller, deal_id)
    RPC-->>Frontend: deal_id (stored in persistent, TTL extended)

    Frontend->>Seller: Notify (off-chain)

    Buyer->>Frontend: Click "Fund Deal"
    Frontend->>RPC: simulate fund()
    Frontend->>Buyer: Sign transaction
    Buyer->>RPC: submit fund(deal_id)
    RPC->>ESC: fund(deal_id), buyer.require_auth()
    ESC->>ESC: token.transfer(buyer, escrow, amount)
    ESC->>RCT: mint(seller, amount) receipt
    ESC->>ESC: state = Funded, TTL extended
    RPC-->>Frontend: state = Funded (read via get_deal)

    Seller->>Frontend: Click "Mark Delivered"
    Frontend->>RPC: simulate mark_delivered()
    Frontend->>Seller: Sign transaction
    Seller->>RPC: submit mark_delivered(deal_id)
    RPC->>ESC: mark_delivered(deal_id), seller.require_auth()
    ESC->>ESC: state = Delivered, TTL extended
    RPC-->>Frontend: state = Delivered (read via get_deal)

    Buyer->>Frontend: Click "Release Funds"
    Frontend->>RPC: simulate release()
    Frontend->>Buyer: Sign transaction
    Buyer->>RPC: submit release(deal_id)
    RPC->>ESC: release(deal_id), buyer.require_auth()
    ESC->>ESC: state = Released, settled = true (WRITTEN FIRST)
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
    CRT->>CRT: filter arbiters (exclude buyer & seller), arbiter = arbiters[case_id % n]
    CRT->>CRT: evidence_window_end = now + evidence_window_secs
    CRT->>CRT: dispute_deadline = now + dispute_timeout_secs
    CRT->>REP: record(court, buyer, 1) and record(court, seller, 1)  -- Disputed
    CRT-->>RPC: CaseOpened(case_id, deal_id, arbiter)
    ESC->>ESC: state = Disputed, TTL extended

    Note over CRT: Evidence window set by initialize (evidence_window_secs, default 3600s)
    Seller->>Frontend: Submit evidence hash
    Frontend->>RPC: simulate submit_evidence()
    Seller->>RPC: submit submit_evidence(case_id, hash) (caller.require_auth)
    RPC->>CRT: submit_evidence(case_id, hash)
    CRT->>CRT: Assert case Open and now <= evidence_window_end
    CRT->>CRT: emit EvidenceSubmitted(case_id, hash)

    Note over Arbiter: After evidence window closes (now > evidence_window_end) and before dispute_deadline
    Arbiter->>Frontend: Click "Rule"
    Frontend->>RPC: simulate rule(case_id, split_bps)
    Arbiter->>RPC: submit rule(case_id, split_bps) (arbiter.require_auth)
    RPC->>CRT: rule(case_id, split_bps)
    CRT->>CRT: status = Ruled, split_bps stored
    CRT->>REP: record(court, arbiter, 1)  -- Disputed (arbiter)
    CRT->>ESC: resolve(deal_id, split_bps) (court.require_auth)
    ESC->>ESC: state = Resolved, settled = true (WRITTEN FIRST)
    ESC->>ESC: settle_with_split: fee = amount x fee_bps/10000, seller_share = (amount - fee) x split_bps/10000, buyer_refund = (amount - fee) - seller_share
    ESC->>Seller: transfer seller_share (if > 0)
    ESC->>Buyer: transfer buyer_refund (if > 0)
    ESC->>ESC: transfer fee to treasury (if > 0)
    ESC->>ESC: burn full amount from seller receipt, mint seller_share to seller and buyer_refund to buyer (if > 0)
    ESC->>REP: record outcome for buyer and seller (see note)
    Note over ESC,REP: Both > 0: buyer Won and Lost, seller Won and Lost. Only buyer_refund > 0: buyer Won, seller Lost. Only seller_share > 0: seller Won, buyer Lost. Both 0: no record.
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
        K["dealsCache per user, TTL 30s"]
    end

    subgraph RPC["Soroban RPC"]
        C["getEvents: escrow_core, topic DealCreated, limit 100, paginated from deploy ledger"]
        D["getEvents: arbiter_court, topic CaseOpened, limit 100, paginated from deploy ledger"]
        E["simulate get_deal(deal_id)"]
    end

    ESC["escrow_core"]
    CRT["arbiter_court"]

    ESC -.->|"emite DealCreated(buyer, seller, deal_id)"| C
    CRT -.->|"emite CaseOpened(case_id, deal_id)"| D

    A --> K
    K -->|"miss"| C
    C -->|"filters buyer or seller == userAddress"| F["dealIds"]
    F --> E
    E -->|"parse Deal"| G["Deal[]"]
    G -->|"setCachedDeals"| K

    B --> D
    D -->|"filters by deal_id, no cache"| I["caseId or null"]
```

### Cache Invalidation Strategy

```mermaid
sequenceDiagram
    participant User
    participant App as App.tsx
    participant Cache as dealsCache (Map)
    participant RPC as Soroban RPC

    User->>App: Create, fund, deliver, release, or dispute
    App->>RPC: signAndSubmitHelper (transaction)
    RPC-->>App: Transaction confirmed
    App->>Cache: invalidateDealsCache(address)
    App->>Cache: getDealsForUser(address)
    Cache-->>App: miss, no entry
    App->>RPC: getEvents(DealCreated) + simulate get_deal
    RPC-->>App: Deal[]
    App->>Cache: setCachedDeals(address, deals), TTL 30s
    Note over App,Cache: getCaseIdByDealId does not use cache
```

---

## Quick Start

### Prerequisites

- Node.js 22+
- Rust 1.100+ with `wasm32v1-none` target
- Stellar CLI 28.0.0+
- Caatinga CLI: `npm install -g @caatinga/cli`
- Funded Futurenet account: `stellar keys generate deployer --network futurenet --fund`
- C++ toolchain (`build-essential`) only if compiling `fuzz` crate

### Deploy & Wire (Futurenet)

```bash
# 1. Verify environment
ctg doctor --network futurenet --source deployer

# 2. Build all contracts (in repo root)
# soroban-sdk 28 refuses direct `cargo build`: requires stellar-cli >= 25.2.0
stellar contract build
# output: target/wasm32v1-none/release/{reputation,receipt_token,arbiter_court,escrow_core}.wasm

# 3. Deploy (contracts defined in caatinga.config.ts with __constructor args)
ctg deploy --network futurenet --source deployer --force --no-sync-env

# 4. Wire cross-contract calls (NOT idempotent: run once per deploy)
ctg wire --network futurenet --source deployer

# 5. Lock wiring (manual, outside ctg wire)
stellar contract invoke --id <ESCROW_CORE> --network futurenet --source deployer -- lock_wiring
stellar contract invoke --id <ARBITER_COURT> --network futurenet --source deployer -- lock_wiring

# 6. Post-wire config (manual, outside postDeploy)
stellar contract invoke --id <ESCROW_CORE> --network futurenet --source deployer -- set_token_allowed --token <USDC_TOKEN> --allowed true
stellar contract invoke --id <ARBITER_COURT> --network futurenet --source deployer -- add_arbiter --arbiter <ARBITER_ADDRESS>

# 7. Verify
ctg status --network futurenet
ctg smoke --network futurenet --source deployer
```

### Wiring Steps (`postDeploy` in `caatinga.config.ts`, 5 steps)

> Vale para o `caatinga.config.ts` local, não publicado no GitHub [VERIFICAR]. O config do GitHub tem 9 hooks: 4 `initialize` e 5 de fiação, sem `__constructor`.

1. `receipt_token.set_minter(escrow_core)` — only escrow mints/burns receipts
2. `reputation.add_writer(escrow_core)` — escrow writes reputation
3. `reputation.add_writer(arbiter_court)` — court writes reputation
4. `arbiter_court.bind_escrow(escrow_core)` — court accepts `rule` → `resolve` from escrow
5. `escrow_core.bind_court(arbiter_court)` — escrow accepts `resolve` only from court (also calls `court.bind_escrow` internally)

**Lock wiring (manual):**
- `escrow_core.lock_wiring()` — emits `Wired` event
- `arbiter_court.lock_wiring()` — emits `Wired` event

**Post-wire config (manual):**
- `escrow_core.set_token_allowed(<TOKEN>, true)` — without this, `create_deal` fails with `Token not allowed`
- `arbiter_court.add_arbiter(<ARBITER_ADDRESS>)` — without this, `dispute` fails with `No arbiters available`

---

## Development

### Run Tests

```bash
# All contract tests (58 no código local, não publicado no GitHub [VERIFICAR]; GitHub @ 0a9fbab: 55 = 29 unit + 16 integration + 10 property)
# .cargo/config.toml pins target to wasm32v1-none; without --target x86_64-unknown-linux-gnu, cargo test fails (E0463, no std)
cargo test --workspace --lib --target x86_64-unknown-linux-gnu
cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu
cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu

# Frontend tests
cd app && npm run test:run        # 38 Vitest unit tests
cd app && npm run test:e2e        # 14 Playwright E2E (11 pass, 3 skip); starts dev server on port 5173

# Fuzz targets (requires nightly)
cd fuzz && cargo fuzz run fuzz_escrow_invariants
```

### Quality Gates (estado em 2026-11-29)

```bash
cargo fmt --check                      # ✅ passes
cargo clippy --workspace --exclude mandacaru-fuzz --all-targets \
  --target x86_64-unknown-linux-gnu -- -D warnings   # ✅ passes (only pre-existing fuzz target warnings)
cargo test --workspace --locked --target x86_64-unknown-linux-gnu  # ✅ 60 tests pass (6 ignored)
cargo audit --deny warnings                  # ❌ fails: 3 vulnerabilities and 12 warnings (pending)
cargo deny check                             # ✅ passes (licenses, bans, sources ok)
```

### Frontend Development

```bash
cd app
npm install          # Install dependencies
npm run dev          # Start dev server (http://localhost:5173)
npm run build        # Production build (dist/)
npm run lint         # Lint with oxlint (warnings only)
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
│   ├── escrow_core/      # Deal state machine & custody (20 unit tests)
│   ├── arbiter_court/    # Arbitration & dispute resolution (5 unit tests)
│   ├── receipt_token/    # SEP-41 non-transferable receipt (3 unit tests)
│   └── reputation/       # Stats per address (4 unit tests)
├── tests/
│   ├── integration.rs    # 16 multi-contract integration tests
│   └── property_tests.rs # Proptest property-based tests (10)
├── fuzz/
│   └── fuzz_targets/     # cargo-fuzz targets (4 contracts)
├── caatinga.config.ts    # Caatinga deployment config (with __constructor args)
├── caatinga.artifacts.json  # Generated: contract IDs per network (committed)
├── app/                  # Frontend React + TypeScript
│   ├── src/
│   │   ├── components/   # DealCard, CreateDeal, DisputeFlow, ErrorBoundary
│   │   ├── lib/          # Contract clients, Stellar RPC, WalletProvider
│   │   ├── types/        # TypeScript contract interfaces
│   │   └── contracts/generated/  # TypeScript bindings from ctg generate
│   ├── e2e/              # Playwright E2E tests
│   └── package.json
├── docs/
│   ├── DEPLOY.md         # Complete deploy, wire, and verification guide
│   ├── COMPOSABILITY_RISKS.md  # 10 cross-contract risks with mitigations & test matrix
│   ├── FRICTION_LOG.md   # Caatinga friction log (8 entries)
│   └── SECURITY_REVIEW.md # Pre-audit security checklist (8 sections)
├── scripts/
│   └── gas_benchmark.ts  # legacy copy; use app/scripts/gas_benchmark.ts
├── .github/workflows/
│   ├── ci.yml            # CI pipeline (rust, frontend, contracts, property/fuzz)
│   └── deploy-testnet.yml # Deploy workflow (manual dispatch)
└── README.md             # This file
```

---

## Documentation

| Document | Description | Status |
|----------|-------------|--------|
| [DEPLOY.md](docs/DEPLOY.md) | Complete deploy, wire, and verification guide | Updated with Futurenet IDs & lock_wiring |
| [COMPOSABILITY_RISKS.md](docs/COMPOSABILITY_RISKS.md) | 10 cross-contract risks; real status of each mitigation | Revised 2026-11-29; R2,R3,R5,R6 fixed |
| [FRICTION_LOG.md](docs/FRICTION_LOG.md) | Caatinga friction log | 8 entries |
| [SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md) | Pre-audit security checklist (8 sections) | Revised 2026-11-29; all items reflect code |

---

## Security

**Not audited.** Do not use with real funds.

### Threat Model Summary

| Threat | Mitigation | Status |
|--------|------------|--------|
| Fund theft (auth failure, double settle) | Terminal states, `settled` flag, auth matrix | ✅ Fixed no código local, não publicado no GitHub [VERIFICAR]: `release()` writes `Released` + `settled` before `settle()`; double-release/release→expire tests pass. No GitHub: aberto (`escrow_core/src/lib.rs:215-224`) |
| Malicious arbiter | Admin-managed allowlist; deterministic assignment excludes parties; documented limitation v1 | ✅ Filtering + deduplication in `add_arbiter` (não publicado no GitHub [VERIFICAR]) |
| Admin compromise | Multisig admin via `AdminConfig` + `set_admin_config` (threshold) in escrow_core & arbiter_court; `pause()` blocks `create_deal` + `fund` | ⚠️ Implementado (não publicado no GitHub [VERIFICAR]), mas on-chain `admin_cfg` = 1 signer, threshold 1 (igual ao admin): na prática uma chave só |
| Hostile token | Token allowlist via `set_token_allowed` (admin); no token allowed in `postDeploy` | ❌ On-chain o token liberado é o USDC da Testnet (`CDLZFC3S…`), que não existe na Futurenet. Libere um token da Futurenet |
| Wiring tampering | `__constructor` atomic init (no front-running); `lock_wiring` in escrow_core & arbiter_court; `bind_*` check lock | ✅ `lock_wiring` executado; `wlocked = true` confirmado on-chain em escrow_core e arbiter_court (sem getter público; leitura via `stellar contract read`) |
| TTL expiration | `extend_deal_ttl` helper uses `expires_at` (min 5000, max 4M ledgers); called on every read/write | ✅ Implemented (não publicado no GitHub [VERIFICAR]; no GitHub só `extend_ttl(100, 200)` em 3 funções) |

### Known Limitations (v1)

- Single arbiter pool (deterministic: `arbiters[case_id % n]`)
- No decentralized arbiter panel (stake/slashing in v2)
- Receipt non-transferable (avoids credit assignment implications)
- `expire` on `Delivered` → releases to seller (temporary policy)
- Reputation failure could block settlement (decision: funds have priority; `try_call` with event in v2)

---

## Test Summary

| Suite | Tests | Status |
|-------|-------|--------|
| reputation (unit) | 4 | ✅ Pass |
| receipt_token (unit) | 3 | ✅ Pass |
| arbiter_court (unit) | 5 | ✅ Pass |
| escrow_core (unit) | 17 (3 ignored) | ✅ Pass |
| integration (multi-contract) | 16 | ✅ Pass |
| property (proptest) | 15 (3 ignored) | ✅ Pass |
| **Total Contracts** | **60 passing, 6 ignored** | **60/60 pass (2026-11-29)** |
| Frontend Vitest | 37 | ✅ Pass |
| Playwright E2E | 14 (3 skipped) | 10 pass, 1 fail, 3 skip |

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

## Contracts (Futurenet — geração (e))

Redeploy com novos IDs via `futurenet-deployer` sobre a base do commit `fix/revisao-jibso-correcoes` (código corrigido com `lock_wiring` em todos os 4 contratos). Wiring completo: `initialize` + `bind` + `lock_wiring` (4 contratos) + `set_token_allowed` + `add_arbiter` + smoke (4 reads `version = 1`).

Conferido on-chain em 2026-11-29 17:05 UTC (leitura RPC na Futurenet, sem transação):

- Os 4 WASM hashes batem com o código instalado on-chain.
- A interface deployada tem `__constructor`, `initialize`, `set_admin_config`, `lock_wiring` e `expire_dispute`. `lock_wiring` agora existe em **todos os 4 contratos** (escrow_core, arbiter_court, receipt_token, reputation).
- `wlocked = true` em **todos os 4 contratos**. arbiter_court tem 1 árbitro, `dtimeout = 86400` e `ewindow = 3600`.
- `admin_cfg` tem `threshold = 1` e um único signer, igual ao `admin`. Na prática é uma chave só, não multisig.
- `atokens` lista `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (USDC da **Testnet**). Contrato liberado via `set_token_allowed`. **Nota**: USDC da Testnet não existe na Futurenet — é necessário um token nativo da Futurenet para uso real.
- `dcounter = 0`: nenhum deal foi criado. O smoke só lê `version`.
- Novos IDs estão em `caatinga.artifacts.json` e `app/src/contracts/generated/`.


| Contract | Description | Futurenet Contract ID | WASM Hash | Stellar Expert |
|----------|-------------|----------------------|-----------|----------------|
| **reputation** | Tracks stats per address | `CDG5DMPOPOGK2PJSMI5QKRTPJCRKKTC3SFTUSFXIEOWZKH2534R3BLJ2` | `ae4f682cb767e25bbe8c0f5510c65a543c14103a80592faf50c1f58ec2c9b193` | [View](https://stellar.expert/explorer/futurenet/contract/CDG5DMPOPOGK2PJSMI5QKRTPJCRKKTC3SFTUSFXIEOWZKH2534R3BLJ2) |
| **receipt_token** | SEP-41 non-transferable receipt | `CDQDDAQSPZ47OERY2MXA4MMKP63EVURKJOYSAW2VH7FUERB752MJODPC` | `0d0e396c241fe4bc327da132a9346f49151cb882b576ac777dac737b608629e1` | [View](https://stellar.expert/explorer/futurenet/contract/CDQDDAQSPZ47OERY2MXA4MMKP63EVURKJOYSAW2VH7FUERB752MJODPC) |
| **arbiter_court** | Arbiter allowlist, cases, rulings | `CAIVT2NOK7U56BJHR5IPIFRF37SHHZFVID2AFTVJSVF5YP6D4GHWWKHT` | `70e133f817df15fca852e930a2e06d8cb42253a2cc1bf973b0b375d30f2492aa` | [View](https://stellar.expert/explorer/futurenet/contract/CAIVT2NOK7U56BJHR5IPIFRF37SHHZFVID2AFTVJSVF5YP6D4GHWWKHT) |
| **escrow_core** | Deal state machine, custody | `CBH2YX55J4XOGXCRP5D4X2NFO6QF6J5NG4RDM3FORAVD7ZAZREGG2BRD` | `3ca14d8b73db928032a8d9e97502e736b4d4cd604e118053ca7aae5d45297f5f` | [View](https://stellar.expert/explorer/futurenet/contract/CBH2YX55J4XOGXCRP5D4X2NFO6QF6J5NG4RDM3FORAVD7ZAZREGG2BRD) |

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

*Deployed on Stellar Futurenet • 60 contract tests + 37 Vitest + 14 Playwright E2E (10 pass, 1 fail, 3 skip) • cargo audit with pending failures • lock_wiring done on all 4 contracts; allowed token must exist on Futurenet*

---

**Links:**
- [Futurenet Explorer - escrow_core](https://stellar.expert/explorer/futurenet/contract/CBH2YX55J4XOGXCRP5D4X2NFO6QF6J5NG4RDM3FORAVD7ZAZREGG2BRD)
- [Futurenet Explorer - receipt_token](https://stellar.expert/explorer/futurenet/contract/CDQDDAQSPZ47OERY2MXA4MMKP63EVURKJOYSAW2VH7FUERB752MJODPC)
- [Futurenet Explorer - arbiter_court](https://stellar.expert/explorer/futurenet/contract/CAIVT2NOK7U56BJHR5IPIFRF37SHHZFVID2AFTVJSVF5YP6D4GHWWKHT)
- [Futurenet Explorer - reputation](https://stellar.expert/explorer/futurenet/contract/CDG5DMPOPOGK2PJSMI5QKRTPJCRKKTC3SFTUSFXIEOWZKH2534R3BLJ2)