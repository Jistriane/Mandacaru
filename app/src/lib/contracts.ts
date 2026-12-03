import { signAndSubmitHelper, simulateTransaction, getRpc, SorobanRpcApi } from './stellar';
import type { Deal, DealState } from '../types/contracts';
import { supportedDecimals } from '../types/contracts';
import { NETWORK_PASSPHRASE } from './network';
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
let dealsCacheGeneration = 0;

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
  dealsCacheGeneration++;
  if (userAddress) {
    dealsCache.delete(userAddress);
  } else {
    dealsCache.clear();
  }
}

// Export cache functions for invalidation from App
export { invalidateDealsCache };

function getEscrowContract(): Contract {
  if (!CONTRACT_IDS.escrow_core) throw new Error('Escrow contract is not configured');
  if (!escrowContract && CONTRACT_IDS.escrow_core) {
    escrowContract = new Contract(CONTRACT_IDS.escrow_core);
  }
  return escrowContract!;
}

function getCourtContract(): Contract {
  if (!CONTRACT_IDS.arbiter_court) throw new Error('Court contract is not configured');
  if (!courtContract && CONTRACT_IDS.arbiter_court) {
    courtContract = new Contract(CONTRACT_IDS.arbiter_court);
  }
  return courtContract!;
}

function getReceiptContract(): Contract {
  if (!CONTRACT_IDS.receipt_token) throw new Error('Receipt contract is not configured');
  if (!receiptContract && CONTRACT_IDS.receipt_token) {
    receiptContract = new Contract(CONTRACT_IDS.receipt_token);
  }
  return receiptContract!;
}

function getReputationContract(): Contract {
  if (!CONTRACT_IDS.reputation) throw new Error('Reputation contract is not configured');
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
  if (typeof value === 'number' && (!Number.isSafeInteger(value) || value < 0)) {
    throw new Error('Expected a safe non-negative integer for u64');
  }
  return nativeToScVal(BigInt(value), { type: 'u64' });
}

// Helper to convert u32 to ScVal
function u32ToScVal(value: number): xdr.ScVal {
  return nativeToScVal(value, { type: 'u32' });
}

// Helper to convert i128 to ScVal
function i128ToScVal(value: number | bigint | string): xdr.ScVal {
  const big = typeof value === 'string' ? BigInt(value) : BigInt(value);
  return nativeToScVal(big, { type: 'i128' });
}

// Helper to convert bytes to hex string (browser-compatible)
function bytesToHex(bytes: Uint8Array | number[]): string {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Helper to convert hex string to bytes (browser-compatible)
function hexToBytes(hex: string): Uint8Array {
  const cleanHex = hex.replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]{64}$/.test(cleanHex)) {
    throw new Error('Expected 32 bytes encoded as hexadecimal');
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = parseInt(cleanHex.substr(i, 2), 16);
  }
  return bytes;
}

// Helper to convert BytesN<32> to ScVal
function bytesN32ToScVal(hex: string): xdr.ScVal {
  const bytes = hexToBytes(hex);
  return nativeToScVal(bytes, { type: 'bytes' });
}

// Helper to parse Deal from ScVal
function parseDealFromScVal(scVal: xdr.ScVal): Deal {
  const obj = scValToNative(scVal);
  // Map the contract Deal struct to our TypeScript Deal interface
  // Note: scValToNative returns plain objects with fields as keys, not methods
  return {
    id: '0x' + bytesToHex(obj.id),
    buyer: obj.buyer.toString(),
    seller: obj.seller.toString(),
    token: obj.token.toString(),
    amount: obj.amount.toString(),
    expires_at: obj.expires_at.toString(),
    state: parseDealState(obj.state),
    court: obj.court ? obj.court.toString() : null,
    settled: obj.settled,
    split_bps: obj.split_bps == null ? null : Number(obj.split_bps),
  };
}

function parseDealState(obj: unknown): DealState {
  const state = Array.isArray(obj) && obj.length === 1 ? obj[0] : undefined;
  if (typeof state === 'string' && ['Created', 'Funded', 'Delivered', 'Disputed', 'Released', 'Resolved', 'Refunded', 'Cancelled'].includes(state)) {
    return { [state]: null } as DealState;
  }
  throw new Error('Invalid deal state returned by contract');
}

