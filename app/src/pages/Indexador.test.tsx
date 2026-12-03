import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Painel from './Painel'
import Tribunal from './Tribunal'

const mocks = vi.hoisted(() => ({
  discoverDeals: vi.fn(), discoverCases: vi.fn(), getCase: vi.fn(), getDeal: vi.fn(),
  getEscrowConfiguration: vi.fn(), getArbiterCourtConfiguration: vi.fn(), indexerEnabled: vi.fn(),
}))
vi.mock('../lib/indexer', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/indexer')>(), ...mocks,
}))
vi.mock('../lib/contracts', () => ({
  getCase: mocks.getCase, getDeal: mocks.getDeal,
  getEscrowConfiguration: mocks.getEscrowConfiguration,
  getArbiterCourtConfiguration: mocks.getArbiterCourtConfiguration,
  isContractsConfigured: () => true, invalidateDealsCache: vi.fn(),
}))
vi.mock('../lib/stellar', () => ({ useWalletContext: () => ({ address: 'GBUYER' }) }))
vi.mock('../components/DealCard', () => ({ DealCard: () => <div>Cartão de deal</div> }))
vi.mock('../components/DisputeFlow', () => ({
  DisputeFlow: ({ caseId }: { caseId: number }) => <p>Modal caso {caseId}</p>,
}))

beforeEach(() => {
  mocks.discoverDeals.mockReset()
  mocks.discoverCases.mockReset()
  mocks.getCase.mockReset()
  mocks.getDeal.mockReset()
  mocks.getEscrowConfiguration.mockResolvedValue({
    feeBps: 100, paused: false, wiringLocked: true, allowedTokenCount: 1,
  })
  mocks.getArbiterCourtConfiguration.mockResolvedValue({
    arbiters: ['GARBITER'], evidenceWindowSecs: 3600, wiringLocked: true, escrowBound: true,
  })
  mocks.indexerEnabled.mockReturnValue(true)
})

const fullCoverage = { coverage: 'from_origin', originLedger: 1, requestedStartLedger: 1, coveredThrough: 123, gaps: [] }
const partialCoverage = { coverage: 'partial', originLedger: 1, requestedStartLedger: 10, coveredThrough: 123,
  gaps: [{ from_ledger: 10, through_ledger: 20, reason: 'retention' }] }

describe('interface com indexador', () => {
  it('Painel informa cobertura e estado retornado pela consulta', async () => {
    mocks.discoverDeals.mockResolvedValue({
      coverage: fullCoverage, deals: [{ id: 'deal', buyer: 'GBUYER', seller: 'GSELLER', state: { Funded: null } }],
    })
    render(<MemoryRouter><Painel /></MemoryRouter>)
    expect(await screen.findByText('Cartão de deal')).toBeInTheDocument()
    expect(screen.getByText(/até o ledger 123/)).toBeInTheDocument()
    expect(mocks.discoverDeals).toHaveBeenCalledWith('GBUYER')
  })

  it('Painel mostra falha e permite tentar novamente sem exibir lista vazia', async () => {
    mocks.discoverDeals.mockRejectedValueOnce(new Error('cobertura parcial'))
      .mockResolvedValueOnce({ coverage: fullCoverage, deals: [] })
    render(<MemoryRouter><Painel /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('cobertura parcial')
    expect(screen.queryByText(/Nenhum escrow encontrado/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText(/Nenhum escrow encontrado na cobertura/)).toBeInTheDocument()
  })

  it('Tribunal usa o ID indexado em vez da posição na lista', async () => {
    const value = { deal_id: '0x1234', buyer: 'GBUYER', seller: 'GSELLER', status: 'Open' }
    mocks.discoverCases.mockResolvedValue({ coverage: fullCoverage, cases: [{ id: 75, value }] })
    mocks.getCase.mockResolvedValue(value)
    mocks.getDeal.mockResolvedValue({ id: '0x1234' })
    render(<Tribunal />)
    await userEvent.click(await screen.findByRole('button', { name: 'Ver caso 75' }))
    expect(await screen.findByText('Modal caso 75')).toBeInTheDocument()
    expect(mocks.getCase).toHaveBeenCalledWith(75)
    expect(screen.getByText(/até o ledger 123/)).toBeInTheDocument()
  })

  it('Tribunal mostra erro recuperável sem fazer varredura RPC silenciosa', async () => {
    mocks.discoverCases.mockRejectedValue(new Error('índice não pronto'))
    render(<Tribunal />)
    expect(await screen.findByRole('alert')).toHaveTextContent('índice não pronto')
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum caso retornado/)).not.toBeInTheDocument()
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('Painel mantém aviso de lacuna, início tardio e limite mesmo sem deals', async () => {
    mocks.discoverDeals.mockResolvedValue({ coverage: partialCoverage, deals: [] })
    render(<MemoryRouter><Painel /></MemoryRouter>)
    expect(await screen.findByText(/Nenhum escrow encontrado na cobertura/)).toBeInTheDocument()
    const aviso = screen.getByText(/Atenção: índice parcial/)
    expect(aviso).toHaveTextContent('até o ledger 123')
    expect(aviso).toHaveTextContent('Início tardio no ledger 10')
    expect(aviso).toHaveTextContent('Lacunas por retenção nos ledgers 10–20')
    expect(aviso).toHaveTextContent('podem estar ausentes')
  })

  it('Tribunal mantém aviso de lacuna, início tardio e limite mesmo sem casos', async () => {
    mocks.discoverCases.mockResolvedValue({ coverage: partialCoverage, cases: [] })
    render(<Tribunal />)
    expect(await screen.findByText('Nenhum caso retornado pela consulta.')).toBeInTheDocument()
    const aviso = screen.getByText(/Atenção: índice parcial/)
    expect(aviso).toHaveTextContent('até o ledger 123')
    expect(aviso).toHaveTextContent('Início tardio no ledger 10')
    expect(aviso).toHaveTextContent('Lacunas por retenção nos ledgers 10–20')
    expect(aviso).toHaveTextContent('podem estar ausentes')
  })

  it('mantém o aviso distinto para histórico RPC sem indexador', async () => {
    mocks.indexerEnabled.mockReturnValue(false)
    mocks.discoverDeals.mockResolvedValue({ coverage: null, deals: [] })
    render(<MemoryRouter><Painel /></MemoryRouter>)
    expect(await screen.findByText(/pode não incluir deals antigos/)).toBeInTheDocument()
    expect(screen.queryByText(/Atenção: índice parcial/)).not.toBeInTheDocument()
  })
})
