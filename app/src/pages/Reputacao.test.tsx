import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Reputacao from './Reputacao'

const mocks = vi.hoisted(() => ({
  address: 'GCONNECTED',
  getReputation: vi.fn().mockResolvedValue({ completed: 3, disputed: 1, won: 1, lost: 0 }),
}))

vi.mock('../lib/stellar', () => ({ useWalletContext: () => ({ address: mocks.address }) }))
vi.mock('../lib/contracts', () => ({
  isContractsConfigured: () => true,
  getReputation: mocks.getReputation,
}))

describe('Reputação', () => {
  it('consulta a carteira conectada e não mostra zeros enquanto aguarda', async () => {
    render(<Reputacao />)
    expect(screen.getByRole('heading', { name: 'Reputação' })).toBeInTheDocument()
    expect(screen.getByText('Consultando reputação...')).toBeInTheDocument()
    await waitFor(() => expect(mocks.getReputation).toHaveBeenCalledWith('GCONNECTED'))
    expect(await screen.findByText('3')).toBeInTheDocument()
  })
})
