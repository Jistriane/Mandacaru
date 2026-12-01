import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Deal } from '../types/contracts'
import DealNaoEncontrado from './DealNaoEncontrado'

const { getDeal } = vi.hoisted(() => ({ getDeal: vi.fn() }))
vi.mock('../lib/contracts', () => ({ getDeal, isContractsConfigured: () => true }))
vi.mock('../lib/stellar', () => ({ useWalletContext: () => ({ address: 'GBUYER' }) }))
vi.mock('../components/DealCard', () => ({
  DealCard: ({ deal, onAction, loadingAction }: {
    deal: Deal
    onAction: (action: string, id: string) => void
    loadingAction: string | null
  }) => (
    <div>
      <p>Estado: {Object.keys(deal.state)[0]}</p>
      <p>Carregando: {loadingAction ?? 'não'}</p>
      <button onClick={() => onAction('fund', deal.id)}>Iniciar ação</button>
      <button onClick={() => onAction('done', deal.id)}>Concluir ação</button>
      <button onClick={() => onAction('evidence', deal.id)}>Abrir disputa</button>
    </div>
  ),
}))
vi.mock('../components/DisputeFlow', () => ({
  DisputeFlow: ({ deal, onAction }: {
    deal: Deal
    onAction: (action: string, data: { dealId: string }) => void
  }) => (
    <div>
      <button onClick={() => onAction('rule', { dealId: deal.id })}>Iniciar decisão</button>
      <button onClick={() => onAction('done', { dealId: deal.id })}>Concluir decisão</button>
    </div>
  ),
}))

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/deal/abc']}>
      <Routes><Route path="/deal/:id" element={<DealNaoEncontrado />} /></Routes>
    </MemoryRouter>,
  )
}

describe('DealNaoEncontrado', () => {
  beforeEach(() => {
    getDeal.mockReset()
  })

  it('recarrega o deal quando uma ação do cartão termina', async () => {
    getDeal.mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Created: null } })
      .mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Funded: null } })
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('Estado: Created')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Iniciar ação' }))
    expect(screen.getByText('Carregando: abc')).toBeInTheDocument()
    expect(getDeal).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Concluir ação' }))
    expect(await screen.findByText('Estado: Funded')).toBeInTheDocument()
    expect(screen.getByText('Carregando: não')).toBeInTheDocument()
    expect(getDeal.mock.calls).toEqual([['abc'], ['abc']])
  })

  it('recarrega o deal quando uma ação da disputa termina', async () => {
    getDeal.mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Disputed: null } })
      .mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Resolved: null } })
    const user = userEvent.setup()
    renderPage()
    expect(await screen.findByText('Estado: Disputed')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Abrir disputa' }))
    await user.click(await screen.findByRole('button', { name: 'Iniciar decisão' }))
    expect(screen.getByText('Carregando: abc')).toBeInTheDocument()
    expect(getDeal).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Concluir decisão' }))
    expect(await screen.findByText('Estado: Resolved')).toBeInTheDocument()
    expect(screen.getByText('Carregando: não')).toBeInTheDocument()
    expect(getDeal.mock.calls).toEqual([['abc'], ['abc']])
  })
})
