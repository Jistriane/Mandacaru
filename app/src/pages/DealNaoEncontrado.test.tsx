import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Deal } from '../types/contracts'
import DealNaoEncontrado from './DealNaoEncontrado'

const { getDeal, saveCallback } = vi.hoisted(() => ({ getDeal: vi.fn(), saveCallback: vi.fn() }))
vi.mock('../lib/contracts', () => ({ getDeal, isContractsConfigured: () => true }))
vi.mock('../lib/stellar', () => ({ useWalletContext: () => ({ address: 'GBUYER' }) }))
vi.mock('../components/DealCard', () => ({
  DealCard: ({ deal, onAction, loadingAction }: {
    deal: Deal
    onAction: (action: string, id: string) => void
    loadingAction: string | null
  }) => (
    <div>
      <p>ID: {deal.id}</p>
      <p>Estado: {Object.keys(deal.state)[0]}</p>
      <p>Carregando: {loadingAction ?? 'não'}</p>
      <button onClick={() => onAction('fund', deal.id)}>Iniciar ação</button>
      <button onClick={() => onAction('done', deal.id)}>Concluir ação</button>
      <button onClick={() => onAction('evidence', deal.id)}>Abrir disputa</button>
      <button onClick={() => saveCallback(onAction)}>Guardar callback</button>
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
      <Link to="/deal/def">Abrir outro deal</Link>
      <Routes><Route path="/deal/:id" element={<DealNaoEncontrado />} /></Routes>
    </MemoryRouter>,
  )
}

describe('DealNaoEncontrado', () => {
  beforeEach(() => {
    getDeal.mockReset()
    saveCallback.mockReset()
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

  it('ignora resposta inicial atrasada depois de navegar para outro deal', async () => {
    let resolve!: (deal: object) => void
    const pending = new Promise<object>((r) => { resolve = r })
    getDeal.mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ id: 'def', buyer: 'GBUYER', state: { Funded: null } })
    renderPage()
    await userEvent.click(screen.getByRole('link', { name: 'Abrir outro deal' }))
    expect(await screen.findByText('ID: def')).toBeInTheDocument()
    await act(async () => resolve({ id: 'abc', buyer: 'GBUYER', state: { Created: null } }))
    expect(screen.getByText('ID: def')).toBeInTheDocument()
    expect(screen.queryByText('ID: abc')).not.toBeInTheDocument()
  })

  it('não mostra o deal anterior nem aplica atualização atrasada após mudar de rota', async () => {
    let resolve!: (deal: object) => void
    const pending = new Promise<object>((r) => { resolve = r })
    getDeal.mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Disputed: null } })
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ id: 'def', buyer: 'GBUYER', state: { Funded: null } })
    renderPage()
    await screen.findByText('ID: abc')
    await userEvent.click(screen.getByRole('button', { name: 'Abrir disputa' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Concluir decisão' }))
    await userEvent.click(screen.getByRole('link', { name: 'Abrir outro deal' }))
    expect(screen.queryByText('ID: abc')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Concluir decisão' })).not.toBeInTheDocument()
    expect(await screen.findByText('ID: def')).toBeInTheDocument()
    await act(async () => resolve({ id: 'abc', buyer: 'GBUYER', state: { Resolved: null } }))
    expect(screen.getByText('ID: def')).toBeInTheDocument()
    expect(screen.getByText('Estado: Funded')).toBeInTheDocument()
  })

  it('preserva o card e permite nova consulta se atualização após disputa falhar', async () => {
    getDeal.mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Disputed: null } })
      .mockRejectedValueOnce(new Error('RPC indisponível'))
      .mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Resolved: null } })
    renderPage()
    await screen.findByText('ID: abc')
    await userEvent.click(screen.getByRole('button', { name: 'Abrir disputa' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Concluir decisão' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('estado exibido pode estar desatualizado')
    expect(screen.getByText('Estado: Disputed')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar atualizar deal' }))
    expect(await screen.findByText('Estado: Resolved')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('rejeita resposta com ID diferente do solicitado', async () => {
    getDeal.mockResolvedValueOnce({ id: 'def', buyer: 'GBUYER', state: { Created: null } })
    renderPage()
    expect(await screen.findByText('Não foi possível consultar o escrow_core agora.')).toBeInTheDocument()
    expect(screen.queryByText('ID: def')).not.toBeInTheDocument()
  })

  it('não consulta novamente ao concluir ação do componente desmontado', async () => {
    getDeal.mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Created: null } })
      .mockResolvedValueOnce({ id: 'def', buyer: 'GBUYER', state: { Funded: null } })
    renderPage()
    await screen.findByText('ID: abc')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar callback' }))
    const callback = saveCallback.mock.calls[0][0] as (action: string, id: string) => void
    await userEvent.click(screen.getByRole('link', { name: 'Abrir outro deal' }))
    await screen.findByText('ID: def')
    await act(async () => callback('done', 'abc'))
    expect(getDeal.mock.calls).toEqual([['abc'], ['def']])
    expect(screen.getByText('ID: def')).toBeInTheDocument()
  })

  it('ignora atualização anterior que termina depois de outra mais recente', async () => {
    let resolve!: (deal: object) => void
    const pending = new Promise<object>((r) => { resolve = r })
    getDeal.mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Created: null } })
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Resolved: null } })
    renderPage()
    await screen.findByText('Estado: Created')
    await userEvent.click(screen.getByRole('button', { name: 'Concluir ação' }))
    await userEvent.click(screen.getByRole('button', { name: 'Concluir ação' }))
    await screen.findByText('Estado: Resolved')
    await act(async () => resolve({ id: 'abc', buyer: 'GBUYER', state: { Funded: null } }))
    expect(screen.getByText('Estado: Resolved')).toBeInTheDocument()
  })

  it('reconhece o mesmo ID com prefixo e letras maiúsculas diferentes', async () => {
    getDeal.mockResolvedValueOnce({ id: '0xAbC', buyer: 'GBUYER', state: { Created: null } })
      .mockResolvedValueOnce({ id: 'abc', buyer: 'GBUYER', state: { Funded: null } })
    renderPage()
    await screen.findByText('ID: 0xAbC')
    await userEvent.click(screen.getByRole('button', { name: 'Concluir ação' }))
    expect(await screen.findByText('Estado: Funded')).toBeInTheDocument()
  })
})
