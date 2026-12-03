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
  is_arbiter({ arbiter }: { arbiter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  /**
   * Intencional: permitido após lock_wiring. O quadro de árbitros pode ser ajustado sem redeploy; a segurança depende do admin.
   */
  add_arbiter({ arbiter }: { arbiter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  bind_escrow({ escrow }: { escrow: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  lock_wiring(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  get_arbiters(options?: MethodOptions): Promise<AssembledTransaction<Array<string>>>;
  /**
   * Expire dispute when deadline passes - default ruling: refund buyer (0 bps to seller)
   * Intencional: sem auth. Qualquer um pode disparar a expiração após o prazo; o desfecho é fixo (reembolso ao comprador), então não há ganho para o chamador.
   */
  expire_dispute({ case_id }: { case_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Intencional: permitido após lock_wiring, pelo mesmo motivo de add_arbiter.
   */
  remove_arbiter({ arbiter }: { arbiter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  is_escrow_bound(options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  submit_evidence({ case_id, caller, evidence_hash }: { case_id: bigint; caller: string | Address; evidence_hash: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  is_wiring_locked(options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  set_admin_config({ signers, threshold }: { signers: Array<string | Address>; threshold: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  get_evidence_window_secs(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAAAAAAAAAAAAABENhc2UAAAAJAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAB2FyYml0ZXIAAAAAEwAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAAAAABBkaXNwdXRlX2RlYWRsaW5lAAAABgAAAAAAAAATZXZpZGVuY2Vfd2luZG93X2VuZAAAAAAGAAAAAAAAAAZzZWxsZXIAAAAAABMAAAAAAAAACXNwbGl0X2JwcwAAAAAAA+gAAAAEAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAKQ2FzZVN0YXR1cwAA", "AAAAAgAAAAAAAAAAAAAACkNhc2VTdGF0dXMAAAAAAAIAAAAAAAAAAAAAAARPcGVuAAAAAAAAAAAAAAAFUnVsZWQAAAA=", "AAAABAAAAAAAAAAAAAAACkNvdXJ0RXJyb3IAAAAAAAEAAAAAAAAADENhc2VOb3RGb3VuZAAAAAE=", "AAAAAAAAAAAAAAAEcnVsZQAAAAIAAAAAAAAAB2Nhc2VfaWQAAAAABgAAAAAAAAAJc3BsaXRfYnBzAAAAAAAABAAAAAA=", "AAAAAAAAAAAAAAAHdmVyc2lvbgAAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAIZ2V0X2Nhc2UAAAABAAAAAAAAAAdjYXNlX2lkAAAAAAYAAAABAAAH0AAAAARDYXNl", "AAAAAAAAAAAAAAAJb3Blbl9jYXNlAAAAAAAABAAAAAAAAAAHZGVhbF9pZAAAAAPuAAAAIAAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAAAAAAZzZWxsZXIAAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAEAAAAG", "AAAAAAAAAAAAAAAKaW5pdGlhbGl6ZQAAAAAABAAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAApyZXB1dGF0aW9uAAAAAAATAAAAAAAAABRldmlkZW5jZV93aW5kb3dfc2VjcwAAAAYAAAAAAAAAFGRpc3B1dGVfdGltZW91dF9zZWNzAAAABgAAAAA=", "AAAAAAAAAAAAAAAKaXNfYXJiaXRlcgAAAAAAAQAAAAAAAAAHYXJiaXRlcgAAAAATAAAAAQAAAAE=", "AAAAAAAAAH5JbnRlbmNpb25hbDogcGVybWl0aWRvIGFww7NzIGxvY2tfd2lyaW5nLiBPIHF1YWRybyBkZSDDoXJiaXRyb3MgcG9kZSBzZXIgYWp1c3RhZG8gc2VtIHJlZGVwbG95OyBhIHNlZ3VyYW7Dp2EgZGVwZW5kZSBkbyBhZG1pbi4AAAAAAAthZGRfYXJiaXRlcgAAAAABAAAAAAAAAAdhcmJpdGVyAAAAABMAAAAA", "AAAAAAAAAAAAAAALYmluZF9lc2Nyb3cAAAAAAQAAAAAAAAAGZXNjcm93AAAAAAATAAAAAA==", "AAAAAAAAAAAAAAALbG9ja193aXJpbmcAAAAAAAAAAAA=", "AAAAAAAAAAAAAAAMZ2V0X2FyYml0ZXJzAAAAAAAAAAEAAAPqAAAAEw==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAKcmVwdXRhdGlvbgAAAAAAEwAAAAAAAAAUZXZpZGVuY2Vfd2luZG93X3NlY3MAAAAGAAAAAAAAABRkaXNwdXRlX3RpbWVvdXRfc2VjcwAAAAYAAAAA", "AAAAAAAAAPZFeHBpcmUgZGlzcHV0ZSB3aGVuIGRlYWRsaW5lIHBhc3NlcyAtIGRlZmF1bHQgcnVsaW5nOiByZWZ1bmQgYnV5ZXIgKDAgYnBzIHRvIHNlbGxlcikKSW50ZW5jaW9uYWw6IHNlbSBhdXRoLiBRdWFscXVlciB1bSBwb2RlIGRpc3BhcmFyIGEgZXhwaXJhw6fDo28gYXDDs3MgbyBwcmF6bzsgbyBkZXNmZWNobyDDqSBmaXhvIChyZWVtYm9sc28gYW8gY29tcHJhZG9yKSwgZW50w6NvIG7Do28gaMOhIGdhbmhvIHBhcmEgbyBjaGFtYWRvci4AAAAAAA5leHBpcmVfZGlzcHV0ZQAAAAAAAQAAAAAAAAAHY2FzZV9pZAAAAAAGAAAAAA==", "AAAAAAAAAEtJbnRlbmNpb25hbDogcGVybWl0aWRvIGFww7NzIGxvY2tfd2lyaW5nLCBwZWxvIG1lc21vIG1vdGl2byBkZSBhZGRfYXJiaXRlci4AAAAADnJlbW92ZV9hcmJpdGVyAAAAAAABAAAAAAAAAAdhcmJpdGVyAAAAABMAAAAA", "AAAAAAAAAAAAAAAPaXNfZXNjcm93X2JvdW5kAAAAAAAAAAABAAAAAQ==", "AAAAAAAAAAAAAAAPc3VibWl0X2V2aWRlbmNlAAAAAAMAAAAAAAAAB2Nhc2VfaWQAAAAABgAAAAAAAAAGY2FsbGVyAAAAAAATAAAAAAAAAA1ldmlkZW5jZV9oYXNoAAAAAAAD7gAAACAAAAAA", "AAAAAAAAAAAAAAAQaXNfd2lyaW5nX2xvY2tlZAAAAAAAAAABAAAAAQ==", "AAAAAAAAAAAAAAAQc2V0X2FkbWluX2NvbmZpZwAAAAIAAAAAAAAAB3NpZ25lcnMAAAAD6gAAABMAAAAAAAAACXRocmVzaG9sZAAAAAAAAAQAAAAA", "AAAAAAAAAAAAAAAYZ2V0X2V2aWRlbmNlX3dpbmRvd19zZWNzAAAAAAAAAAEAAAAG"]),
      options
    );
  }

   static deploy<T = Client>({ admin, reputation, evidence_window_secs, dispute_timeout_secs }: { admin: string | Address; reputation: string | Address; evidence_window_secs: bigint; dispute_timeout_secs: bigint }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { wasmHash: Buffer | string; salt?: Buffer | Uint8Array; format?: "hex" | "base64"; address?: string; }): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin, reputation, evidence_window_secs, dispute_timeout_secs }, options);
  }
  public readonly fromJSON = {
    rule : this.txFromJSON<void>,  version : this.txFromJSON<number>,  get_case : this.txFromJSON<Case>,  open_case : this.txFromJSON<bigint>,  initialize : this.txFromJSON<void>,  is_arbiter : this.txFromJSON<boolean>,  add_arbiter : this.txFromJSON<void>,  bind_escrow : this.txFromJSON<void>,  lock_wiring : this.txFromJSON<void>,  get_arbiters : this.txFromJSON<Array<string>>,  expire_dispute : this.txFromJSON<void>,  remove_arbiter : this.txFromJSON<void>,  is_escrow_bound : this.txFromJSON<boolean>,  submit_evidence : this.txFromJSON<void>,  is_wiring_locked : this.txFromJSON<boolean>,  set_admin_config : this.txFromJSON<void>,  get_evidence_window_secs : this.txFromJSON<bigint>
  };
}