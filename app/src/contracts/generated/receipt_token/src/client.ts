import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions} from '@stellar/stellar-sdk/contract';
import {Address} from '@stellar/stellar-sdk';

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export interface Client {
  burn({ from, amount }: { from: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  mint({ to, amount }: { to: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  name(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  symbol(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  approve({ from, spender, amount }: { from: string | Address; spender: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  balance({ id }: { id: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  version(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  decimals(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * Soulbound: recibos são intransferíveis. Entrypoint mantido só para dar erro explícito.
   */
  transfer({ from, to, amount }: { from: string | Address; to: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  allowance({ from, spender }: { from: string | Address; spender: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Burn tokens from an account using allowance (SEP-41)
   * Queima saldo de `from` usando allowance. Não move recibos entre holders, então é compatível com soulbound.
   */
  burn_from({ spender, from, amount }: { spender: string | Address; from: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  initialize({ admin, name, symbol, decimals }: { admin: string | Address; name: string; symbol: string; decimals: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_minter({ minter }: { minter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  lock_minter(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  total_supply(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Transfer tokens from one account to another using allowance (SEP-41)
   * Soulbound: recibos são intransferíveis. Entrypoint mantido só para dar erro explícito.
   */
  transfer_from({ spender, from, to, amount }: { spender: string | Address; from: string | Address; to: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_admin_config({ signers, threshold }: { signers: Array<string | Address>; threshold: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAAEYnVybgAAAAIAAAAAAAAABGZyb20AAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAAAAAAAEbWludAAAAAIAAAAAAAAAAnRvAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAAAAAAAEbmFtZQAAAAAAAAABAAAAEA==", "AAAAAAAAAAAAAAAGc3ltYm9sAAAAAAAAAAAAAQAAABA=", "AAAAAAAAAAAAAAAHYXBwcm92ZQAAAAADAAAAAAAAAARmcm9tAAAAEwAAAAAAAAAHc3BlbmRlcgAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAAAAAAAHYmFsYW5jZQAAAAABAAAAAAAAAAJpZAAAAAAAEwAAAAEAAAAL", "AAAAAAAAAAAAAAAHdmVyc2lvbgAAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAIZGVjaW1hbHMAAAAAAAAAAQAAAAQ=", "AAAAAAAAAFpTb3VsYm91bmQ6IHJlY2lib3Mgc8OjbyBpbnRyYW5zZmVyw612ZWlzLiBFbnRyeXBvaW50IG1hbnRpZG8gc8OzIHBhcmEgZGFyIGVycm8gZXhwbMOtY2l0by4AAAAAAAh0cmFuc2ZlcgAAAAMAAAAAAAAABGZyb20AAAATAAAAAAAAAAJ0bwAAAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAA==", "AAAAAAAAAAAAAAAJYWxsb3dhbmNlAAAAAAAAAgAAAAAAAAAEZnJvbQAAABMAAAAAAAAAB3NwZW5kZXIAAAAAEwAAAAEAAAAL", "AAAAAAAAAKNCdXJuIHRva2VucyBmcm9tIGFuIGFjY291bnQgdXNpbmcgYWxsb3dhbmNlIChTRVAtNDEpClF1ZWltYSBzYWxkbyBkZSBgZnJvbWAgdXNhbmRvIGFsbG93YW5jZS4gTsOjbyBtb3ZlIHJlY2lib3MgZW50cmUgaG9sZGVycywgZW50w6NvIMOpIGNvbXBhdMOtdmVsIGNvbSBzb3VsYm91bmQuAAAAAAlidXJuX2Zyb20AAAAAAAADAAAAAAAAAAdzcGVuZGVyAAAAABMAAAAAAAAABGZyb20AAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAAAAAAAKaW5pdGlhbGl6ZQAAAAAABAAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAARuYW1lAAAAEAAAAAAAAAAGc3ltYm9sAAAAAAAQAAAAAAAAAAhkZWNpbWFscwAAAAQAAAAA", "AAAAAAAAAAAAAAAKc2V0X21pbnRlcgAAAAAAAQAAAAAAAAAGbWludGVyAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAALbG9ja19taW50ZXIAAAAAAAAAAAA=", "AAAAAAAAAAAAAAAMdG90YWxfc3VwcGx5AAAAAAAAAAEAAAAL", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEbmFtZQAAABAAAAAAAAAABnN5bWJvbAAAAAAAEAAAAAAAAAAIZGVjaW1hbHMAAAAEAAAAAA==", "AAAAAAAAAJ9UcmFuc2ZlciB0b2tlbnMgZnJvbSBvbmUgYWNjb3VudCB0byBhbm90aGVyIHVzaW5nIGFsbG93YW5jZSAoU0VQLTQxKQpTb3VsYm91bmQ6IHJlY2lib3Mgc8OjbyBpbnRyYW5zZmVyw612ZWlzLiBFbnRyeXBvaW50IG1hbnRpZG8gc8OzIHBhcmEgZGFyIGVycm8gZXhwbMOtY2l0by4AAAAADXRyYW5zZmVyX2Zyb20AAAAAAAAEAAAAAAAAAAdzcGVuZGVyAAAAABMAAAAAAAAABGZyb20AAAATAAAAAAAAAAJ0bwAAAAAAEwAAAAAAAAAGYW1vdW50AAAAAAALAAAAAA==", "AAAAAAAAAAAAAAAQc2V0X2FkbWluX2NvbmZpZwAAAAIAAAAAAAAAB3NpZ25lcnMAAAAD6gAAABMAAAAAAAAACXRocmVzaG9sZAAAAAAAAAQAAAAA"]),
      options
    );
  }

   static deploy<T = Client>({ admin, name, symbol, decimals }: { admin: string | Address; name: string; symbol: string; decimals: number }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { wasmHash: Buffer | string; salt?: Buffer | Uint8Array; format?: "hex" | "base64"; address?: string; }): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin, name, symbol, decimals }, options);
  }
  public readonly fromJSON = {
    burn : this.txFromJSON<void>,  mint : this.txFromJSON<void>,  name : this.txFromJSON<string>,  symbol : this.txFromJSON<string>,  approve : this.txFromJSON<void>,  balance : this.txFromJSON<bigint>,  version : this.txFromJSON<number>,  decimals : this.txFromJSON<number>,  transfer : this.txFromJSON<void>,  allowance : this.txFromJSON<bigint>,  burn_from : this.txFromJSON<void>,  initialize : this.txFromJSON<void>,  set_minter : this.txFromJSON<void>,  lock_minter : this.txFromJSON<void>,  total_supply : this.txFromJSON<bigint>,  transfer_from : this.txFromJSON<void>,  set_admin_config : this.txFromJSON<void>
  };
}