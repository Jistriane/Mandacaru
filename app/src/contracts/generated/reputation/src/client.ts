import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions} from '@stellar/stellar-sdk/contract';
import {Address} from '@stellar/stellar-sdk';

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export interface Client {
  get({ subject }: { subject: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<[number, number, number, number]>>;
  record({ caller, subject, kind }: { caller: string | Address; subject: string | Address; kind: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  version(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  add_writer({ writer }: { writer: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  initialize({ admin }: { admin: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  remove_writer({ writer }: { writer: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  set_admin_config({ signers, threshold }: { signers: Array<string | Address>; threshold: number }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- intentional: Client is both the typed interface and the ContractClient subclass that dispatches its methods via Proxy.
export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAAAAAAADZ2V0AAAAAAEAAAAAAAAAB3N1YmplY3QAAAAAEwAAAAEAAAPtAAAABAAAAAQAAAAEAAAABAAAAAQ=", "AAAAAAAAAAAAAAAGcmVjb3JkAAAAAAADAAAAAAAAAAZjYWxsZXIAAAAAABMAAAAAAAAAB3N1YmplY3QAAAAAEwAAAAAAAAAEa2luZAAAAAQAAAAA", "AAAAAAAAAAAAAAAHdmVyc2lvbgAAAAAAAAAAAQAAAAQ=", "AAAAAAAAAAAAAAAKYWRkX3dyaXRlcgAAAAAAAQAAAAAAAAAGd3JpdGVyAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAAKaW5pdGlhbGl6ZQAAAAAAAQAAAAAAAAAFYWRtaW4AAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAEAAAAAAAAABWFkbWluAAAAAAAAEwAAAAA=", "AAAAAAAAAAAAAAANcmVtb3ZlX3dyaXRlcgAAAAAAAAEAAAAAAAAABndyaXRlcgAAAAAAEwAAAAA=", "AAAAAAAAAAAAAAAQc2V0X2FkbWluX2NvbmZpZwAAAAIAAAAAAAAAB3NpZ25lcnMAAAAD6gAAABMAAAAAAAAACXRocmVzaG9sZAAAAAAAAAQAAAAA"]),
      options
    );
  }

   static deploy<T = Client>({ admin }: { admin: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { wasmHash: Buffer | string; salt?: Buffer | Uint8Array; format?: "hex" | "base64"; address?: string; }): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy({ admin }, options);
  }
  public readonly fromJSON = {
    get : this.txFromJSON<[number, number, number, number]>,  record : this.txFromJSON<void>,  version : this.txFromJSON<number>,  add_writer : this.txFromJSON<void>,  initialize : this.txFromJSON<void>,  remove_writer : this.txFromJSON<void>,  set_admin_config : this.txFromJSON<void>
  };
}