import { useState } from 'react';
import { useWalletContext } from '../lib/WalletProvider';
import { shortAddress } from '../types/contracts';

export function WalletConnect() {
  const { address, connecting, connect, disconnect } = useWalletContext();
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async () => {
    setError(null);
    try {
      await connect();
    } catch (err) {
      const message = 'Failed to connect wallet: ' + (err as Error).message;
      setError(message);
      console.error('Wallet connect failed:', err);
    }
  };

  const handleDisconnect = async () => {
    await disconnect();
  };

  if (address) {
    return (
      <div className="wallet-connected flex items-center gap-3" role="region" aria-label="Wallet connected">
        <span className="font-mono text-sm bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded" aria-label={`Connected as ${shortAddress(address)}`}>
          {shortAddress(address)}
        </span>
        <button
          onClick={handleDisconnect}
          className="text-sm text-red-600 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 rounded"
          disabled={connecting}
          aria-busy={connecting}
        >
          Disconnect
        </button>
        {error && (
          <div role="alert" aria-live="assertive" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={handleConnect}
        disabled={connecting}
        className="btn-primary px-4 py-2 rounded-lg font-medium disabled:opacity-50"
        aria-busy={connecting}
        aria-label={connecting ? 'Connecting to wallet...' : 'Connect Stellar wallet'}
      >
        {connecting ? 'Connecting...' : 'Connect Wallet'}
      </button>
      {error && (
        <div role="alert" aria-live="assertive" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
    </div>
  );
}