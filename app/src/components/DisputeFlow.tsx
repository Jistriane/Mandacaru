import { useState, useEffect, useRef } from 'react';
import type { Deal } from '../types/contracts';
import { isContractsConfigured, submitEvidence, rule, getCaseIdByDealId } from '../lib/contracts';
import { useWalletContext } from '../lib/WalletProvider';

interface DisputeFlowProps {
  deal: Deal;
  isArbiter: boolean;
  onClose: () => void;
  onAction: (action: string, data: any) => void;
  loadingAction?: string | null;
}

export function DisputeFlow({ deal, isArbiter, onClose, onAction, loadingAction }: DisputeFlowProps) {
  const { address, signTransaction } = useWalletContext();
  const [step, setStep] = useState<'evidence' | 'ruling' | 'resolved'>('evidence');
  const [evidenceHash, setEvidenceHash] = useState('');
  const [splitBps, setSplitBps] = useState(5000);
  const [error, setError] = useState<string | null>(null);
  const [caseId, setCaseId] = useState<number | null>(null);
  const isLoading = loadingAction === deal.id;
  const contractsReady = isContractsConfigured();
  const modalRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  // Fetch case ID when modal opens
  useEffect(() => {
    if (contractsReady && deal.court && !caseId) {
      getCaseIdByDealId(deal.id).then(setCaseId);
    }
  }, [deal, contractsReady, caseId]);

  // Focus management for modal
  useEffect(() => {
    previousActiveElement.current = document.activeElement as HTMLElement;
    modalRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousActiveElement.current?.focus();
    };
  }, [onClose]);

  const handleSubmitEvidence = async () => {
    if (!evidenceHash) {
      setError('Evidence hash required');
      return;
    }
    if (!contractsReady) {
      setError('Contracts not configured');
      return;
    }
    if (!address) {
      setError('Wallet not connected');
      return;
    }
    if (!caseId) {
      setError('Case ID not found');
      return;
    }

    onAction('submit_evidence', { dealId: deal.id, evidenceHash });
    try {
      const signFn = async (xdr: string) => {
        const result = await signTransaction(xdr, {
          networkPassphrase: 'Test SDF Network ; September 2015',
          accountToSign: address,
        });
        return { signedTxXdr: result.signedTxXdr };
      };

      await submitEvidence(caseId, evidenceHash, signFn, address);
    } catch (err) {
      setError('Failed to submit evidence: ' + (err as Error).message);
    } finally {
      onAction('done', { dealId: deal.id });
    }
  };

  const handleRule = async () => {
    if (splitBps < 0 || splitBps > 10000) {
      setError('Split must be 0-10000 bps');
      return;
    }
    if (!contractsReady) {
      setError('Contracts not configured');
      return;
    }
    if (!address) {
      setError('Wallet not connected');
      return;
    }
    if (!caseId) {
      setError('Case ID not found');
      return;
    }

    onAction('rule', { dealId: deal.id, splitBps });
    try {
      const signFn = async (xdr: string) => {
        const result = await signTransaction(xdr, {
          networkPassphrase: 'Test SDF Network ; September 2015',
          accountToSign: address,
        });
        return { signedTxXdr: result.signedTxXdr };
      };

      await rule(caseId, splitBps, signFn, address);
      setStep('resolved');
    } catch (err) {
      setError('Failed to submit ruling: ' + (err as Error).message);
    } finally {
      onAction('done', { dealId: deal.id });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      role="presentation"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="bg-white dark:bg-gray-800 rounded-xl p-6 w-full max-w-md shadow-xl max-h-[90vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dispute-modal-title"
        aria-describedby="dispute-modal-description"
      >
        <div className="flex items-center justify-between mb-4">
          <h2
            id="dispute-modal-title"
            className="text-xl font-semibold"
          >
            Dispute: {deal.id.slice(0, 16)}...
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 text-2xl p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 rounded"
            aria-label="Close dispute modal"
          >
            ×
          </button>
        </div>

        <div
          id="dispute-modal-description"
          className="mb-4 p-3 bg-gray-50 dark:bg-gray-900 rounded-lg text-sm"
        >
          <p><strong>Deal:</strong> {deal.id.slice(0, 16)}...</p>
          <p><strong>Amount:</strong> {deal.amount} USDC</p>
          <p><strong>Buyer:</strong> {deal.buyer.slice(0, 10)}...</p>
          <p><strong>Seller:</strong> {deal.seller.slice(0, 10)}...</p>
          {caseId && <p><strong>Case ID:</strong> {caseId}</p>}
        </div>

        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 rounded-lg text-red-700 dark:text-red-300 text-sm"
          >
            {error}
          </div>
        )}

        {step === 'evidence' && (
          <div className="space-y-4">
            <h3 className="font-medium">Submit Evidence</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Provide a hash (IPFS, Arweave, etc.) of your evidence documents.
              Window closes 48h after dispute opened.
            </p>
            <label htmlFor="evidence-hash" className="sr-only">
              Evidence hash
            </label>
            <input
              id="evidence-hash"
              type="text"
              value={evidenceHash}
              onChange={(e) => setEvidenceHash(e.target.value)}
              placeholder="Qm... or 0x..."
              className="input-field w-full"
              aria-describedby="evidence-hint"
            />
            <p id="evidence-hint" className="text-xs text-gray-500">Enter IPFS, Arweave, or other content hash</p>
            <button
              onClick={handleSubmitEvidence}
              disabled={isLoading}
              className="btn-primary w-full disabled:opacity-50"
              aria-busy={isLoading}
            >
              {isLoading ? 'Submitting...' : 'Submit Evidence'}
            </button>
          </div>
        )}

        {step === 'ruling' && isArbiter && (
          <div className="space-y-4">
            <h3 className="font-medium">Issue Ruling</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Allocate split in basis points (10000 = 100% to seller).
              Evidence window must be closed.
            </p>
            <div>
              <label
                htmlFor="split-slider"
                className="block text-sm font-medium mb-1"
              >
                Seller allocation: {splitBps / 100}%
              </label>
              <input
                id="split-slider"
                type="range"
                min="0"
                max="10000"
                step="100"
                value={splitBps}
                onChange={(e) => setSplitBps(Number(e.target.value))}
                className="w-full"
                aria-valuemin={0}
                aria-valuemax={10000}
                aria-valuenow={splitBps}
              />
              <div className="flex justify-between text-xs text-gray-500">
                <span>0% (Buyer gets all)</span>
                <span>100% (Seller gets all)</span>
              </div>
            </div>
            <button
              onClick={handleRule}
              disabled={isLoading}
              className="btn-warning w-full disabled:opacity-50"
              aria-busy={isLoading}
            >
              {isLoading ? 'Ruling...' : 'Submit Ruling'}
            </button>
          </div>
        )}

        {step === 'ruling' && !isArbiter && (
          <div className="text-center py-8" role="status" aria-live="polite">
            <div
              className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent mx-auto mb-4"
              role="status"
              aria-label="Waiting for arbiter ruling"
            ></div>
            <p className="text-gray-600 dark:text-gray-400">
              Waiting for arbiter ruling...
            </p>
            <p className="text-sm text-gray-500 mt-2">
              Arbiter has 48h after evidence window to rule.
            </p>
          </div>
        )}

        {step === 'resolved' && (
          <div className="text-center py-8" role="status" aria-live="polite">
            <div className="text-green-500 text-6xl mb-4" aria-hidden="true">✓</div>
            <h3 className="text-lg font-semibold">Dispute Resolved</h3>
            <p className="text-gray-600 dark:text-gray-400 mt-2">
              Funds have been distributed per the ruling.
            </p>
            <button
              onClick={onClose}
              className="btn-primary mt-4 w-full"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}