// Create a contract call transaction
function createContractCallTx(
  contract: Contract,
  method: string,
  args: xdr.ScVal[]
): TransactionBuilder {
  // Use a valid dummy account for simulation - the actual account is set during signing
  // This is a valid Stellar address (checksum validated) for simulation purposes only
  const dummyAccount = new Account('GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C', '0');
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
): Promise<SorobanRpcApi.GetSuccessfulTransactionResponse> {
  const tx = createContractCallTx(contract, method, args);
  const result = await signAndSubmitHelper(tx, address, signFn);
  invalidateDealsCache();
  return result;
}

function simulationValue(result: SorobanRpcApi.SimulateTransactionResponse): xdr.ScVal {
  if (SorobanRpcApi.isSimulationError(result)) throw new Error(`Simulation failed: ${result.error}`);
  if (SorobanRpcApi.isSimulationRestore(result)) throw new Error('Simulation requires restoration');
  if (!result.result?.retval) throw new Error('Contract returned no value');
  return result.result.retval;
}

function simulationU32(value: xdr.ScVal, name: string): number {
  if (value.switch().name !== 'scvU32') throw new Error(`Invalid ${name} returned by contract`);
  return value.u32();
}

function simulationBool(value: xdr.ScVal, name: string): boolean {
  if (value.switch().name !== 'scvBool') throw new Error(`Invalid ${name} returned by contract`);
  return value.b();
}

export interface EscrowConfiguration {
  feeBps: number;
  paused: boolean;
  wiringLocked: boolean;
  allowedTokenCount: number;
}

export async function getEscrowConfiguration(): Promise<EscrowConfiguration> {
  const contract = getEscrowContract();
  const values = await Promise.all([
    simulateCall(contract, 'get_fee_bps', []),
    simulateCall(contract, 'is_paused', []),
    simulateCall(contract, 'is_wiring_locked', []),
    simulateCall(contract, 'get_allowed_token_count', []),
  ]);
  return {
    feeBps: simulationU32(simulationValue(values[0]), 'fee_bps'),
    paused: simulationBool(simulationValue(values[1]), 'paused'),
    wiringLocked: simulationBool(simulationValue(values[2]), 'wiring_locked'),
    allowedTokenCount: simulationU32(simulationValue(values[3]), 'allowed_token_count'),
  };
}

export interface ArbiterCourtConfiguration {
  arbiters: string[];
  evidenceWindowSecs: number;
  wiringLocked: boolean;
  escrowBound: boolean;
}

export async function getArbiterCourtConfiguration(): Promise<ArbiterCourtConfiguration> {
  const contract = getCourtContract();
  const values = await Promise.all([
    simulateCall(contract, 'get_arbiters', []),
    simulateCall(contract, 'get_evidence_window_secs', []),
    simulateCall(contract, 'is_wiring_locked', []),
    simulateCall(contract, 'is_escrow_bound', []),
  ]);
  const arbitersValue = simulationValue(values[0]);
  if (arbitersValue.switch().name !== 'scvVec') throw new Error('Invalid arbiters list returned by contract');
  const arbitersScVal = arbitersValue.vec();
  if (!arbitersScVal) throw new Error('Invalid arbiters list returned by contract');
  const arbiters = arbitersScVal.map((value) => {
    if (value.switch().name !== 'scvAddress') throw new Error('Invalid arbiter address returned by contract');
    return Address.fromScVal(value).toString();
  });
  const windowValue = simulationValue(values[1]);
  if (windowValue.switch().name !== 'scvU64') throw new Error('Invalid evidence window returned by contract');
  const evidenceWindowSecs = Number(windowValue.u64());
  if (!Number.isSafeInteger(evidenceWindowSecs)) throw new Error('Evidence window exceeds the supported range');
  return {
    arbiters,
    evidenceWindowSecs,
    wiringLocked: simulationBool(simulationValue(values[2]), 'wiring_locked'),
    escrowBound: simulationBool(simulationValue(values[3]), 'escrow_bound'),
  };
}

