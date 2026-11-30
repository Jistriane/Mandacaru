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
      <div className="flex items-center gap-3" role="region" aria-label="Wallet connected">
        <span className="address-badge" aria-label={`Connected as ${shortAddress(address)}`}>
          {shortAddress(address)}
        </span>
        <button
          onClick={handleDisconnect}
          className="btn btn-ghost btn-sm"
          disabled={connecting}
          aria-busy={connecting}
        >
          Disconnect
        </button>
        {error && (
          <div role="alert" aria-live="assertive" className="alert alert-error text-sm">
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
        className="btn btn-primary"
        aria-busy={connecting}
        aria-label={connecting ? 'Connecting to wallet...' : 'Connect Stellar wallet'}
      >
        {connecting ? (
          <>
            <span className="spinner" aria-hidden="true"></span>
            Connecting...
          </>
        ) : (
          'Connect Wallet'
        )}
      </button>
      {error && (
        <div role="alert" aria-live="assertive" className="alert alert-error text-sm mt-2">
          {error}
        </div>
      )}
    </div>
  );
}