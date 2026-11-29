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
  transfer({ from, to, amount }: { from: string | Address; to: string | Address; amount: bigint }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  allowance({ from, spender }: { from: string | Address; spender: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  initialize({ admin, name, symbol, decimals }: { admin: string | Address; name: string; symbol: string; decimals: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_minter({ minter }: { minter: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  total_supply(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  set_admin_config({ signers, threshold }: { signers: Array<string | Address>; threshold: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAAEYnVybgAAAAIAAAAAAAAABGZyb20AAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAAAAAAAEbWludAAAAAIAAAAAAAAAAnRvAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAAAAAAAEbmFtZQAAAAAAAAABAAAAEA==", "AAAAAAAAAAAAAAAGc3ltYm9sAAAAAAAAAAAAAQAAABA=", "AAAAAAAAAAAAAAAHYXBwcm92ZQAAAAADAAAAAAAAAARmcm9tAAAAEwAAAAAAAAAHc3BlbmRlcgAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA", "AAAAAAAAAAAAAAAHYmFsYW5jZQAAAAABAAAAAAAAAAJpZAAAAAAAEwAAAAEAAAAL", "AAAAAAAAAAAAAAAHdmVyc2lvbgAAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAIZGVjaW1hbHMAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAIdHJhbnNmZXIAAAADAAAAAAAAAARmcm9tAAAAEwAAAAAAAAACdG8AAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAA=", "AAAAAAAAAAAAAAAJYWxsb3dhbmNlAAAAAAAAAgAAAAAAAAAEZnJvbQAAABMAAAAAAAAAB3NwZW5kZXIAAAAAEwAAAAEAAAAL", "AAAAAAAAAAAAAAAKaW5pdGlhbGl6ZQAAAAAABAAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAAAAAARuYW1lAAAAEAAAAAAAAAAGc3ltYm9sAAAAAAAQAAAAAAAAAAhkZWNpbWFscwAAAAQAAAAA", "AAAAAAAAAAAAAAAKc2V0X21pbnRlcgAAAAAAAQAAAAAAAAAGbWludGVyAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAAMdG90YWxfc3VwcGx5AAAAAAAAAAEAAAAL", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEbmFtZQAAABAAAAAAAAAABnN5bWJvbAAAAAAAEAAAAAAAAAAIZGVjaW1hbHMAAAAEAAAAAA==", "AAAAAAAAAAAAAAAQc2V0X2FkbWluX2NvbmZpZwAAAAIAAAAAAAAAB3NpZ25lcnMAAAAD6gAAABMAAAAAAAAACXRocmVzaG9sZAAAAAAAAAQAAAAA"]),
      options
    );
  }

   static deploy<T = Client>({ admin, name, symbol, decimals }: { admin: string | Address; name: string; symbol: string; decimals: number }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { wasmHash: Buffer | string; salt?: Buffer | Uint8Array; format?: "hex" | "base64"; address?: string; }): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin, name, symbol, decimals }, options);
  }
  public readonly fromJSON = {
    burn : this.txFromJSON<void>,  mint : this.txFromJSON<void>,  name : this.txFromJSON<string>,  symbol : this.txFromJSON<string>,  approve : this.txFromJSON<void>,  balance : this.txFromJSON<bigint>,  version : this.txFromJSON<number>,  decimals : this.txFromJSON<number>,  transfer : this.txFromJSON<void>,  allowance : this.txFromJSON<bigint>,  initialize : this.txFromJSON<void>,  set_minter : this.txFromJSON<void>,  total_supply : this.txFromJSON<bigint>,  set_admin_config : this.txFromJSON<void>
  };
}