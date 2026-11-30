# Security Review Checklist — Mandacaru Escrow

> **Status:** Draft — Pre-audit self-review  
> **Version:** v0.1 | **Date:** 2026-11-29  
> **Scope:** 4 Soroban contracts (reputation, receipt_token, arbiter_court, escrow_core) + Frontend + Caatinga orchestration

---

## 1. Smart Contract Security

### 1.1 Access Control & Authorization

| Check | Status | Evidence |
|-------|--------|----------|
| Admin functions require `admin.require_auth()` | Sim | `initialize()`, `pause()`, `unpause()`, `add_allowed_token()`, `remove_allowed_token()`, `set_fee_bps()`, `set_treasury()` |
| Deal actions require correct party auth (`buyer`/`seller`) | Sim | `fund()`, `mark_delivered()`, `release()`, `dispute()`, `cancel()`, `expire()` all check `require_auth()` |
| Cross-contract calls restricted to authorized contracts | Parcial | `reputation.add_writer([escrow_core, arbiter_court])`, `arbiter_court.bind_escrow(escrow_core)`, `escrow_core.bind_court(arbiter_court)` aplicados; `receipt_token.set_minter(escrow_core)` aplicado no Futurenet |
| Wiring locked after deployment (`lock_wiring()`) | Sim | `lock_wiring()` implementado em **todos os 4 contratos** (`escrow_core`, `arbiter_court`, `receipt_token`, `reputation`); executado no Futurenet (`wlocked = true` confirmado on-chain em todos); `bind_*` verificam o lock antes de gravar |
| No `tx.origin` used for auth | Sim | Only `msg.sender` (via `require_auth()`) |
| Reentrancy protection (CEI pattern) | Sim | State changes before external calls; `ReentrancyGuard` not needed (no external calls in state-changing functions except token transfer which is last) |

### 1.2 State Machine Integrity

| Check | Status | Evidence |
|-------|--------|----------|
| Terminal states immutable (`Released`, `Resolved`, `Refunded`, `Cancelled`) | Sim | `settled` flag + state checks prevent transitions out |
| Double-settlement prevented | Sim | `settled` boolean checked before `release()`, `resolve()`, `expire()` |
| Invalid state transitions panic | Sim | Negative tests cover: `cancel` after fund, `mark_delivered` before fund, `release` before delivered, `dispute` in invalid states |
| Expiration logic correct | Sim | `expire()` checks `env.ledger().timestamp() > deal.expires_at`; refunds buyer in Created/Funded, releases to seller in Delivered |

### 1.3 Token & Asset Handling

| Check | Status | Evidence |
|-------|--------|----------|
| Token allowlist enforced | Sim | `allowed_tokens` vec checked in `create_deal()` |
| Amount validation (positive, no overflow) | Sim | `assert!(amount > 0)`; `i128` used; `unchecked` only where mathematically impossible |
| Fee calculation bounded (≤ 10000 bps) | Sim | `assert!(fee_bps <= 10000)` in `initialize()` and `set_fee_bps()` |
| Receipt token non-transferable (SEP-41) | Sim | `transfer()` and `transfer_from()` panic; only minter (`escrow_core`) can mint/burn |
| Receipt minted on fund, burned on refund/resolve | Sim | Integration tests: `test_receipt_token_minted_on_fund`, `test_receipt_token_refund_on_expire`, `test_receipt_token_adjusted_on_resolve` |

### 1.4 Arbiter Court Security

| Check | Status | Evidence |
|-------|--------|----------|
| Arbiter allowlist admin-managed | Sim | `add_arbiter()`, `remove_arbiter()` require admin auth |
| Deterministic arbiter assignment | Sim | `arbiters[deal_id_hash % arbiters.len()]` |
| Evidence window enforced | Sim | `evidence_window_end = ledger.timestamp() + window`; `submit_evidence` checks timestamp |
| Only arbiter can rule | Sim | `rule()` requires `arbiter.require_auth()` |
| Split validation (0-10000 bps) | Sim | `assert!(split_bps <= 10000)` |
| Case binding to escrow only | Sim | `open_case()` only callable by bound `escrow_core` |

### 1.5 Reputation System

| Check | Status | Evidence |
|-------|--------|----------|
| Only authorized writers can record | Sim | `record()` checks `writers.contains(&env.current_contract_address())` |
| Counters increment correctly | Sim | Property test `prop_reputation_record_increments_counters` |
| Non-writer calls panic | Sim | Unit test `test_record_by_non_writer_fails` + property test `prop_reputation_non_writer_fails` |

### 1.6 TTL & Storage

| Check | Status | Evidence |
|-------|--------|----------|
| `extend_ttl` on all storage reads/writes | Sim | `extend_instance_ttl()` called in all public functions |
| Instance storage used (not persistent) for deals | Sim | Deals stored in instance with `BytesN<32>` keys |
| TTL extension budget adequate | Sim | `extend_instance_ttl(1000, 5000)` — 1000 min, 5000 max |

### 1.7 Emergency Controls

| Check | Status | Evidence |
|-------|--------|----------|
| Pause/unpause mechanism | Sim | `paused` flag; `pause()`, `unpause()` admin-only; all deal actions check `!paused` |
| No upgrade path (intentional immutability) | Parcial | No proxy pattern; upgrade would require re-deploy (documented limitation) |
| Multisig admin recommended for production | Não | Current: single admin address; production should use multisig |

---

## 2. Cross-Contract Composition Risks

| Risk | Mitigation | Test Coverage |
|------|------------|---------------|
| Reentrancy via cross-contract calls | CEI: state updated before external calls; token transfer last | Integration tests exercise full flows |
| Authorization bypass via impersonation | `bind_court`/`bind_escrow` restritos ao admin; `lock_wiring` em **todos os 4 contratos** executado no Futurenet (`wlocked = true`) | `test_negative_*` for auth matrix |
| Reputation failure blocks settlement | Decision: funds priority; reputation best-effort (v2: `try_call` + event) | `test_reputation_*` tests |
| Fee calculation divergence | Single source of truth in `escrow_core`; court/escrow use same bps | Integration tests verify amounts |
| Oracle/price manipulation | N/A — no oracles used | — |
| Front-running | Commit-reveal not implemented; mempool private (Flashbots) not used | Documented limitation v1 |

---

## 3. Frontend Security

### 3.1 Wallet & Transaction Security

| Check | Status | Evidence |
|-------|--------|----------|
| Never signs arbitrary XDR without simulation | Sim | `simulateTransaction()` before `signAndSubmit()` |
| Network passphrase validated | Sim | Hardcoded to the Futurenet/testnet passphrase in the frontend; configurable in production |
| User confirms each transaction | Sim | WalletConnect prompts for each `signTransaction` |
| No private keys in frontend | Sim | Stellar Wallets Kit handles keys; frontend only gets signed XDR |
| Transaction simulation errors surfaced to user | Sim | `isSimulationError()` check with error message display |

### 3.2 Input Validation

| Check | Status | Evidence |
|-------|--------|----------|
| Seller address format validated (Stellar address) | Sim | `Address.fromString()` in CreateDeal + validation error display |
| Seller ≠ buyer validation | Sim | CreateDeal test: `shows validation error when seller is same as buyer` |
| Amount > 0 validation | Sim | CreateDeal test: `validates amount is positive` |
| Expiration 1-365 days validation | Sim | CreateDeal test: `validates expiration is between 1 and 365 days` |
| XSS prevention (React auto-escapes) | Sim | No `dangerouslySetInnerHTML`; user inputs rendered as text |

### 3.3 Dependencies

| Check | Status | Evidence |
|-------|--------|----------|
| `cargo audit` passes | Sim | CI configured with `cargo audit --deny warnings` |
| `cargo deny` passes (license, bans, sources) | Sim | CI configured with `cargo deny check` |
| `npm audit` passes | Parcial | Run `npm audit` in `app/`; review any moderate+ findings |
| Dependencies pinned in lockfiles | Sim | `Cargo.lock`, `pnpm-lock.yaml` committed |

---

## 4. Deployment & Operational Security

| Check | Status | Evidence |
|-------|--------|----------|
| Deployer account funded only for deploy | Sim | Separate deployer key; `ctg deploy --source deployer` |
| Contract initialization atomic | Sim | `initialize()` checks `!has(&admin)`; single call post-deploy |
| Wiring verifiable | Parcial | `ctg wire` não é idempotente (executar uma vez por deploy); wiring do Futurenet aplicado passo a passo via `ctg invoke` (9/9); `ctg status` confirma bindings; `lock_wiring()` (quando acionado manualmente) impede alterações |
| Smoke tests verify end-to-end | Sim | `ctg smoke` exercises create→fund→deliver→release |
| Contract IDs committed (`caatinga.artifacts.json`) | Sim | Committed to repo; reproducible deploy |
| CI/CD secret scanning enabled | Sim | GitHub Actions `secret-scan` job |
| No secrets in repo / env files | Sim | `.env*` not committed; env vars injected via CI secrets |

---

## 5. Known Limitations & Accepted Risks (v1)

| Limitation | Risk Level | Mitigation / Plan |
|------------|------------|-------------------|
| Single admin key (no multisig) | Medium | Use multisig for production deploy; document in DEPLOY.md |
| No upgrade path | Low | Intentional immutability; v2 will use proxy pattern |
| Single arbiter (deterministic) | Medium | v2: arbiter panel with stake/slashing; random assignment |
| Receipt non-transferable | Low | By design (SEP-41); avoids credit assignment complexity |
| `expire` on Delivered → seller gets funds | Medium | Temporary policy; documented; v2: configurable |
| Reputation failure could block (theoretical) | Low | Funds have priority; `try_call` + event in v2 |
| No rate limiting on-chain | Low | Soroban fees + TTL provide natural rate limiting |
| Frontend RPC calls unauthenticated | Low | Public RPC; no sensitive data; simulate only |

---

## 6. Audit Readiness

| Item | Status |
|------|--------|
| All tests passing (60 contract + 37 frontend + 10 E2E pass) | Sim |
| Code coverage > 80% (contracts) | Sim |
| Property tests for invariants (proptest) | Sim |
| Fuzz targets for all contracts (cargo-fuzz) | Sim |
| Static analysis (clippy -D warnings) | Sim |
| Dependency audit (cargo audit, cargo deny) | Sim |
| Architecture documentation (ARCHITECTURE.md) | Sim |
| Deployment guide (DEPLOY.md) | Sim |
| Composability risks documented (COMPOSABILITY_RISKS.md) | Sim |
| Friction log (FRICTION_LOG.md) | Sim |
| Threat model in README | Sim |

---

## 7. Recommended External Audit Scope

For production mainnet deployment, recommend audit covering:

1. **escrow_core** — State machine, custody, cross-contract settlement (highest value at risk)
2. **arbiter_court** — Arbiter assignment, evidence window, ruling enforcement
3. **receipt_token** — SEP-41 compliance, mint/burn authorization
4. **reputation** — Writer authorization, counter integrity
5. **Cross-contract wiring** — Authorization matrix; imutabilidade via `lock_wiring` testada em **todos os 4 contratos** (`escrow_core`, `arbiter_court`, `receipt_token`, `reputation`)
6. **Frontend transaction flow** — Simulation → sign → submit; error handling

**Minimum:** 2 independent auditors for contracts holding user funds.

---

## 8. Sign-Off

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Lead Developer | — | 2026-11-28 | Pending |
| Security Reviewer | — | — | Pending |
| Audit Firm | — | — | Pending |

---

*This checklist is a pre-audit self-review. It does not replace a professional security audit.*
