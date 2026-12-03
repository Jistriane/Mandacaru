import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import Recibos from './Recibos'

const mocks = vi.hoisted(() => ({
  balance: vi.fn(),
  metadata: vi.fn(),
  supply: vi.fn(),
  configured: vi.fn(),
}))

vi.mock('../lib/stellar', () => ({
  useWalletContext: () => ({ address: 'GTEST' }),
}))

vi.mock('../lib/contracts', () => ({
  getReceiptBalance: mocks.balance,
  getReceiptMetadata: mocks.metadata,
  getReceiptTotalSupply: mocks.supply,
  isContractsConfigured: mocks.configured,
}))

describe('Recibos', () => {
  beforeEach(() => {
    mocks.configured.mockReturnValue(true)
    mocks.balance.mockResolvedValue('1234567')
    mocks.metadata.mockResolvedValue({ name: 'Receipt', symbol: 'RCT', decimals: 6 })
    mocks.supply.mockResolvedValue('1234567')
  })

  it('explica histórico e unidades sem mudar a apresentação dos valores', async () => {
    render(<Recibos />)

    expect(screen.getByText(/podem permanecer após a liquidação/i)).toHaveTextContent(
      'O saldo e a oferta total não representam a custódia atual nem um extrato detalhado dos deals.',
    )
    expect(screen.getByText(/sem conversão entre decimais/i)).toHaveTextContent(
      'o agregado não identifica nem converte os tokens de origem',
    )
    expect(await screen.findByText('Saldo: 1.234567 RCT')).toBeInTheDocument()
    expect(screen.getByText('1234567')).toBeInTheDocument()
    expect(screen.getByText('unidades base')).toBeInTheDocument()
  })

  it('distingue o ciclo local da versão implantada e explica queimas voluntárias', () => {
    render(<Recibos />)

    expect(screen.getByText(/O ciclo abaixo descreve o código local/i)).toHaveTextContent(
      'A Futurenet existente não foi atualizada; a versão dos contratos implantados não foi revalidada',
    )
    expect(screen.getByText('fund').closest('li')).toHaveTextContent(
      'cunha o valor bruto do deal para cada um: comprador e vendedor',
    )
    expect(screen.getByText('release, refund e resolve').closest('li')).toHaveTextContent(
      'não alteram esses recibos, inclusive na liquidação por expiração',
    )
    expect(screen.getByText('cancelamento antes de fund').closest('li')).toHaveTextContent(
      'não cunha recibos',
    )
    expect(screen.getByText(/O titular pode autorizar um spender/i)).toHaveTextContent(
      'a queimar saldo via burn_from; o minter também pode queimar recibos',
    )
  })

  it('mantém o saldo em unidades base quando os metadados falham', async () => {
    mocks.metadata.mockRejectedValue(new Error('indisponível'))
    render(<Recibos />)

    expect(await screen.findByText('Saldo em unidades base: 1234567')).toBeInTheDocument()
    expect(screen.getByText('Não foi possível consultar os recibos.')).toBeInTheDocument()
    expect(screen.getByText(/não representam a custódia atual/i)).toBeInTheDocument()
  })

  it('mantém saldo bruto para decimais não suportados', async () => {
    mocks.metadata.mockResolvedValue({ name: 'Receipt', symbol: 'RCT', decimals: 4294967295 })
    render(<Recibos />)
    expect(await screen.findByText('Saldo em unidades base: 1234567 (decimais não suportados)')).toBeInTheDocument()
  })
})
