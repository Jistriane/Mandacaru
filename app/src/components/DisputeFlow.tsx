import { useState, useEffect, useRef, useCallback } from 'react';
import type { Deal, Case } from '../types/contracts';
import { isContractsConfigured, submitEvidence, rule, expireDispute, getCaseIdByDealId, getCase, getLedgerTime } from '../lib/contracts';
import { useWalletContext } from '../lib/stellar';
import { NETWORK_PASSPHRASE } from '../lib/network';
import { coverageMessage, discoverCaseByDeal, indexerEnabled, type IndexCoverage } from '../lib/indexer';
import { useWalletChangeGuard } from '../lib/useWalletChangeGuard';

interface DisputeFlowProps {
  deal: Deal;
  caseId?: number;
  onClose: () => void;
  onAction: (action: string, data: { dealId: string }) => void;
  loadingAction?: string | null;
}

type Snapshot = { id: number; caso: Case; time: number; index?: { coverage: IndexCoverage; rpcLedger: number } };

function permissions(snapshot: Snapshot, address: string | null) {
  const { caso, time } = snapshot;
  const end = Number(caso.evidence_window_end);
  const deadline = Number(caso.dispute_deadline);
  const open = caso.status === 'Open';
  return {
    evidence: Boolean(address && open && (address === caso.buyer || address === caso.seller) && time <= end),
    ruling: Boolean(address && open && address === caso.arbiter && time > end && time <= deadline),
    expiry: Boolean(address && open && time > deadline),
  };
}

