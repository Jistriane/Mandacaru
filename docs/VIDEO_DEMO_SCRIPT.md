# Video Demo Script — Mandacaru Escrow

> **Duration:** ≤ 3 minutes  
> **Source:** ARCHITECTURE.md §11.1  
> **Status:** Ready for recording

---

## Video Structure Overview

| Time | Segment | Duration | Content |
|------|---------|----------|---------|
| 0:00–0:20 | Problem & Architecture | 20s | Diagram, contracts, composability |
| 0:20–1:10 | Caatinga Deploy & Wire | 50s | `ctg deploy`, `ctg wire`, `ctg status` |
| 1:10–2:20 | UI: Happy Path & Dispute Flow | 70s | Create → Fund → Deliver → Release; Dispute → Evidence → Rule |
| 2:20–3:00 | Auth Tests & Composability Risks | 40s | Negative auth matrix, risk summary |

---

## Detailed Script

### 0:00–0:20 — Problem & Architecture (20s)

**Visual:** Architecture diagram (README diagram or ARCHITECTURE.md §2.1)

**Voiceover:**
> "Mandacaru is a composable escrow system on Stellar's Soroban. Four contracts work together: `escrow_core` manages the deal state machine, `receipt_token` mints non-transferable SEP-41 receipts to sellers, `arbiter_court` handles disputes with evidence windows and rulings, and `reputation` tracks on-chain stats per address. All cross-contract calls are authorized via Caatinga's wiring system."

**On-screen text:**
- "Composable Escrow on Soroban"
- "4 contracts · Cross-contract calls · Caatinga orchestration"

---

### 0:20–1:10 — Caatinga Deploy & Wire (50s)

**Visual:** Terminal recording (split screen: commands + output)

**Commands to demonstrate:**

```bash
# 1. Verify environment
ctg doctor --network futurenet --source deployer
```

**Voiceover:** "First, `ctg doctor` verifies the environment — Stellar CLI, Rust, contracts, and network connectivity."

```bash
# 2. Deploy all 4 contracts in topological order
ctg deploy --network futurenet --source deployer
```

**Voiceover:** "`ctg deploy` deploys in dependency order: reputation → receipt_token → arbiter_court → escrow_core. Each contract gets a unique ID and WASM hash."

```bash
# 3. Wire cross-contract calls (one-shot, idempotent)
ctg wire --network futurenet --source deployer
```

**Voiceover:** "`ctg wire` executes 5 wiring steps atomically: set minter, add writers, bind court/escrow, and lock wiring. It's idempotent — running twice is safe."

```bash
# 4. Verify
ctg status --network futurenet
ctg smoke --network futurenet --source deployer
```

**Voiceover:** "`ctg status` confirms all contracts are wired and locked. `ctg smoke` runs an end-to-end test: create → fund → deliver → release."

**On-screen text (overlay):**
- "4 contracts deployed"
- "5 wiring steps executed"
- "`lock_wiring()` on all contracts"
- "Smoke test: ✅ PASSED"

---

### 1:10–2:20 — UI: Happy Path & Dispute Flow (70s)

**Visual:** Browser recording (Chrome, Stellar WalletConnect connected to Futurenet)

#### 1:10–1:50 — Happy Path: Create → Fund → Deliver → Release (40s)

**Actions:**
1. **Landing page** — Show "Connect Wallet" button
2. **Connect wallet** — WalletConnect modal → approve
3. **Create Deal form** — Fill: Seller address, Amount (100 USDC), Expiration (30 days), Token (USDC)
4. **Submit** — Sign transaction in wallet
5. **Deal card appears** — State: "Created"
6. **Fund Deal** — Click "Fund Deal" → sign → State: "Funded" (receipt minted to seller)
7. **Mark Delivered** — Switch to seller wallet → click "Mark Delivered" → State: "Delivered"
8. **Release Funds** — Switch to buyer wallet → click "Release Funds" → State: "Released" (terminal)

**Voiceover:** "The happy path: buyer creates a deal, funds it — minting a receipt to the seller — seller marks delivered, buyer releases. Each step is a signed transaction. Terminal states are immutable."

**On-screen text (overlay):**
- "Create → Fund → Deliver → Release"
- "Receipt minted on fund (SEP-41)"
- "Terminal state: Released"

#### 1:50–2:20 — Dispute Flow: Dispute → Evidence → Rule → Resolve (30s)

