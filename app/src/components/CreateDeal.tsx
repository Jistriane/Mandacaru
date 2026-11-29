import { useState, type FormEvent } from 'react';
import { parseAmount, TOKENS } from '../types/contracts';
import { useWalletContext } from '../lib/WalletProvider';
import { createDeal, isContractsConfigured } from '../lib/contracts';
import { NETWORK_PASSPHRASE } from '../lib/network';

interface CreateDealProps {
  address: string;
  onDealCreated: (dealId: string) => void;
}

export function CreateDeal({ address, onDealCreated }: CreateDealProps) {
  const { signTransaction } = useWalletContext();
  const [seller, setSeller] = useState('');
  const [amount, setAmount] = useState('');
  const [expiresInDays, setExpiresInDays] = useState('30');
  const [token, setToken] = useState(TOKENS.usdc);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const contractsReady = isContractsConfigured();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!contractsReady) {
      setError('Contracts not configured. Set VITE_* env vars after deploy.');
      return;
    }

    if (!seller.startsWith('G') || seller.length !== 56) {
      setError('Invalid seller address (must be G... 56 chars)');
      return;
    }
    if (seller === address) {
      setError('Cannot create deal with yourself');
      return;
    }
    const amt = parseAmount(amount);
    if (amt <= 0) {
      setError('Amount must be positive');
      return;
    }
    const days = parseInt(expiresInDays);
    if (days < 1 || days > 365) {
      setError('Expiration must be 1-365 days');
      return;
    }

    const expiresAt = Math.floor(Date.now() / 1000) + days * 86400;

    setLoading(true);
    try {
      const dealId = await createDeal(
        address,
        seller,
        token,
        amt.toString(),
        expiresAt,
        async (xdr: string) => {
          const result = await signTransaction(xdr, {
            networkPassphrase: NETWORK_PASSPHRASE,
            accountToSign: address,
          });
          return { signedTxXdr: result.signedTxXdr };
        },
        address
      );
      setSuccess(`Deal created! ID: ${dealId.slice(0, 16)}...`);
      setTimeout(() => onDealCreated(dealId), 1500);
    } catch (err) {
      setError('Failed to create deal: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-gray-700">
      <h2 className="text-xl font-semibold mb-4">Create New Escrow Deal</h2>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 p-3 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-lg text-green-700 dark:text-green-300 text-sm"
        >
          {success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="seller-address" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Seller Address
          </label>
          <input
            id="seller-address"
            type="text"
            value={seller}
            onChange={(e) => setSeller(e.target.value)}
            placeholder="G..."
            className="input-field w-full"
            required
            aria-describedby="seller-address-hint"
            aria-invalid={error?.includes('seller') || false}
          />
          <p id="seller-address-hint" className="text-xs text-gray-500 mt-1">Stellar account ID of the seller</p>
        </div>

        <div>
          <label htmlFor="amount" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Amount
          </label>
          <input
            id="amount"
            type="number"
            step="0.0000001"
            min="0.0000001"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="100.00"
            className="input-field w-full"
            required
            aria-describedby="amount-hint"
            aria-invalid={error?.includes('Amount') || false}
          />
          <p id="amount-hint" className="text-xs text-gray-500 mt-1">Amount in USDC (7 decimals)</p>
        </div>

        <div>
          <label htmlFor="expiration-days" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Expiration (days)
          </label>
          <input
            id="expiration-days"
            type="number"
            min="1"
            max="365"
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(e.target.value)}
            className="input-field w-full"
            required
            aria-describedby="expiration-hint"
            aria-invalid={error?.includes('Expiration') || false}
          />
          <p id="expiration-hint" className="text-xs text-gray-500 mt-1">Deal expires after this many days</p>
        </div>

        <div>
          <label htmlFor="token" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Token
          </label>
          <select
            id="token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="input-field w-full"
          >
            <option value={TOKENS.usdc}>USDC (Testnet)</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full py-2.5 disabled:opacity-50"
          aria-busy={loading}
        >
          {loading ? 'Creating...' : 'Create Deal'}
        </button>
      </form>

      <div className="mt-4 p-3 bg-gray-50 dark:bg-gray-900 rounded-lg text-xs text-gray-600 dark:text-gray-400">
        <p><strong>Flow:</strong> Create → Fund → Seller marks delivered → Buyer releases</p>
        <p><strong>Dispute:</strong> Either party can open dispute before release</p>
        <p><strong>Expiry:</strong> Auto-refund to buyer if not funded; auto-release to seller if delivered but no action</p>
      </div>
    </div>
  );
}