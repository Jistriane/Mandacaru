import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Deal } from '../types/contracts'
import Painel from './Painel'
import DealNaoEncontrado from './DealNaoEncontrado'

const mocks = vi.hoisted(() => ({
  getDeal: vi.fn(), getEscrowConfiguration: vi.fn(), discoverDeals: vi.fn(), fund: vi.fn(), cancel: vi.fn(),
  deliver: vi.fn(), release: vi.fn(), dispute: vi.fn(), expire: vi.fn(),
}))
vi.mock('../lib/contracts', () => ({
  getDeal: mocks.getDeal, getEscrowConfiguration: mocks.getEscrowConfiguration,
  invalidateDealsCache: vi.fn(), isContractsConfigured: () => true,
  fundDeal: mocks.fund, cancelDeal: mocks.cancel, markDelivered: mocks.deliver,
  releaseDeal: mocks.release, disputeDeal: mocks.dispute, expireDeal: mocks.expire,
  getTokenDecimals: () => Promise.resolve(7),
}))
vi.mock('../lib/indexer', () => ({
  discoverDeals: mocks.discoverDeals, indexerEnabled: () => false, coverageMessage: () => '',
}))
vi.mock('../lib/stellar', () => ({
  useWalletContext: () => ({ address: 'GBUYER', signTransaction: vi.fn() }),
}))

const deal: Deal = {
  id: '0x' + '1'.repeat(64), buyer: 'GBUYER', seller: 'GSELLER', token: 'GTOKEN',
  amount: '10000000', expires_at: String(Math.floor(Date.now() / 1000) + 3600),
  state: { Created: null }, court: null, settled: false, split_bps: null,
}

function renderParent(parent: 'painel' | 'detalhes') {
  return render(parent === 'painel'
    ? <MemoryRouter><Painel /></MemoryRouter>
    : <MemoryRouter initialEntries={[`/deals/${deal.id}`]}>
        <Routes><Route path="/deals/:id" element={<DealNaoEncontrado />} /></Routes>
      </MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.discoverDeals.mockResolvedValue({ deals: [deal], coverage: null })
  mocks.getDeal.mockResolvedValue(deal)
  mocks.getEscrowConfiguration.mockResolvedValue({
    feeBps: 100, paused: false, wiringLocked: true, allowedTokenCount: 1,
  })
})

describe.each(['painel', 'detalhes'] as const)('DealCard no %s', (parent) => {
  it('libera os botões após rejeição e preserva o erro na reconciliação', async () => {
    let reject!: (error: Error) => void
    mocks.fund.mockReturnValue(new Promise((_, rejeitar) => { reject = rejeitar }))
    const user = userEvent.setup()
    renderParent(parent)
    await user.click(await screen.findByRole('button', { name: 'Financiar deal' }))
    expect(screen.getByRole('button', { name: 'Financiando...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancelando...' })).toBeDisabled()
    await act(async () => reject(new Error('assinatura recusada')))
    expect(await screen.findByRole('alert')).toHaveTextContent('assinatura recusada')
    expect(screen.getByRole('button', { name: 'Financiar deal' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Cancelar deal' })).toBeEnabled()
    await waitFor(() => expect(mocks.getDeal).toHaveBeenCalledTimes(parent === 'painel' ? 1 : 2))
    expect(screen.getByTestId('deal-card')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('assinatura recusada')
  })

  it('reconcilia estado possivelmente confirmado sem mascarar a falha', async () => {
    const atualizado: Deal = { ...deal, state: { Funded: null } }
    if (parent === 'detalhes') mocks.getDeal.mockResolvedValueOnce(deal)
    mocks.getDeal.mockResolvedValueOnce(atualizado)
    mocks.fund.mockRejectedValueOnce(new Error('Transaction confirmation unknown (hash: abc)'))
    renderParent(parent)
    await userEvent.click(await screen.findByRole('button', { name: 'Financiar deal' }))
    expect(await screen.findByText('Financiado')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('confirmation unknown')
    expect(screen.getByTestId('deal-card')).toBeInTheDocument()
  })

  it.each(['erro', 'ausente'] as const)('mantém card e erro se reconciliação retorna %s e permite tentar de novo', async (resultado) => {
    if (parent === 'detalhes') mocks.getDeal.mockResolvedValueOnce(deal)
    if (resultado === 'erro') mocks.getDeal.mockRejectedValueOnce(new Error('RPC indisponível'))
    else mocks.getDeal.mockResolvedValueOnce(null)
    mocks.getDeal.mockResolvedValueOnce({ ...deal, state: { Funded: null } })
    mocks.fund.mockRejectedValueOnce(new Error('resultado desconhecido'))
    renderParent(parent)
    await userEvent.click(await screen.findByRole('button', { name: 'Financiar deal' }))
    expect(await screen.findByText(/estado exibido pode estar desatualizado/)).toBeInTheDocument()
    expect(screen.getByText(/resultado desconhecido/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Financiar deal' })).toBeEnabled()
    expect(screen.getByTestId('deal-card')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar atualizar deal' }))
    expect(await screen.findByText('Financiado')).toBeInTheDocument()
    expect(screen.getByText(/resultado desconhecido/)).toBeInTheDocument()
    expect(screen.queryByText(/estado exibido pode estar desatualizado/)).not.toBeInTheDocument()
  })

  it('atualiza o estado também após sucesso sem desmontar o card', async () => {
    if (parent === 'detalhes') mocks.getDeal.mockResolvedValueOnce(deal)
    mocks.getDeal.mockResolvedValueOnce({ ...deal, state: { Funded: null } })
    mocks.fund.mockResolvedValueOnce(undefined)
    renderParent(parent)
    const card = (await screen.findByTestId('deal-card'))
    await userEvent.click(screen.getByRole('button', { name: 'Financiar deal' }))
    expect(await screen.findByText('Financiado')).toBeInTheDocument()
    expect(screen.getByTestId('deal-card')).toBe(card)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('ignora resposta antiga quando uma nova ação já foi reconciliada', async () => {
    let resolverAnterior!: (value: Deal) => void
    if (parent === 'detalhes') mocks.getDeal.mockResolvedValueOnce(deal)
    mocks.getDeal.mockReturnValueOnce(new Promise<Deal>((resolve) => { resolverAnterior = resolve }))
      .mockResolvedValueOnce({ ...deal, state: { Funded: null } })
    mocks.fund.mockRejectedValueOnce(new Error('resultado desconhecido')).mockResolvedValueOnce(undefined)
    const user = userEvent.setup()
    renderParent(parent)
    await user.click(await screen.findByRole('button', { name: 'Financiar deal' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('resultado desconhecido')
    await user.click(screen.getByRole('button', { name: 'Financiar deal' }))
    expect(await screen.findByText('Financiado')).toBeInTheDocument()
    await act(async () => resolverAnterior(deal))
    expect(screen.getByText('Financiado')).toBeInTheDocument()
  })
})
