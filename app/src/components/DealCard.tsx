import { useState, useMemo, useEffect } from 'react';
import type { Deal, DealState } from '../types/contracts';
import { shortAddress, formatAmount } from '../types/contracts';
import { useWalletContext } from '../lib/stellar';
import { fundDeal, cancelDeal, markDelivered, releaseDeal, disputeDeal, expireDeal, isContractsConfigured } from '../lib/contracts';
import { NETWORK_PASSPHRASE } from '../lib/network';
import { useTokenDecimals } from '../lib/useTokenDecimals';
import { useWalletChangeGuard } from '../lib/useWalletChangeGuard';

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

const ROTULOS_ESTADO: Record<keyof DealState, string> = {
  Created: 'Criado',
  Funded: 'Financiado',
  Delivered: 'Entregue',
  Disputed: 'Em disputa',
  Released: 'Liberado',
  Resolved: 'Resolvido',
  Refunded: 'Reembolsado',
  Cancelled: 'Cancelado',
};

const getStateLabel = (state: DealState) => ROTULOS_ESTADO[getStateVariant(state)];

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
  const [actionMessage, setActionMessage] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const isLoading = loadingAction === deal.id;
  const { metadata, retry: retryDecimals } = useTokenDecimals(deal.token);
  const iniciarVerificacaoCarteira = useWalletChangeGuard(address);

  const contractsReady = isContractsConfigured();

  // Current time state updated every second to avoid Date.now() impurity in render
  const [currentTimeSec, setCurrentTimeSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTimeSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const stateVariant = getStateVariant(deal.state);
  const canFund = isBuyer && stateVariant === 'Created';
  const canCancel = Boolean(address) && address === deal.buyer && isBuyer && stateVariant === 'Created';
  const canDeliver = isSeller && stateVariant === 'Funded';
  const canRelease = isBuyer && stateVariant === 'Delivered';
  const canDispute = isBuyer && (stateVariant === 'Funded' || stateVariant === 'Delivered');
  const canViewDispute = Boolean(address) && stateVariant === 'Disputed';
  const canExpire = useMemo(() =>
    Boolean(address) && !deal.settled && ['Created', 'Funded', 'Delivered'].includes(stateVariant) && Number(deal.expires_at) <= currentTimeSec
  , [address, deal.settled, deal.expires_at, currentTimeSec, stateVariant]);

  const expiresAtLabel = useMemo(() =>
    new Date(Number(deal.expires_at) * 1000).toLocaleDateString()
  , [deal.expires_at]);

  const isExpired = useMemo(() =>
    Number(deal.expires_at) < currentTimeSec
  , [deal.expires_at, currentTimeSec]);

  const handleContractAction = async (action: string) => {
    setActionMessage(null);
    if (!contractsReady) {
      setActionMessage({ type: 'error', text: 'Contratos não configurados. Defina as variáveis VITE_* após o deploy.' });
      return;
    }
    onAction(action, deal.id);
    const verificarCarteira = iniciarVerificacaoCarteira();
    try {
      const signFn = async (xdr: string) => {
        verificarCarteira();
        const result = await signTransaction(xdr, {
          networkPassphrase: NETWORK_PASSPHRASE,
          accountToSign: address,
        });
        verificarCarteira();
        return { signedTxXdr: result.signedTxXdr };
      };

      switch (action) {
        case 'fund':
          await fundDeal(deal.id, signFn, address);
          break;
        case 'cancel':
          if (!canCancel) throw new Error('Cancelamento disponível apenas ao comprador do deal criado.');
          await cancelDeal(deal.id, signFn, address);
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
      onAction('done', deal.id);
    } catch (err) {
      console.error(`Ação ${action} falhou:`, err);
      setActionMessage({ type: 'error', text: `Falha na ação: ${err instanceof Error ? err.message : String(err)}` });
      onAction('failed', deal.id);
    }
  };

  const stateLabel = getStateLabel(deal.state);
  const stateBadgeClass = getStateBadgeClass(deal.state);

  return (
    <article
      className="card card-interactive p-5"
      role="region"
      aria-labelledby={`deal-${deal.id.slice(0, 16)}-title`}
      data-testid="deal-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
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
            <span className="text-sm font-mono" style={{ color: 'var(--text-tertiary)' }} aria-label={`ID do deal ${deal.id.slice(0, 16)}`}>
              {deal.id.slice(0, 16)}...
            </span>
            {isExpired && !deal.settled && (
              <span className="badge badge-error text-xs">Expirado</span>
            )}
            <button
              onClick={() => setExpanded(!expanded)}
              className="btn btn-ghost btn-sm text-xs"
              aria-expanded={expanded}
              aria-controls={`deal-${deal.id.slice(0, 16)}-details`}
            >
              {expanded ? 'Ocultar detalhes' : 'Ver detalhes'}
            </button>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="hint">Comprador</dt>
              <dd className="font-mono address-badge">{shortAddress(deal.buyer)}{isBuyer && ' (você)'}</dd>
            </div>
            <div>
              <dt className="hint">Vendedor</dt>
              <dd className="font-mono address-badge">{shortAddress(deal.seller)}{isSeller && ' (você)'}</dd>
            </div>
            <div>
              <dt className="hint">Valor</dt>
              <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                {metadata.status === 'ready' ? `${formatAmount(deal.amount, metadata.decimals)} (token do deal)` : `${deal.amount} unidades mínimas`}
              </dd>
              <dd className="hint">{metadata.status === 'ready' ? `Decimais consultados: ${metadata.decimals}.` : metadata.status === 'loading' ? 'Consultando decimais do token.' : `Decimais indisponíveis: ${metadata.error}`}</dd>
              {metadata.status === 'error' && (
                <dd><button type="button" className="btn btn-ghost btn-sm" onClick={retryDecimals}>Consultar decimais novamente</button></dd>
              )}
            </div>
            <div>
              <dt className="hint">Expira em</dt>
              <dd className="font-mono" style={{ color: isExpired && !deal.settled ? 'var(--color-danger)' : 'var(--text-primary)' }}>
                {expiresAtLabel}
                {isExpired && !deal.settled && ' (expirado)'}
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
              <div><dt className="hint">Tribunal</dt> <dd className="font-mono ml-1">{deal.court ? shortAddress(deal.court) : 'Não vinculado'}</dd></div>
              <div><dt className="hint">Liquidado</dt> <dd className="ml-1">{deal.settled ? 'Sim' : 'Não'}</dd></div>
              {deal.split_bps !== null && (
                <div><dt className="hint">Divisão</dt> <dd className="ml-1">{deal.split_bps / 100}%</dd></div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 shrink-0" role="group" aria-label="Ações do deal">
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
                  Financiando...
                </>
              ) : (
                'Financiar deal'
              )}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => handleContractAction('cancel')}
              disabled={isLoading}
              className={getActionButtonClass('danger')}
              aria-busy={isLoading}
            >
              {isLoading ? 'Cancelando...' : 'Cancelar deal'}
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
                  Registrando entrega...
                </>
              ) : (
                'Marcar como entregue'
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
                  Liberando...
                </>
              ) : (
                'Liberar fundos'
              )}
            </button>
          )}
          {canDispute && (
            <button
              onClick={() => handleContractAction('dispute')}
              disabled={isLoading}
              className={getActionButtonClass('warning')}
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Abrindo...
                </>
              ) : (
                'Abrir disputa'
              )}
            </button>
          )}
          {canViewDispute && (
            <button type="button" onClick={() => onAction('evidence', deal.id)} className={getActionButtonClass('secondary')}>
              Ver disputa
            </button>
          )}
          {canExpire && (
            <button
              onClick={() => handleContractAction('expire')}
              disabled={isLoading}
              className={getActionButtonClass('secondary')}
              aria-busy={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner" aria-hidden="true"></span>
                  Expirando...
                </>
              ) : (
                'Expirar deal'
              )}
            </button>
          )}
          {deal.settled && (
            <span className="badge badge-success text-center py-1.5" role="status" aria-live="polite">
              Liquidado
            </span>
          )}
          {!canFund && !canDeliver && !canRelease && !canDispute && !canViewDispute && !canExpire && !deal.settled && (
            <span className="badge badge-neutral text-center py-1.5" role="status" aria-live="polite">
              Aguardando
            </span>
          )}
          {actionMessage && (
            <p
              className={`alert alert-${actionMessage.type === 'error' ? 'error' : 'info'} text-xs`}
              role="alert"
            >
              {actionMessage.text}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}