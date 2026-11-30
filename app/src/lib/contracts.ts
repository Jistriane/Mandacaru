import { signAndSubmitHelper, simulateTransaction, getRpc, SorobanRpcApi } from './stellar';
import { getNetworkConfig } from './network';
import type { Deal, DealState } from '../types/contracts';
import {
  Contract,
  Address,
  nativeToScVal,
  scValToNative,
  xdr,
  TransactionBuilder,
  BASE_FEE,
  Account
} from '@stellar/stellar-sdk';

// Contract addresses from environment (populated after deploy)
const CONTRACT_IDS = {
  escrow_core: import.meta.env.VITE_ESCROW_CORE || '',
  arbiter_court: import.meta.env.VITE_ARBITER_COURT || '',
  receipt_token: import.meta.env.VITE_RECEIPT_TOKEN || '',
  reputation: import.meta.env.VITE_REPUTATION || '',
} as const;

// Contract instance cache
let escrowContract: Contract | null = null;
let courtContract: Contract | null = null;
let receiptContract: Contract | null = null;
let reputationContract: Contract | null = null;

// ============================================================================
// CACHE LAYER (Phase 7.3 - Optional Performance Optimization)
// ============================================================================

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const dealsCache = new Map<string, CacheEntry<Deal[]>>();
const CACHE_TTL_MS = 30_000; // 30 seconds

function getCachedDeals(userAddress: string): Deal[] | null {
  const entry = dealsCache.get(userAddress);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    dealsCache.delete(userAddress);
    return null;
  }
  return entry.data;
}

function setCachedDeals(userAddress: string, deals: Deal[]): void {
  dealsCache.set(userAddress, { data: deals, timestamp: Date.now() });
}

function invalidateDealsCache(userAddress?: string): void {
  if (userAddress) {
    dealsCache.delete(userAddress);
  } else {
    dealsCache.clear();
  }
}

// Export cache functions for invalidation from App
export { invalidateDealsCache };

function getEscrowContract(): Contract {
  if (!escrowContract && CONTRACT_IDS.escrow_core) {
    escrowContract = new Contract(CONTRACT_IDS.escrow_core);
  }
  return escrowContract!;
}

function getCourtContract(): Contract {
  if (!courtContract && CONTRACT_IDS.arbiter_court) {
    courtContract = new Contract(CONTRACT_IDS.arbiter_court);
  }
  return courtContract!;
}

function getReceiptContract(): Contract {
  if (!receiptContract && CONTRACT_IDS.receipt_token) {
    receiptContract = new Contract(CONTRACT_IDS.receipt_token);
  }
  return receiptContract!;
}

function getReputationContract(): Contract {
  if (!reputationContract && CONTRACT_IDS.reputation) {
    reputationContract = new Contract(CONTRACT_IDS.reputation);
  }
  return reputationContract!;
}

// Helper to convert address string to ScVal
function addressToScVal(address: string): xdr.ScVal {
  return nativeToScVal(Address.fromString(address), { type: 'address' });
}

// Helper to convert u64 to ScVal
function u64ToScVal(value: number | bigint): xdr.ScVal {
  return nativeToScVal(BigInt(value), { type: 'u64' });
}

// Helper to convert i128 to ScVal
function i128ToScVal(value: number | bigint | string): xdr.ScVal {
  const big = typeof value === 'string' ? BigInt(value) : BigInt(value);
  return nativeToScVal(big, { type: 'i128' });
}

// Helper to convert BytesN<32> to ScVal
function bytesN32ToScVal(hex: string): xdr.ScVal {
  const bytes = Buffer.from(hex.replace('0x', ''), 'hex');
  return nativeToScVal(bytes, { type: 'bytes' });
}

// Helper to parse Deal from ScVal
function parseDealFromScVal(scVal: xdr.ScVal): Deal {
  const obj = scValToNative(scVal);
  // Map the contract Deal struct to our TypeScript Deal interface
  return {
    id: '0x' + Buffer.from(obj.id()).toString('hex'),
    buyer: obj.buyer().toString(),
    seller: obj.seller().toString(),
    token: obj.token().toString(),
    amount: obj.amount().toString(),
    expires_at: obj.expires_at().toString(),
    state: parseDealState(obj.state()),
    court: obj.court() ? obj.court().toString() : null,
    settled: obj.settled(),
    split_bps: obj.split_bps() ? Number(obj.split_bps()) : null,
  };
}

