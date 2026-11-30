import { useState, useMemo } from 'react';
import type { Deal, DealState } from '../types/contracts';
import { shortAddress, formatAmount } from '../types/contracts';
import { useWalletContext } from '../lib/WalletProvider';
import { fundDeal, markDelivered, releaseDeal, disputeDeal, expireDeal, isContractsConfigured } from '../lib/contracts';
import { NETWORK_PASSPHRASE } from '../lib/network';

interface DealCardProps {
  deal: Deal;
  address: string;
  isBuyer: boolean;
  isSeller: boolean;
  onAction: (action: string, dealId: string) => void;
  loadingAction?: string | null;
}

function getStateVariant(state: DealState): keyof DealState {
  return Object.keys(state)[0] as keyof DealState;
}

const getStateBadgeClass = (state: DealState) => {
  const variant = getStateVariant(state);
  switch (variant) {
    case 'Created': return 'badge badge-info';
    case 'Funded': return 'badge badge-warning';
    case 'Delivered': return 'badge badge-info';
    case 'Disputed': return 'badge badge-warning';
    case 'Released': return 'badge badge-success';
    case 'Resolved': return 'badge badge-success';
    case 'Refunded': return 'badge badge-neutral';
    case 'Cancelled': return 'badge badge-error';
    default: return 'badge badge-neutral';
  }
};

const getStateLabel = (state: DealState) => {
  const variant = getStateVariant(state);
  return variant;
};

const getActionButtonClass = (action: 'primary' | 'secondary' | 'warning' | 'danger') => {
  switch (action) {
    case 'primary': return 'btn btn-primary btn-sm';
    case 'secondary': return 'btn btn-secondary btn-sm';
    case 'warning': return 'btn btn-warning btn-sm';
    case 'danger': return 'btn btn-danger btn-sm';
  }
};