**Actions:**
1. **New deal** — Create → Fund → Delivered state
2. **Open Dispute** — Buyer clicks "Open Dispute" → State: "Disputed"
3. **Dispute Modal** — Shows case details, evidence window timer
4. **Submit Evidence** — Seller enters evidence hash (IPFS CID) → "Submit Evidence"
5. **Arbiter Rules** — Switch to arbiter wallet → set split (e.g., 5000 bps = 50/50) → "Rule"
6. **Resolved** — State: "Resolved" → funds split per ruling

**Voiceover:** "If something goes wrong, either party opens a dispute. Evidence is submitted as a hash. The assigned arbiter rules with a basis-point split. Funds settle per the ruling — reputation updated for both parties."

**On-screen text (overlay):**
- "Dispute → Evidence → Rule → Resolve"
- "Arbiter assigned deterministically"
- "Reputation updated on resolve"

---

### 2:20–3:00 — Auth Tests & Composability Risks (40s)

**Visual:** Terminal + code snippets

#### 2:20–2:40 — Authorization Matrix (20s)

**Visual:** Run negative auth tests

```bash
cargo test -p mandacaru-integration-tests --test integration --target x86_64-unknown-linux-gnu
```

**Voiceover:** "16 integration tests cover the full authorization matrix. Negative tests verify: receipt.mint fails if not minter, reputation.record fails if not writer, escrow.resolve fails if not bound court, court.open_case fails if not bound escrow, arbiter rule fails if not assigned, and double settlement is prevented."

**On-screen text (overlay):**
- "16 integration tests ✅"
- "Auth matrix: 10 negative scenarios"
- "Double settlement blocked"

#### 2:40–3:00 — Composability Risks Summary (20s)

**Visual:** Scroll through `docs/COMPOSABILITY_RISKS.md` (10 risks table)

**Voiceover:** "We documented 10 composability risks: dependency upgrade breaking interfaces, reentrancy via token callbacks, logical reentrancy via double-settlement, arbitrary token behavior, TTL state expiry, wiring tampering, admin/arbiter centralization, reputation failure blocking settlement, resource budget on heavy paths, and version divergence. Each has a mitigation and test."

**On-screen text (overlay):**
- "10 risks documented"
- "Mitigations + tests for each"
- "Property tests (proptest) for I1–I7"
- "Fuzz targets (cargo-fuzz) for all 4 contracts"

---

## Recording Checklist

### Pre-Recording
- [ ] Futurenet contracts deployed and wired (verified via `ctg status`)
- [ ] Frontend built: `cd app && npm run build`
- [ ] Wallet funded on Futurenet (buyer, seller, arbiter accounts)
- [ ] Stellar WalletConnect configured for Futurenet
- [ ] Screen recorder ready (OBS, Loom, or similar)
- [ ] Terminal window sized for recording (1200x800 recommended)
- [ ] Browser window sized for recording (1280x720 recommended)

### During Recording
- [ ] Speak clearly, moderate pace
- [ ] Show command output, not just commands
- [ ] Highlight key moments (contract IDs, state transitions)
- [ ] Keep total time ≤ 3:00

### Post-Recording
- [ ] Trim to ≤ 3 minutes
- [ ] Add captions/subtitles
- [ ] Upload to YouTube/GitHub (unlisted or public)
- [ ] Add link to README.md

---

## Alternative: Static Demo (if live recording not possible)

If live Futurenet demo isn't available, use this static approach:

1. **Architecture diagram** (static image from README)
2. **Terminal screenshots** of successful `ctg deploy`, `ctg wire`, `ctg status`, `ctg smoke`
3. **Frontend screenshots** of each step (landing, create form, deal cards in each state, dispute modal)
4. **Test output screenshots** showing 55 contract tests + 38 frontend + 11 E2E passing
5. **Risk table screenshot** from COMPOSABILITY_RISKS.md

---

## Assets to Prepare

| Asset | Source | Status |
|-------|--------|--------|
| Architecture diagram | README / ARCHITECTURE.md §2.1 | ✅ |
| `ctg deploy` output | Terminal | Need to capture |
| `ctg wire` output | Terminal | Need to capture |
| `ctg status` output | Terminal | Need to capture |
| `ctg smoke` output | Terminal | Need to capture |
| Landing page screenshot | Browser | Need to capture |
| Create Deal form | Browser | Need to capture |
| Deal card (Created/Funded/Delivered/Released) | Browser | Need to capture |
| Dispute modal | Browser | Need to capture |
| Test run output | Terminal | Need to capture |
| Risk table | docs/COMPOSABILITY_RISKS.md | ✅ |

---

*Script version 1.0 — Ready for recording session*