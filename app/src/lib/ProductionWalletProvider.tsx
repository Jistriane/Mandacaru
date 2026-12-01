import type { ReactNode } from 'react';
import { useState, useMemo, useCallback } from 'react';
import {
  WalletProvider,
  useWallet,
  WalletType,
  NetworkType,
  createWalletAdapters,
} from 'stellar-wallet-kit';
import { WalletContext } from './stellar';
import type { WalletContextValue } from './WalletProvider';
import { NETWORK } from './network';

// Carregado sob demanda (React.lazy) apenas no modo de produção,
// para que o chunk `wallet` do stellar-wallet-kit não entre no bundle inicial.
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || 'demo-project-id';

// Map VITE_NETWORK to stellar-wallet-kit NetworkType
function getNetworkType(): NetworkType {
  switch (NETWORK.toLowerCase()) {
    case 'futurenet': return NetworkType.FUTURENET;
    case 'testnet': return NetworkType.TESTNET;
    case 'mainnet': return NetworkType.PUBLIC;
    default: return NetworkType.FUTURENET;
  }
}

const walletKitConfig = {
  network: getNetworkType(),
  defaultWallet: WalletType.FREIGHTER,
  autoConnect: true,
  appName: 'Mandacaru Escrow',
  appIcon: '',
  adapters: createWalletAdapters({ walletConnectProjectId }),
};

function ProductionWalletProvider({ children }: { children: ReactNode }) {
  const { account, connect: walletConnect, disconnect: walletDisconnect, signTransaction } = useWallet();
  const [connecting, setConnecting] = useState(false);

  // Derive address from account directly (no sync setState in effect)
  const address = account?.address ?? null;

  // O kit não devolve o endereço de connect(); ele é lido do estado reativo `account`.
  const handleConnect = useCallback(async (): Promise<void> => {
    setConnecting(true);
    try {
      await walletConnect();
    } finally {
      setConnecting(false);
    }
  }, [walletConnect]);

  const handleDisconnect = useCallback(async () => {
    await walletDisconnect();
  }, [walletDisconnect]);

  const value = useMemo<WalletContextValue>(() => ({
    address,
    connecting,
    connect: handleConnect,
    disconnect: handleDisconnect,
    signTransaction,
  }), [address, connecting, handleConnect, handleDisconnect, signTransaction]);

  return (
    <WalletContext.Provider value={value}>
      {children}
    </WalletContext.Provider>
  );
}

export function ProductionWalletTree({ children }: { children: ReactNode }) {
  return (
    <WalletProvider config={walletKitConfig}>
      <ProductionWalletProvider>{children}</ProductionWalletProvider>
    </WalletProvider>
  );
}