export function DealCard({ deal, address, isBuyer, isSeller, onAction, loadingAction }: DealCardProps) {
  const { signTransaction } = useWalletContext();
  const [expanded, setExpanded] = useState(false);
  const isLoading = loadingAction === deal.id;

  const contractsReady = isContractsConfigured();

  // Stable current time for purity (lint)
  const currentTimeSec = useMemo(() => Math.floor(Date.now() / 1000), []);

  const stateVariant = getStateVariant(deal.state);
  const canFund = isBuyer && stateVariant === 'Created';
  const canDeliver = isSeller && stateVariant === 'Funded';
  const canRelease = isBuyer && stateVariant === 'Delivered';
  const canDispute = (isBuyer || isSeller) && (stateVariant === 'Funded' || stateVariant === 'Delivered');
  const canExpire = useMemo(() =>
    !deal.settled && Number(deal.expires_at) < currentTimeSec
  , [deal.settled, deal.expires_at, currentTimeSec]);

  const expiresAtLabel = useMemo(() =>
    new Date(Number(deal.expires_at) * 1000).toLocaleDateString()
  , [deal.expires_at]);

  const isExpired = useMemo(() =>
    Number(deal.expires_at) < currentTimeSec
  , [deal.expires_at, currentTimeSec]);

  const handleContractAction = async (action: string) => {
    if (!contractsReady) {
      alert('Contracts not configured. Set VITE_* env vars after deploy.');
      return;
    }
    onAction(action, deal.id);
    try {
      const signFn = async (xdr: string) => {
        const result = await signTransaction(xdr, {
          networkPassphrase: NETWORK_PASSPHRASE,
          accountToSign: address,
        });
        return { signedTxXdr: result.signedTxXdr };
      };

      switch (action) {
        case 'fund':
          await fundDeal(deal.id, signFn, address);
          break;
        case 'deliver':
          await markDelivered(deal.id, signFn, address);
          break;
        case 'release':
          await releaseDeal(deal.id, signFn, address);
          break;
        case 'dispute':
          await disputeDeal(deal.id, signFn, address);
          break;
        case 'expire':
          await expireDeal(deal.id, signFn, address);
          break;
      }
    } catch (err) {
      console.error(`Action ${action} failed:`, err);
      alert(`Action failed: ${(err as Error).message}`);
    } finally {
      onAction('done', deal.id);
    }
  };

  const stateLabel = getStateLabel(deal.state);
  const stateBadgeClass = getStateBadgeClass(deal.state);

  return (
    <article
      className="card card-interactive p-5"
      role="region"
      aria-labelledby={`deal-${deal.id.slice(0, 16)}-title`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <span
              id={`deal-${deal.id.slice(0, 16)}-title`}
              className={stateBadgeClass}
              role="status"
              aria-live="polite"
            >
              {stateLabel}
            </span>
            <span className="text-sm font-mono" style={{ color: 'var(--text-tertiary)' }} aria-label={`Deal ID ${deal.id.slice(0, 16)}`}>
              {deal.id.slice(0, 16)}...
            </span>
            {isExpired && !deal.settled && (
              <span className="badge badge-error text-xs">Expired</span>
            )}
            <button
              onClick={() => setExpanded(!expanded)}
              className="btn btn-ghost btn-sm text-xs"
              aria-expanded={expanded}
              aria-controls={`deal-${deal.id.slice(0, 16)}-details`}
            >
              {expanded ? 'Hide details' : 'Show details'}
            </button>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="hint">Buyer</dt>
              <dd className="font-mono address-badge">{shortAddress(deal.buyer)}{isBuyer && ' (you)'}</dd>
            </div>
            <div>
              <dt className="hint">Seller</dt>
              <dd className="font-mono address-badge">{shortAddress(deal.seller)}{isSeller && ' (you)'}</dd>
            </div>
            <div>
              <dt className="hint">Amount</dt>
              <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{formatAmount(deal.amount)} USDC</dd>
            </div>
            <div>
              <dt className="hint">Expires</dt>
              <dd className="font-mono" style={{ color: isExpired && !deal.settled ? 'var(--color-danger)' : 'var(--text-primary)' }}>
                {expiresAtLabel}
                {isExpired && !deal.settled && ' (expired)'}
              </dd>
            </div>
          </dl>

          {expanded && (
            <div
              id={`deal-${deal.id.slice(0, 16)}-details`}
              className="mt-4 p-3 rounded-lg text-xs space-y-1"
              style={{ backgroundColor: 'var(--bg-secondary)' }}
            >
              <div><dt className="hint">Token</dt> <dd className="font-mono ml-1">{shortAddress(deal.token)}</dd></div>
              <div><dt className="hint">Court</dt> <dd className="font-mono ml-1">{deal.court ? shortAddress(deal.court) : 'Not bound'}</dd></div>
              <div><dt className="hint">Settled</dt> <dd className="ml-1">{deal.settled ? 'Yes' : 'No'}</dd></div>
              {deal.split_bps && (
                <div><dt className="hint">Split</dt> <dd className="ml-1">{deal.split_bps / 100}%</dd></div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 shrink-0" role="group" aria-label="Deal actions">
          {canFund && (
            <button
              onClick={() => handleContractAction('fund')}
              disabled={isLoading}
              className={getActionButtonClass('primary')}
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Funding...
                </>
              ) : (
                'Fund Deal'
              )}
            </button>
          )}
          {canDeliver && (
            <button
              onClick={() => handleContractAction('deliver')}
              disabled={isLoading}
              className={getActionButtonClass('secondary')}
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Delivering...
                </>
              ) : (
                'Mark Delivered'
              )}
            </button>
          )}
          {canRelease && (
            <button
              onClick={() => handleContractAction('release')}
              disabled={isLoading}
              className={getActionButtonClass('primary')}
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Releasing...
                </>
              ) : (
                'Release Funds'
              )}
            </button>
          )}
          {canDispute && !canRelease && !canDeliver && (
            <button
              onClick={() => handleContractAction('dispute')}
              disabled={isLoading}
              className={getActionButtonClass('warning')}
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Opening...
                </>
              ) : (
                'Open Dispute'
              )}
            </button>
          )}
          {canExpire && !canFund && !canDeliver && !canRelease && (
            <button
              onClick={() => handleContractAction('expire')}
              disabled={isLoading}
              className={getActionButtonClass('secondary')}
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Expiring...
                </>
              ) : (
                'Expire Deal'
              )}
            </button>
          )}
          {deal.settled && (
            <span className="badge badge-success text-center py-1.5" role="status" aria-live="polite">
              Settled
            </span>
          )}
          {!canFund && !canDeliver && !canRelease && !canDispute && !canExpire && !deal.settled && (
            <span className="badge badge-neutral text-center py-1.5" role="status" aria-live="polite">
              Waiting
            </span>
          )}
        </div>
      </div>
    </article>
  );
}