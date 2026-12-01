import { useEffect, useState, type FormEvent } from 'react'
import { useWalletContext } from '../lib/stellar'
import { getReputation, isContractsConfigured } from '../lib/contracts'
import type { ReputationStats } from '../types/contracts'
import { shortAddress } from '../types/contracts'

function Cartao({ rotulo, valor, legenda }: { rotulo: string; valor: number | string; legenda?: string }) {
  return (
    <div className="rounded-lg border border-[#1f2a25] bg-[#111815] p-5">
      <p className="text-xs uppercase tracking-wide text-[#9ca3af]">{rotulo}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{valor}</p>
      {legenda && <p className="mt-2 text-xs text-[#6b7280]">{legenda}</p>}
    </div>
  )
}

export default function Reputacao() {
  const { address } = useWalletContext()
  const [enderecoBusca, setEnderecoBusca] = useState('')
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [enderecoAtivo, setEnderecoAtivo] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{ endereco: string; stats: ReputationStats | null } | null>(null)
  const [copiado, setCopiado] = useState(false)
  const alvo = enderecoAtivo ?? address ?? null

  useEffect(() => {
    if (!alvo || !isContractsConfigured()) {
      return
    }
    let cancelado = false
    getReputation(alvo)
      .then((stats) => {
        if (!cancelado) setResultado({ endereco: alvo, stats })
      })
      .catch(() => {
        if (!cancelado) setResultado({ endereco: alvo, stats: null })
      })
    return () => {
      cancelado = true
    }
  }, [alvo])

  const atual = resultado?.endereco === alvo ? resultado : null
  const stats = atual?.stats
  const semRegistros = stats && stats.completed + stats.disputed + stats.won + stats.lost === 0

  function consultar(event: FormEvent) {
    event.preventDefault()
    const valor = enderecoBusca.trim()
    setEnderecoAtivo(valor || null)
    setBuscaAberta(false)
  }

  async function copiarEndereco() {
    if (!alvo) return
    await navigator.clipboard.writeText(alvo)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 1500)
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 text-[#e5e7eb]">
      <header>
        <h1 className="text-xs uppercase tracking-widest text-[#9ca3af]">Reputação</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-mono text-sm font-semibold text-white">
            {alvo ? shortAddress(alvo) : 'Nenhum endereço'}
          </span>
          <button
            type="button"
            onClick={copiarEndereco}
            disabled={!alvo}
            className="rounded-md border border-[#1f2a25] px-2 py-1 text-xs text-[#e5e7eb] hover:border-[#e5a00d] disabled:opacity-40"
          >
            {copiado ? 'Copiado' : 'Copiar endereço'}
          </button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Cartao rotulo="Concluídos" valor={stats?.completed ?? '—'} legenda="liquidação por release ou expire" />
        <Cartao rotulo="Disputas" valor={stats?.disputed ?? '—'} legenda="partes no open_case; árbitro no rule" />
        <Cartao rotulo="Ganhas" valor={stats?.won ?? '—'} legenda="disputas vencidas pelo usuário" />
        <Cartao rotulo="Perdidas" valor={stats?.lost ?? '—'} legenda="disputas perdidas pelo usuário" />
      </section>

      <section className="rounded-lg border border-[#1f2a25] bg-[#111815] p-6">
        <h2 className="text-base font-semibold text-white">Como ler</h2>
        {!alvo && <p className="mt-3 text-sm text-[#e5e7eb]">Conecte a carteira ou consulte um endereço.</p>}
        {alvo && !isContractsConfigured() && <p className="mt-3 text-sm text-[#e5a00d]">Contratos não configurados.</p>}
        {alvo && isContractsConfigured() && !atual && <p role="status" className="mt-3 text-sm">Consultando reputação...</p>}
        {atual && !stats && <p role="alert" className="mt-3 text-sm text-[#e5a00d]">Não foi possível consultar a reputação.</p>}
        {semRegistros && <p className="mt-3 text-sm text-[#e5e7eb]">Sem registros para este endereço.</p>}
        <button
          type="button"
          onClick={() => setBuscaAberta((aberta) => !aberta)}
          className="mt-3 text-sm text-[#25804a] underline underline-offset-4 hover:text-[#2fa15e]"
        >
          Consultar outro endereço
        </button>

        {buscaAberta && (
          <form onSubmit={consultar} className="mt-4 flex flex-wrap gap-2">
            <input
              value={enderecoBusca}
              onChange={(event) => setEnderecoBusca(event.target.value)}
              placeholder="G… (56 caracteres)"
              aria-label="Endereço para consultar"
              className="min-w-0 flex-1 rounded-md border border-[#1f2a25] bg-[#0b0f0d] px-3 py-2 font-mono text-sm text-white placeholder:text-[#6b7280]"
            />
            <button
              type="submit"
              className="rounded-md bg-[#1f6b3a] px-4 py-2 text-sm font-medium text-white hover:bg-[#25804a]"
            >
              Consultar
            </button>
          </form>
        )}
      </section>
    </div>
  )
}
