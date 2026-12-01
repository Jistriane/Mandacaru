import { useState } from 'react';
import { useWalletContext } from '../lib/stellar';
import { shortAddress } from '../types/contracts';

export function WalletConnect() {
  const { address, connecting, connect, disconnect } = useWalletContext();
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async () => {
    setError(null);
    try {
      await connect();
    } catch (err) {
      const message = 'Falha ao conectar a carteira: ' + (err as Error).message;
      setError(message);
      console.error('Falha na conexão da carteira:', err);
    }
  };

  const handleDisconnect = async () => {
    await disconnect();
  };

  if (address) {
    return (
      <div className="flex items-center gap-3" role="region" aria-label="Carteira conectada">
        <span className="address-badge" aria-label={`Conectado como ${shortAddress(address)}`}>
          {shortAddress(address)}
        </span>
        <button
          onClick={handleDisconnect}
          className="btn btn-ghost btn-sm"
          disabled={connecting}
          aria-busy={connecting}
        >
          Desconectar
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
        className="inline-flex items-center gap-2 rounded-md bg-[#e5a00d] px-4 py-2 text-sm font-semibold text-[#0b0f0d] transition-colors hover:bg-[#f0b429] disabled:cursor-not-allowed disabled:opacity-60"
        aria-busy={connecting}
        aria-label={connecting ? 'Conectando à carteira...' : 'Conectar carteira Stellar'}
      >
        {connecting ? (
          <>
            <span className="spinner" aria-hidden="true"></span>
            Conectando...
          </>
        ) : (
          'Conectar carteira'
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
