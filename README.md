<p align="center">
  <img src="app/public/logo-mandacaru.png" alt="Mandacaru" width="480" />
</p>

# Mandacaru — Composable Escrow with Arbitration

> **Status:** Futurenet deployment recorded; current on-chain state and real wallet flows not revalidated in this round | Contracts: **not audited** | Do not use with real funds
>
> **Last Updated:** 2026-12-01
>
> **Validation:** executor reported 60 Rust tests passed, 1 ignored, in an isolated offline copy; another executor reported 130 Vitest, 17 indexer, 21 standard and 7 isolated Playwright tests passed.
>
> **Frontend:** React 19 + TypeScript + Vite, Playwright E2E, Vitest unit tests
>
> **Data Layer:** optional local SQLite indexer + current state from Soroban RPC; otherwise RPC event filtering and in-memory cache

A composable escrow system on Soroban (Stellar) with arbitration, soulbound receipt tokens, and reputation tracking — orchestrated by **Caatinga (ctg)**.

---

## Architecture

### System Overview

```mermaid
graph TD
    subgraph FE["Frontend (React 19 + TS)"]
        UI["Deal UI"]
        Wallet["WalletConnect / Stellar Wallets Kit"]
        RPC["Soroban RPC client<br/>simulateTransaction + assembleTransaction + getEvents"]
    end

    subgraph SC["Soroban contracts (local code; Futurenet may differ)"]
        direction TB
        ESCROW["escrow_core<br/>Deal state machine + custody"]
        RECEIPT["receipt_token<br/>soulbound (transfer bloqueado)"]
        COURT["arbiter_court<br/>Arbitration + evidence window"]
        REP["reputation<br/>Stats per address"]
    end

    subgraph ORCH["Orchestration"]
        CTG["Caatinga (ctg)<br/>deploy + wire + status + smoke"]
    end
    IDX["Optional local indexer<br/>SQLite + read-only HTTP"]
    PROXY["Same-origin reverse proxy<br/>/__indexer"]

    UI --> Wallet
    UI --> RPC
    UI -->|"opt-in discovery"| PROXY --> IDX
    IDX -->|"getEvents + health"| RPC
    RPC --> ESCROW
    RPC --> RECEIPT
    RPC --> COURT
    RPC --> REP

    ESCROW -->|"fund: mint gross amount to seller and buyer"| RECEIPT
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
| **escrow_core** | Deal state machine & custody | Created → Funded → Delivered → Released/Resolved/Refunded/Cancelled; `__constructor` init; `lock_wiring` with `Wired` event; auth do admin |
| **receipt_token** | Receipt soulbound (intransferível) | Localmente, `fund` cunha valor bruto para vendedor e comprador; liquidação não altera recibos; `transfer`/`transfer_from` bloqueados; `burn_from` com allowance; `__constructor` init; auth do admin |
| **arbiter_court** | Arbitration & dispute resolution | Arbiter allowlist (deduplicated), evidence window, deterministic assignment (`case_id % n`), `rule`/`expire_dispute`; `__constructor` init; `lock_wiring` with `Wired` event; auth do admin |
| **reputation** | On-chain stats per address | Completed, disputed, won, lost counters (u32); writers: escrow + court (`add_writer`/`remove_writer`); `__constructor` init; auth do admin |

### Contract Events

| Event | Emitted by | Data | Consumed by |
|-------|-----------|------|-------------|
| `DealCreated` | `escrow_core::create_deal` | `(buyer, seller, deal_id)` | `getDealsForUser` (frontend) |
| `CaseOpened` | `arbiter_court::open_case` | `(case_id, deal_id, arbiter)` | `getCaseIdByDealId` (frontend) |
| `Wired` | `lock_wiring()` | `(contract_address)` | Observability |
| `AdminConfigUpdated` | `set_admin_config()` | `(admin, threshold)` | Observability |

Deal/case state read via `get_deal` / `get_case`; no state-transition events emitted.  
Refund (`expire` in `Funded`, via `settle_refund`) does not record reputation. Only `settle` (`Completed`) and `settle_with_split` (`Won`/`Lost`) do.

---

## Cross-Contract Wiring (Caatinga)

O diagrama representa os hooks declarados na configuração, não uma execução ou verificação on-chain. As barras invertidas literais nos argumentos `postDeploy` ainda precisam ser verificadas com o parser do Caatinga.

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

    Note over CTG,ESC: postDeploy declarado em caatinga.config.ts
    CTG->>RCT: 1. set_minter(escrow_core)
    CTG->>REP: 2. add_writer(escrow_core)
    CTG->>REP: 3. add_writer(arbiter_court)
    CTG->>CRT: 4. bind_escrow(escrow_core)
    CTG->>ESC: 5. bind_court(arbiter_court)
    CTG->>ESC: 6. set_token_allowed(XLM SAC, true)
    CTG->>CRT: 7. add_arbiter(ARBITER_ADDRESS)
    CTG->>ESC: 8. lock_wiring()  -- emits Wired event
    CTG->>CRT: 9. lock_wiring()  -- emits Wired event

    Note over CTG,ESC: Verify
    CTG->>CTG: status (bindings and artifacts)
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

    Disputed --> Resolved : rule (arbiter) or expire_dispute (anyone) then resolve (court)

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
        Gross receipts minted to seller and buyer
        Amount held in escrow
    end note

    note right of Disputed
        Opens case in arbiter_court
        Evidence window configured at construction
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

O diagrama a seguir descreve o fluxo pretendido entre participantes e contratos, não um E2E de transações comprovado. A notificação ao vendedor é externa ao app; o fluxo com carteira Futurenet e vendedor ainda precisa ser validado.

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
    RPC-->>Frontend: deal_id no retorno da transação confirmada

    Note over Buyer,Seller: Seller must be informed outside the app

    Buyer->>Frontend: Click "Fund Deal"
    Frontend->>RPC: simulate fund()
    Frontend->>Buyer: Sign transaction
    Buyer->>RPC: submit fund(deal_id)
    RPC->>ESC: fund(deal_id), buyer.require_auth()
    ESC->>ESC: token.transfer(buyer, escrow, amount)
    ESC->>RCT: mint(seller, amount) receipt
    ESC->>RCT: mint(buyer, amount) receipt
    Note over ESC,RCT: Two mints add 2 x amount to supply; either failure reverts fund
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
    Note over ESC,RCT: Release does not alter receipts
    ESC->>REP: record(escrow, buyer, kind 0 Completed)
    ESC->>REP: record(escrow, seller, kind 0 Completed)
    RPC-->>Frontend: state = Released
```

