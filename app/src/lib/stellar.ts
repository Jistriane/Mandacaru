import { Horizon, Networks, TransactionBuilder, Transaction } from '@stellar/stellar-sdk';
import { Server as SorobanRpcServer, Api as SorobanRpcApi } from '@stellar/stellar-sdk/rpc';
import {
  WalletProvider,
  useWallet,
  WalletType,
  NetworkType,
  createWalletAdapters,
} from 'stellar-wallet-kit';
import type { SignTransactionResponse } from 'stellar-wallet-kit';
import { createContext, useContext } from 'react';

// Network configuration
export const NETWORK = Networks.TESTNET;
export const RPC_URL = 'https://soroban-testnet.stellar.org';
export const HORIZON_URL = 'https://horizon-testnet.stellar.org';
export const NETWORK_PASSPHRASE = Networks.TESTNET;

// RPC client
export const rpc = new SorobanRpcServer(RPC_URL, { allowHttp: true });
export const horizon = new Horizon.Server(HORIZON_URL);

// Wallet kit configuration
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || 'demo-project-id';

export const walletKitConfig = {
  network: NetworkType.TESTNET,
  defaultWallet: WalletType.FREIGHTER,
  autoConnect: true,
  appName: 'Mandacaru Escrow',
  appIcon: '',
  adapters: createWalletAdapters({ walletConnectProjectId }),
};

// Re-export from stellar-wallet-kit
export { WalletProvider, useWallet, WalletType, NetworkType, createWalletAdapters };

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

// Transaction helpers
export async function signAndSubmitHelper(
  tx: TransactionBuilder,
  address: string,
  signTransactionFn: (xdr: string, options?: { networkPassphrase?: string; accountToSign?: string }) => Promise<SignTransactionResponse>
): Promise<SorobanRpcApi.SendTransactionResponse> {
  const transaction = tx.build();

  const result = await signTransactionFn(transaction.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
    accountToSign: address,
  });

  // Parse signed transaction XDR back to Transaction
  const signedTx = new Transaction(result.signedTxXdr, NETWORK_PASSPHRASE);
  const sendResult = await rpc.sendTransaction(signedTx);
  return sendResult;
}

export async function simulateTransaction(
  tx: TransactionBuilder
): Promise<SorobanRpcApi.SimulateTransactionResponse> {
  const transaction = tx.build();
  const simulated = await rpc.simulateTransaction(transaction);
  return simulated;
}

export { SorobanRpcApi };
export type { SorobanRpcApi as SorobanRpc };