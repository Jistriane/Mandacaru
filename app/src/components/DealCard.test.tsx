// Unit tests for DealCard component
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DealCard } from './DealCard';
import { useTokenDecimals } from '../lib/useTokenDecimals';
import type { Deal, DealState } from '../types/contracts';

// Define mocks using vi.hoisted to avoid hoisting issues
const { mockFundDeal, mockMarkDelivered, mockReleaseDeal, mockDisputeDeal,
  mockExpireDeal, mockCancelDeal, mockIsContractsConfigured, mockSignTransaction, mockDecimals } = vi.hoisted(() => ({
  mockFundDeal: vi.fn().mockResolvedValue(undefined),
  mockMarkDelivered: vi.fn().mockResolvedValue(undefined),
  mockReleaseDeal: vi.fn().mockResolvedValue(undefined),
  mockDisputeDeal: vi.fn().mockResolvedValue(undefined),
  mockExpireDeal: vi.fn().mockResolvedValue(undefined),
  mockCancelDeal: vi.fn().mockResolvedValue(undefined),
  mockIsContractsConfigured: vi.fn().mockReturnValue(true),
  mockSignTransaction: vi.fn().mockResolvedValue({ signedTxXdr: 'signed-xdr' }),
  mockDecimals: vi.fn().mockResolvedValue(7),
}));

// Mock the contracts module
vi.mock('../lib/contracts', () => ({
  fundDeal: mockFundDeal,
  markDelivered: mockMarkDelivered,
  releaseDeal: mockReleaseDeal,
  disputeDeal: mockDisputeDeal,
  expireDeal: mockExpireDeal,
  cancelDeal: mockCancelDeal,
  isContractsConfigured: mockIsContractsConfigured,
  getTokenDecimals: mockDecimals,
}));

// Mock WalletContext
vi.mock('../lib/stellar', () => ({
  useWalletContext: () => ({
    address: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    signTransaction: mockSignTransaction,
  }),
}));

const createMockDeal = (overrides: Partial<Deal> = {}): Deal => ({
  id: '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  buyer: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
  seller: 'GYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
  token: 'GZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
  amount: '10000000', // 1 USDC in stroops (7 decimals)
  expires_at: String(Math.floor(Date.now() / 1000) + 86400),
  state: { Funded: null } as DealState,
  court: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  settled: false,
  split_bps: null,
  ...overrides,
});