---

## Dispute Flow (Dispute → Evidence → Rule → Resolve)

O diagrama descreve o código, não uma validação de transações reais. Em um card `Disputed`, uma carteira conectada pode abrir **Ver disputa** quando o caso é encontrado e verificado; o Tribunal também abre um caso por ID, inclusive fora dos primeiros 50. O modal consulta o caso e o horário do último ledger, atualiza periodicamente e consulta novamente antes de cada ação. A decisão não exige envio prévio de evidência.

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

    Note over CRT: Evidence window and deadline configured at construction
    opt Evidence is optional; buyer or seller, through the inclusive window end
    Seller->>Frontend: Submit evidence hash
    Frontend->>RPC: simulate submit_evidence()
    Seller->>RPC: submit submit_evidence(case_id, hash) (caller.require_auth)
    RPC->>CRT: submit_evidence(case_id, hash)
    CRT->>CRT: Assert case Open and now <= evidence_window_end
    CRT->>CRT: emit EvidenceSubmitted(case_id, hash)
    end

    Note over Arbiter: now > evidence_window_end and now <= dispute_deadline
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
    Note over ESC: Resolve does not alter receipts
    ESC->>REP: record outcome for buyer and seller (see note)
    Note over ESC,REP: Both > 0: buyer Won and Lost, seller Won and Lost. Only buyer_refund > 0: buyer Won, seller Lost. Only seller_share > 0: seller Won, buyer Lost. Both 0: no record.
    RPC-->>Frontend: Deal state Resolved (read via get_deal)
