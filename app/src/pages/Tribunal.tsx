import { useEffect, useState, type FormEvent } from 'react'
import { getArbiterCourtConfiguration, getCase, getDeal, isContractsConfigured, type ArbiterCourtConfiguration } from '../lib/contracts'
import { CONTRACTS, shortAddress, type Case, type Deal } from '../types/contracts'
import { DisputeFlow } from '../components/DisputeFlow'
import { coverageMessage, discoverCases, indexerEnabled, type IndexCoverage } from '../lib/indexer'

// Limite de varredura: o contrato não expõe contagem nem listagem de casos.
const MAX_CASOS_VARRIDOS = 50

interface CardMetrica {
  rotulo: string
  valor: string
  legenda?: string
}

function formatarJanela(segundos: number): string {
  if (segundos % 3600 === 0) return `${segundos / 3600} h`
  if (segundos % 60 === 0) return `${segundos / 60} min`
  return `${segundos} s`
}

async function carregarCasos(): Promise<{ casos: { id: number; value: Case }[]; interrompida: boolean; coverage: IndexCoverage | null }> {
  if (indexerEnabled()) {
    const result = await discoverCases()
    return { casos: result.cases, interrompida: false, coverage: result.coverage }
  }
  const casos: { id: number; value: Case }[] = []
  for (let id = 0; id < MAX_CASOS_VARRIDOS; id++) {
    try {
      const caso = await getCase(id)
      if (!caso) return { casos, interrompida: true, coverage: null }
      casos.push({ id, value: caso })
    } catch {
      return { casos, interrompida: true, coverage: null }
    }
  }
  return { casos, interrompida: false, coverage: null }
}