describe('DealCard', () => {
  const mockOnAction = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockDecimals.mockReset().mockResolvedValue(7);
  });

  it('renders deal information correctly', async () => {
    const deal = createMockDeal();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByText(/financiado/i)).toBeInTheDocument();
    expect(screen.getByText(/0x0123/i)).toBeInTheDocument(); // deal ID prefix
    expect(screen.getByText(/^comprador$/i)).toBeInTheDocument();
    expect(screen.getByText(/^vendedor/i)).toBeInTheDocument();
    expect(await screen.findByText(/1\.0000000 \(token do deal\)/i)).toBeInTheDocument();
  });

  it('exibe unidades mínimas durante consulta e erro sem bloquear ações', async () => {
    let reject!: (e: Error) => void;
    mockDecimals.mockReturnValueOnce(new Promise((_, r) => { reject = r }));
    const deal = createMockDeal({ state: { Created: null } });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={mockOnAction} />);
    expect(screen.getByText('10000000 unidades mínimas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Financiar deal' })).toBeEnabled();
    await act(async () => reject(new Error('RPC offline')));
    expect(screen.getByText(/Decimais indisponíveis: RPC offline/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Financiar deal' }));
    expect(mockFundDeal).toHaveBeenCalled();
  });

  it('reconsulta decimais somente no card solicitado e mantém as ações disponíveis', async () => {
    let resolve!: (n: number) => void;
    mockDecimals.mockRejectedValueOnce(new Error('RPC offline'))
      .mockResolvedValueOnce(7)
      .mockReturnValueOnce(new Promise((r) => { resolve = r }));
    const first = createMockDeal({ state: { Created: null } });
    const second = createMockDeal({ id: '0x9876543210abcdef', token: 'outro' });
    render(<>
      <DealCard deal={first} address={first.buyer} isBuyer isSeller={false} onAction={mockOnAction} />
      <DealCard deal={second} address={second.buyer} isBuyer isSeller={false} onAction={mockOnAction} />
    </>);
    const [card1, card2] = screen.getAllByTestId('deal-card').map((card) => within(card));
    expect(await card1.findByText(/Decimais indisponíveis: RPC offline/)).toBeInTheDocument();
    expect(await card2.findByText('1.0000000 (token do deal)')).toBeInTheDocument();
    await userEvent.click(card1.getByRole('button', { name: 'Consultar decimais novamente' }));
    expect(card1.getByText('10000000 unidades mínimas')).toBeInTheDocument();
    expect(card1.getByText('Consultando decimais do token.')).toBeInTheDocument();
    expect(card1.getByRole('button', { name: 'Financiar deal' })).toBeEnabled();
    expect(card2.getByText('1.0000000 (token do deal)')).toBeInTheDocument();
    await act(async () => resolve(6));
    expect(card1.getByText('10.000000 (token do deal)')).toBeInTheDocument();
    expect(mockDecimals).toHaveBeenCalledTimes(3);
  });

  it('mantém unidades mínimas e permite tentar de novo após outra falha', async () => {
    mockDecimals.mockRejectedValueOnce(new Error('primeira falha'))
      .mockRejectedValueOnce(new Error('segunda falha'))
      .mockResolvedValueOnce(6);
    const deal = createMockDeal();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={mockOnAction} />);
    expect(await screen.findByText(/primeira falha/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Consultar decimais novamente' }));
    expect(await screen.findByText(/segunda falha/)).toBeInTheDocument();
    expect(screen.getByText('10000000 unidades mínimas')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Consultar decimais novamente' }));
    expect(await screen.findByText('10.000000 (token do deal)')).toBeInTheDocument();
  });

  it('ignora decimais antigos ao mudar o token', async () => {
    let resolve!: (n: number) => void;
    mockDecimals.mockReturnValueOnce(new Promise((r) => { resolve = r })).mockResolvedValue(6);
    const deal = createMockDeal();
    const { rerender } = render(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={mockOnAction} />);
    rerender(<DealCard deal={{ ...deal, token: 'outro' }} address={deal.buyer} isBuyer isSeller={false} onAction={mockOnAction} />);
    expect(await screen.findByText('10.000000 (token do deal)')).toBeInTheDocument();
    await act(async () => resolve(18));
    expect(screen.getByText('10.000000 (token do deal)')).toBeInTheDocument();
  });

  it('consulta novamente sem reutilizar metadados ao reativar a consulta', async () => {
    let resolve!: (n: number) => void;
    mockDecimals.mockResolvedValueOnce(7)
      .mockReturnValueOnce(new Promise((r) => { resolve = r }));
    const { result, rerender } = renderHook(
      ({ enabled }) => useTokenDecimals('token', enabled),
      { initialProps: { enabled: true } },
    );
    await waitFor(() => expect(result.current.metadata.status).toBe('ready'));
    rerender({ enabled: false });
    expect(result.current.metadata.status).toBe('loading');
    rerender({ enabled: true });
    expect(result.current.metadata.status).toBe('loading');
    await act(async () => resolve(6));
    expect(result.current.metadata).toEqual({ token: 'token', status: 'ready', decimals: 6 });
  });

  it('shows correct state badge for each state', () => {
    const states: { state: DealState; label: RegExp }[] = [
      { state: { Created: null }, label: /criado/i },
      { state: { Funded: null }, label: /financiado/i },
      { state: { Delivered: null }, label: /entregue/i },
      { state: { Disputed: null }, label: /em disputa/i },
      { state: { Released: null }, label: /liberado/i },
      { state: { Resolved: null }, label: /resolvido/i },
      { state: { Refunded: null }, label: /reembolsado/i },
      { state: { Cancelled: null }, label: /cancelado/i },
    ];

    states.forEach(({ state, label }) => {
      const { unmount } = render(
        <DealCard
          deal={createMockDeal({ state })}
          address="GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
          isBuyer={true}
          isSeller={false}
          onAction={mockOnAction}
        />
      );
      expect(screen.getByText(label)).toBeInTheDocument();
      unmount();
    });
  });

  it('shows fund button when deal is in Created state and user is buyer', () => {
    const deal = createMockDeal({ state: { Created: null } });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /financiar deal/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /marcar como entregue/i })).not.toBeInTheDocument();
  });

  it('offers cancellation only to the connected buyer for Created', async () => {
    const deal = createMockDeal({ state: { Created: null } });
    const onAction = vi.fn();
    const { rerender } = render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller onAction={onAction} />);
    expect(screen.queryByRole('button', { name: /cancelar deal/i })).not.toBeInTheDocument();
    rerender(<DealCard deal={{ ...deal, state: { Funded: null } }} address={deal.buyer} isBuyer isSeller={false} onAction={onAction} />);
    expect(screen.queryByRole('button', { name: /cancelar deal/i })).not.toBeInTheDocument();
    rerender(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={onAction} />);
    const cancel = screen.getByRole('button', { name: /cancelar deal/i });
    expect(cancel.parentElement?.closest('button')).toBeNull();
    await userEvent.click(cancel);
    await waitFor(() => expect(onAction).toHaveBeenCalledWith('done', deal.id));
    expect(mockCancelDeal).toHaveBeenCalledWith(deal.id, expect.any(Function), deal.buyer);
    expect(onAction).toHaveBeenCalledWith('cancel', deal.id);
  });

  it('reports a cancellation failure and requests reconciliation', async () => {
    mockCancelDeal.mockRejectedValueOnce(new Error('recusada'));
    const deal = createMockDeal({ state: { Created: null } });
    const onAction = vi.fn();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={onAction} />);
    await userEvent.click(screen.getByRole('button', { name: /cancelar deal/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/recusada/i));
    expect(onAction).toHaveBeenCalledWith('failed', deal.id);
    expect(onAction).not.toHaveBeenCalledWith('done', deal.id);
  });

  it.each(['preparação', 'assinatura', 'desmontagem'])(
    'interrompe a ação após mudança de carteira ou %s', async (fase) => {
      let resolve!: () => void;
      const pending = new Promise<void>((r) => { resolve = r; });
      const sent = vi.fn();
      mockFundDeal.mockImplementationOnce(async (_id, sign) => {
        if (fase !== 'assinatura') await pending;
        await sign('xdr-simulado');
        sent();
      });
      if (fase === 'assinatura') mockSignTransaction.mockImplementationOnce(async () => {
        await pending;
        return { signedTxXdr: 'assinado' };
      });
      const deal = createMockDeal({ state: { Created: null } });
      const onAction = vi.fn();
      const { rerender, unmount } = render(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={onAction} />);
      await userEvent.click(screen.getByRole('button', { name: 'Financiar deal' }));
      await waitFor(() => expect(fase === 'assinatura' ? mockSignTransaction : mockFundDeal).toHaveBeenCalled());
      if (fase === 'desmontagem') {
        unmount();
      } else {
        rerender(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller onAction={onAction} />);
        rerender(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={onAction} />);
      }
      await act(async () => resolve());
      if (fase !== 'desmontagem') expect(screen.getByRole('alert')).toHaveTextContent('Carteira alterada ou desconectada');
      if (fase !== 'assinatura') expect(mockSignTransaction).not.toHaveBeenCalled();
      expect(sent).not.toHaveBeenCalled();
      expect(onAction).toHaveBeenCalledWith('failed', deal.id);
    },
  );

  it.each([
    ['fund', { Created: null }, true, false, 'Financiar deal', mockFundDeal],
    ['cancel', { Created: null }, true, false, 'Cancelar deal', mockCancelDeal],
    ['deliver', { Funded: null }, false, true, 'Marcar como entregue', mockMarkDelivered],
    ['release', { Delivered: null }, true, false, 'Liberar fundos', mockReleaseDeal],
    ['dispute', { Funded: null }, true, false, 'Abrir disputa', mockDisputeDeal],
    ['expire', { Created: null }, true, false, 'Expirar deal', mockExpireDeal],
  ] as const)('reports failure and completes loading for %s', async (action, state, isBuyer, isSeller, label, mock) => {
    mock.mockRejectedValueOnce('erro de carteira');
    const deal = createMockDeal({ state, expires_at: String(Math.floor(Date.now() / 1000) - 60) });
    const onAction = vi.fn();
    render(<DealCard deal={deal} address={isBuyer ? deal.buyer : deal.seller} isBuyer={isBuyer} isSeller={isSeller} onAction={onAction} />);
    await userEvent.click(screen.getByRole('button', { name: label }));
    expect(await screen.findByRole('alert')).toHaveTextContent('erro de carteira');
    expect(onAction.mock.calls).toEqual([[action, deal.id], ['failed', deal.id]]);
  });

  it('shows mark delivered button when deal is in Funded state and user is seller', () => {
    const deal = createMockDeal({
      state: { Funded: null },
      seller: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /marcar como entregue/i })).toBeInTheDocument();
  });

  it('shows release button when deal is in Delivered state and user is buyer', () => {
    const deal = createMockDeal({
      state: { Delivered: null },
      buyer: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /liberar fundos/i })).toBeInTheDocument();
  });

  it('shows dispute button when deal is in Funded state', () => {
    const deal = createMockDeal({ state: { Funded: null } });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /abrir disputa/i })).toBeInTheDocument();
  });

  it('does not offer dispute to seller, because the contract requires buyer authorization', () => {
    const deal = createMockDeal({
      state: { Delivered: null },
      seller: 'GYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={mockOnAction} />);

    expect(screen.queryByRole('button', { name: /abrir disputa/i })).not.toBeInTheDocument();
  });

  it('shows expire button when deal is expired and not settled', () => {
    const deal = createMockDeal({
      expires_at: String(Math.floor(Date.now() / 1000) - 3600), // 1 hour ago
    });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /expirar deal/i })).toBeInTheDocument();
  });

  it('hides action buttons for terminal states', () => {
    const terminalStates: DealState[] = [
      { Released: null },
      { Resolved: null },
      { Refunded: null },
      { Cancelled: null },
    ];

    terminalStates.forEach(state => {
      const { unmount } = render(
        <DealCard
          deal={createMockDeal({ state, settled: true })}
          address="GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
          isBuyer={true}
          isSeller={false}
          onAction={mockOnAction}
        />
      );
      expect(screen.queryByRole('button', { name: /financiar deal/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /marcar como entregue/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /liberar fundos/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /abrir disputa/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /expirar deal/i })).not.toBeInTheDocument();
      expect(screen.getByText(/liquidado/i)).toBeInTheDocument();
      unmount();
    });
  });

  it('shows loading state when loadingAction matches deal id', () => {
    const deal = createMockDeal({
      state: { Funded: null },
      seller: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    // Pass loadingAction that matches deal.id to simulate loading state
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={mockOnAction} loadingAction={deal.id} />);

    expect(screen.getByRole('button', { name: /registrando entrega\.\.\./i })).toBeInTheDocument();
  });

  it('calls onRefresh after successful action', async () => {
    const onAction = vi.fn();
    const deal = createMockDeal({
      state: { Funded: null },
      seller: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={onAction} />);

    const deliverButton = screen.getByRole('button', { name: /marcar como entregue/i });
    await userEvent.click(deliverButton);

    await waitFor(() => {
      expect(onAction).toHaveBeenCalledWith('done', deal.id);
    });
  });

  it('displays error message on action failure', async () => {
    mockFundDeal.mockRejectedValueOnce(new Error('Insufficient balance'));

    const deal = createMockDeal({ state: { Created: null } });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    const fundButton = screen.getByRole('button', { name: /financiar deal/i });
    await userEvent.click(fundButton);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Insufficient balance/i);
    });
  });

  it('shows expanded details when clicked', async () => {
    const deal = createMockDeal();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByText(/ver detalhes/i)).toBeInTheDocument();

    const expandButton = screen.getByRole('button', { name: /ver detalhes/i });
    await userEvent.click(expandButton);

    await waitFor(() => {
      expect(screen.getByText(/^token$/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/tribunal/i)).toBeInTheDocument();
    expect(screen.getByText(/liquidado/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ocultar detalhes/i })).toBeInTheDocument();
  });

  it('displays expires at timestamp in human readable format', () => {
    const deal = createMockDeal();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByText(/^expira em/i)).toBeInTheDocument();
  });

  it('allows buyer to dispute or release a delivered deal', () => {
    const deal = createMockDeal({
      state: { Delivered: null },
      buyer: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /liberar fundos/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /abrir disputa/i })).toBeInTheDocument();
  });

  it('does not offer expiration for a disputed deal', () => {
    const deal = createMockDeal({
      state: { Disputed: null },
      expires_at: String(Math.floor(Date.now() / 1000) - 3600),
      seller: 'GYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={mockOnAction} />);

    expect(screen.queryByRole('button', { name: /expirar deal/i })).not.toBeInTheDocument();
  });

  it('opens the disputed case without nesting buttons', async () => {
    const deal = createMockDeal({ state: { Disputed: null } });
    const onAction = vi.fn();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={onAction} />);
    const button = screen.getByRole('button', { name: /ver disputa/i });
    expect(button.closest('button')?.parentElement?.closest('button')).toBeNull();
    await userEvent.click(button);
    expect(onAction).toHaveBeenCalledWith('evidence', deal.id);
    expect(screen.queryByRole('button', { name: /abrir disputa/i })).not.toBeInTheDocument();
  });
});