```

### Acesso ao caso na UI

```mermaid
flowchart TD
    A["Card Disputed + carteira conectada: Ver disputa"] --> B["Buscar CaseOpened no histórico RPC"]
    B -->|ID encontrado| D["get_case + horário do último ledger"]
    B -->|Evento fora da retenção ou não encontrado| C["Tribunal: consultar ID do caso"]
    E["Tribunal: índice opcional ou IDs 0–49; consulta por ID"] --> C
    C --> F["get_case + get_deal"]
    F --> D
    D --> G{"Caso aberto e carteira autorizada?"}
    G -->|"buyer/seller e tempo <= fim da janela"| H["Enviar hash de evidência (opcional)"]
    G -->|"árbitro e fim da janela < tempo <= prazo final"| I["Decidir split sobre líquido"]
    G -->|"qualquer carteira e tempo > prazo final"| M["Expirar disputa: 0 bps para vendedor"]
    G -->|Não| J["Sem ação disponível"]
    H --> K["Reler caso e ledger antes da transação"]
    I --> K
    M --> K
    K --> L["Assinar, enviar e aguardar confirmação; atualizar dados"]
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
    H["arbiter_court.expire_dispute(case_id), callable by anyone"] --> I{"ledger time > dispute_deadline and case Open?"}
    I -->|Yes| J["Default rule: 0 bps to seller; resolve on net after fee"]
    I -->|No| K["Revert"]

    E --> E1["Buyer receives amount minus fee"]
    E1 --> E2["Fee sent to treasury if > 0"]
    E2 --> E3["Receipts unchanged"]
    E3 --> E4["No reputation record"]

    F --> F1["Seller receives amount minus fee"]
    F1 --> F2["Fee sent to treasury if > 0"]
    F2 --> F3["Receipts unchanged"]
    F3 --> F4["record Completed for buyer and seller"]
```

O cancelamento antes de `fund`, inclusive por expiração de `Created`, não cunha recibos. Para disputa aberta após o deadline, qualquer carteira conectada pode acionar `expire_dispute` na UI: o modal consulta o último ledger e relê antes da ação; a decisão é 0 bps para o vendedor. Ambas as ações aguardam confirmação e atualizam dados. O `expire` do deal usa o relógio local para habilitar o botão; o contrato verifica o tempo do ledger.

---

## Data Layer (Indexer/RPC)

```mermaid
flowchart LR
    RPC["Soroban RPC: health + eventos retidos"] -->|"DealCreated / CaseOpened"| IDX["Coleta paginada<br/>checkpoint + lacunas"]
    IDX --> DB["SQLite local persistente"]
    DB --> API["GET /status, /deals, /cases<br/>127.0.0.1"]
    API --> PROXY["Proxy /__indexer"]
    PROXY --> UI["Painel / Tribunal / card de disputa<br/>validam identidade e cobertura"]
    UI -->|"card: /cases?dealId=..."| PROXY
    UI -->|"IDs descobertos: get_deal / get_case"| RPC
    RPC -->|"estado atual"| UI
