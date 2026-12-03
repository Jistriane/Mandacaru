import { Horizon, TransactionBuilder, Transaction, BASE_FEE } from '@stellar/stellar-sdk';
import { getNetworkConfig } from './network';
import { Server as SorobanRpcServer, Api as SorobanRpcApi, assembleTransaction } from '@stellar/stellar-sdk/rpc';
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
  connect: () => Promise<void>;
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
): Promise<SorobanRpcApi.GetSuccessfulTransactionResponse> {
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

  const preparedTx = builtTx.setTimeout(300).build();

  // Simulate to get footprint and auth
  const simulated = await rpc.simulateTransaction(preparedTx);

  if (SorobanRpcApi.isSimulationError(simulated)) {
    throw new Error(`Simulation failed: ${simulated.error}`);
  }
  if (SorobanRpcApi.isSimulationRestore(simulated)) {
    throw new Error('Simulation requires restoration before submission');
  }

  const prepared = assembleTransaction(preparedTx, simulated).build();
  const preparedBody = prepared.toEnvelope().v1().tx().toXDR('base64');

  // Sign the prepared transaction
  const result = await signTransactionFn(prepared.toXDR(), {
    networkPassphrase,
    accountToSign: address,
  });

  // Parse signed transaction XDR
  const signedTx = new Transaction(result.signedTxXdr, networkPassphrase);
  const signedEnvelope = signedTx.toEnvelope();
  if (signedEnvelope.switch().name !== 'envelopeTypeTx' || signedEnvelope.v1().tx().toXDR('base64') !== preparedBody) {
    throw new Error('A carteira retornou uma transação diferente da preparada. Nenhuma transação foi enviada.');
  }
  const sendResult = await rpc.sendTransaction(signedTx);

  if (sendResult.status !== 'PENDING' && sendResult.status !== 'DUPLICATE') {
    throw new Error(`Transaction submission ${sendResult.status} (hash: ${sendResult.hash})${sendResult.errorResult ? `: ${sendResult.errorResult.toXDR('base64')}` : ''}`);
  }

  return pollTransaction(rpc, sendResult.hash);
}

async function pollTransaction(
  rpc: SorobanRpcServer,
  hash: string,
  maxAttempts = 30,
  intervalMs = 1000
): Promise<SorobanRpcApi.GetSuccessfulTransactionResponse> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let result: SorobanRpcApi.GetTransactionResponse;
    try {
      result = await rpc.getTransaction(hash);
    } catch (error) {
      throw new Error(`Transaction confirmation unknown (hash: ${hash}): ${error instanceof Error ? error.message : String(error)}`);
    }
    if (result.status === 'SUCCESS') return result;
    if (result.status === 'FAILED') {
      throw new Error(`Transaction failed (hash: ${hash}): ${result.resultXdr.toXDR('base64')}`);
    }
    if (attempt + 1 < maxAttempts) await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Transaction confirmation unknown after polling timeout (hash: ${hash})`);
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