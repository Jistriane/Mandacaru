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

const getStateColor = (state: DealState) => {
  const variant = getStateVariant(state);
  switch (variant) {
    case 'Created': return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
    case 'Funded': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300';
    case 'Delivered': return 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300';
    case 'Disputed': return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300';
    case 'Released': return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
    case 'Resolved': return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
    case 'Refunded': return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300';
    case 'Cancelled': return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
    default: return 'bg-gray-100 text-gray-800';
  }
};

const getStateLabel = (state: DealState) => {
  const variant = getStateVariant(state);
  return variant;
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
  const stateColor = getStateColor(deal.state);

  return (
    <article
      className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700"
      role="region"
      aria-labelledby={`deal-${deal.id.slice(0, 16)}-title`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <span
              id={`deal-${deal.id.slice(0, 16)}-title`}
              className={`px-2 py-1 rounded-full text-xs font-medium ${stateColor}`}
              role="status"
              aria-live="polite"
            >
              {stateLabel}
            </span>
            <span className="text-sm text-gray-500 dark:text-gray-400 font-mono" aria-label={`Deal ID ${deal.id.slice(0, 16)}`}>
              {deal.id.slice(0, 16)}...
            </span>
            <button
              onClick={() => setExpanded(!expanded)}
              className="text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500"
              aria-expanded={expanded}
              aria-controls={`deal-${deal.id.slice(0, 16)}-details`}
            >
              {expanded ? 'Hide' : 'Show'} details
            </button>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Buyer:</dt>
              <dd className="font-mono ml-1">{shortAddress(deal.buyer)}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Seller:</dt>
              <dd className="font-mono ml-1">{shortAddress(deal.seller)}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Amount:</dt>
              <dd className="font-mono ml-1">{formatAmount(deal.amount)} USDC</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Expires:</dt>
              <dd className="font-mono ml-1">{expiresAtLabel}</dd>
            </div>
          </dl>

          {expanded && (
            <div
              id={`deal-${deal.id.slice(0, 16)}-details`}
              className="mt-4 p-3 bg-gray-50 dark:bg-gray-900 rounded-lg text-xs space-y-1"
            >
              <div><dt className="text-gray-500">Token:</dt> <dd className="font-mono ml-1">{shortAddress(deal.token)}</dd></div>
              <div><dt className="text-gray-500">Court:</dt> <dd className="font-mono ml-1">{deal.court ? shortAddress(deal.court) : 'Not bound'}</dd></div>
              <div><dt className="text-gray-500">Settled:</dt> <dd className="ml-1">{deal.settled ? 'Yes' : 'No'}</dd></div>
              {deal.split_bps && (
                <div><dt className="text-gray-500">Split:</dt> <dd className="ml-1">{deal.split_bps / 100}%</dd></div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 shrink-0" role="group" aria-label="Deal actions">
          {canFund && (
            <button
              onClick={() => handleContractAction('fund')}
              disabled={isLoading}
              className="btn-primary text-sm py-1.5"
              aria-busy={isLoading}
            >
              {isLoading ? 'Funding...' : 'Fund Deal'}
            </button>
          )}
          {canDeliver && (
            <button
              onClick={() => handleContractAction('deliver')}
              disabled={isLoading}
              className="btn-secondary text-sm py-1.5"
              aria-busy={isLoading}
            >
              {isLoading ? 'Delivering...' : 'Mark Delivered'}
            </button>
          )}
          {canRelease && (
            <button
              onClick={() => handleContractAction('release')}
              disabled={isLoading}
              className="btn-primary text-sm py-1.5"
              aria-busy={isLoading}
            >
              {isLoading ? 'Releasing...' : 'Release Funds'}
            </button>
          )}
          {canDispute && !canRelease && !canDeliver && (
            <button
              onClick={() => handleContractAction('dispute')}
              disabled={isLoading}
              className="btn-warning text-sm py-1.5"
              aria-busy={isLoading}
            >
              {isLoading ? 'Opening...' : 'Open Dispute'}
            </button>
          )}
          {canExpire && !canFund && !canDeliver && !canRelease && (
            <button
              onClick={() => handleContractAction('expire')}
              disabled={isLoading}
              className="btn-secondary text-sm py-1.5"
              aria-busy={isLoading}
            >
              {isLoading ? 'Expiring...' : 'Expire Deal'}
            </button>
          )}
          {deal.settled && (
            <span className="text-xs text-green-600 dark:text-green-400 text-center py-1" role="status" aria-live="polite">
              Settled
            </span>
          )}
        </div>
      </div>
    </article>
  );
}