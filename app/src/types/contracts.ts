// Contract types for Mandacaru Escrow
// Generated from Soroban contract interfaces

export type DealState =
  | { Created: null }
  | { Funded: null }
  | { Delivered: null }
  | { Disputed: null }
  | { Released: null }
  | { Resolved: null }
  | { Refunded: null }
  | { Cancelled: null };

export interface Deal {
  id: string; // BytesN<32> as hex
  buyer: string;
  seller: string;
  token: string;
  amount: string; // i128 as string
  expires_at: string; // u64 as string
  state: DealState;
  court: string | null;
  settled: boolean;
  split_bps: number | null;
}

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

export interface ReputationStats {
  completed: number;
  disputed: number;
  won: number;
  lost: number;
}

export type ReputationKind = 'Completed' | 'Disputed' | 'Won' | 'Lost';

// Utility functions
export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function formatAmount(amount: string | bigint, decimals = 7): string {
  const num = typeof amount === 'string' ? BigInt(amount) : amount;
  const divisor = BigInt(10 ** decimals);
  const whole = num / divisor;
  const fraction = num % divisor;
  return `${whole}.${fraction.toString().padStart(decimals, '0')}`;
}

export function parseAmount(amount: string, decimals = 7): bigint {
  const [whole, fraction = ''] = amount.split('.');
  const padded = fraction.padEnd(decimals, '0').slice(0, decimals);
  return BigInt(whole) * BigInt(10 ** decimals) + BigInt(padded);
}

// Contract addresses (populated after deploy)
export const CONTRACTS = {
  escrow_core: import.meta.env.VITE_ESCROW_CORE || '',
  arbiter_court: import.meta.env.VITE_ARBITER_COURT || '',
  receipt_token: import.meta.env.VITE_RECEIPT_TOKEN || '',
  reputation: import.meta.env.VITE_REPUTATION || '',
} as const;

// Token config
// Fallback da Futurenet: XLM nativo via SAC (token permitido em escrow_core).
// Em outra rede, defina VITE_USDC_TOKEN.
export const TOKENS = {
  usdc: import.meta.env.VITE_USDC_TOKEN || 'CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT',
} as const;