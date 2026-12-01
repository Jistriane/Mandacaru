import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { StrKey } from '@stellar/stellar-sdk'
import { Buffer } from 'buffer'
import { describe, expect, it, vi } from 'vitest'
import Novo from './Novo'

const buyer = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1))
const seller = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 2))
vi.mock('../lib/stellar', () => ({
  useWalletContext: () => ({ address: buyer, signTransaction: vi.fn() }),
}))
vi.mock('../lib/contracts', () => ({
  createDeal: vi.fn(),
  isContractsConfigured: () => true,
}))

describe('Novo escrow', () => {
  it.each([
    ['comprador', `G${'A'.repeat(55)}`],
    ['vendedor', `G${'0'.repeat(55)}`],
  ])('rejeita endereço %s inválido mesmo com prefixo e comprimento corretos', async (campo, invalido) => {
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    const comprador = screen.getByLabelText(/comprador/i)
    const vendedor = screen.getByLabelText(/vendedor/i)
    await user.type(comprador, campo === 'comprador' ? invalido : buyer)
    await user.type(vendedor, campo === 'vendedor' ? invalido : seller)
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('alert')).toHaveTextContent(`Endereço do ${campo} inválido`)
    expect(screen.queryByLabelText(/valor do token/i)).not.toBeInTheDocument()
    const input = campo === 'comprador' ? comprador : vendedor
    await user.clear(input)
    await user.type(input, campo === 'comprador' ? buyer : seller)
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText(/valor do token/i)).toBeInTheDocument()
  })

  it('valida o prazo antes da revisão e exige assinatura do comprador', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    await user.type(screen.getByLabelText(/comprador/i), seller)
    await user.type(screen.getByLabelText(/vendedor/i), buyer)
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.type(screen.getByLabelText(/valor do token/i), '1')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    const prazo = screen.getByLabelText(/prazo \(dias\)/i)
    await user.clear(prazo)
    await user.type(prazo, '0')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('entre 1 e 365')
    await user.clear(prazo)
    await user.type(prazo, '30')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('button', { name: 'Criar escrow' })).toBeDisabled()
    expect(screen.getByText(/conecte a carteira do comprador/i)).toBeInTheDocument()
  })

  it('mostra o valor bruto sem inventar taxa ou líquido na revisão', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    await user.type(screen.getByLabelText(/vendedor/i), seller)
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.type(screen.getByLabelText(/valor do token/i), '100')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))

    const bruto = screen.getByText('Valor bruto').parentElement!
    const taxa = screen.getByText('Taxa efetiva').parentElement!
    const liquido = screen.getByText('Líquido efetivo ao vendedor').parentElement!
    expect(within(bruto).getByText('100.0000000')).toBeInTheDocument()
    expect(within(taxa).getByText('Não disponível')).toBeInTheDocument()
    expect(within(liquido).getByText('Não disponível')).toBeInTheDocument()
    expect(screen.getByText(/não é consultada nesta prévia/i)).toBeInTheDocument()
    expect(screen.queryByText(/1%/)).not.toBeInTheDocument()
    expect(screen.queryByText('1.0000000')).not.toBeInTheDocument()
    expect(screen.queryByText('99.0000000')).not.toBeInTheDocument()
  })
})
