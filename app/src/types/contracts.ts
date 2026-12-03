// Contract types for Mandacaru Escrow
// Generated from Soroban contract interfaces

import { Networks } from '@stellar/stellar-sdk';
import { NETWORK, NETWORK_PASSPHRASE } from '../lib/network';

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

export const MAX_TOKEN_DECIMALS = 255;
export const MAX_I128 = 2n ** 127n - 1n;

export function supportedDecimals(decimals: number): boolean {
  return Number.isInteger(decimals) && decimals >= 0 && decimals <= MAX_TOKEN_DECIMALS;
}

function decimalDivisor(decimals: number): bigint {
  if (!supportedDecimals(decimals)) throw new Error('Decimais do token não suportados');
  return 10n ** BigInt(decimals);
}

export function formatAmount(amount: string | bigint, decimals = 7): string {
  const num = typeof amount === 'string' ? BigInt(amount) : amount;
  const divisor = decimalDivisor(decimals);
  const absolute = num < 0n ? -num : num;
  const whole = absolute / divisor;
  if (decimals === 0) return `${num < 0n ? '-' : ''}${whole}`;
  const fraction = absolute % divisor;
  return `${num < 0n ? '-' : ''}${whole}.${fraction.toString().padStart(decimals, '0')}`;
}

export function parseAmount(amount: string, decimals = 7): bigint {
  const divisor = decimalDivisor(decimals);
  if (!/^\d+(?:\.\d+)?$/.test(amount)) throw new Error('Informe um valor decimal válido.');
  const [whole, fraction = ''] = amount.split('.');
  if (fraction.length > decimals) throw new Error(`Informe um valor com até ${decimals} casas decimais.`);
  const padded = fraction.padEnd(decimals, '0');
  const value = BigInt(whole) * divisor + BigInt(padded || '0');
  if (value > MAX_I128) throw new Error('Valor acima do limite do contrato.');
  return value;
}

// Contract addresses (populated after deploy)
export const CONTRACTS = {
  escrow_core: import.meta.env.VITE_ESCROW_CORE || '',
  arbiter_court: import.meta.env.VITE_ARBITER_COURT || '',
  receipt_token: import.meta.env.VITE_RECEIPT_TOKEN || '',
  reputation: import.meta.env.VITE_REPUTATION || '',
} as const;

// Token config
// Fallback da Futurenet: XLM nativo via SAC. Em outra rede, defina VITE_USDC_TOKEN.
export const TOKENS = {
  usdc: import.meta.env.VITE_USDC_TOKEN || (
    NETWORK === 'futurenet' && NETWORK_PASSPHRASE === Networks.FUTURENET
      ? 'CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT'
      : ''
  ),
} as const;