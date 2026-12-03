import { useState, useEffect, useRef, lazy, Suspense, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DealCard } from '../components/DealCard';
import { ErrorBoundary } from '../components/ErrorBoundary';
import type { Deal } from '../types/contracts';
import { useWalletContext } from '../lib/stellar';
import { getDeal, getEscrowConfiguration, isContractsConfigured, invalidateDealsCache, type EscrowConfiguration } from '../lib/contracts';
import { coverageMessage, discoverDeals, indexerEnabled, type IndexCoverage } from '../lib/indexer';

const DisputeFlow = lazy(() =>
  import('../components/DisputeFlow').then((module) => ({ default: module.DisputeFlow })),
);

function contarPorEstado(deals: Deal[], estado: 'Disputed' | 'Released'): number {
  return deals.filter((deal) => estado in deal.state).length;
}

function formatarTaxa(feeBps: number): string {
  return `${(feeBps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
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
  const [acoesPendentes, setAcoesPendentes] = useState<Record<string, number>>({});
  const pendentesRef = useRef<Record<string, number>>({});
  const [errosAtualizacao, setErrosAtualizacao] = useState<Record<string, { address: string; dealId: string }>>({});
  const [errosDescoberta, setErrosDescoberta] = useState<Record<string, string>>({});
  const versoesAtualizacao = useRef<Record<string, number>>({});
  const versoesDescoberta = useRef<Record<string, number>>({});
  const [disputa, setDisputa] = useState<{ deal: Deal; address: string; iniciou: boolean } | null>(null);
  const [dealIdBusca, setDealIdBusca] = useState('');
  const [configuracao, setConfiguracao] = useState<EscrowConfiguration | null>(null);
  const [carregandoConfiguracao, setCarregandoConfiguracao] = useState(() => isContractsConfigured());
  const [erroConfiguracao, setErroConfiguracao] = useState<string | null>(null);
  const contractsReady = isContractsConfigured();
  const atual = resultado?.address === address ? resultado : null;
  const deals = atual?.deals ?? [];
  const carregando = Boolean(address && contractsReady && !atual);

  useEffect(() => {
    let cancelado = false;
    if (!contractsReady) {
      setConfiguracao(null);
      setCarregandoConfiguracao(false);
      setErroConfiguracao(null);
      return () => { cancelado = true; };
    }

    setCarregandoConfiguracao(true);
    setErroConfiguracao(null);
    getEscrowConfiguration()
      .then((resultado) => {
        if (!cancelado) setConfiguracao(resultado);
      })
      .catch((err) => {
        if (!cancelado) {
          setConfiguracao(null);
          setErroConfiguracao(err instanceof Error ? err.message : 'Erro de consulta');
        }
      })
      .finally(() => {
        if (!cancelado) setCarregandoConfiguracao(false);
      });
    return () => { cancelado = true; };
  }, [contractsReady]);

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

  const atualizarDeal = async (dealId: string) => {
    if (!address) return;
    const chave = `${address}:${dealId}`;
    if (pendentesRef.current[chave]) return;
    const versao = (versoesAtualizacao.current[chave] ?? 0) + 1;
    versoesAtualizacao.current[chave] = versao;
    invalidateDealsCache(address);
    try {
      const atualizado = await getDeal(dealId);
      if (!atualizado || atualizado.id !== dealId) throw new Error('Deal indisponível');
      if (versoesAtualizacao.current[chave] !== versao) return;
      versoesAtualizacao.current[chave]++;
      setResultado((anterior) => anterior?.address === address && anterior.deals
        ? { ...anterior, deals: anterior.deals.map((deal) => deal.id === dealId ? atualizado : deal) }
        : anterior);
      setErrosAtualizacao((anteriores) => {
        const proximos = { ...anteriores };
        delete proximos[chave];
        return proximos;
      });
    } catch (err) {
      if (versoesAtualizacao.current[chave] !== versao) return;
      console.error('Falha ao atualizar deal:', err);
      setErrosAtualizacao((anteriores) => ({ ...anteriores, [chave]: { address, dealId } }));
    }
  };

  const alterarPendentes = (carteira: string, dealId: string, delta: number) => {
    const chave = `${carteira}:${dealId}`;
    const quantidade = Math.max(0, (pendentesRef.current[chave] ?? 0) + delta);
    const proximos = { ...pendentesRef.current };
    if (quantidade) proximos[chave] = quantidade;
    else delete proximos[chave];
    pendentesRef.current = proximos;
    setAcoesPendentes(proximos);
  };

  // Atualiza a lista sem desmontar cards ou sobrescrever ações e reconciliações recentes.
  const atualizarDescoberta = async (carteira: string, dealReconciliado?: string) => {
    const versao = (versoesDescoberta.current[carteira] ?? 0) + 1;
    versoesDescoberta.current[carteira] = versao;
    const versoesNoInicio = { ...versoesAtualizacao.current };
    try {
      const descoberta = await discoverDeals(carteira);
      if (versoesDescoberta.current[carteira] !== versao) return;
      setErrosDescoberta((anteriores) => {
        const proximos = { ...anteriores };
        delete proximos[carteira];
        return proximos;
      });
      setResultado((anterior) => {
        if (anterior?.address !== carteira || !anterior.deals) return anterior;
        const ids = new Set(anterior.deals.map((deal) => deal.id));
        const encontrados = new Map(descoberta.deals.map((deal) => [deal.id, deal]));
        const existentes = anterior.deals.map((deal) => {
          const chave = `${carteira}:${deal.id}`;
          return deal.id !== dealReconciliado && !pendentesRef.current[chave]
            && versoesAtualizacao.current[chave] === versoesNoInicio[chave]
            ? encontrados.get(deal.id) ?? deal : deal;
        });
        return { ...anterior, coverage: descoberta.coverage, deals: [...existentes, ...descoberta.deals.filter((deal) => !ids.has(deal.id))] };
      });
    } catch (err) {
      console.error('Falha ao buscar deals:', err);
      // Não ocultar os cards existentes se a atualização da lista falhar.
      if (versoesDescoberta.current[carteira] === versao) {
        setErrosDescoberta((anteriores) => ({ ...anteriores, [carteira]: err instanceof Error ? err.message : 'Erro de consulta' }));
      }
    }
  };

  const handleAction = (action: string, dealId: string) => {
    if (action === 'evidence') {
      const deal = deals.find((item) => item.id === dealId);
      if (deal && address) setDisputa({ deal, address, iniciou: false });
      return;
    }
    if (action === 'done' || action === 'failed') {
      if (address) alterarPendentes(address, dealId, -1);
      if (address && !pendentesRef.current[`${address}:${dealId}`]) void atualizarDeal(dealId);
      return;
    }
    if (address) {
      const chave = `${address}:${dealId}`;
      versoesAtualizacao.current[chave] = (versoesAtualizacao.current[chave] ?? 0) + 1;
    }
    if (address) alterarPendentes(address, dealId, 1);
  };

  const handleDisputeAction = (action: string, data: { dealId: string }) => {
    if (!disputa) return;
    if (action === 'done') {
      if (disputa.iniciou) {
        disputa.iniciou = false;
        alterarPendentes(disputa.address, data.dealId, -1);
      }
      invalidateDealsCache(disputa.address);
      if (!pendentesRef.current[`${disputa.address}:${data.dealId}`]) void atualizarDeal(data.dealId);
      void atualizarDescoberta(disputa.address, data.dealId);
    } else {
      disputa.iniciou = true;
      const chave = `${disputa.address}:${data.dealId}`;
      versoesAtualizacao.current[chave] = (versoesAtualizacao.current[chave] ?? 0) + 1;
      alterarPendentes(disputa.address, data.dealId, 1);
    }
  };

  const abrirDeal = (event: FormEvent) => {
    event.preventDefault();
    const id = dealIdBusca.trim();
    if (id) navigate(`/deals/${encodeURIComponent(id)}`);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-6 pb-10 pt-4 text-[#e5e7eb]">
      <section className="hero-grid rounded-2xl border border-[#26332b] bg-[#111815] p-6 sm:p-8">
        <div>
          <p className="text-xs tracking-widest text-[#e5a00d]">SOROBAN · STELLAR</p>
          <h1 className="mt-3 text-4xl font-semibold text-white">Escrow com arbitragem</h1>
          <p className="mt-3 max-w-2xl text-[#9ca3af]">
            O comprador deposita, o vendedor confirma a entrega e o comprador libera o pagamento.
            Se houver disputa, um árbitro decide a divisão. Consulte seus deals, recibos e reputação on-chain.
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
          <ol className="mt-6 grid grid-cols-2 gap-2 text-xs lg:grid-cols-4" aria-label="Fluxo do escrow">
            {['create_deal', 'fund', 'mark_delivered', 'release'].map((acao, indice) => (
              <li key={acao} className="rounded-lg border border-[#26332b] bg-[#0b100d] px-3 py-2 text-[#a9b5ad]">
                <span className="mr-2 font-semibold text-[#e5a00d]">{String(indice + 1).padStart(2, '0')}</span>
                <code>{acao}</code>
              </li>
            ))}
          </ol>
        </div>
        <div className="hero-illustration" aria-hidden="true">
          <svg viewBox="0 0 180 180" role="presentation">
            <path d="M86 154V42" fill="none" stroke="#1f6b3a" strokeWidth="20" strokeLinecap="round" />
            <path d="M86 112H55c-13 0-21-8-21-21V72" fill="none" stroke="#1f6b3a" strokeWidth="18" strokeLinecap="round" />
            <path d="M86 82h29c13 0 21-8 21-21V50" fill="none" stroke="#1f6b3a" strokeWidth="18" strokeLinecap="round" />
            <circle cx="55" cy="112" r="8" fill="#e5a00d" />
            <circle cx="115" cy="82" r="8" fill="#e5a00d" />
          </svg>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Metrica rotulo="MEUS DEALS CONSULTADOS" valor={atual?.deals ? String(deals.length) : '—'} />
        <Metrica rotulo="MEUS DEALS EM DISPUTA" valor={atual?.deals ? String(contarPorEstado(deals, 'Disputed')) : '—'} />
        <Metrica rotulo="EM ANDAMENTO" valor={atual?.deals ? String(deals.filter((deal) => !deal.settled).length) : '—'} />
        <Metrica rotulo="TAXA EFETIVA" valor={configuracao ? formatarTaxa(configuracao.feeBps) : '—'} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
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
                  loadingAction={acoesPendentes[`${address}:${deal.id}`] ? deal.id : null}
                />
              ))}
            </div>
          )}
        </ErrorBoundary>
        {Object.values(errosAtualizacao).filter((erro) => erro.address === address).map((erro) => (
          <p role="alert" key={erro.dealId}>
            Não foi possível atualizar o deal {erro.dealId}; o estado exibido pode estar desatualizado.{' '}
            <button type="button" disabled={Boolean(acoesPendentes[`${erro.address}:${erro.dealId}`])} onClick={() => void atualizarDeal(erro.dealId)}>Tentar atualizar deal</button>
          </p>
        ))}
        {address && errosDescoberta[address] && (
          <p role="alert">
            Não foi possível atualizar a lista de escrows: {errosDescoberta[address]}.{' '}
            <button type="button" onClick={() => void atualizarDescoberta(address)}>Tentar atualizar lista</button>
          </p>
        )}
        <p className="text-xs text-[#9ca3af]">{indexerEnabled()
          ? atual?.coverage ? coverageMessage(atual.coverage) : 'A cobertura do índice ainda não foi confirmada.'
          : 'A lista depende do histórico de eventos disponível no RPC e pode não incluir deals antigos.'} A taxa efetiva depende da configuração do contrato.</p>
      </section>

      <aside className="space-y-4">
        <section className="rounded-xl border border-[#26332b] bg-[#111815] p-6">
          <h2 className="text-lg font-semibold text-white">Abrir deal por ID</h2>
          <form onSubmit={abrirDeal} className="mt-4 flex flex-col gap-3">
            <label htmlFor="deal-id" className="text-sm text-[#a9b5ad]">
              ID do deal
            </label>
            <input
              id="deal-id"
              value={dealIdBusca}
              onChange={(e) => setDealIdBusca(e.target.value)}
              placeholder="Hex de 32 bytes"
              className="w-full rounded-lg border border-[#26332b] bg-[#0b100d] px-4 py-2.5 text-white placeholder:text-[#6b7280]"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#e5a00d] px-5 py-2.5 font-medium text-black hover:brightness-110"
            >
              Abrir deal
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-[#26332b] bg-[#111815] p-6">
          <h2 className="text-lg font-semibold text-white">Estado da configuração</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-[#9ca3af]">Endereços dos contratos</dt>
              <dd className={contractsReady ? 'text-emerald-400' : 'text-[#e5a00d]'}>
                {contractsReady ? 'configurados' : 'não configurados'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#9ca3af]">Wiring travado</dt>
              <dd className="text-white">
                {carregandoConfiguracao ? 'consultando' : configuracao ? (configuracao.wiringLocked ? 'sim' : 'não') : 'indisponível'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#9ca3af]">Contrato pausado</dt>
              <dd className="text-white">
                {carregandoConfiguracao ? 'consultando' : configuracao ? (configuracao.paused ? 'sim' : 'não') : 'indisponível'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#9ca3af]">Tokens permitidos</dt>
              <dd className="text-white">{configuracao ? configuracao.allowedTokenCount : '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#9ca3af]">Fonte de descoberta</dt>
              <dd className="text-white">{indexerEnabled() ? 'indexador' : 'RPC'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#9ca3af]">Taxa efetiva</dt>
              <dd className="text-white">{configuracao ? formatarTaxa(configuracao.feeBps) : '—'}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-[#9ca3af]">
            A taxa e os estados do contrato são consultados on-chain; valores indisponíveis não são presumidos.
          </p>
          {erroConfiguracao && (
            <p role="alert" className="mt-3 text-xs text-[#fca5a5]">
              Não foi possível consultar a configuração on-chain: {erroConfiguracao}. Verifique se os contratos foram atualizados.
            </p>
          )}
        </section>
      </aside>
      </div>

      {disputa && disputa.address === address && (
        <Suspense fallback={null}>
          <DisputeFlow
            deal={disputa.deal}
            onClose={() => setDisputa(null)}
            onAction={handleDisputeAction}
            loadingAction={acoesPendentes[`${address}:${disputa.deal.id}`] ? disputa.deal.id : null}
          />
        </Suspense>
      )}
    </div>
  );
}
