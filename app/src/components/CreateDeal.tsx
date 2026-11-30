import { useState, type FormEvent, useMemo } from 'react';
import { parseAmount, formatAmount, TOKENS } from '../types/contracts';
import { useWalletContext } from '../lib/WalletProvider';
import { createDeal, isContractsConfigured } from '../lib/contracts';
import { NETWORK_PASSPHRASE } from '../lib/network';

interface CreateDealProps {
  address: string;
  onDealCreated: (dealId: string) => void;
}

// Fee constants (matching contract: 2.5% fee, split 50/50 by default)
const FEE_BPS = 250; // 2.5%
const _DEFAULT_SPLIT_BPS = 5000; // 50%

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

  // Validation states
  const sellerError = useMemo(() => {
    if (!seller) return null;
    if (!seller.startsWith('G') || seller.length !== 56) return 'Invalid Stellar address (must be G... 56 chars)';
    if (seller === address) return 'Cannot create deal with yourself';
    return null;
  }, [seller, address]);

  const amountError = useMemo(() => {
    if (!amount) return null;
    const amt = parseAmount(amount);
    if (amt <= 0) return 'Amount must be positive';
    return null;
  }, [amount]);

  const expirationError = useMemo(() => {
    if (!expiresInDays) return null;
    const days = parseInt(expiresInDays);
    if (isNaN(days) || days < 1 || days > 365) return 'Expiration must be 1-365 days';
    return null;
  }, [expiresInDays]);

  // Settlement preview
  const settlementPreview = useMemo(() => {
    if (!amount || amountError) return null;
    const amt = parseAmount(amount);
    const fee = (amt * BigInt(FEE_BPS)) / BigInt(10000);
    const sellerNet = amt - fee;
    const buyerRefund = amt - fee;
    return {
      gross: amt,
      fee,
      sellerNet,
      buyerRefund,
    };
  }, [amount, amountError]);

  const hasErrors = Boolean(sellerError || amountError || expirationError);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!contractsReady) {
      setError('Contracts not configured. Set VITE_* env vars after deploy.');
      return;
    }

    if (hasErrors) {
      setError('Please fix the errors above before submitting.');
      return;
    }

    const amt = parseAmount(amount);
    const days = parseInt(expiresInDays);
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
    <div className="card p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Create New Escrow Deal</h2>
        {!contractsReady && (
          <span className="badge badge-warning text-xs">Contracts not configured</span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="alert alert-error mb-4"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          aria-live="polite"
          className="alert alert-success mb-4"
        >
          {success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Seller Address */}
        <div>
          <label htmlFor="seller-address" className="label label-required">
            Seller Address
          </label>
          <input
            id="seller-address"
            type="text"
            value={seller}
            onChange={(e) => setSeller(e.target.value)}
            placeholder="G..."
            className={`input-field ${sellerError ? 'input-field-error' : ''}`}
            required
            aria-describedby={sellerError ? 'seller-address-error' : 'seller-address-hint'}
            aria-invalid={sellerError ? 'true' : 'false'}
          />
          {sellerError ? (
            <p id="seller-address-error" className="hint hint-error" role="alert">{sellerError}</p>
          ) : (
            <p id="seller-address-hint" className="hint">Stellar account ID of the seller (G...)</p>
          )}
        </div>

        {/* Amount */}
        <div>
          <label htmlFor="amount" className="label label-required">
            Amount (USDC)
          </label>
          <input
            id="amount"
            type="number"
            step="0.0000001"
            min="0.0000001"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="100.00"
            className={`input-field ${amountError ? 'input-field-error' : ''}`}
            required
            aria-describedby={amountError ? 'amount-error' : 'amount-hint'}
            aria-invalid={amountError ? 'true' : 'false'}
          />
          {amountError ? (
            <p id="amount-error" className="hint hint-error" role="alert">{amountError}</p>
          ) : (
            <p id="amount-hint" className="hint">Amount in USDC (7 decimals)</p>
          )}
        </div>

        {/* Expiration */}
        <div>
          <label htmlFor="expiration-days" className="label label-required">
            Expiration (days)
          </label>
          <input
            id="expiration-days"
            type="number"
            min="1"
            max="365"
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(e.target.value)}
            className={`input-field ${expirationError ? 'input-field-error' : ''}`}
            required
            aria-describedby={expirationError ? 'expiration-error' : 'expiration-hint'}
            aria-invalid={expirationError ? 'true' : 'false'}
          />
          {expirationError ? (
            <p id="expiration-error" className="hint hint-error" role="alert">{expirationError}</p>
          ) : (
            <p id="expiration-hint" className="hint">Deal expires after this many days (1-365)</p>
          )}
        </div>

        {/* Token */}
        <div>
          <label htmlFor="token" className="label">
            Token
          </label>
          <select
            id="token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="input-field"
            disabled={!contractsReady}
          >
            <option value={TOKENS.usdc}>USDC (Futurenet)</option>
          </select>
          <p className="hint">Token must be allowed in escrow_core contract</p>
        </div>

        {/* Settlement Preview */}
        {settlementPreview && (
          <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
            <h4 className="font-medium text-sm mb-3" style={{ color: 'var(--text-primary)' }}>Settlement Preview</h4>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="hint">Gross Amount</dt>
                <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{formatAmount(settlementPreview.gross)} USDC</dd>
              </div>
              <div>
                <dt className="hint">Protocol Fee (2.5%)</dt>
                <dd className="font-mono font-medium" style={{ color: 'var(--color-warning)' }}>{formatAmount(settlementPreview.fee)} USDC</dd>
              </div>
              <div>
                <dt className="hint">Seller Receives</dt>
                <dd className="font-mono font-medium" style={{ color: 'var(--color-success)' }}>{formatAmount(settlementPreview.sellerNet)} USDC</dd>
              </div>
              <div>
                <dt className="hint">Buyer Refund (if expired)</dt>
                <dd className="font-mono font-medium" style={{ color: 'var(--color-info)' }}>{formatAmount(settlementPreview.buyerRefund)} USDC</dd>
              </div>
            </dl>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !contractsReady || hasErrors}
          className="btn btn-primary btn-lg w-full"
          aria-busy={loading}
        >
          {loading ? (
            <>
              <span className="spinner" aria-hidden="true"></span>
              Creating...
            </>
          ) : (
            'Create Deal'
          )}
        </button>
      </form>

      <div className="mt-5 p-3 rounded-lg text-xs" style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-light)' }}>
        <p className="font-medium mb-2" style={{ color: 'var(--text-primary)' }}>Deal Flow</p>
        <div className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
          <p><span className="font-medium">1. Create</span> — Buyer creates deal with seller, amount, expiry</p>
          <p><span className="font-medium">2. Fund</span> — Buyer funds escrow → receipt token minted to seller</p>
          <p><span className="font-medium">3. Deliver</span> — Seller marks delivered → buyer releases funds</p>
          <p><span className="font-medium">4. Dispute</span> — Either party can open dispute before release</p>
          <p><span className="font-medium">5. Expiry</span> — Auto-refund to buyer if not funded; auto-release to seller if delivered but no action</p>
        </div>
      </div>
    </div>
  );
}