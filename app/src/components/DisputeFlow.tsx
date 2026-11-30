import { useState, useEffect, useRef } from 'react';
import type { Deal } from '../types/contracts';
import { formatAmount } from '../types/contracts';
import { isContractsConfigured, submitEvidence, rule, getCaseIdByDealId } from '../lib/contracts';
import { useWalletContext } from '../lib/WalletProvider';
import { NETWORK_PASSPHRASE } from '../lib/network';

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
          networkPassphrase: NETWORK_PASSPHRASE,
          accountToSign: address,
        });
        return { signedTxXdr: result.signedTxXdr };
      };

      await submitEvidence(caseId, evidenceHash, signFn, address);
      setStep('ruling');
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
          networkPassphrase: NETWORK_PASSPHRASE,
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

  // Render step indicator
  const renderSteps = () => (
    <div className="step-indicator mb-6" role="navigation" aria-label="Dispute steps">
      <div className="step completed">
        <div className="step-circle">✓</div>
        <span className="step-label">Evidence</span>
      </div>
      <div className={`step ${step === 'ruling' || step === 'resolved' ? 'active' : ''} ${step === 'resolved' ? 'completed' : ''}`}>
        <div className="step-circle">{isArbiter ? '⚖' : '⏳'}</div>
        <span className="step-label">{isArbiter ? 'Ruling' : 'Waiting'}</span>
      </div>
      <div className={`step ${step === 'resolved' ? 'active completed' : ''}`}>
        <div className="step-circle">✓</div>
        <span className="step-label">Resolved</span>
      </div>
    </div>
  );

  return (
    <div className="modal-overlay" role="presentation">
      <div
        ref={modalRef}
        tabIndex={-1}
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dispute-modal-title"
        aria-describedby="dispute-modal-description"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="dispute-modal-title" className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            Dispute: {deal.id.slice(0, 16)}...
          </h2>
          <button
            onClick={onClose}
            className="btn btn-ghost btn-sm"
            aria-label="Close dispute modal"
            style={{ fontSize: '1.5rem', lineHeight: 1 }}
          >
            ×
          </button>
        </div>

        {renderSteps()}

        <div id="dispute-modal-description" className="mb-4 p-3 rounded-lg text-sm" style={{ backgroundColor: 'var(--bg-secondary)' }}>
          <dl className="grid grid-cols-2 gap-2">
            <dt className="hint">Deal ID</dt>
            <dd className="font-mono">{deal.id.slice(0, 16)}...</dd>
            <dt className="hint">Amount</dt>
            <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{formatAmount(deal.amount)} USDC</dd>
            <dt className="hint">Buyer</dt>
            <dd className="font-mono address-badge">{deal.buyer.slice(0, 10)}...</dd>
            <dt className="hint">Seller</dt>
            <dd className="font-mono address-badge">{deal.seller.slice(0, 10)}...</dd>
            {caseId && (
              <>
                <dt className="hint">Case ID</dt>
                <dd className="font-mono">{caseId}</dd>
              </>
            )}
          </dl>
        </div>

        {error && (
          <div role="alert" aria-live="assertive" className="alert alert-error mb-4">
            {error}
          </div>
        )}

        {step === 'evidence' && (
          <div className="space-y-4">
            <h3 className="font-medium" style={{ color: 'var(--text-primary)' }}>Submit Evidence</h3>
            <p className="hint">
              Provide a hash (IPFS, Arweave, etc.) of your evidence documents.
              Window closes 48h after dispute opened.
            </p>
            <label htmlFor="evidence-hash" className="label label-required">
              Evidence Hash
            </label>
            <input
              id="evidence-hash"
              type="text"
              value={evidenceHash}
              onChange={(e) => setEvidenceHash(e.target.value)}
              placeholder="Qm... or 0x..."
              className="input-field"
              aria-describedby="evidence-hint"
            />
            <p id="evidence-hint" className="hint">Enter IPFS, Arweave, or other content hash</p>
            <button
              onClick={handleSubmitEvidence}
              disabled={isLoading || !evidenceHash}
              className="btn btn-primary w-full"
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Submitting...
                </>
              ) : (
                'Submit Evidence'
              )}
            </button>
          </div>
        )}

        {step === 'ruling' && isArbiter && (
          <div className="space-y-4">
            <h3 className="font-medium" style={{ color: 'var(--text-primary)' }}>Issue Ruling</h3>
            <p className="hint">
              Allocate split in basis points (10000 = 100% to seller).
              Evidence window must be closed.
            </p>
            <div>
              <label htmlFor="split-slider" className="label">
                Seller allocation: <span id="split-value" aria-live="polite">{splitBps / 100}%</span>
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
                aria-describedby="split-value"
              />
              <div className="flex justify-between hint mt-1">
                <span>0% (Buyer gets all)</span>
                <span>100% (Seller gets all)</span>
              </div>
            </div>
            <button
              onClick={handleRule}
              disabled={isLoading}
              className="btn btn-warning w-full"
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Ruling...
                </>
              ) : (
                'Submit Ruling'
              )}
            </button>
          </div>
        )}

        {step === 'ruling' && !isArbiter && (
          <div className="text-center py-8" role="status" aria-live="polite">
            <div className="spinner spinner-lg mx-auto mb-4" style={{ borderTopColor: 'var(--color-primary)' }} role="status" aria-label="Waiting for arbiter ruling"></div>
            <p style={{ color: 'var(--text-secondary)' }}>Waiting for arbiter ruling...</p>
            <p className="hint mt-2">Arbiter has 48h after evidence window to rule.</p>
          </div>
        )}

        {step === 'resolved' && (
          <div className="text-center py-8" role="status" aria-live="polite">
            <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: 'var(--color-success-light)', color: 'var(--color-success)' }}>
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>Dispute Resolved</h3>
            <p className="hint mt-2">Funds have been distributed per the ruling.</p>
            <button onClick={onClose} className="btn btn-primary mt-4 w-full">Close</button>
          </div>
        )}
      </div>
    </div>
  );
}