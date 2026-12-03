import {Deal} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions} from '@stellar/stellar-sdk/contract';
import {Address} from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export interface Client {
  fund({ deal_id }: { deal_id: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  pause(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  cancel({ deal_id }: { deal_id: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  expire({ deal_id }: { deal_id: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Intencional: sem checagem de `paused`. Abrir disputa protege o comprador durante uma pausa de emergência.
   */
  dispute({ deal_id }: { deal_id: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  release({ deal_id }: { deal_id: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  resolve({ deal_id, split_bps }: { deal_id: Buffer; split_bps: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  unpause(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  version(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  get_deal({ deal_id }: { deal_id: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<Deal>>;
  is_paused(options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  bind_court({ court }: { court: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  initialize({ admin, treasury, fee_bps, receipt_token, reputation }: { admin: string | Address; treasury: string | Address; fee_bps: number; receipt_token: string | Address; reputation: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  create_deal({ buyer, seller, token, amount, expires_at }: { buyer: string | Address; seller: string | Address; token: string | Address; amount: bigint; expires_at: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Buffer>>;
  get_fee_bps(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  lock_wiring(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  mark_delivered({ deal_id }: { deal_id: Buffer }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  is_token_allowed({ token }: { token: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  is_wiring_locked(options?: MethodOptions): Promise<AssembledTransaction<boolean>>;
  set_admin_config({ signers, threshold }: { signers: Array<string | Address>; threshold: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_token_allowed({ token, allowed }: { token: string | Address; allowed: boolean }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  get_allowed_token_count(options?: MethodOptions): Promise<AssembledTransaction<number>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAAAAAAAAAAAAABERlYWwAAAAKAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAABWJ1eWVyAAAAAAAAEwAAAAAAAAAFY291cnQAAAAAAAPoAAAAEwAAAAAAAAAKZXhwaXJlc19hdAAAAAAABgAAAAAAAAACaWQAAAAAA+4AAAAgAAAAAAAAAAZzZWxsZXIAAAAAABMAAAAAAAAAB3NldHRsZWQAAAAAAQAAAAAAAAAJc3BsaXRfYnBzAAAAAAAD6AAAAAQAAAAAAAAABXN0YXRlAAAAAAAH0AAAAAlEZWFsU3RhdGUAAAAAAAAAAAAABXRva2VuAAAAAAAAEw==", "AAAAAgAAAAAAAAAAAAAACURlYWxTdGF0ZQAAAAAAAAgAAAAAAAAAAAAAAAdDcmVhdGVkAAAAAAAAAAAAAAAABkZ1bmRlZAAAAAAAAAAAAAAAAAAJRGVsaXZlcmVkAAAAAAAAAAAAAAAAAAAIRGlzcHV0ZWQAAAAAAAAAAAAAAAhSZWxlYXNlZAAAAAAAAAAAAAAACFJlc29sdmVkAAAAAAAAAAAAAAAIUmVmdW5kZWQAAAAAAAAAAAAAAAlDYW5jZWxsZWQAAAA=", "AAAABAAAAAAAAAAAAAAAC0VzY3Jvd0Vycm9yAAAAAAMAAAAAAAAADU1pc3NpbmdDb25maWcAAAAAAAABAAAAAAAAAAxEZWFsTm90Rm91bmQAAAACAAAAAAAAAA1Db3VydE5vdEJvdW5kAAAAAAAAAw==", "AAAAAAAAAAAAAAAEZnVuZAAAAAEAAAAAAAAAB2RlYWxfaWQAAAAD7gAAACAAAAAA", "AAAAAAAAAAAAAAAFcGF1c2UAAAAAAAAAAAAAAA==", "AAAAAAAAAAAAAAAGY2FuY2VsAAAAAAABAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAA==", "AAAAAAAAAAAAAAAGZXhwaXJlAAAAAAABAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAA==", "AAAAAAAAAGpJbnRlbmNpb25hbDogc2VtIGNoZWNhZ2VtIGRlIGBwYXVzZWRgLiBBYnJpciBkaXNwdXRhIHByb3RlZ2UgbyBjb21wcmFkb3IgZHVyYW50ZSB1bWEgcGF1c2EgZGUgZW1lcmfDqm5jaWEuAAAAAAAHZGlzcHV0ZQAAAAABAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAA==", "AAAAAAAAAAAAAAAHcmVsZWFzZQAAAAABAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAA==", "AAAAAAAAAAAAAAAHcmVzb2x2ZQAAAAACAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAAAAAAlzcGxpdF9icHMAAAAAAAAEAAAAAA==", "AAAAAAAAAAAAAAAHdW5wYXVzZQAAAAAAAAAAAA==", "AAAAAAAAAAAAAAAHdmVyc2lvbgAAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAIZ2V0X2RlYWwAAAABAAAAAAAAAAdkZWFsX2lkAAAAA+4AAAAgAAAAAQAAB9AAAAAERGVhbA==", "AAAAAAAAAAAAAAAJaXNfcGF1c2VkAAAAAAAAAAAAAAEAAAAB", "AAAAAAAAAAAAAAAKYmluZF9jb3VydAAAAAAAAQAAAAAAAAAFY291cnQAAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAAKaW5pdGlhbGl6ZQAAAAAABQAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAAh0cmVhc3VyeQAAABMAAAAAAAAAB2ZlZV9icHMAAAAABAAAAAAAAAANcmVjZWlwdF90b2tlbgAAAAAAABMAAAAAAAAACnJlcHV0YXRpb24AAAAAABMAAAAA", "AAAAAAAAAAAAAAALY3JlYXRlX2RlYWwAAAAABQAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAAAAAAZzZWxsZXIAAAAAABMAAAAAAAAABXRva2VuAAAAAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAAAAAApleHBpcmVzX2F0AAAAAAAGAAAAAQAAA+4AAAAg", "AAAAAAAAAAAAAAALZ2V0X2ZlZV9icHMAAAAAAAAAAAEAAAAE", "AAAAAAAAAAAAAAALbG9ja193aXJpbmcAAAAAAAAAAAA=", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAUAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAIdHJlYXN1cnkAAAATAAAAAAAAAAdmZWVfYnBzAAAAAAQAAAAAAAAADXJlY2VpcHRfdG9rZW4AAAAAAAATAAAAAAAAAApyZXB1dGF0aW9uAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAAObWFya19kZWxpdmVyZWQAAAAAAAEAAAAAAAAAB2RlYWxfaWQAAAAD7gAAACAAAAAA", "AAAAAAAAAAAAAAAQaXNfdG9rZW5fYWxsb3dlZAAAAAEAAAAAAAAABXRva2VuAAAAAAAAEwAAAAEAAAAB", "AAAAAAAAAAAAAAAQaXNfd2lyaW5nX2xvY2tlZAAAAAAAAAABAAAAAQ==", "AAAAAAAAAAAAAAAQc2V0X2FkbWluX2NvbmZpZwAAAAIAAAAAAAAAB3NpZ25lcnMAAAAD6gAAABMAAAAAAAAACXRocmVzaG9sZAAAAAAAAAQAAAAA", "AAAAAAAAAAAAAAARc2V0X3Rva2VuX2FsbG93ZWQAAAAAAAACAAAAAAAAAAV0b2tlbgAAAAAAABMAAAAAAAAAB2FsbG93ZWQAAAAAAQAAAAA=", "AAAAAAAAAAAAAAAXZ2V0X2FsbG93ZWRfdG9rZW5fY291bnQAAAAAAAAAAAEAAAAE"]),
      options
    );
  }

   static deploy<T = Client>({ admin, treasury, fee_bps, receipt_token, reputation }: { admin: string | Address; treasury: string | Address; fee_bps: number; receipt_token: string | Address; reputation: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { wasmHash: Buffer | string; salt?: Buffer | Uint8Array; format?: "hex" | "base64"; address?: string; }): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin, treasury, fee_bps, receipt_token, reputation }, options);
  }
  public readonly fromJSON = {
    fund : this.txFromJSON<void>,  pause : this.txFromJSON<void>,  cancel : this.txFromJSON<void>,  expire : this.txFromJSON<void>,  dispute : this.txFromJSON<void>,  release : this.txFromJSON<void>,  resolve : this.txFromJSON<void>,  unpause : this.txFromJSON<void>,  version : this.txFromJSON<number>,  get_deal : this.txFromJSON<Deal>,  is_paused : this.txFromJSON<boolean>,  bind_court : this.txFromJSON<void>,  initialize : this.txFromJSON<void>,  create_deal : this.txFromJSON<Buffer>,  get_fee_bps : this.txFromJSON<number>,  lock_wiring : this.txFromJSON<void>,  mark_delivered : this.txFromJSON<void>,  is_token_allowed : this.txFromJSON<boolean>,  is_wiring_locked : this.txFromJSON<boolean>,  set_admin_config : this.txFromJSON<void>,  set_token_allowed : this.txFromJSON<void>,  get_allowed_token_count : this.txFromJSON<number>
  };
}