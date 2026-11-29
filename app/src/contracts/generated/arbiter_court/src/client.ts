import {Case} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions} from '@stellar/stellar-sdk/contract';
import {Address} from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export interface Client {
  rule({ case_id, split_bps }: { case_id: bigint; split_bps: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  version(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  get_case({ case_id }: { case_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Case>>;
  open_case({ deal_id, buyer, seller, amount }: { deal_id: Buffer; buyer: string | Address; seller: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  initialize({ admin, reputation, evidence_window_secs, dispute_timeout_secs }: { admin: string | Address; reputation: string | Address; evidence_window_secs: bigint; dispute_timeout_secs: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  add_arbiter({ arbiter }: { arbiter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  bind_escrow({ escrow }: { escrow: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  lock_wiring(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Expire dispute when deadline passes - default ruling: refund buyer (0 bps to seller)
   */
  expire_dispute({ case_id }: { case_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  remove_arbiter({ arbiter }: { arbiter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  submit_evidence({ case_id, evidence_hash }: { case_id: bigint; evidence_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_admin_config({ signers, threshold }: { signers: Array<string | Address>; threshold: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAAAAAAAAAAAAABENhc2UAAAAJAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAB2FyYml0ZXIAAAAAEwAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAAAAABBkaXNwdXRlX2RlYWRsaW5lAAAABgAAAAAAAAATZXZpZGVuY2Vfd2luZG93X2VuZAAAAAAGAAAAAAAAAAZzZWxsZXIAAAAAABMAAAAAAAAACXNwbGl0X2JwcwAAAAAAA+gAAAAEAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAKQ2FzZVN0YXR1cwAA", "AAAAAgAAAAAAAAAAAAAACkNhc2VTdGF0dXMAAAAAAAIAAAAAAAAAAAAAAARPcGVuAAAAAAAAAAAAAAAFUnVsZWQAAAA=", "AAAAAAAAAAAAAAAEcnVsZQAAAAIAAAAAAAAAB2Nhc2VfaWQAAAAABgAAAAAAAAAJc3BsaXRfYnBzAAAAAAAABAAAAAA=", "AAAAAAAAAAAAAAAHdmVyc2lvbgAAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAIZ2V0X2Nhc2UAAAABAAAAAAAAAAdjYXNlX2lkAAAAAAYAAAABAAAH0AAAAARDYXNl", "AAAAAAAAAAAAAAAJb3Blbl9jYXNlAAAAAAAABAAAAAAAAAAHZGVhbF9pZAAAAAPuAAAAIAAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAAAAAAZzZWxsZXIAAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAAG", "AAAAAAAAAAAAAAAKaW5pdGlhbGl6ZQAAAAAABAAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAApyZXB1dGF0aW9uAAAAAAATAAAAAAAAABRldmlkZW5jZV93aW5kb3dfc2VjcwAAAAYAAAAAAAAAFGRpc3B1dGVfdGltZW91dF9zZWNzAAAABgAAAAA=", "AAAAAAAAAAAAAAALYWRkX2FyYml0ZXIAAAAAAQAAAAAAAAAHYXJiaXRlcgAAAAATAAAAAA==", "AAAAAAAAAAAAAAALYmluZF9lc2Nyb3cAAAAAAQAAAAAAAAAGZXNjcm93AAAAAAATAAAAAA==", "AAAAAAAAAAAAAAALbG9ja193aXJpbmcAAAAAAAAAAAA=", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAKcmVwdXRhdGlvbgAAAAAAEwAAAAAAAAAUZXZpZGVuY2Vfd2luZG93X3NlY3MAAAAGAAAAAAAAABRkaXNwdXRlX3RpbWVvdXRfc2VjcwAAAAYAAAAA", "AAAAAAAAAFRFeHBpcmUgZGlzcHV0ZSB3aGVuIGRlYWRsaW5lIHBhc3NlcyAtIGRlZmF1bHQgcnVsaW5nOiByZWZ1bmQgYnV5ZXIgKDAgYnBzIHRvIHNlbGxlcikAAAAOZXhwaXJlX2Rpc3B1dGUAAAAAAAEAAAAAAAAAB2Nhc2VfaWQAAAAABgAAAAA=", "AAAAAAAAAAAAAAAOcmVtb3ZlX2FyYml0ZXIAAAAAAAEAAAAAAAAAB2FyYml0ZXIAAAAAEwAAAAA=", "AAAAAAAAAAAAAAAPc3VibWl0X2V2aWRlbmNlAAAAAAIAAAAAAAAAB2Nhc2VfaWQAAAAABgAAAAAAAAANZXZpZGVuY2VfaGFzaAAAAAAAA+4AAAAgAAAAAA==", "AAAAAAAAAAAAAAAQc2V0X2FkbWluX2NvbmZpZwAAAAIAAAAAAAAAB3NpZ25lcnMAAAAD6gAAABMAAAAAAAAACXRocmVzaG9sZAAAAAAAAAQAAAAA"]),
      options
    );
  }

   static deploy<T = Client>({ admin, reputation, evidence_window_secs, dispute_timeout_secs }: { admin: string | Address; reputation: string | Address; evidence_window_secs: bigint; dispute_timeout_secs: bigint }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { wasmHash: Buffer | string; salt?: Buffer | Uint8Array; format?: "hex" | "base64"; address?: string; }): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin, reputation, evidence_window_secs, dispute_timeout_secs }, options);
  }
  public readonly fromJSON = {
    rule : this.txFromJSON<void>,  version : this.txFromJSON<number>,  get_case : this.txFromJSON<Case>,  open_case : this.txFromJSON<bigint>,  initialize : this.txFromJSON<void>,  add_arbiter : this.txFromJSON<void>,  bind_escrow : this.txFromJSON<void>,  lock_wiring : this.txFromJSON<void>,  expire_dispute : this.txFromJSON<void>,  remove_arbiter : this.txFromJSON<void>,  submit_evidence : this.txFromJSON<void>,  set_admin_config : this.txFromJSON<void>
  };
}