```

O índice é opt-in e armazena apenas eventos de chamadas bem-sucedidas, com checkpoints transacionais e retomada. `originLedger` deve ser um limite inferior conhecido da criação de ambos os contratos; iniciar mais tarde ou perder retenção marca cobertura parcial. A cobertura termina em `coveredThrough`: eventos mais recentes podem faltar. Eventos já fora da retenção não são recuperados; é necessária outra fonte histórica. Mesmo `from_origin` depende da origem correta e não garante atualização até o ledger mais recente.

Com índice ativo, o frontend verifica rede, contratos, estado, cobertura e páginas, e relê cada deal/caso no RPC; falhas não causam fallback silencioso. A API limita páginas a 100 e offset a 10000; a UI falha se houver mais páginas além desse limite e rejeita IDs de caso fora dos inteiros seguros JavaScript. O card consulta `/cases` pelo deal: se encontrar caso verificado pelo RPC, pode abri-lo mesmo com cobertura parcial ou atraso, com aviso. Ausência no índice não prova inexistência; consulte por ID no Tribunal. Sem índice, o card consulta eventos RPC, deals usam RPC/cache e o Tribunal varre IDs 0–49, podendo parar em erro.

### Executar o indexador opcional

Em `app/`, com Node 22 (o módulo `node:sqlite` é experimental), configure no ambiente do processo: `RPC_URL`, `NETWORK_PASSPHRASE`, `ESCROW_CONTRACT`, `COURT_CONTRACT`, `ORIGIN_LEDGER` e `INDEXER_DB` (caminho SQLite local persistente). `START_LEDGER` é opcional, padrão igual à origem e não menor que ela. Para serviço, também são obrigatórios `INDEXER_POLL_MS` (inteiro positivo em ms, até 2147483647) e `INDEXER_PORT` (0–65535; use porta fixa não zero para o proxy). Rede e IDs devem coincidir com o frontend; cada banco pertence a uma configuração de rede, contratos e ledgers. Não coloque credenciais no frontend ou em arquivos versionados.

```bash
cd app
node indexer/indexer.mjs          # uma coleta; encerra
node indexer/indexer.mjs --serve  # coleta periódica e HTTP em 127.0.0.1:INDEXER_PORT
node --test indexer/*.test.mjs  # testes offline
```

Para desenvolvimento, defina `VITE_INDEXER_ENABLED=true` e `INDEXER_DEV_PROXY_PORT` igual à porta do serviço em `app/.env.local`, reinicie `npm run dev`; o Vite escuta em `127.0.0.1` e encaminha `/__indexer/*` removendo o prefixo. Em produção, compile com `VITE_INDEXER_ENABLED=true` e configure no mesmo domínio um proxy reverso que remova `/__indexer` e encaminhe a `127.0.0.1:INDEXER_PORT` (`/__indexer/status` → `/status`, idem `/deals` e `/cases`). O serviço não deve ser exposto diretamente; controle acesso e carga no proxy. Sem opt-in não há proxy de desenvolvimento nem descoberta pelo índice. Veja [DEPLOY.md](docs/DEPLOY.md).

### Cache Invalidation Strategy

`contracts.ts` invalida o cache após mutação confirmada; o Painel também invalida ao recarregar. O diagrama abaixo descreve o caminho sem indexador.

```mermaid
sequenceDiagram
    participant User
    participant App as Painel / contracts.ts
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

# 5. Verify (postDeploy declara token, árbitro e locks; conferir estado separadamente)
ctg status --network futurenet
ctg smoke --network futurenet --source deployer
```

### Wiring Steps (`postDeploy` in `caatinga.config.ts`, 9 steps)

> Config `caatinga.config.ts` no repositório (commit `9a31e3a`) usa `__constructor` + 9 hooks de `postDeploy` (wiring completo).

1. `receipt_token.set_minter(escrow_core)` — escrow is the configured minter; holders may authorize voluntary `burn_from`
2. `reputation.add_writer(escrow_core)` — escrow writes reputation
3. `reputation.add_writer(arbiter_court)` — court writes reputation
4. `arbiter_court.bind_escrow(escrow_core)` — court accepts `rule` → `resolve` from escrow
5. `escrow_core.bind_court(arbiter_court)` — escrow accepts `resolve` only from court; o bind inverso é separado
6. `escrow_core.set_token_allowed(XLM SAC, true)` — allowlist do token do deal
7. `arbiter_court.add_arbiter(...)` — adiciona árbitro à allowlist
8. `escrow_core.lock_wiring()` — trava fiação (irreversível)
9. `arbiter_court.lock_wiring()` — trava fiação (irreversível)
- `escrow_core.lock_wiring()` — emits `Wired` event
- `arbiter_court.lock_wiring()` — emits `Wired` event

Sem token permitido, `create_deal` falha; sem árbitro elegível, `dispute` falha. Os hooks declarados não comprovam o estado on-chain.

---

## Development

### Run Tests

```bash
# Exemplos; resultados históricos não validam a árvore atual
# .cargo/config.toml pins target to wasm32v1-none; without --target x86_64-unknown-linux-gnu, cargo test fails (E0463, no std)
cargo test --workspace --lib --target x86_64-unknown-linux-gnu
cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu
cargo test -p mandacaru-integration-tests --test property_tests --target x86_64-unknown-linux-gnu

# Frontend tests
cd app && npm run test:run
cd app && node --test indexer/*.test.mjs
cd app && npm run test:e2e        # suite padrão; servidor dedicado em 127.0.0.1:5198
cd app && npx playwright test --config e2e/isolated.config.ts  # suite isolada

# Fuzz targets (requires nightly)
cd fuzz && cargo fuzz run fuzz_escrow_invariants
```

### Quality Gates (estado em 2026-11-30)

```bash
cargo fmt --check                      # ✅ passes
cargo clippy --workspace --exclude mandacaru-fuzz --all-targets \
  --target x86_64-unknown-linux-gnu -- -D warnings   # ✅ passes (only pre-existing fuzz target warnings)
cargo test --workspace --locked --target x86_64-unknown-linux-gnu  # ✅ 67 tests pass (3 ignored)
cargo audit --deny warnings                  # ⚠️ 5 transitive soroban-sdk advisories (ignored in deny.toml); no direct vulns
cargo deny check                             # ✅ passes (licenses, bans, sources ok)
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

# Servidor para E2E; o mock de carteira exige ?e2e=true
npm run dev -- --mode=e2e
# Abrir http://localhost:5173?e2e=true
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
│   ├── escrow_core/      # Deal state machine & custody
│   ├── arbiter_court/    # Arbitration & dispute resolution
│   ├── receipt_token/    # Receipt soulbound (intransferível)
│   └── reputation/       # Stats per address
├── tests/
│   ├── integration.rs    # Multi-contract integration tests
│   └── property_tests.rs # Proptest property-based tests
├── fuzz/
│   └── fuzz_targets/     # cargo-fuzz targets (4 contracts)
├── caatinga.config.ts    # Caatinga deployment config (with __constructor args)
├── caatinga.artifacts.json  # Generated: contract IDs per network (committed)
├── app/                  # Frontend React + TypeScript
│   ├── src/
│   │   ├── components/   # DealCard, DisputeFlow, ErrorBoundary, Layout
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
| Fund theft (auth failure, double settle) | Terminal states, `settled` flag, auth matrix | ✅ Fixed (commit `9a31e3a`): `release()` writes `Released` + `settled` before `settle()`; double-release/release→expire tests pass |
| Malicious arbiter | Admin-managed allowlist; deterministic assignment excludes parties; documented limitation v1 | ✅ Filtering + deduplication in `add_arbiter` (commit `9a31e3a`) |
| Admin compromise | `admin.require_auth()`; `pause()` blocks `create_deal` + `fund` | `AdminConfig` armazena signers/threshold, mas `check_admin_auth` não os lê nem implementa multisig; multisig nativa Stellar é distinta e depende da configuração da conta |
| Hostile token | Token allowlist via `set_token_allowed` (admin) | `postDeploy` declara XLM SAC (`CB64D3G7…`); estado on-chain atual não revalidado |
| Wiring tampering | `__constructor` atomic init (no front-running); `lock_wiring` in escrow_core & arbiter_court; `bind_*` check lock | Leitura `wlocked = true` registrada para geração anterior; releitura da geração atual pendente |
| TTL expiration | `extend_deal_ttl` helper uses `expires_at` (min 5000, max 4M ledgers); called on every read/write | ✅ Implemented (commit `9a31e3a`): helper chamado em todo read/write; TTL baseado em `expires_at` |

### Known Limitations (v1)

- Single arbiter pool (deterministic: `arbiters[case_id % n]`)
- No decentralized arbiter panel (stake/slashing in v2)
- Receipt soulbound (intransferível, por desenho; sem `set_transfers_enabled`)
- No código local, `fund` cunha dois recibos históricos agregados, um para cada parte, cada um pelo valor bruto; falha em qualquer mint reverte todo o `fund`. `release`, refund e `resolve` não os alteram, e cancelamento antes de `fund` não cunha. `burn_from` permite queima voluntária com allowance. Unidades brutas de tokens diversos são somadas sem conversão de decimais ou identificação do token; saldo e oferta não provam custódia.
- Cada `fund` bem-sucedido acrescenta **2 × valor bruto** à oferta de recibos. Próximo ao limite de `i128`, a oferta ou saldos podem impedir novas cunhagens e reverter atomicamente o financiamento, inclusive a transferência. Numa eventual migração, não se deve pressupor que os recibos de deals anteriores sejam equivalentes aos do modelo local.
- Taxa e split usam decomposição por quociente e resto, preservando truncamento inteiro sem overflow intermediário da multiplicação por bps; split incide sobre o líquido após taxa.
- Multisig escolhida é a da conta Stellar admin; ainda não configurada nem verificada. `AdminConfig` não impõe threshold.
- Prévia da taxa efetiva e do líquido indisponível; conferir token e decimais antes de criar.
- `expire` on `Delivered` → releases to seller (temporary policy)
- Reputation failure could block settlement (decision: funds have priority; `try_call` with event in v2)

---

## Test Summary

O executor relatou `cargo test --offline --locked -p escrow_core -p mandacaru-integration-tests` em cópia temporária com target isolado: **60 passaram, 1 ignorado**. `cargo fmt` check e build offline do escrow com Stellar CLI também passaram. Não é uma execução de todos os pacotes.

Outro executor validou em `app` com Node 22.23.5: `npm run test:run` **130/130**, `npm run lint` sem avisos, `npm run build` passou com avisos de chunk >500 kB e import dinâmico ineficaz, `node --test indexer/*.test.mjs` **17/17**, Playwright padrão **21/21** e isolado **7/7**. SQLite é experimental. Registros anteriores: 129 Vitest, 17 Node, 21 Playwright padrão e 7 isolados. Os E2E usam mocks locais e não provam transações reais. O CI remoto, transações com carteiras reais e auditoria externa permanecem pendentes.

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
- `fuzz_receipt_token_invariants.rs` - mint/burn, transfer bloqueado (soulbound)
- `fuzz_reputation_invariants.rs` - counter increments, non-writer fails
- `fuzz_arbiter_invariants.rs` - arbiter assignment, evidence window

---

## Contracts (Futurenet — geração atual, redeploy de 2026-12-01)

Registros históricos de redeploy via `futurenet-deployer` e dos hooks de wiring constam em `memoria/plano.md`. Não houve deploy, migração ou revalidação on-chain das mudanças locais nesta rodada; o contrato implantado pode divergir, e fluxos reais permanecem pendentes.

Verificação on-chain da geração anterior (2026-11-30 07:24 UTC), mantida como histórico:

- Os 4 WASM hashes batem com o código instalado on-chain (build rustc 1.100.0, stellar-cli 28.0.0).
- Para a geração anterior foram registrados `wlocked = true` em `escrow_core` e `arbiter_court`, 1 árbitro, `dtimeout = 86400` e `ewindow = 3600`. No código local, `lock_wiring` existe apenas em escrow e court.
- Na geração anterior, `admin_cfg` foi registrado com `threshold = 1` e um signer igual ao `admin`. Essa configuração não comprova os signers nativos da conta Stellar nem é usada por `check_admin_auth`.
- `atokens` lista o XLM nativo via SAC `CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT` (token permitido na Futurenet via `set_token_allowed`). O USDC da Testnet (`CDLZFC3S…`) não existe na Futurenet.
- `dcounter = 0`: nenhum deal foi criado. O smoke só lê `version`.
- Novos IDs estão em `caatinga.artifacts.json` e `app/src/contracts/generated/`.


| Contract | Description | Futurenet Contract ID | WASM Hash | Stellar Expert |
|----------|-------------|----------------------|-----------|----------------|
| **reputation** | Tracks stats per address | `CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM` | `bb48567813a58a2b9534593848389e4736e8a2d7715669bd7389ea99428371a3` | [View](https://stellar.expert/explorer/futurenet/contract/CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM) |
| **receipt_token** | Receipt soulbound (intransferível; interface parcial) | `CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL` | `6166c2a0b4bd0efc494ca3a97f95b195f77a6ffb35fc827fcda7bbd0341d7417` | [View](https://stellar.expert/explorer/futurenet/contract/CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL) |
| **arbiter_court** | Arbiter allowlist, cases, rulings | `CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR` | `ae5bda96e4e94a0a9d5a80c2ad45c2d5962ec699a4c45bd39e708948d83c6fa8` | [View](https://stellar.expert/explorer/futurenet/contract/CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR) |
| **escrow_core** | Deal state machine, custody | `CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF` | `40ea66876e43fc46614773d428f919f81ff3ddd449b98f53d6b9c2cf8667d990` | [View](https://stellar.expert/explorer/futurenet/contract/CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF) |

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

*Futurenet deployment recorded • local changes not deployed or revalidated on-chain • real wallet validation and external audit pending*

---

**Links:**
- [Futurenet Explorer - escrow_core](https://stellar.expert/explorer/futurenet/contract/CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF)
- [Futurenet Explorer - receipt_token](https://stellar.expert/explorer/futurenet/contract/CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL)
- [Futurenet Explorer - arbiter_court](https://stellar.expert/explorer/futurenet/contract/CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR)
- [Futurenet Explorer - reputation](https://stellar.expert/explorer/futurenet/contract/CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM)