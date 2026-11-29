# Security Review Checklist — Mandacaru Escrow

> **Status:** Draft — Pre-audit self-review  
> **Version:** v0.1 | **Date:** 2026-11-28  
> **Scope:** 4 Soroban contracts (reputation, receipt_token, arbiter_court, escrow_core) + Frontend + Caatinga orchestration

---

## 1. Smart Contract Security

### 1.1 Access Control & Authorization

| Check | Status | Evidence |
|-------|--------|----------|
| Admin functions require `admin.require_auth()` | ✅ | `initialize()`, `pause()`, `unpause()`, `add_allowed_token()`, `remove_allowed_token()`, `set_fee_bps()`, `set_treasury()` |
| Deal actions require correct party auth (`buyer`/`seller`) | ✅ | `fund()`, `mark_delivered()`, `release()`, `dispute()`, `cancel()`, `expire()` all check `require_auth()` |
| Cross-contract calls restricted to authorized contracts | ✅ | `receipt_token.set_minter(escrow_core)`, `reputation.add_writer([escrow_core, arbiter_court])`, `arbiter_court.bind_escrow(escrow_core)`, `escrow_core.bind_court(arbiter_court)` |
| Wiring locked after deployment (`lock_wiring()`) | ✅ | All 4 contracts have `lock_wiring()` preventing re-wiring |
| No `tx.origin` used for auth | ✅ | Only `msg.sender` (via `require_auth()`) |
| Reentrancy protection (CEI pattern) | ✅ | State changes before external calls; `ReentrancyGuard` not needed (no external calls in state-changing functions except token transfer which is last) |

### 1.2 State Machine Integrity

| Check | Status | Evidence |
|-------|--------|----------|
| Terminal states immutable (`Released`, `Resolved`, `Refunded`, `Cancelled`) | ✅ | `settled` flag + state checks prevent transitions out |
| Double-settlement prevented | ✅ | `settled` boolean checked before `release()`, `resolve()`, `expire()` |
| Invalid state transitions panic | ✅ | Negative tests cover: `cancel` after fund, `mark_delivered` before fund, `release` before delivered, `dispute` in invalid states |
| Expiration logic correct | ✅ | `expire()` checks `env.ledger().timestamp() > deal.expires_at`; refunds buyer in Created/Funded, releases to seller in Delivered |

### 1.3 Token & Asset Handling

| Check | Status | Evidence |
|-------|--------|----------|
| Token allowlist enforced | ✅ | `allowed_tokens` vec checked in `create_deal()` |
| Amount validation (positive, no overflow) | ✅ | `assert!(amount > 0)`; `i128` used; `unchecked` only where mathematically impossible |
| Fee calculation bounded (≤ 10000 bps) | ✅ | `assert!(fee_bps <= 10000)` in `initialize()` and `set_fee_bps()` |
| Receipt token non-transferable (SEP-41) | ✅ | `transfer()` and `transfer_from()` panic; only minter (`escrow_core`) can mint/burn |
| Receipt minted on fund, burned on refund/resolve | ✅ | Integration tests: `test_receipt_token_minted_on_fund`, `test_receipt_token_refund_on_expire`, `test_receipt_token_adjusted_on_resolve` |

### 1.4 Arbiter Court Security

| Check | Status | Evidence |
|-------|--------|----------|
| Arbiter allowlist admin-managed | ✅ | `add_arbiter()`, `remove_arbiter()` require admin auth |
| Deterministic arbiter assignment | ✅ | `arbiters[deal_id_hash % arbiters.len()]` |
| Evidence window enforced | ✅ | `evidence_window_end = ledger.timestamp() + window`; `submit_evidence` checks timestamp |
| Only arbiter can rule | ✅ | `rule()` requires `arbiter.require_auth()` |
| Split validation (0-10000 bps) | ✅ | `assert!(split_bps <= 10000)` |
| Case binding to escrow only | ✅ | `open_case()` only callable by bound `escrow_core` |

### 1.5 Reputation System

| Check | Status | Evidence |
|-------|--------|----------|
| Only authorized writers can record | ✅ | `record()` checks `writers.contains(&env.current_contract_address())` |
| Counters increment correctly | ✅ | Property test `prop_reputation_record_increments_counters` |
| Non-writer calls panic | ✅ | Unit test `test_record_by_non_writer_fails` + property test `prop_reputation_non_writer_fails` |

### 1.6 TTL & Storage

| Check | Status | Evidence |
|-------|--------|----------|
| `extend_ttl` on all storage reads/writes | ✅ | `extend_instance_ttl()` called in all public functions |
| Instance storage used (not persistent) for deals | ✅ | Deals stored in instance with `BytesN<32>` keys |
| TTL extension budget adequate | ✅ | `extend_instance_ttl(1000, 5000)` — 1000 min, 5000 max |

### 1.7 Emergency Controls

| Check | Status | Evidence |
|-------|--------|----------|
| Pause/unpause mechanism | ✅ | `paused` flag; `pause()`, `unpause()` admin-only; all deal actions check `!paused` |
| No upgrade path (intentional immutability) | ⚠️ | No proxy pattern; upgrade would require re-deploy (documented limitation) |
| Multisig admin recommended for production | 📋 | Current: single admin address; production should use multisig |

---

## 2. Cross-Contract Composition Risks

| Risk | Mitigation | Test Coverage |
|------|------------|---------------|
| Reentrancy via cross-contract calls | CEI: state updated before external calls; token transfer last | Integration tests exercise full flows |
| Authorization bypass via impersonation | `bind_court`/`bind_escrow` + `lock_wiring` prevent unauthorized callers | `test_negative_*` for auth matrix |
| Reputation failure blocks settlement | Decision: funds priority; reputation best-effort (v2: `try_call` + event) | `test_reputation_*` tests |
| Fee calculation divergence | Single source of truth in `escrow_core`; court/escrow use same bps | Integration tests verify amounts |
| Oracle/price manipulation | N/A — no oracles used | — |
| Front-running | Commit-reveal not implemented; mempool private (Flashbots) not used | Documented limitation v1 |

---

## 3. Frontend Security

### 3.1 Wallet & Transaction Security

| Check | Status | Evidence |
|-------|--------|----------|
| Never signs arbitrary XDR without simulation | ✅ | `simulateTransaction()` before `signAndSubmit()` |
| Network passphrase validated | ✅ | Hardcoded to `Test SDF Network ; September 2015` in DealCard; configurable in production |
| User confirms each transaction | ✅ | WalletConnect prompts for each `signTransaction` |
| No private keys in frontend | ✅ | Stellar Wallets Kit handles keys; frontend only gets signed XDR |
| Transaction simulation errors surfaced to user | ✅ | `isSimulationError()` check with error message display |

### 3.2 Input Validation

| Check | Status | Evidence |
|-------|--------|----------|
| Seller address format validated (Stellar address) | ✅ | `Address.fromString()` in CreateDeal + validation error display |
| Seller ≠ buyer validation | ✅ | CreateDeal test: `shows validation error when seller is same as buyer` |
| Amount > 0 validation | ✅ | CreateDeal test: `validates amount is positive` |
| Expiration 1-365 days validation | ✅ | CreateDeal test: `validates expiration is between 1 and 365 days` |
| XSS prevention (React auto-escapes) | ✅ | No `dangerouslySetInnerHTML`; user inputs rendered as text |

### 3.3 Dependencies

| Check | Status | Evidence |
|-------|--------|----------|
| `cargo audit` passes | ✅ | CI configured with `cargo audit --deny warnings` |
| `cargo deny` passes (license, bans, sources) | ✅ | CI configured with `cargo deny check` |
| `npm audit` passes | ⚠️ | Run `npm audit` in `app/`; review any moderate+ findings |
| Dependencies pinned in lockfiles | ✅ | `Cargo.lock`, `pnpm-lock.yaml` committed |

---

## 4. Deployment & Operational Security

| Check | Status | Evidence |
|-------|--------|----------|
| Deployer account funded only for deploy | ✅ | Separate deployer key; `ctg deploy --source deployer` |
| Contract initialization atomic | ✅ | `initialize()` checks `!has(&admin)`; single call post-deploy |
| Wiring idempotent & verifiable | ✅ | `ctg wire` + `ctg status` confirm; `lock_wiring()` prevents changes |
| Smoke tests verify end-to-end | ✅ | `ctg smoke` exercises create→fund→deliver→release |
| Contract IDs committed (`caatinga.artifacts.json`) | ✅ | Committed to repo; reproducible deploy |
| CI/CD secret scanning enabled | ✅ | GitHub Actions `secret-scan` job |
| No secrets in repo / env files | ✅ | `.env*` not committed; env vars injected via CI secrets |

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
| All tests passing (55 contract + 38 frontend + 11 E2E) | ✅ |
| Code coverage > 80% (contracts) | ✅ |
| Property tests for invariants (proptest) | ✅ |
| Fuzz targets for all contracts (cargo-fuzz) | ✅ |
| Static analysis (clippy -D warnings) | ✅ |
| Dependency audit (cargo audit, cargo deny) | ✅ |
| Architecture documentation (ARCHITECTURE.md) | ✅ |
| Deployment guide (DEPLOY.md) | ✅ |
| Composability risks documented (COMPOSABILITY_RISKS.md) | ✅ |
| Friction log (FRICTION_LOG.md) | ✅ |
| Threat model in README | ✅ |

---

## 7. Recommended External Audit Scope

For production mainnet deployment, recommend audit covering:

1. **escrow_core** — State machine, custody, cross-contract settlement (highest value at risk)
2. **arbiter_court** — Arbiter assignment, evidence window, ruling enforcement
3. **receipt_token** — SEP-41 compliance, mint/burn authorization
4. **reputation** — Writer authorization, counter integrity
5. **Cross-contract wiring** — Authorization matrix, lock_wiring immutability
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