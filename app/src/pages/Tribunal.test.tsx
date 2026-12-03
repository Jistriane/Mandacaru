import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import Tribunal from './Tribunal'

const { getArbiterCourtConfiguration, getCase, getDeal } = vi.hoisted(() => ({
  getArbiterCourtConfiguration: vi.fn(), getCase: vi.fn(), getDeal: vi.fn(),
}))
vi.mock('../lib/contracts', () => ({
  isContractsConfigured: () => true,
  getArbiterCourtConfiguration,
  getCase,
  getDeal,
}))
vi.mock('../components/DisputeFlow', () => ({
  DisputeFlow: ({ caseId, onAction }: { caseId: number; onAction: (action: string, data: { dealId: string }) => void }) => (
    <div>
      <p>Modal caso {caseId}</p>
      <button onClick={() => onAction('done', { dealId: '0x1234' })}>Concluir ação</button>
    </div>
  ),
}))

beforeEach(() => {
  getArbiterCourtConfiguration.mockResolvedValue({
    arbiters: [], evidenceWindowSecs: 3600, wiringLocked: true, escrowBound: true,
  })
})

describe('Tribunal', () => {
  it('consulta o primeiro caso no ID zero e não inventa árbitros', async () => {
    getCase.mockResolvedValueOnce({
      deal_id: '0x1234', buyer: 'GBUYER', seller: 'GSELLER',
      status: 'Open', split_bps: null,
    }).mockResolvedValueOnce(null)
    render(<Tribunal />)
    await waitFor(() => expect(getCase).toHaveBeenCalledWith(0))
    expect(await screen.findByText('Aberto')).toBeInTheDocument()
    expect(await screen.findByText(/nenhum árbitro cadastrado/i)).toBeInTheDocument()
    expect(screen.getByText('1 h')).toBeInTheDocument()
  })

  it('exibe a lista e o estado de configuração retornados pelo contrato', async () => {
    const arbiter = 'GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C'
    getArbiterCourtConfiguration.mockResolvedValue({
      arbiters: [arbiter], evidenceWindowSecs: 7200, wiringLocked: true, escrowBound: false,
    })
    getCase.mockResolvedValue(null)
    render(<Tribunal />)

    expect(await screen.findByTitle(arbiter)).toBeInTheDocument()
    expect(await screen.findByText('2 h')).toBeInTheDocument()
    expect(screen.getByText('sim', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByText('não', { selector: 'dd' })).toBeInTheDocument()
  })

  it('abre diretamente um caso fora da varredura', async () => {
    getCase.mockReset().mockImplementation(async (id: number) => id === 75 ? { deal_id: '0x1234' } : null)
    getDeal.mockResolvedValue({ id: '0x1234' })
    render(<Tribunal />)
    await userEvent.type(screen.getByLabelText('ID do caso'), '75')
    await userEvent.click(screen.getByRole('button', { name: 'Consultar caso' }))
    expect(await screen.findByText('Modal caso 75')).toBeInTheDocument()
    expect(getDeal).toHaveBeenCalledWith('0x1234')
  })

  it('recarrega a lista após a conclusão de uma ação no caso', async () => {
    let status = 'Open'
    getCase.mockReset().mockImplementation(async (id: number) => id === 0 ? {
      deal_id: '0x1234', buyer: 'GBUYER', seller: 'GSELLER',
      status, split_bps: status === 'Ruled' ? 5000 : null,
    } : null)
    getDeal.mockReset().mockResolvedValue({ id: '0x1234' })
    const user = userEvent.setup()
    render(<Tribunal />)
    expect(await screen.findByText('Aberto')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver caso 0' }))
    expect(await screen.findByText('Modal caso 0')).toBeInTheDocument()
    expect(getCase.mock.calls.map(([id]) => id)).toEqual([0, 1, 0])

    status = 'Ruled'
    await user.click(screen.getByRole('button', { name: 'Concluir ação' }))
    expect(await screen.findByText('Decidido (5000 bps)')).toBeInTheDocument()
    expect(screen.queryByText('Aberto')).not.toBeInTheDocument()
    expect(getCase.mock.calls.map(([id]) => id)).toEqual([0, 1, 0, 0, 1])
  })
})
