
import { Buffer } from 'buffer';

    /**
 * Struct: Case
 */
export interface Case {
  amount: bigint;
  arbiter: string;
  buyer: string;
  deal_id: Buffer;
  dispute_deadline: bigint;
  evidence_window_end: bigint;
  seller: string;
  split_bps: number | null;
  status: CaseStatus;
}

/**
 * Union: CaseStatus
 */
 export type CaseStatus =
  { tag: "Open"; values: void } |
  { tag: "Ruled"; values: void };

/**
 * Error Enum: CourtError
 */
export const CourtError = {
  1 : { message: "CaseNotFound" }
}

export interface CourtError {
  message: string;
}
    