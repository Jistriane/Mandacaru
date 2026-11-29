import { Networks } from '@stellar/stellar-sdk';

// Network configuration from environment variables with Futurenet as default
const networkName = import.meta.env.VITE_NETWORK || 'futurenet';
const rpcUrl = import.meta.env.VITE_RPC_URL || 'https://rpc-futurenet.stellar.org';
const horizonUrl = import.meta.env.VITE_HORIZON_URL || 'https://horizon-futurenet.stellar.org';
const networkPassphrase = import.meta.env.VITE_NETWORK_PASSPHRASE || Networks.FUTURENET;

export const NETWORK = networkName;
export const RPC_URL = rpcUrl;
export const HORIZON_URL = horizonUrl;
export const NETWORK_PASSPHRASE = networkPassphrase;

// Helper to get network config for display/debugging
export function getNetworkConfig() {
  return {
    NETWORK,
    RPC_URL,
    HORIZON_URL,
    NETWORK_PASSPHRASE,
  };
}
