import { useState, useEffect, lazy, Suspense, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DealCard } from '../components/DealCard';
import { ErrorBoundary } from '../components/ErrorBoundary';
import type { Deal } from '../types/contracts';
import { useWalletContext } from '../lib/stellar';
import { isContractsConfigured, invalidateDealsCache } from '../lib/contracts';
import { coverageMessage, discoverDeals, indexerEnabled, type IndexCoverage } from '../lib/indexer';

const DisputeFlow = lazy(() =>
  import('../components/DisputeFlow').then((module) => ({ default: module.DisputeFlow })),
);

function contarPorEstado(deals: Deal[], estado: 'Disputed' | 'Released'): number {
  return deals.filter((deal) => estado in deal.state).length;
}

function Metrica({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-xl border border-[#1f2a25] bg-[#111815] p-5">
      <p className="text-xs tracking-widest text-[#9ca3af]">{rotulo}</p>
      <p className="mt-2 text-3xl font-semibold text-white">{valor}</p>
    </div>
  );
}

export default function Painel() {
  const { address } = useWalletContext();
  const navigate = useNavigate();
  const [resultado, setResultado] = useState<{ address: string; deals: Deal[] | null; coverage: IndexCoverage | null; erro?: string } | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [disputeDeal, setDisputeDeal] = useState<Deal | null>(null);
  const [dealIdBusca, setDealIdBusca] = useState('');
  const contractsReady = isContractsConfigured();
  const atual = resultado?.address === address ? resultado : null;
  const deals = atual?.deals ?? [];
  const carregando = Boolean(address && contractsReady && !atual);

  useEffect(() => {
    let cancelado = false;

    async function carregar() {
      if (address && contractsReady) {
        try {
          const userDeals = await discoverDeals(address);
          if (!cancelado) setResultado({ address, ...userDeals });
        } catch (err) {
          console.error('Falha ao buscar deals:', err);
          if (!cancelado) setResultado({ address, deals: null, coverage: null, erro: err instanceof Error ? err.message : 'Erro de consulta' });
        }
      }
    }

    carregar();
    return () => {
      cancelado = true;
    };
  }, [address, contractsReady, tentativa]);

  const recarregar = () => {
    if (!address) return;
    invalidateDealsCache(address);
    setResultado(null);
    setTentativa((valor) => valor + 1);
  };

  const handleAction = (action: string, dealId: string) => {
    if (action === 'evidence') {
      setDisputeDeal(deals.find((deal) => deal.id === dealId) ?? null);
      return;
    }
    setLoadingAction(dealId);
    if (action === 'done') {
      recarregar();
      setLoadingAction(null);
    }
  };

  const handleDisputeAction = (action: string, data: { dealId: string }) => {
    setLoadingAction(data.dealId);
    if (action === 'done') {
      recarregar();
      setLoadingAction(null);
    }
  };

  const abrirDeal = (event: FormEvent) => {
    event.preventDefault();
    const id = dealIdBusca.trim();
    if (id) navigate(`/deals/${encodeURIComponent(id)}`);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10 px-6 py-10 text-[#e5e7eb]">
      <section>
        <p className="text-xs tracking-widest text-[#e5a00d]">SOROBAN · STELLAR</p>
        <h1 className="mt-3 text-4xl font-semibold text-white">Escrow com arbitragem</h1>
        <p className="mt-3 max-w-2xl text-[#9ca3af]">
          Escrow com arbitragem, consulta de recibos e reputação.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/novo"
            className="rounded-lg bg-[#e5a00d] px-5 py-2.5 font-medium text-black hover:brightness-110"
          >
            Criar escrow
          </Link>
          <Link
            to="/tribunal"
            className="rounded-lg border border-[#1f2a25] px-5 py-2.5 font-medium text-white hover:bg-[#111815]"
          >
            Ver tribunal
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metrica rotulo="MEUS DEALS CONSULTADOS" valor={atual?.deals ? String(deals.length) : '—'} />
        <Metrica rotulo="EM DISPUTA" valor={atual?.deals ? String(contarPorEstado(deals, 'Disputed')) : '—'} />
        <Metrica rotulo="LIBERADOS" valor={atual?.deals ? String(contarPorEstado(deals, 'Released')) : '—'} />
        <Metrica rotulo="TAXA EFETIVA" valor="—" />
      </section>

      <section aria-labelledby="meus-escrows" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="meus-escrows" className="text-xl font-semibold text-white">
            Meus escrows
          </h2>
          <span className="text-sm text-[#9ca3af]" aria-live="polite">
            {atual?.deals ? `${deals.length} encontrados` : '—'}
          </span>
        </div>

        <ErrorBoundary>
          {!address ? (
            <p className="rounded-xl border border-[#1f2a25] bg-[#111815] p-8 text-center text-[#9ca3af]">
              Conecte uma carteira para ver seus escrows.
            </p>
          ) : carregando ? (
            <p role="status" className="p-8 text-center text-[#9ca3af]">
              Carregando escrows...
            </p>
          ) : !contractsReady || !atual?.deals ? (
            <div role="alert" className="rounded-xl border border-[#1f2a25] bg-[#111815] p-8 text-center text-[#e5a00d]">
              {!contractsReady ? 'Contratos não configurados.' : 'Não foi possível consultar os escrows.'}
              {contractsReady && indexerEnabled() && <p>Índice/RPC: {atual?.erro}. Verifique rede, contratos, cobertura e serviço do indexador; corrija e tente novamente. Também é possível abrir um deal por ID.</p>}
              {contractsReady && <button type="button" onClick={recarregar}>Tentar novamente</button>}
            </div>
          ) : deals.length === 0 ? (
            <p className="rounded-xl border border-[#1f2a25] bg-[#111815] p-8 text-center text-[#9ca3af]">
              {indexerEnabled() ? 'Nenhum escrow encontrado na cobertura consultada.' : 'Nenhum escrow ainda. Crie o primeiro em Novo escrow.'}
            </p>
          ) : (
            <div className="space-y-4" role="list" aria-label="Meus escrows">
              {deals.map((deal) => (
                <DealCard
                  key={deal.id}
                  deal={deal}
                  address={address}
                  isBuyer={deal.buyer === address}
                  isSeller={deal.seller === address}
                  onAction={handleAction}
                  loadingAction={loadingAction}
                />
              ))}
            </div>
          )}
        </ErrorBoundary>
        <p className="text-xs text-[#9ca3af]">{indexerEnabled()
          ? atual?.coverage ? coverageMessage(atual.coverage) : 'A cobertura do índice ainda não foi confirmada.'
          : 'A lista depende do histórico de eventos disponível no RPC e pode não incluir deals antigos.'} A taxa efetiva depende da configuração do contrato.</p>
      </section>

      <section className="rounded-xl border border-[#1f2a25] bg-[#111815] p-6">
        <h2 className="text-lg font-semibold text-white">Abrir deal por ID</h2>
        <form onSubmit={abrirDeal} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label htmlFor="deal-id" className="sr-only">
            ID do deal
          </label>
          <input
            id="deal-id"
            value={dealIdBusca}
            onChange={(e) => setDealIdBusca(e.target.value)}
            placeholder="ID do deal (hex de 32 bytes)"
            className="flex-1 rounded-lg border border-[#1f2a25] bg-[#0b0f0d] px-4 py-2.5 text-white placeholder:text-[#6b7280]"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#e5a00d] px-5 py-2.5 font-medium text-black hover:brightness-110"
          >
            Abrir
          </button>
        </form>
      </section>

      {disputeDeal && (
        <Suspense fallback={null}>
          <DisputeFlow
            deal={disputeDeal}
            onClose={() => setDisputeDeal(null)}
            onAction={handleDisputeAction}
            loadingAction={loadingAction}
          />
        </Suspense>
      )}
    </div>
  );
}
