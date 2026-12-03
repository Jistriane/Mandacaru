import { useEffect, useState, type FormEvent } from 'react'
import { useWalletContext } from '../lib/stellar'
import {
  getReceiptBalance,
  getReceiptMetadata,
  getReceiptTotalSupply,
  isContractsConfigured,
  type ReceiptMetadata,
} from '../lib/contracts'
import { formatAmount, supportedDecimals } from '../types/contracts'

const CICLO_DE_VIDA = [
  ['fund', 'cunha o valor bruto do deal para cada um: comprador e vendedor.'],
  ['release, refund e resolve', 'não alteram esses recibos, inclusive na liquidação por expiração.'],
  ['cancelamento antes de fund', 'não cunha recibos.'],
] as const

function Cartao({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-lg border border-[#1f2a25] bg-[#111815] p-5">
      <p className="text-xs uppercase tracking-wide text-[#9ca3af]">{rotulo}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{valor}</p>
      {detalhe && <p className="mt-1 text-xs text-[#9ca3af]">{detalhe}</p>}
    </div>
  )
}

export default function Recibos() {
  const { address } = useWalletContext()
  const [dados, setDados] = useState<{ metadados: ReceiptMetadata; oferta: string } | null>(null)
  const [erroDados, setErroDados] = useState(false)
  const [enderecoBusca, setEnderecoBusca] = useState('')
  const [enderecoAtivo, setEnderecoAtivo] = useState<string | null>(null)
  const [consultaSaldo, setConsultaSaldo] = useState<{ endereco: string; valor: string | null } | null>(null)

  useEffect(() => {
    if (!isContractsConfigured()) return
    let cancelado = false
    Promise.all([getReceiptMetadata(), getReceiptTotalSupply()])
      .then(([meta, oferta]) => {
        if (cancelado) return
        setDados({ metadados: meta, oferta })
      })
      .catch(() => {
        if (!cancelado) setErroDados(true)
      })
    return () => {
      cancelado = true
    }
  }, [])

  const alvo = enderecoAtivo ?? address ?? null

  useEffect(() => {
    if (!alvo || !isContractsConfigured()) return
    let cancelado = false
    getReceiptBalance(alvo)
      .then((valor) => {
        if (!cancelado) setConsultaSaldo({ endereco: alvo, valor })
      })
      .catch(() => {
        if (!cancelado) setConsultaSaldo({ endereco: alvo, valor: null })
      })
    return () => {
      cancelado = true
    }
  }, [alvo])

  function consultar(event: FormEvent) {
    event.preventDefault()
    setEnderecoAtivo(enderecoBusca.trim() || null)
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 text-[#e5e7eb]">
      <header>
        <h1 className="text-3xl font-semibold text-white">Recibos</h1>
        <p className="mt-2 text-sm text-[#9ca3af]">
          receipt_token: consulta de recibos, que podem permanecer após a liquidação.
          O saldo e a oferta total não representam a custódia atual nem um extrato detalhado dos deals.
        </p>
        <p className="mt-2 text-sm text-[#e5a00d]">
          O ciclo abaixo descreve o código local. A Futurenet existente não foi atualizada;
          a versão dos contratos implantados não foi revalidada e pode ter comportamento diferente.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Cartao rotulo="Nome" valor={dados?.metadados.name ?? '—'} />
        <Cartao rotulo="Símbolo" valor={dados?.metadados.symbol ?? '—'} />
        <Cartao rotulo="Decimais declarados" valor={dados ? String(dados.metadados.decimals) : '—'} />
        <Cartao rotulo="Oferta total" valor={dados ? dados.oferta : '—'} detalhe="unidades base" />
      </section>
      <p className="text-sm text-[#9ca3af]">
        A oferta total é exibida em unidades base; o saldo usa os decimais declarados pelo receipt.
        No código local, o escrow registra quantidades nas unidades base dos tokens dos deals, sem conversão entre decimais.
        Esses tokens podem ter decimais diferentes; o agregado não identifica nem converte os tokens de origem.
      </p>
      {(!isContractsConfigured() || erroDados) && <p role="status" className="text-sm text-[#e5a00d]">{erroDados ? 'Não foi possível consultar os recibos.' : 'Contratos não configurados.'}</p>}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-[#1f2a25] bg-[#111815] p-6">
          <h2 className="text-lg font-semibold text-white">Saldo de recibos</h2>
          <form onSubmit={consultar} className="mt-4">
            <label htmlFor="endereco-recibo" className="text-sm text-[#9ca3af]">
              Consultar outro endereço
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                id="endereco-recibo"
                value={enderecoBusca}
                onChange={(event) => setEnderecoBusca(event.target.value)}
                placeholder="G…"
                className="min-w-[10rem] flex-1 rounded-md border border-[#1f2a25] bg-[#0b0f0d] px-3 py-2 font-mono text-sm text-white placeholder:text-[#6b7280]"
              />
              <button
                type="submit"
                className="rounded-md border border-[#1f2a25] px-4 py-2 text-sm font-medium text-white hover:border-[#e5a00d]"
              >
                Consultar
              </button>
            </div>
          </form>
          <p className="mt-6 text-sm text-[#9ca3af]">
            {!alvo ? 'Conecte a carteira ou informe um endereço.'
              : !isContractsConfigured() ? 'Saldo indisponível: contratos não configurados.'
              : consultaSaldo?.endereco !== alvo ? 'Consultando saldo...'
              : consultaSaldo.valor === null ? 'Não foi possível consultar o saldo.'
              : dados && supportedDecimals(dados.metadados.decimals) ? `Saldo: ${formatAmount(consultaSaldo.valor, dados.metadados.decimals)} ${dados.metadados.symbol}`
              : dados ? `Saldo em unidades base: ${consultaSaldo.valor} (decimais não suportados)`
              : `Saldo em unidades base: ${consultaSaldo.valor}`}
          </p>
        </div>

        <div className="rounded-lg border border-[#1f2a25] bg-[#111815] p-6">
          <h2 className="text-lg font-semibold text-white">Ciclo de vida no código local</h2>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-[#9ca3af]">
            {CICLO_DE_VIDA.map(([acao, efeito]) => (
              <li key={acao}>
                <span className="font-medium text-white">{acao}</span>: {efeito}
              </li>
            ))}
          </ol>
          <p className="mt-5 rounded-md border border-[#1f2a25] bg-[#0b0f0d] px-4 py-3 text-sm text-[#9ca3af]">
            No código local, transfer e transfer_from falham. O titular pode autorizar um spender
            a queimar saldo via burn_from; o minter também pode queimar recibos.
          </p>
        </div>
      </section>
    </div>
  )
}