function parseDealState(scVal: xdr.ScVal): DealState {
  const val = scValToNative(scVal);
  // The state is an enum, check which variant
  switch (val) {
    case 0: return { Created: null };
    case 1: return { Funded: null };
    case 2: return { Delivered: null };
    case 3: return { Disputed: null };
    case 4: return { Released: null };
    case 5: return { Resolved: null };
    case 6: return { Refunded: null };
    case 7: return { Cancelled: null };
    default: return { Created: null };
  }
}

// Create a contract call transaction
function createContractCallTx(
  contract: Contract,
  method: string,
  args: xdr.ScVal[]
): TransactionBuilder {
  // Use a dummy account for simulation - the actual account is set during signing
  const dummyAccount = new Account('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF', '0');
  const { NETWORK_PASSPHRASE } = getNetworkConfig();
  const tx = new TransactionBuilder(dummyAccount, {
    fee: String(BASE_FEE),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(300);
  return tx;
}

// Simulate contract call
async function simulateCall(
  contract: Contract,
  method: string,
  args: xdr.ScVal[],
  _address?: string
): Promise<SorobanRpcApi.SimulateTransactionResponse> {
  const tx = createContractCallTx(contract, method, args);
  return simulateTransaction(tx);
}

// Sign and submit transaction
async function signAndSubmit(
  contract: Contract,
  method: string,
  args: xdr.ScVal[],
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<SorobanRpcApi.SendTransactionResponse> {
  const tx = createContractCallTx(contract, method, args);
  return signAndSubmitHelper(tx, address, signFn);
}

// ============================================================================
// ESCROW_CORE CONTRACT CALLS
// ============================================================================

export async function createDeal(
  buyer: string,
  seller: string,
  token: string,
  amount: string,
  expiresAt: number,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<string> {
  const contract = getEscrowContract();
  const result = await simulateCall(contract, 'create_deal', [
    addressToScVal(buyer),
    addressToScVal(seller),
    addressToScVal(token),
    i128ToScVal(amount),
    u64ToScVal(expiresAt),
  ], address);

  if (SorobanRpcApi.isSimulationError(result)) {
    throw new Error(result.error || 'Simulation failed');
  }

  const dealIdBytes = result.result?.retval;
  if (!dealIdBytes) throw new Error('No deal ID returned');

  // Actually submit
  await signAndSubmit(contract, 'create_deal', [
    addressToScVal(buyer),
    addressToScVal(seller),
    addressToScVal(token),
    i128ToScVal(amount),
    u64ToScVal(expiresAt),
  ], signFn, address);

  // Parse deal ID from simulation result
  const dealId = '0x' + Buffer.from(scValToNative(dealIdBytes)).toString('hex');
  return dealId;
}

export async function fundDeal(
  dealId: string,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  const contract = getEscrowContract();
  await signAndSubmit(contract, 'fund', [
    bytesN32ToScVal(dealId),
  ], signFn, address);
}

export async function markDelivered(
  dealId: string,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  const contract = getEscrowContract();
  await signAndSubmit(contract, 'mark_delivered', [
    bytesN32ToScVal(dealId),
  ], signFn, address);
}

export async function releaseDeal(
  dealId: string,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  const contract = getEscrowContract();
  await signAndSubmit(contract, 'release', [
    bytesN32ToScVal(dealId),
  ], signFn, address);
}

export async function disputeDeal(
  dealId: string,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  const contract = getEscrowContract();
  await signAndSubmit(contract, 'dispute', [
    bytesN32ToScVal(dealId),
  ], signFn, address);
}

export async function expireDeal(
  dealId: string,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  const contract = getEscrowContract();
  await signAndSubmit(contract, 'expire', [
    bytesN32ToScVal(dealId),
  ], signFn, address);
}

export async function getDeal(dealId: string): Promise<Deal | null> {
  const contract = getEscrowContract();
  const result = await simulateCall(contract, 'get_deal', [
    bytesN32ToScVal(dealId),
  ]);

  if (SorobanRpcApi.isSimulationError(result) || !result.result?.retval) {
    return null;
  }

  return parseDealFromScVal(result.result.retval);
}

export async function getDealsForUser(userAddress: string): Promise<Deal[]> {
  if (!CONTRACT_IDS.escrow_core) {
    return [];
  }

  // Check cache first
  const cached = getCachedDeals(userAddress);
  if (cached) {
    return cached;
  }

  try {
    // Query events from escrow_core contract for DealCreated events
    // Use deploy ledger from caatinga.artifacts.json if available, otherwise fallback to conservative estimate
    // Earliest deploy in artifacts: 2026-11-27T11:03:15Z. Futurenet ~5s/ledger => ~17280 ledgers/day
    // Current ledger ~25M, earliest deploy ~2 days ago => ~25M - 35000 = 24965000
    // Use conservative 24000000 to ensure we catch all events
    const DEPLOY_LEDGER = 24000000; // Based on earliest deploy 2026-11-27
    const events = await getRpc().getEvents({
      startLedger: DEPLOY_LEDGER,
      filters: [
        {
          type: 'contract',
          contractIds: [CONTRACT_IDS.escrow_core],
          topics: [[xdr.ScVal.scvSymbol('DealCreated').toXDR('base64')]],
        },
      ],
      limit: 200,
    });

    const dealIds: string[] = [];

    for (const event of events.events) {
      // event.topic is ScVal[]; the emitted topic is Symbol("DealCreated")
      const topic0 = event.topic?.[0];
      const isDealCreated = String(topic0?.sym?.() ?? '') === 'DealCreated';

      if (event.type === 'contract' && isDealCreated) {
        // Event data structure: [buyer, seller, deal_id] as ScVal vec
        const vec = event.value?.vec?.();
        if (vec && vec.length >= 3) {
          const buyerScAddress = vec[0]?.address?.();
          const sellerScAddress = vec[1]?.address?.();

          // Convert ScAddress to string using Address class
          const buyer = buyerScAddress ? Address.fromScAddress(buyerScAddress).toString() : undefined;
          const seller = sellerScAddress ? Address.fromScAddress(sellerScAddress).toString() : undefined;

          if ((buyer === userAddress || seller === userAddress) && vec[2]) {
            const dealIdBytes = vec[2].bytes?.();
            if (dealIdBytes) {
              dealIds.push('0x' + Buffer.from(dealIdBytes).toString('hex'));
            }
          }
        }
      }
    }

    // Fetch full deal data for each deal ID
    const deals: Deal[] = [];
    for (const dealId of dealIds) {
      const deal = await getDeal(dealId);
      if (deal) deals.push(deal);
    }

    // Sort by creation time (newest first) - using deal ID as proxy
    deals.sort((a, b) => b.id.localeCompare(a.id));

    // Cache the result
    setCachedDeals(userAddress, deals);

    return deals;
  } catch (error) {
    console.error('Failed to fetch deals for user:', error);
    return [];
  }
}

// ============================================================================
// RECEIPT_TOKEN CONTRACT CALLS
// ============================================================================

export async function getReceiptBalance(address: string): Promise<string> {
  const contract = getReceiptContract();
  const result = await simulateCall(contract, 'balance', [
    addressToScVal(address),
  ]);

  if (SorobanRpcApi.isSimulationError(result) || !result.result?.retval) {
    return '0';
  }

  return scValToNative(result.result.retval).toString();
}

export async function getReceiptTotalSupply(): Promise<string> {
  const contract = getReceiptContract();
  const result = await simulateCall(contract, 'total_supply', []);

  if (SorobanRpcApi.isSimulationError(result) || !result.result?.retval) {
    return '0';
  }

  return scValToNative(result.result.retval).toString();
}

// ============================================================================
// REPUTATION CONTRACT CALLS
// ============================================================================

export interface ReputationStats {
  completed: number;
  disputed: number;
  won: number;
  lost: number;
}

export async function getReputation(address: string): Promise<ReputationStats> {
  const contract = getReputationContract();
  const result = await simulateCall(contract, 'get', [
    addressToScVal(address),
  ]);

  if (SorobanRpcApi.isSimulationError(result) || !result.result?.retval) {
    return { completed: 0, disputed: 0, won: 0, lost: 0 };
  }

  const stats = scValToNative(result.result.retval) as [number, number, number, number];
  return {
    completed: stats[0],
    disputed: stats[1],
    won: stats[2],
    lost: stats[3],
  };
}

// ============================================================================
// ARBITER_COURT CONTRACT CALLS
// ============================================================================

export interface Case {
  deal_id: string;
  buyer: string;
  seller: string;
  amount: string;
  arbiter: string;
  evidence_window_end: string;
  status: 'Open' | 'Ruled';
  split_bps: number | null;
}

export async function getCase(caseId: number): Promise<Case | null> {
  const contract = getCourtContract();
  const result = await simulateCall(contract, 'get_case', [
    u64ToScVal(caseId),
  ]);

  if (SorobanRpcApi.isSimulationError(result) || !result.result?.retval) {
    return null;
  }

  const obj = scValToNative(result.result.retval);
  return {
    deal_id: '0x' + Buffer.from(obj.deal_id()).toString('hex'),
    buyer: obj.buyer().toString(),
    seller: obj.seller().toString(),
    amount: obj.amount().toString(),
    arbiter: obj.arbiter().toString(),
    evidence_window_end: obj.evidence_window_end().toString(),
    status: obj.status() === 0 ? 'Open' : 'Ruled',
    split_bps: obj.split_bps() ? Number(obj.split_bps()) : null,
  };
}

export async function submitEvidence(
  caseId: number,
  evidenceHash: string,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  const contract = getCourtContract();
  await signAndSubmit(contract, 'submit_evidence', [
    u64ToScVal(caseId),
    bytesN32ToScVal(evidenceHash),
  ], signFn, address);
}

export async function rule(
  caseId: number,
  splitBps: number,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  const contract = getCourtContract();
  await signAndSubmit(contract, 'rule', [
    u64ToScVal(caseId),
    u64ToScVal(splitBps),
  ], signFn, address);
}

export async function getCaseIdByDealId(dealId: string): Promise<number | null> {
  if (!CONTRACT_IDS.arbiter_court) {
    return null;
  }

  try {
    // Query events from arbiter_court contract for CaseOpened events
    // Use deploy ledger from caatinga.artifacts.json if available
    // Earliest deploy in artifacts: 2026-11-27T11:03:15Z. Futurenet ~5s/ledger => ~17280 ledgers/day
    // Current ledger ~25M, earliest deploy ~2 days ago => ~25M - 35000 = 24965000
    // Use conservative 24000000 to ensure we catch all events
    const DEPLOY_LEDGER = 24000000; // Based on earliest deploy 2026-11-27
    const events = await getRpc().getEvents({
      startLedger: DEPLOY_LEDGER,
      filters: [
        {
          type: 'contract',
          contractIds: [CONTRACT_IDS.arbiter_court],
          topics: [[xdr.ScVal.scvSymbol('CaseOpened').toXDR('base64')]],
        },
      ],
      limit: 200,
    });

    for (const event of events.events) {
      // event.topic is ScVal[]; the emitted topic is Symbol("CaseOpened")
      const topic0 = event.topic?.[0];
      const isCaseOpened = String(topic0?.sym?.() ?? '') === 'CaseOpened';

      if (event.type === 'contract' && isCaseOpened) {
        // Event data structure: [case_id, deal_id, ...] as ScVal vec
        const vec = event.value?.vec?.();
        if (vec && vec.length >= 2) {
          const caseId = vec[0]?.u64?.();
          const eventDealIdBytes = vec[1]?.bytes?.();

          if (eventDealIdBytes && caseId !== undefined) {
            const eventDealId = '0x' + Buffer.from(eventDealIdBytes).toString('hex');
            if (eventDealId === dealId) {
              return Number(caseId);
            }
          }
        }
      }
    }

    return null;
  } catch (error) {
    console.error('Failed to fetch case ID for deal:', error);
    return null;
  }
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

export function isContractsConfigured(): boolean {
  return !!(
    CONTRACT_IDS.escrow_core &&
    CONTRACT_IDS.arbiter_court &&
    CONTRACT_IDS.receipt_token &&
    CONTRACT_IDS.reputation
  );
}

export function setContractAddresses(addresses: typeof CONTRACT_IDS): void {
  Object.assign(CONTRACT_IDS, addresses);
  // Reset contract instances
  escrowContract = null;
  courtContract = null;
  receiptContract = null;
  reputationContract = null;
}

export { CONTRACT_IDS };