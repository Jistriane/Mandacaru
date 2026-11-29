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

// Carregado sob demanda (React.lazy) apenas no modo de produção,
// para que o chunk `wallet` do stellar-wallet-kit não entre no bundle inicial.
const walletConnectProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || 'demo-project-id';

const walletKitConfig = {
  network: NetworkType.TESTNET,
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

  const handleConnect = useCallback(async (): Promise<string> => {
    setConnecting(true);
    try {
      await walletConnect();
      return account?.address || '';
    } finally {
      setConnecting(false);
    }
  }, [walletConnect, account]);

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
