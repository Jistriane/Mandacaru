import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Deal } from '../types/contracts'
import Painel from './Painel'

const mocks = vi.hoisted(() => ({
  address: 'GBUYER',
  getDeal: vi.fn(), getEscrowConfiguration: vi.fn(), discoverDeals: vi.fn(), fund: vi.fn(),
  callbacks: [] as Array<(action: string, data: { dealId: string }) => void>,
}))

vi.mock('../lib/contracts', () => ({
  getDeal: mocks.getDeal, getEscrowConfiguration: mocks.getEscrowConfiguration,
  invalidateDealsCache: vi.fn(), isContractsConfigured: () => true,
  fundDeal: mocks.fund, cancelDeal: vi.fn(), markDelivered: vi.fn(),
  releaseDeal: vi.fn(), disputeDeal: vi.fn(), expireDeal: vi.fn(),
  getTokenDecimals: () => Promise.resolve(7),
}))
vi.mock('../lib/indexer', () => ({
  discoverDeals: mocks.discoverDeals, indexerEnabled: () => false, coverageMessage: () => '',
}))
vi.mock('../lib/stellar', () => ({
  useWalletContext: () => ({ address: mocks.address, signTransaction: vi.fn() }),
}))
vi.mock('../components/DisputeFlow', () => ({
  DisputeFlow: ({ deal, onClose, onAction, loadingAction }: {
    deal: Deal; onClose: () => void; onAction: (action: string, data: { dealId: string }) => void; loadingAction: string | null
  }) => (
    <div role="dialog">
      <span>{loadingAction === deal.id ? 'disputa bloqueada' : 'disputa livre'}</span>
      <button onClick={() => { mocks.callbacks.push(onAction) }}>Guardar callback</button>
      <button onClick={() => onAction('submit_evidence', { dealId: deal.id })}>Iniciar evidência</button>
      <button onClick={() => onAction('done', { dealId: deal.id })}>Concluir disputa</button>
      <button onClick={onClose}>Fechar disputa</button>
    </div>
  ),
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const deal: Deal = {
  id: '0x' + '1'.repeat(64), buyer: 'GBUYER', seller: 'GSELLER', token: 'GTOKEN',
  amount: '10000000', expires_at: '4102444800', state: { Created: null },
  court: null, settled: false, split_bps: null,
}
const outro = { ...deal, id: '0x' + '2'.repeat(64) }
const disputes = [{ ...deal, state: { Disputed: null } }, outro] as Deal[]

beforeEach(() => {
  vi.resetAllMocks()
  mocks.address = 'GBUYER'
  mocks.callbacks = []
  mocks.discoverDeals.mockResolvedValue({ deals: [deal, outro], coverage: null })
  mocks.getDeal.mockImplementation(async (id: string) => id === deal.id ? deal : outro)
  mocks.getEscrowConfiguration.mockResolvedValue({
    feeBps: 100, paused: false, wiringLocked: true, allowedTokenCount: 1,
  })
})

describe('concorrência no Painel', () => {
  it('exibe apenas a configuração retornada pelo contrato', async () => {
    render(<MemoryRouter><Painel /></MemoryRouter>)

    expect(await screen.findAllByText('1%')).toHaveLength(2)
    expect(screen.getByText('Wiring travado').parentElement).toHaveTextContent('sim')
    expect(screen.getByText('Contrato pausado').parentElement).toHaveTextContent('não')
    expect(screen.getByText('Tokens permitidos').parentElement).toHaveTextContent('1')
  })

  it('mantém cada card bloqueado até sua própria conclusão, inclusive em falha', async () => {
    const primeira = deferred<void>()
    const segunda = deferred<void>()
    mocks.fund.mockReturnValueOnce(primeira.promise).mockReturnValueOnce(segunda.promise)
    const user = userEvent.setup()
    render(<MemoryRouter><Painel /></MemoryRouter>)
    const cards = await screen.findAllByTestId('deal-card')
    await user.click(within(cards[0]).getByRole('button', { name: 'Financiar deal' }))
    await user.click(within(cards[1]).getByRole('button', { name: 'Financiar deal' }))
    expect(within(cards[0]).getByRole('button', { name: 'Financiando...' })).toBeDisabled()
    expect(within(cards[1]).getByRole('button', { name: 'Financiando...' })).toBeDisabled()
    await act(async () => segunda.reject(new Error('confirmação desconhecida')))
    expect(within(cards[1]).getByRole('alert')).toHaveTextContent('confirmação desconhecida')
    expect(within(cards[1]).getByRole('button', { name: 'Financiar deal' })).toBeEnabled()
    expect(within(cards[0]).getByRole('button', { name: 'Financiando...' })).toBeDisabled()
    await act(async () => primeira.resolve())
    expect(within(cards[0]).getByRole('button', { name: 'Financiar deal' })).toBeEnabled()
    expect(within(cards[1]).getByRole('alert')).toHaveTextContent('confirmação desconhecida')
  })

  it('mantém falhas de reconciliação independentes até a recuperação de cada deal', async () => {
    const primeira = deferred<Deal>()
    const segunda = deferred<Deal>()
    const retry = deferred<Deal>()
    mocks.fund.mockResolvedValue(undefined)
    mocks.getDeal.mockReturnValueOnce(primeira.promise).mockReturnValueOnce(segunda.promise)
      .mockReturnValueOnce(retry.promise).mockResolvedValueOnce(outro)
    const user = userEvent.setup()
    render(<MemoryRouter><Painel /></MemoryRouter>)
    const cards = await screen.findAllByTestId('deal-card')
    await user.click(within(cards[0]).getByRole('button', { name: 'Financiar deal' }))
    await user.click(within(cards[1]).getByRole('button', { name: 'Financiar deal' }))
    await act(async () => segunda.reject(new Error('RPC 2')))
    await act(async () => primeira.reject(new Error('RPC 1')))
    const alertas = screen.getAllByText(/estado exibido pode estar desatualizado/)
    expect(alertas).toHaveLength(2)
    const alertaPrimeiro = alertas.find((alerta) => alerta.textContent?.includes(deal.id))
    expect(alertaPrimeiro).toBeDefined()
    await user.click(within(alertaPrimeiro!).getByRole('button', { name: 'Tentar atualizar deal' }))
    expect(screen.getAllByText(/estado exibido pode estar desatualizado/)).toHaveLength(2)
    await act(async () => retry.resolve(deal))
    expect(screen.getAllByText(/estado exibido pode estar desatualizado/)).toHaveLength(1)
    expect(screen.getByText(new RegExp(outro.id))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar atualizar deal' }))
    await waitFor(() => expect(screen.queryByText(/estado exibido pode estar desatualizado/)).not.toBeInTheDocument())
  })

  it('não libera outra operação quando disputa termina sem start e não desmonta cards', async () => {
    mocks.discoverDeals.mockResolvedValue({ deals: disputes, coverage: null })
    const pendente = deferred<void>()
    mocks.fund.mockReturnValue(pendente.promise)
    const user = userEvent.setup()
    render(<MemoryRouter><Painel /></MemoryRouter>)
    const cards = await screen.findAllByTestId('deal-card')
    await user.click(within(cards[1]).getByRole('button', { name: 'Financiar deal' }))
    await user.click(within(cards[0]).getByRole('button', { name: 'Ver disputa' }))
    await user.click(await screen.findByRole('button', { name: 'Guardar callback' }))
    await user.click(screen.getByRole('button', { name: 'Fechar disputa' }))
    await user.click(within(cards[0]).getByRole('button', { name: 'Ver disputa' }))
    await user.click(await screen.findByRole('button', { name: 'Iniciar evidência' }))
    expect(screen.getByText('disputa bloqueada')).toBeInTheDocument()
    await act(async () => mocks.callbacks[0]('done', { dealId: deal.id }))
    expect(screen.getByText('disputa bloqueada')).toBeInTheDocument()
    expect(screen.getAllByTestId('deal-card')[1]).toBe(cards[1])
    await user.click(screen.getByRole('button', { name: 'Concluir disputa' }))
    expect(screen.getByText('disputa livre')).toBeInTheDocument()
    expect(within(cards[1]).getByRole('button', { name: 'Financiando...' })).toBeDisabled()
    await act(async () => pendente.reject(new Error('confirmação desconhecida')))
    expect(within(cards[1]).getByRole('alert')).toHaveTextContent('confirmação desconhecida')
  })

  it('isola pendências por carteira ao trocar de conta', async () => {
    const pendente = deferred<void>()
    mocks.fund.mockReturnValueOnce(pendente.promise)
    const user = userEvent.setup()
    const app = <MemoryRouter><Painel /></MemoryRouter>
    const { rerender } = render(app)
    await user.click((await screen.findAllByRole('button', { name: 'Financiar deal' }))[0])
    mocks.address = 'GOUTRA'
    rerender(<MemoryRouter><Painel /></MemoryRouter>)
    await waitFor(() => expect(mocks.discoverDeals).toHaveBeenCalledWith('GOUTRA'))
    expect(screen.queryByRole('button', { name: 'Financiando...' })).not.toBeInTheDocument()
    mocks.address = 'GBUYER'
    rerender(<MemoryRouter><Painel /></MemoryRouter>)
    expect(await screen.findByRole('button', { name: 'Financiando...' })).toBeDisabled()
    await act(async () => pendente.resolve())
    expect(screen.queryByRole('button', { name: 'Financiando...' })).not.toBeInTheDocument()
  })
})