export default function Tribunal() {
  const [casos, setCasos] = useState<{ id: number; value: Case }[]>([])
  const [coverage, setCoverage] = useState<IndexCoverage | null>(null)
  const [tentativa, setTentativa] = useState(0)
  const [carregando, setCarregando] = useState(() => isContractsConfigured())
  const [erro, setErro] = useState<string | null>(null)
  const [configuracao, setConfiguracao] = useState<ArbiterCourtConfiguration | null>(null)
  const [carregandoConfiguracao, setCarregandoConfiguracao] = useState(() => isContractsConfigured())
  const [erroConfiguracao, setErroConfiguracao] = useState<string | null>(null)
  const [idBusca, setIdBusca] = useState('')
  const [selecionado, setSelecionado] = useState<{ id: number; deal: Deal } | null>(null)
  const [erroAbertura, setErroAbertura] = useState<string | null>(null)
  const [abrindo, setAbrindo] = useState(false)

  const abrirCaso = async (id: number) => {
    setAbrindo(true)
    setErroAbertura(null)
    try {
      const caso = await getCase(id)
      if (!caso) throw new Error('Caso não encontrado.')
      const deal = await getDeal(caso.deal_id)
      if (!deal) throw new Error('Deal do caso não encontrado.')
      setSelecionado({ id, deal })
    } catch (err) {
      setErroAbertura(`Não foi possível abrir o caso: ${(err as Error).message}`)
    } finally {
      setAbrindo(false)
    }
  }

  const buscarCaso = (event: FormEvent) => {
    event.preventDefault()
    const id = Number(idBusca)
    if (!/^\d+$/.test(idBusca) || !Number.isSafeInteger(id) || id < 0) {
      setErroAbertura('Informe um ID de caso inteiro não negativo.')
      return
    }
    abrirCaso(id)
  }

  useEffect(() => {
    let ativo = true
    if (!isContractsConfigured()) return () => { ativo = false }
    getArbiterCourtConfiguration()
      .then((resultado) => {
        if (ativo) setConfiguracao(resultado)
      })
      .catch((err) => {
        if (!ativo) return
        setConfiguracao(null)
        setErroConfiguracao(err instanceof Error ? err.message : 'Erro de consulta')
      })
      .finally(() => {
        if (ativo) setCarregandoConfiguracao(false)
      })

    carregarCasos()
      .then((resultado) => {
        if (!ativo) return
        setCasos(resultado.casos)
        setCoverage(resultado.coverage)
        setErro(resultado.interrompida ? 'Consulta interrompida: não foi possível distinguir o fim da lista de uma falha de leitura.' : null)
      })
      .catch((err) => {
        if (!ativo) return
        setCasos([])
        setCoverage(null)
        setErro(indexerEnabled()
          ? `Falha no índice/RPC: ${err instanceof Error ? err.message : 'erro de consulta'}. Verifique rede, contratos, cobertura e serviço do indexador; corrija e tente novamente. Ou consulte um caso por ID.`
          : 'Não foi possível ler os casos on-chain.')
      })
      .finally(() => ativo && setCarregando(false))
    return () => {
      ativo = false
    }
  }, [tentativa])

  const recarregar = () => {
    setCarregando(true)
    setCasos([])
    setCoverage(null)
    setErro(null)
    setConfiguracao(null)
    setCarregandoConfiguracao(true)
    setErroConfiguracao(null)
    setTentativa((valor) => valor + 1)
  }
  const abertos = casos.filter((c) => c.value.status === 'Open').length
  const metricas: CardMetrica[] = [
    { rotulo: 'CASOS CONSULTADOS', valor: carregando || !isContractsConfigured() || (erro && !casos.length) ? '—' : String(casos.length) },
    { rotulo: 'ABERTOS CONSULTADOS', valor: carregando || !isContractsConfigured() || (erro && !casos.length) ? '—' : String(abertos) },
    { rotulo: 'ÁRBITROS', valor: configuracao ? String(configuracao.arbiters.length) : '—', legenda: configuracao ? 'cadastrados' : 'indisponível' },
    { rotulo: 'JANELA DE EVIDÊNCIAS', valor: configuracao ? formatarJanela(configuracao.evidenceWindowSecs) : '—', legenda: configuracao ? 'configurada no contrato' : 'indisponível' },
  ]

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-xs tracking-widest text-[#e5a00d]">ARBITER_COURT</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">Tribunal</h1>
        <p className="mt-2 text-sm text-[#9ca3af]">
          Consulte disputas e decisões registradas. As métricas refletem apenas os casos retornados
          pela fonte configurada; dados sem getter no contrato permanecem indisponíveis.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {metricas.map((m, indice) => (
          <div
            key={m.rotulo}
            className={`rounded-xl border border-[#26332b] border-l-2 bg-[#111815] p-5 ${
              indice === 1 ? 'border-l-emerald-500' : 'border-l-[#e5a00d]'
            }`}
          >
            <p className="text-xs tracking-wider text-[#9ca3af]">{m.rotulo}</p>
            <p className="mt-2 text-2xl font-semibold text-white">{m.valor}</p>
            {m.legenda && <p className="mt-1 text-xs text-[#6b7280]">{m.legenda}</p>}
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.75fr)]">
      <section className="rounded-xl border border-[#1f2a25] bg-[#111815] p-5">
        <h2 className="text-lg font-semibold text-white">Casos do tribunal</h2>
        <p className="mt-2 text-xs text-[#9ca3af]">{indexerEnabled()
          ? coverage ? coverageMessage(coverage) : 'A cobertura do índice ainda não foi confirmada.'
          : 'Consulta limitada aos primeiros 50 IDs. Uma leitura indisponível pode interromper a busca.'}</p>
        <form onSubmit={buscarCaso} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="case-id" className="block text-sm text-[#a9b5ad]">ID do caso</label>
            <input
              id="case-id"
              value={idBusca}
              onChange={(e) => setIdBusca(e.target.value)}
              className="input-field mt-2"
              inputMode="numeric"
            />
          </div>
          <button type="submit" disabled={abrindo || !isContractsConfigured()} className="btn btn-secondary">Consultar caso</button>
        </form>
        {erroAbertura && <p role="alert">{erroAbertura}</p>}
        {carregando && <p className="mt-3 text-sm text-[#9ca3af]">Carregando casos...</p>}
        {!isContractsConfigured() && <p className="mt-3 text-sm text-[#f97316]">Contratos não configurados.</p>}
        {!carregando && erro && <div role="alert" className="mt-3 text-sm text-[#f97316]">{erro} <button type="button" onClick={recarregar}>Tentar novamente</button></div>}
        {!carregando && !erro && isContractsConfigured() && casos.length === 0 && (
          <p className="mt-3 text-sm text-[#9ca3af]">Nenhum caso retornado pela consulta.</p>
        )}
        {!carregando && casos.length > 0 && (
          <ul className="mt-3 divide-y divide-[#1f2a25]">
            {casos.map(({ id, value: c }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span className="font-mono text-white">{c.deal_id.slice(0, 14)}…</span>
                <span className="text-[#9ca3af]">
                  {shortAddress(c.buyer)} × {shortAddress(c.seller)}
                </span>
                <span className={`badge ${c.status === 'Open' ? 'badge-warning' : 'badge-success'}`}>
                  {c.status === 'Open' ? 'Aberto' : `Decidido (${c.split_bps ?? 0} bps)`}
                </span>
                <button type="button" disabled={abrindo} onClick={() => abrirCaso(id)} className="btn btn-secondary btn-sm">Ver caso {id}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {selecionado && <DisputeFlow deal={selecionado.deal} caseId={selecionado.id} onClose={() => setSelecionado(null)} onAction={(action) => {
        if (action !== 'done') return
        recarregar()
      }} />}

      <section className="rounded-xl border border-[#1f2a25] bg-[#111815] p-5">
        <h2 className="text-lg font-semibold text-white">Árbitros cadastrados</h2>
        {configuracao?.arbiters.length ? (
          <ul className="mt-3 divide-y divide-[#26332b]">
            {configuracao.arbiters.map((arbiter) => (
              <li key={arbiter} className="flex items-center justify-between gap-3 py-3 text-sm">
                <code className="break-all text-white" title={arbiter}>{shortAddress(arbiter)}</code>
                <span className="badge badge-success">cadastrado</span>
              </li>
            ))}
          </ul>
        ) : configuracao ? (
          <p className="mt-3 rounded-md border border-[#7c2d12] bg-[#2a1410] p-3 text-sm text-[#fb923c]">
            Nenhum árbitro cadastrado. Sem árbitros elegíveis, a disputa falha.
          </p>
        ) : carregandoConfiguracao ? (
          <p role="status" className="mt-3 text-sm text-[#9ca3af]">Consultando configuração do tribunal...</p>
        ) : (
          <p role="alert" className="mt-3 rounded-md border border-[#7c2d12] bg-[#2a1410] p-3 text-sm text-[#fb923c]">
            Não foi possível consultar a configuração: {erroConfiguracao ?? 'contratos não configurados'}.
          </p>
        )}
        <dl className="mt-4 grid gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-[#9ca3af]">Escrow vinculado</dt>
            <dd className="text-white">
              {configuracao ? (configuracao.escrowBound ? 'sim' : 'não') : '—'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#9ca3af]">Wiring travado</dt>
            <dd className="text-white">
              {configuracao ? (configuracao.wiringLocked ? 'sim' : 'não') : '—'}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#9ca3af]">Endereço do escrow</dt>
            <dd className="break-all text-right font-mono text-white">
              {CONTRACTS.escrow_core ? shortAddress(CONTRACTS.escrow_core) : 'não configurado'}
            </dd>
          </div>
        </dl>
      </section>
      </div>
    </div>
  )
}
