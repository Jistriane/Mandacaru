import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { DealCard } from '../components/DealCard'
import { getDeal, isContractsConfigured } from '../lib/contracts'
import { useWalletContext } from '../lib/stellar'
import type { Deal } from '../types/contracts'

const DisputeFlow = lazy(() =>
  import('../components/DisputeFlow').then((module) => ({ default: module.DisputeFlow })),
)

type Estado =
  | { status: 'carregando' }
  | { status: 'nao_configurado' }
  | { status: 'erro' }
  | { status: 'nao_encontrado' }
  | { status: 'encontrado'; deal: Deal }

function AlertaNaoEncontrado() {
  return (
    <div
      role="alert"
      className="flex gap-4 rounded-lg border border-[#e5a00d]/40 bg-[#e5a00d]/10 p-5 text-[#e5a00d]"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="mt-0.5 h-5 w-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 7v6" />
        <path d="M12 17h.01" />
      </svg>
      <div>
        <p className="font-semibold">Deal não encontrado</p>
        <p className="mt-1 text-sm text-[#e5e7eb]">
          Nenhum deal com este ID foi retornado pelo escrow_core desta rede.
        </p>
      </div>
    </div>
  )
}

export default function DealNaoEncontrado() {
  const { id = '' } = useParams()
  return <DetalhesDeal key={id} id={id} />
}

function mesmoId(primeiro: string, segundo: string) {
  return primeiro.replace(/^0x/i, '').toLowerCase() === segundo.replace(/^0x/i, '').toLowerCase()
}

function DetalhesDeal({ id }: { id: string }) {
  const { address } = useWalletContext()
  const [estado, setEstado] = useState<Estado>(() =>
    isContractsConfigured() ? { status: 'carregando' } : { status: 'nao_configurado' },
  )

  const [loadingAction, setLoadingAction] = useState<string | null>(null)
  const [disputaAberta, setDisputaAberta] = useState(false)
  const [erroAtualizacao, setErroAtualizacao] = useState(false)
  const versaoAtualizacao = useRef(0)
  const montado = useRef(false)

  const carregar = useCallback(
    () => {
      const versao = ++versaoAtualizacao.current
      return getDeal(id).then((deal) => {
        if (deal && !mesmoId(deal.id, id)) throw new Error('ID do deal retornado não corresponde à consulta')
        if (montado.current && versaoAtualizacao.current === versao) {
          setEstado(deal ? { status: 'encontrado', deal } : { status: 'nao_encontrado' })
        }
      }).catch((err: unknown) => {
        if (montado.current && versaoAtualizacao.current === versao) {
          console.error('Falha ao consultar deal:', err)
          setEstado({ status: 'erro' })
        }
      })
    },
    [id],
  )

  useLayoutEffect(() => {
    montado.current = true
    const versao = versaoAtualizacao
    return () => { montado.current = false; versao.current++ }
  }, [])

  useEffect(() => {
    if (isContractsConfigured()) void carregar()
  }, [carregar])

  const atualizarDeal = async (dealId: string) => {
    if (!montado.current || !mesmoId(dealId, id)) return
    const versao = ++versaoAtualizacao.current
    setErroAtualizacao(false)
    try {
      const deal = await getDeal(dealId)
      if (!deal || !mesmoId(deal.id, dealId)) throw new Error('Deal indisponível')
      if (versaoAtualizacao.current !== versao) return
      setEstado({ status: 'encontrado', deal })
    } catch (err) {
      if (versaoAtualizacao.current !== versao) return
      console.error('Falha ao atualizar deal:', err)
      setErroAtualizacao(true)
    }
  }

  const handleAction = (action: string, dealId: string) => {
    if (!montado.current || !mesmoId(dealId, id)) return
    if (action === 'evidence') {
      setDisputaAberta(true)
      return
    }
    if (action === 'done' || action === 'failed') {
      setLoadingAction(null)
      void atualizarDeal(dealId)
      return
    }
    versaoAtualizacao.current++
    setLoadingAction(dealId)
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-[#e5e7eb]">
      <h1 className="mb-4 text-2xl font-semibold text-white">Detalhes do deal</h1>
      {estado.status === 'carregando' && (
        <p className="text-sm text-[#9ca3af]">Consultando deal…</p>
      )}
      {estado.status === 'nao_configurado' && (
        <p role="status" className="text-sm text-[#e5a00d]">Contratos não configurados; não foi possível consultar o deal.</p>
      )}
      {estado.status === 'nao_encontrado' && <AlertaNaoEncontrado />}
      {estado.status === 'erro' && (
        <p className="text-sm text-[#9ca3af]">Não foi possível consultar o escrow_core agora.</p>
      )}
      {estado.status === 'encontrado' && (
        <>
          <DealCard
            deal={estado.deal}
            address={address ?? ''}
            isBuyer={estado.deal.buyer === address}
            isSeller={estado.deal.seller === address}
            onAction={handleAction}
            loadingAction={loadingAction}
          />
          {erroAtualizacao && (
            <p role="alert">
              Não foi possível atualizar o deal; o estado exibido pode estar desatualizado.{' '}
              <button type="button" onClick={() => void atualizarDeal(estado.deal.id)}>Tentar atualizar deal</button>
            </p>
          )}
          {disputaAberta && (
            <Suspense fallback={<p role="status">Carregando disputa...</p>}>
            <DisputeFlow
              deal={estado.deal}
              onClose={() => setDisputaAberta(false)}
              onAction={(action, data) => {
                handleAction(action, data.dealId)
              }}
              loadingAction={loadingAction}
            />
            </Suspense>
          )}
        </>
      )}
    </div>
  )
}
