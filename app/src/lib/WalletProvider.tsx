import type { ReactNode } from 'react';
import { WalletContext } from './stellar';
import { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { isE2EMode } from './e2e';

const ProductionWalletTree = lazy(() =>
  import('./ProductionWalletProvider').then((module) => ({ default: module.ProductionWalletTree })),
);

// Wallet context value type
export interface WalletContextValue {
  address: string | null;
  connecting: boolean;
  connect: () => Promise<string>;
  disconnect: () => Promise<void>;
  signTransaction: (xdr: string, options?: { networkPassphrase?: string; accountToSign?: string }) => Promise<{ signedTxXdr: string }>;
}

// Mock wallet provider component (for E2E tests)
function MockWalletProvider({ children, initialAddress }: {
  children: ReactNode;
  initialAddress: string | null;
}) {
  const [address, setAddress] = useState<string | null>(initialAddress);

  const connect = useCallback(async (): Promise<string> => {
    if (typeof window === 'undefined') return '';
    const stored = localStorage.getItem('wallet-address');
    if (stored) {
      setAddress(stored);
      return stored;
    }
    return '';
  }, []);

  const disconnect = useCallback(async () => {
    if (typeof window === 'undefined') return;
    setAddress(null);
    localStorage.removeItem('wallet-address');
    localStorage.removeItem('wallet-connected');
  }, []);

  const signTransaction = useCallback(async (xdr: string) => {
    return { signedTxXdr: xdr };
  }, []);

  // Keep in sync with localStorage changes (for tests that change wallet)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageChange = () => {
      const storedAddress = localStorage.getItem('wallet-address');
      if (storedAddress !== address) {
        setAddress(storedAddress);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [address]);

  const value = useMemo<WalletContextValue>(() => ({
    address,
    connecting: false,
    connect,
    disconnect,
    signTransaction,
  }), [address, connect, disconnect, signTransaction]);

  return (
    <WalletContext.Provider value={value}>
      {children}
    </WalletContext.Provider>
  );
}

// Main wallet provider component that selects the right implementation
export function WalletProviderComponent({ children }: { children: ReactNode }) {
  const isE2E = isE2EMode();

  // For E2E mode, read from localStorage synchronously for initial render
  const initialAddress = isE2E && typeof window !== 'undefined'
    ? localStorage.getItem('wallet-address')
    : null;

  if (isE2E) {
    // In E2E mode, use mock wallet provider (no real WalletProvider wrapper needed)
    return <MockWalletProvider initialAddress={initialAddress}>{children}</MockWalletProvider>;
  }

  // Production mode: wallet kit is loaded on demand
  return (
    <Suspense fallback={<div role="status" aria-live="polite">Carregando carteira…</div>}>
      <ProductionWalletTree>{children}</ProductionWalletTree>
    </Suspense>
  );
}

// Re-export useWalletContext
export { useWalletContext } from './stellar';