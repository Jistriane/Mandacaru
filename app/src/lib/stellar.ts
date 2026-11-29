import { Horizon, TransactionBuilder, Transaction, xdr, BASE_FEE, Account } from '@stellar/stellar-sdk';
import { NETWORK_PASSPHRASE, RPC_URL, HORIZON_URL, getNetworkConfig } from './network';
import { Server as SorobanRpcServer, Api as SorobanRpcApi } from '@stellar/stellar-sdk/rpc';
import type { SignTransactionResponse } from 'stellar-wallet-kit';
import { createContext, useContext } from 'react';

// RPC client (lazy initialization)
let rpcInstance: SorobanRpcServer | null = null;
let horizonInstance: Horizon.Server | null = null;

export function getRpc(): SorobanRpcServer {
  if (!rpcInstance) {
    const { RPC_URL } = getNetworkConfig();
    rpcInstance = new SorobanRpcServer(RPC_URL, { allowHttp: true });
  }
  return rpcInstance;
}

export function getHorizon(): Horizon.Server {
  if (!horizonInstance) {
    const { HORIZON_URL } = getNetworkConfig();
    horizonInstance = new Horizon.Server(HORIZON_URL);
  }
  return horizonInstance;
}

// Create wallet context
interface MandacaruWalletContextValue {
  address: string | null;
  connecting: boolean;
  connect: () => Promise<string>;
  disconnect: () => Promise<void>;
  signTransaction: (xdr: string, options?: { networkPassphrase?: string; accountToSign?: string }) => Promise<SignTransactionResponse>;
}

export const WalletContext = createContext<MandacaruWalletContextValue | null>(null);

export function useWalletContext() {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error('useWalletContext must be used within WalletProviderComponent');
  }
  return context;
}

// Transaction helpers - Proper transaction flow with prepareTransaction and polling
export async function signAndSubmitHelper(
  tx: TransactionBuilder,
  address: string,
  signTransactionFn: (xdr: string, options?: { networkPassphrase?: string; accountToSign?: string }) => Promise<SignTransactionResponse>
): Promise<SorobanRpcApi.SendTransactionResponse> {
  const rpc = getRpc();
  const config = getNetworkConfig();
  const networkPassphrase = config.NETWORK_PASSPHRASE;

  // Get account to fetch current sequence number
  const horizon = getHorizon();
  const account = await horizon.loadAccount(address);

  // Create transaction with proper sequence
  const builtTx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase,
  });

  // Add operations from the original transaction
  for (const op of tx.operations) {
    builtTx.addOperation(op);
  }

  const preparedTx = builtTx.build();

  // Simulate to get footprint and auth
  const simulated = await rpc.simulateTransaction(preparedTx);

  if (SorobanRpcApi.isSimulationError(simulated)) {
    throw new Error(`Simulation failed: ${JSON.stringify(simulated.error)}`);
  }

  // Prepare transaction with auth from simulation
  const prepared = await rpc.prepareTransaction(preparedTx);

  // Sign the prepared transaction
  const result = await signTransactionFn(prepared.toXDR(), {
    networkPassphrase,
    accountToSign: address,
  });

  // Parse signed transaction XDR
  const signedTx = new Transaction(result.signedTxXdr, networkPassphrase);
  const sendResult = await rpc.sendTransaction(signedTx);

  // Poll for transaction status
  if (sendResult.status === 'PENDING') {
    await pollTransaction(rpc, sendResult.hash);
  }

  return sendResult;
}

async function pollTransaction(
  rpc: SorobanRpcServer,
  hash: string,
  maxAttempts = 30,
  intervalMs = 1000
): Promise<void> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const result = await rpc.getTransaction(hash);
    if (result.status === 'SUCCESS' || result.status === 'FAILED') {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Transaction polling timeout for hash: ${hash}`);
}

export async function simulateTransaction(
  tx: TransactionBuilder
): Promise<SorobanRpcApi.SimulateTransactionResponse> {
  const rpc = getRpc();

  const transaction = tx.build();

  // Note: In practice, the caller should provide the address for proper simulation
  // This is a simplified version for backward compatibility
  const simulated = await rpc.simulateTransaction(transaction);
  return simulated;
}

export { SorobanRpcApi };
export type { SorobanRpcApi as SorobanRpc };