export function DisputeFlow({ deal, caseId: explicitId, onClose, onAction, loadingAction }: DisputeFlowProps) {
  const { address, signTransaction } = useWalletContext();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [evidenceHash, setEvidenceHash] = useState('');
  const [splitBps, setSplitBps] = useState(5000);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const requestVersion = useRef(0);
  const actionPending = useRef(false);
  const contractsReady = isContractsConfigured();
  const isLoading = busy || loadingAction === deal.id;
  const iniciarVerificacaoCarteira = useWalletChangeGuard(address);

  const readSnapshot = useCallback(async (): Promise<Snapshot> => {
    let id: number;
    let caso: Case | null;
    let time: number;
    let index: Snapshot['index'];
    if (explicitId === undefined && indexerEnabled()) {
      try {
        const result = await discoverCaseByDeal(deal.id);
        id = result.id;
        caso = result.value;
        index = { coverage: result.coverage, rpcLedger: result.rpcLedger };
        time = await getLedgerTime();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'erro de consulta';
        throw new Error(`Falha no índice/RPC: ${message}${message.includes('Consulte pelo ID no Tribunal') ? '' : '. Consulte pelo ID no Tribunal.'}`);
      }
    } else {
      const found = explicitId ?? await getCaseIdByDealId(deal.id);
      if (found === null) throw new Error('ID do caso não encontrado no histórico disponível. Consulte pelo ID no Tribunal.');
      id = found;
      [caso, time] = await Promise.all([getCase(id), getLedgerTime()]);
    }
    if (!caso) throw new Error('Caso não encontrado.');
    if (caso.deal_id.toLowerCase() !== deal.id.toLowerCase()) throw new Error('O caso não corresponde ao deal.');
    if (![caso.evidence_window_end, caso.dispute_deadline].every(v => /^\d+$/.test(v) && Number.isSafeInteger(Number(v)))) {
      throw new Error('Prazos do caso inválidos.');
    }
    return { id, caso, time, index };
  }, [deal.id, explicitId]);

  useEffect(() => {
    let active = true;
    if (!contractsReady) return;
    const versionRef = requestVersion;
    const refresh = () => {
      if (actionPending.current) return;
      const version = ++versionRef.current;
      readSnapshot().then(value => {
        if (active && version === versionRef.current) { setSnapshot(value); setError(null); }
      }).catch(err => {
        if (active && version === versionRef.current) { setSnapshot(null); setError(`Falha ao consultar caso: ${(err as Error).message}`); }
      });
    };
    refresh();
    const interval = setInterval(refresh, 15000);
    return () => { active = false; versionRef.current++; clearInterval(interval); };
  }, [contractsReady, readSnapshot]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    modalRef.current?.focus();
    const keydown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); previous?.focus(); };
  }, [onClose]);

  const act = async (action: 'evidence' | 'ruling' | 'expiry') => {
    if (!address || isLoading || actionPending.current) return;
    if (action === 'evidence' && !/^(0x)?[0-9a-fA-F]{64}$/.test(evidenceHash)) {
      setError('Informe um hash hexadecimal de 32 bytes.');
      return;
    }
    actionPending.current = true;
    requestVersion.current++;
    setBusy(true);
    setError(null);
    const verificarCarteira = iniciarVerificacaoCarteira();
    let submitted = false;
    try {
      const fresh = await readSnapshot().catch(err => {
        verificarCarteira();
        setSnapshot(null);
        throw err;
      });
      verificarCarteira();
      setSnapshot(fresh);
      if (!permissions(fresh, address)[action]) throw new Error('Ação indisponível para esta carteira ou neste prazo.');
      const signFn = async (xdr: string) => {
        verificarCarteira();
        const result = await signTransaction(xdr, { networkPassphrase: NETWORK_PASSPHRASE, accountToSign: address });
        verificarCarteira();
        return { signedTxXdr: result.signedTxXdr };
      };
      onAction(action === 'evidence' ? 'submit_evidence' : action === 'ruling' ? 'rule' : 'expire_dispute', { dealId: deal.id });
      if (action === 'evidence') {
        await submitEvidence(fresh.id, evidenceHash, signFn, address);
        setEvidenceHash('');
      } else if (action === 'ruling') {
        await rule(fresh.id, splitBps, signFn, address);
      } else {
        await expireDispute(fresh.id, signFn, address);
      }
      submitted = true;
      // Do not assume the post-transaction status; read it again.
      setSnapshot(null);
      setSnapshot(await readSnapshot());
    } catch (err) {
      setError(`${submitted ? 'Transação confirmada, mas falhou a atualização do caso' : 'Falha na ação'}: ${(err as Error).message}`);
    } finally {
      actionPending.current = false;
      setBusy(false);
      onAction('done', { dealId: deal.id });
    }
  };

  const allowed = snapshot ? permissions(snapshot, address) : { evidence: false, ruling: false, expiry: false };
  const date = (seconds: string) => new Date(Number(seconds) * 1000).toLocaleString();
  return (
    <div className="modal-overlay" role="presentation">
      <div ref={modalRef} tabIndex={-1} className="modal-content" role="dialog" aria-modal="true" aria-labelledby="dispute-modal-title">
        <div className="flex items-center justify-between mb-4">
          <h2 id="dispute-modal-title" className="text-xl font-semibold">Disputa: {deal.id.slice(0, 16)}...</h2>
          <button onClick={onClose} className="btn btn-ghost btn-sm" aria-label="Fechar modal de disputa">×</button>
        </div>
        <dl className="grid grid-cols-2 gap-2 mb-4">
          <dt>ID do deal</dt><dd className="font-mono">{deal.id.slice(0, 16)}...</dd>
          <dt>Valor bruto (unidades mínimas)</dt><dd>{deal.amount}</dd>
          <dt>Comprador</dt><dd className="font-mono">{deal.buyer}</dd>
          <dt>Vendedor</dt><dd className="font-mono">{deal.seller}</dd>
          {snapshot && <>
            <dt>ID do caso</dt><dd>{snapshot.id}</dd>
            <dt>Árbitro designado</dt><dd className="font-mono">{snapshot.caso.arbiter}</dd>
            <dt>Status</dt><dd>{snapshot.caso.status === 'Open' ? 'Aberto' : 'Decidido'}</dd>
            <dt>Fim da janela de evidências</dt><dd>{date(snapshot.caso.evidence_window_end)}</dd>
            <dt>Prazo final da disputa</dt><dd>{date(snapshot.caso.dispute_deadline)}</dd>
            {snapshot.caso.split_bps !== null && <><dt>Parcela do vendedor</dt><dd>{snapshot.caso.split_bps} bps</dd></>}
          </>}
        </dl>
        {(error || !contractsReady) && <div role="alert" className="alert alert-error mb-4">{error || 'Contratos não configurados.'}</div>}
        {!snapshot && !error && contractsReady && <p role="status">Consultando caso e ledger...</p>}
        {snapshot && <>
          {snapshot.index && <p className="hint mb-4">
            {coverageMessage(snapshot.index.coverage)}
            {snapshot.index.coverage.coveredThrough < snapshot.index.rpcLedger &&
              ` Índice atrasado: RPC no ledger ${snapshot.index.rpcLedger}.`}
          </p>}
          <p className="hint mb-4">Evidências: comprador ou vendedor até o fim da janela, inclusive. Decisão: apenas o árbitro designado, após a janela e até o prazo final, inclusive. Após o prazo, qualquer carteira conectada pode expirar o caso; a decisão é de 0 bps para o vendedor.</p>
          <p className="hint mb-4">Horário do último ledger consultado: {date(String(snapshot.time))}. O ledger pode avançar antes da transação ser executada.</p>
          <p className="hint mb-4">A divisão incide sobre o valor após a taxa do contrato, com truncamento inteiro; o restante líquido vai ao comprador. A taxa efetiva não está disponível nesta consulta.</p>
          {snapshot.caso.status === 'Ruled' && <p role="status">Disputa decidida.</p>}
          {allowed.evidence && <div className="space-y-4">
            <label htmlFor="evidence-hash" className="label">Hash da evidência</label>
            <input id="evidence-hash" value={evidenceHash} onChange={e => setEvidenceHash(e.target.value)} placeholder="0x... (64 caracteres hexadecimais)" className="input-field" />
            <p className="hint">Hash hexadecimal de 32 bytes; o conteúdo permanece fora da rede.</p>
            <button onClick={() => act('evidence')} disabled={isLoading || !evidenceHash} className="btn btn-primary w-full">{isLoading ? 'Enviando...' : 'Enviar evidência'}</button>
          </div>}
          {allowed.ruling && <div className="space-y-4">
            <label htmlFor="split-slider" className="label">Parcela do vendedor sobre o líquido: {splitBps / 100}% ({splitBps} bps)</label>
            <input id="split-slider" type="range" min="0" max="10000" step="1" value={splitBps} onChange={e => setSplitBps(Number(e.target.value))} className="w-full" />
            <button onClick={() => act('ruling')} disabled={isLoading} className="btn btn-warning w-full">{isLoading ? 'Decidindo...' : 'Enviar decisão'}</button>
          </div>}
          {allowed.expiry && <button onClick={() => act('expiry')} disabled={isLoading} className="btn btn-warning w-full">{isLoading ? 'Expirando...' : 'Expirar disputa'}</button>}
          {snapshot.caso.status === 'Open' && !allowed.evidence && !allowed.ruling && !allowed.expiry && <p role="status">Nenhuma ação disponível para esta carteira neste momento.</p>}
        </>}
      </div>
    </div>
  );
}
