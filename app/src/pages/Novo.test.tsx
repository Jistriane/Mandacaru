import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { StrKey } from '@stellar/stellar-sdk'
import { Buffer } from 'buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDeal, getTokenDecimals } from '../lib/contracts'
import { NETWORK_PASSPHRASE } from '../lib/network'
import Novo from './Novo'

const buyer = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1))
const seller = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 2))
const validToken = StrKey.encodeContract(Buffer.alloc(32, 3))
const tokenConfig = vi.hoisted(() => ({ usdc: '' }))
const walletState = vi.hoisted(() => ({ address: null as string | null }))
const signTransaction = vi.hoisted(() => vi.fn())
vi.mock('../types/contracts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../types/contracts')>(),
  TOKENS: tokenConfig,
}))
vi.mock('../lib/stellar', () => ({
  useWalletContext: () => ({ address: walletState.address, signTransaction }),
}))
vi.mock('../lib/contracts', () => ({
  createDeal: vi.fn(),
  getTokenDecimals: vi.fn(),
  isContractsConfigured: () => true,
}))

describe('Novo escrow', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    tokenConfig.usdc = validToken
    walletState.address = buyer
    vi.mocked(getTokenDecimals).mockResolvedValue(7)
    signTransaction.mockResolvedValue({ signedTxXdr: 'assinado' })
  })

  it.each([
    ['', 'Token não configurado'],
    [`C${'A'.repeat(55)}`, 'ID do token inválido'],
  ])('bloqueia avanço e publicação com token ausente ou inválido', async (token, mensagem) => {
    const user = userEvent.setup()
    tokenConfig.usdc = token
    render(<MemoryRouter><Novo /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText(/decimais ainda não disponíveis/i)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(mensagem))).toBeInTheDocument()
    await user.type(screen.getByLabelText(/valor do token/i), '1')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('alert')).toHaveTextContent(mensagem)
    expect(screen.queryByLabelText(/prazo \(dias\)/i)).not.toBeInTheDocument()
    expect(createDeal).not.toHaveBeenCalled()
  })

  it.each([
    ['', 'Token não configurado'],
    [`C${'A'.repeat(55)}`, 'ID do token inválido'],
  ])('impede publicação no handler se o token mudar após abrir a revisão', async (token, mensagem) => {
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.type(screen.getByLabelText(/valor do token/i), '1')
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    const publicar = screen.getByRole('button', { name: 'Criar escrow' })
    expect(publicar).toBeEnabled()
    tokenConfig.usdc = token
    await user.click(publicar)
    expect(screen.getByRole('alert')).toHaveTextContent(mensagem)
    expect(screen.getByRole('button', { name: 'Criar escrow' })).toBeDisabled()
    expect(createDeal).not.toHaveBeenCalled()
  })

  it.each([
    ['comprador', `G${'A'.repeat(55)}`],
    ['vendedor', `G${'0'.repeat(55)}`],
  ])('rejeita endereço %s inválido mesmo com prefixo e comprimento corretos', async (campo, invalido) => {
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    const comprador = screen.getByLabelText(/comprador/i)
    const vendedor = screen.getByLabelText(/vendedor/i)
    await user.clear(comprador)
    await user.clear(vendedor)
    fireEvent.change(comprador, { target: { value: campo === 'comprador' ? invalido : buyer } })
    fireEvent.change(vendedor, { target: { value: campo === 'vendedor' ? invalido : seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('alert')).toHaveTextContent(`Endereço do ${campo} inválido`)
    expect(screen.queryByLabelText(/valor do token/i)).not.toBeInTheDocument()
    const input = campo === 'comprador' ? comprador : vendedor
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Chave pública Stellar inválida (G...). Confira o endereço e o checksum.')).toBeInTheDocument()
    await user.clear(input)
    fireEvent.change(input, { target: { value: campo === 'comprador' ? buyer : seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByLabelText(/valor do token/i)).toBeInTheDocument()
  })

  it('valida o prazo antes da revisão e exige assinatura do comprador', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    const comprador = screen.getByLabelText(/comprador/i)
    const vendedor = screen.getByLabelText(/vendedor/i)
    fireEvent.change(comprador, { target: { value: seller } })
    fireEvent.change(vendedor, { target: { value: buyer } })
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

  it.each([[0, '42', '42'], [6, '1.000001', '1000001'], [7, '1.0000001', '10000001'],
    [18, '0.000000000000000001', '1'], [30, '0.000000000000000000000000000001', '1']] as const)(
    'publica exatamente com %i decimais', async (decimals, amount, raw) => {
      vi.mocked(getTokenDecimals).mockResolvedValue(decimals)
      vi.mocked(createDeal).mockResolvedValue('deal-id')
      const user = userEvent.setup()
      render(<MemoryRouter><Novo /></MemoryRouter>)
      fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await screen.findByText(`Decimais consultados: ${decimals}.`)
      fireEvent.change(screen.getByLabelText(/valor do token/i), { target: { value: amount } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await user.click(screen.getByRole('button', { name: 'Criar escrow' }))
      await waitFor(() => expect(createDeal).toHaveBeenCalledWith(buyer, seller, validToken, raw, expect.any(Number), expect.any(Function), buyer))
      expect(getTokenDecimals).toHaveBeenCalledTimes(2)
    })

  it('bloqueia carregamento e falha, e permite nova tentativa', async () => {
    let reject!: (e: Error) => void
    vi.mocked(getTokenDecimals).mockReturnValueOnce(new Promise((_, r) => { reject = r }))
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    await act(async () => reject(new Error('RPC offline')))
    expect(screen.getByText(/RPC offline/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.queryByLabelText(/prazo \(dias\)/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Decimais consultados: 7.')).toBeInTheDocument()
  })

  it('ignora resposta atrasada de token anterior', async () => {
    let resolve!: (n: number) => void
    vi.mocked(getTokenDecimals).mockReturnValueOnce(new Promise((r) => { resolve = r })).mockResolvedValue(6)
    const { rerender } = render(<MemoryRouter><Novo /></MemoryRouter>)
    tokenConfig.usdc = StrKey.encodeContract(Buffer.alloc(32, 4))
    rerender(<MemoryRouter><Novo /></MemoryRouter>)
    await waitFor(() => expect(getTokenDecimals).toHaveBeenCalledTimes(2))
    await act(async () => resolve(18))
    fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Decimais consultados: 6.')).toBeInTheDocument()
  })

  it('não publica nem invalida metadados novos se a revalidação antiga falhar atrasada', async () => {
    let reject!: (e: Error) => void
    vi.mocked(getTokenDecimals).mockResolvedValueOnce(7)
      .mockReturnValueOnce(new Promise((_, r) => { reject = r }))
      .mockResolvedValue(6)
    const user = userEvent.setup()
    const { rerender } = render(<MemoryRouter><Novo /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByText('Decimais consultados: 7.')
    fireEvent.change(screen.getByLabelText(/valor do token/i), { target: { value: '1' } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Criar escrow' }))
    tokenConfig.usdc = StrKey.encodeContract(Buffer.alloc(32, 4))
    rerender(<MemoryRouter><Novo /></MemoryRouter>)
    await waitFor(() => expect(getTokenDecimals).toHaveBeenCalledTimes(3))
    await act(async () => reject(new Error('consulta antiga')))
    expect(createDeal).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Token alterado')
    await user.click(screen.getByRole('button', { name: 'Voltar' }))
    await user.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(await screen.findByText('Decimais consultados: 6.')).toBeInTheDocument()
  })

  it('rejeita mudanças ou falhas na revalidação antes de enviar', async () => {
    vi.mocked(getTokenDecimals).mockResolvedValueOnce(7).mockResolvedValueOnce(6).mockResolvedValue(7)
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByText('Decimais consultados: 7.')
    fireEvent.change(screen.getByLabelText(/valor do token/i), { target: { value: '1' } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Criar escrow' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Decimais alterados desde a revisão/)
    expect(createDeal).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Criar escrow' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Criar escrow' })).toBeEnabled())
    vi.mocked(getTokenDecimals).mockRejectedValueOnce(new Error('offline'))
    await user.click(screen.getByRole('button', { name: 'Criar escrow' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Falha ao consultar decimais: offline/))
    expect(createDeal).not.toHaveBeenCalled()
  })

  it.each(['outra carteira', 'desconexão', 'troca e retorno'])(
    'interrompe a criação após %s durante a revalidação', async (cenario) => {
      let resolve!: (n: number) => void
      vi.mocked(getTokenDecimals).mockResolvedValueOnce(7)
        .mockReturnValueOnce(new Promise((r) => { resolve = r }))
      const user = userEvent.setup()
      const { rerender } = render(<MemoryRouter><Novo /></MemoryRouter>)
      fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await screen.findByText('Decimais consultados: 7.')
      fireEvent.change(screen.getByLabelText(/valor do token/i), { target: { value: '1' } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await user.click(screen.getByRole('button', { name: 'Criar escrow' }))
      walletState.address = cenario === 'desconexão' ? null : seller
      rerender(<MemoryRouter><Novo /></MemoryRouter>)
      if (cenario === 'troca e retorno') {
        walletState.address = buyer
        rerender(<MemoryRouter><Novo /></MemoryRouter>)
      }
      await act(async () => resolve(7))
      expect(screen.getByRole('alert')).toHaveTextContent('Carteira alterada ou desconectada')
      expect(createDeal).not.toHaveBeenCalled()
    },
  )

  it.each(['preparação', 'assinatura'])(
    'interrompe a criação se a carteira mudar durante a %s', async (fase) => {
      let resolve!: () => void
      const espera = new Promise<void>((r) => { resolve = r })
      const envio = vi.fn()
      vi.mocked(createDeal).mockImplementation(async (_buyer, _seller, _token, _amount, _expiry, sign) => {
        if (fase === 'preparação') await espera
        await sign('xdr-simulado')
        envio()
        return 'id'
      })
      if (fase === 'assinatura') signTransaction.mockImplementation(async () => {
        await espera
        return { signedTxXdr: 'assinado' }
      })
      const user = userEvent.setup()
      const { rerender } = render(<MemoryRouter><Novo /></MemoryRouter>)
      fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await screen.findByText('Decimais consultados: 7.')
      fireEvent.change(screen.getByLabelText(/valor do token/i), { target: { value: '1' } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await user.click(screen.getByRole('button', { name: 'Criar escrow' }))
      await waitFor(() => expect(fase === 'assinatura' ? signTransaction : createDeal).toHaveBeenCalled())
      walletState.address = seller
      rerender(<MemoryRouter><Novo /></MemoryRouter>)
      await act(async () => resolve())
      expect(screen.getByRole('alert')).toHaveTextContent('Carteira alterada ou desconectada')
      if (fase === 'preparação') expect(signTransaction).not.toHaveBeenCalled()
      expect(envio).not.toHaveBeenCalled()
    },
  )

  it('encaminha assinatura e campos ao criar com metadados consultados', async () => {
    vi.mocked(createDeal).mockImplementation(async (_buyer, _seller, _token, _amount, _expiry, sign, _address) => {
      expect(await sign('xdr-simulado')).toEqual({ signedTxXdr: 'assinado' })
      return 'id'
    })
    const user = userEvent.setup()
    render(<MemoryRouter><Novo /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByText('Decimais consultados: 7.')
    fireEvent.change(screen.getByLabelText(/valor do token/i), { target: { value: '1.2345678' } })
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    await user.click(screen.getByRole('button', { name: 'Criar escrow' }))
    await waitFor(() => expect(signTransaction).toHaveBeenCalledWith('xdr-simulado', {
      networkPassphrase: NETWORK_PASSPHRASE, accountToSign: buyer,
    }))
    expect(createDeal).toHaveBeenCalledWith(buyer, seller, validToken, '12345678', expect.any(Number), expect.any(Function), buyer)
  })

  it.each([['1.0000001', 'até 6 casas'], [(2n ** 127n).toString(), 'limite do contrato']])(
    'bloqueia quantia inválida %s', async (amount, message) => {
      vi.mocked(getTokenDecimals).mockResolvedValue(6)
      const user = userEvent.setup()
      render(<MemoryRouter><Novo /></MemoryRouter>)
      fireEvent.change(screen.getByLabelText(/vendedor/i), { target: { value: seller } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      await screen.findByText('Decimais consultados: 6.')
      fireEvent.change(screen.getByLabelText(/valor do token/i), { target: { value: amount } })
      await user.click(screen.getByRole('button', { name: 'Continuar' }))
      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(createDeal).not.toHaveBeenCalled()
    })
})