export async function getTokenDecimals(token: string): Promise<number> {
  const value = simulationValue(await simulateCall(new Contract(token), 'decimals', []));
  if (value.switch().name !== 'scvU32') throw new Error('Resposta inválida para decimais do token');
  const decimals = value.u32();
  if (!supportedDecimals(decimals)) throw new Error('Decimais do token não suportados (máximo 255)');
  return decimals;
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
  const result = await signAndSubmit(contract, 'create_deal', [
    addressToScVal(buyer),
    addressToScVal(seller),
    addressToScVal(token),
    i128ToScVal(amount),
    u64ToScVal(expiresAt),
  ], signFn, address);
  if (!result.returnValue) throw new Error(`Confirmed transaction ${result.txHash} returned no deal ID`);
  if (result.returnValue.switch().name !== 'scvBytes') throw new Error(`Confirmed transaction ${result.txHash} returned an invalid deal ID`);
  const id = result.returnValue.bytes();
  if (id.length !== 32) throw new Error(`Confirmed transaction ${result.txHash} returned an invalid deal ID`);
  const dealId = '0x' + bytesToHex(id);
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

export async function cancelDeal(
  dealId: string,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  await signAndSubmit(getEscrowContract(), 'cancel', [bytesN32ToScVal(dealId)], signFn, address);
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

  return parseDealFromScVal(simulationValue(result));
}

export async function getDealsForUser(userAddress: string): Promise<Deal[]> {
  if (!CONTRACT_IDS.escrow_core) {
    throw new Error('Escrow contract is not configured');
  }

  // Check cache first
  const cached = getCachedDeals(userAddress);
  if (cached) {
    return cached;
  }

  const cacheGeneration = dealsCacheGeneration;
  const events = await getContractEvents(CONTRACT_IDS.escrow_core, 'DealCreated');
  const dealIds = new Set<string>();

  for (const event of events) {
    if (event.type === 'contract' && String(event.topic[0]?.sym() ?? '') === 'DealCreated') {
      const vec = event.value.vec();
      if (vec && vec.length >= 3) {
        const buyer = Address.fromScAddress(vec[0].address()).toString();
        const seller = Address.fromScAddress(vec[1].address()).toString();
        if (buyer === userAddress || seller === userAddress) {
          dealIds.add('0x' + bytesToHex(vec[2].bytes()));
        }
      }
    }
  }

  const deals: Deal[] = [];
  for (const dealId of dealIds) {
    const deal = await getDeal(dealId);
    if (deal) deals.push(deal);
  }
  deals.reverse();
  if (cacheGeneration === dealsCacheGeneration) setCachedDeals(userAddress, deals);
  return deals;
}

// RPC only retains a bounded event history; older events require an external indexer.
async function getContractEvents(contractId: string, topic: string): Promise<SorobanRpcApi.EventResponse[]> {
  const rpc = getRpc();
  const { oldestLedger } = await rpc.getHealth();
  const filters: SorobanRpcApi.EventFilter[] = [{
    type: 'contract',
    contractIds: [contractId],
    topics: [[xdr.ScVal.scvSymbol(topic).toXDR('base64')]],
  }];
  const limit = 200;
  const events: SorobanRpcApi.EventResponse[] = [];
  let cursor: string | undefined;
  let hasMore: boolean;
  do {
    const page = await rpc.getEvents(cursor
      ? { cursor, filters, limit }
      : { startLedger: oldestLedger, filters, limit });
    events.push(...page.events);
    hasMore = page.events.length === limit;
    if (hasMore) {
      if (!page.cursor || page.cursor === cursor) throw new Error('Event pagination did not advance');
      cursor = page.cursor;
    }
  } while (hasMore);
  return events;
}

// ============================================================================
// RECEIPT_TOKEN CONTRACT CALLS
// ============================================================================

export async function getReceiptBalance(address: string): Promise<string> {
  const contract = getReceiptContract();
  const result = await simulateCall(contract, 'balance', [
    addressToScVal(address),
  ]);

  return scValToNative(simulationValue(result)).toString();
}

export async function getReceiptTotalSupply(): Promise<string> {
  const contract = getReceiptContract();
  const result = await simulateCall(contract, 'total_supply', []);

  return scValToNative(simulationValue(result)).toString();
}

export interface ReceiptMetadata {
  name: string;
  symbol: string;
  decimals: number;
}

export async function getReceiptMetadata(): Promise<ReceiptMetadata> {
  const contract = getReceiptContract();
  const [nome, simbolo, casas] = await Promise.all([
    simulateCall(contract, 'name', []),
    simulateCall(contract, 'symbol', []),
    simulateCall(contract, 'decimals', []),
  ]);

  const valor = (result: Awaited<ReturnType<typeof simulateCall>>) => scValToNative(simulationValue(result));

  const nomeNativo = valor(nome);
  const simboloNativo = valor(simbolo);
  const casasNativo = valor(casas);

  if (typeof nomeNativo !== 'string' || typeof simboloNativo !== 'string' || typeof casasNativo !== 'number') {
    throw new Error('Invalid receipt metadata returned by contract');
  }
  return { name: nomeNativo, symbol: simboloNativo, decimals: casasNativo };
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

  const stats = scValToNative(simulationValue(result)) as [number, number, number, number];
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
  dispute_deadline: string;
  status: 'Open' | 'Ruled';
  split_bps: number | null;
}

export async function getLedgerTime(): Promise<number> {
  const { closeTime } = await getRpc().getLatestLedger();
  const time = Number(closeTime);
  if (!Number.isSafeInteger(time) || time < 0) throw new Error('Invalid ledger close time');
  return time;
}

export async function getCase(caseId: number): Promise<Case | null> {
  const contract = getCourtContract();
  const result = await simulateCall(contract, 'get_case', [
    u64ToScVal(caseId),
  ]);

  // scValToNative devolve struct como objeto simples; enum unitário vira ['Open'] / ['Ruled']
  const obj = scValToNative(simulationValue(result)) as Record<string, unknown>;
  const status = Array.isArray(obj.status) ? String(obj.status[0]) : String(obj.status);
  if (status !== 'Open' && status !== 'Ruled') throw new Error('Invalid case status returned by contract');
  return {
    deal_id: '0x' + bytesToHex(obj.deal_id as Uint8Array),
    buyer: String(obj.buyer),
    seller: String(obj.seller),
    amount: String(obj.amount),
    arbiter: String(obj.arbiter),
    evidence_window_end: String(obj.evidence_window_end),
    dispute_deadline: String(obj.dispute_deadline),
    status: status === 'Ruled' ? 'Ruled' : 'Open',
    split_bps: obj.split_bps === null || obj.split_bps === undefined ? null : Number(obj.split_bps),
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
    addressToScVal(address),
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
    u32ToScVal(splitBps),
  ], signFn, address);
}

export async function expireDispute(
  caseId: number,
  signFn: (xdr: string) => Promise<{ signedTxXdr: string }>,
  address: string
): Promise<void> {
  await signAndSubmit(getCourtContract(), 'expire_dispute', [u64ToScVal(caseId)], signFn, address);
}

export async function getCaseIdByDealId(dealId: string): Promise<number | null> {
  if (!CONTRACT_IDS.arbiter_court) {
    throw new Error('Court contract is not configured');
  }

  const normalizedDealId = '0x' + bytesToHex(hexToBytes(dealId));
  const events = await getContractEvents(CONTRACT_IDS.arbiter_court, 'CaseOpened');
  for (const event of events) {
    if (event.type === 'contract' && String(event.topic[0]?.sym() ?? '') === 'CaseOpened') {
      const vec = event.value.vec();
      if (vec && vec.length >= 2) {
        const eventDealId = '0x' + bytesToHex(vec[1].bytes());
        if (eventDealId === normalizedDealId) {
          const value = Number(vec[0].u64().toString());
          if (!Number.isSafeInteger(value)) throw new Error('Case ID exceeds safe integer range');
          return value;
        }
      }
    }
  }
  return null;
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
  invalidateDealsCache();
}

export { CONTRACT_IDS };