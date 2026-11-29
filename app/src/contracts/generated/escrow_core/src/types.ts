
import { Buffer } from 'buffer';

    /**
 * Struct: Deal
 */
export interface Deal {
  amount: bigint;
  buyer: string;
  court: string | null;
  expires_at: bigint;
  id: Buffer;
  seller: string;
  settled: boolean;
  split_bps: number | null;
  state: DealState;
  token: string;
}

/**
 * Union: DealState
 */
 export type DealState =
  { tag: "Created"; values: void } |
  { tag: "Funded"; values: void } |
  { tag: "Delivered"; values: void } |
  { tag: "Disputed"; values: void } |
  { tag: "Released"; values: void } |
  { tag: "Resolved"; values: void } |
  { tag: "Refunded"; values: void } |
  { tag: "Cancelled"; values: void };

/**
 * Error Enum: EscrowError
 */
export const EscrowError = {
  1 : { message: "MissingConfig" },
  2 : { message: "DealNotFound" },
  3 : { message: "CourtNotBound" }
}

export interface EscrowError {
  message: string;
}
    