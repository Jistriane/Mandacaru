// Unit tests for DealCard component
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DealCard } from './DealCard';
import type { Deal, DealState } from '../types/contracts';

// Define mocks using vi.hoisted to avoid hoisting issues
const { mockFundDeal, mockMarkDelivered, mockReleaseDeal, mockDisputeDeal,
  mockExpireDeal, mockCancelDeal, mockIsContractsConfigured, mockSignTransaction } = vi.hoisted(() => ({
  mockFundDeal: vi.fn().mockResolvedValue(undefined),
  mockMarkDelivered: vi.fn().mockResolvedValue(undefined),
  mockReleaseDeal: vi.fn().mockResolvedValue(undefined),
  mockDisputeDeal: vi.fn().mockResolvedValue(undefined),
  mockExpireDeal: vi.fn().mockResolvedValue(undefined),
  mockCancelDeal: vi.fn().mockResolvedValue(undefined),
  mockIsContractsConfigured: vi.fn().mockReturnValue(true),
  mockSignTransaction: vi.fn().mockResolvedValue({ signedTxXdr: 'signed-xdr' }),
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
  });

  it('renders deal information correctly', () => {
    const deal = createMockDeal();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByText(/financiado/i)).toBeInTheDocument();
    expect(screen.getByText(/0x0123/i)).toBeInTheDocument(); // deal ID prefix
    expect(screen.getByText(/^comprador$/i)).toBeInTheDocument();
    expect(screen.getByText(/^vendedor/i)).toBeInTheDocument();
    expect(screen.getByText(/1\.0000000 \(token do deal\)/i)).toBeInTheDocument();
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

  it('reports a cancellation failure and requests a refresh', async () => {
    mockCancelDeal.mockRejectedValueOnce(new Error('recusada'));
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const deal = createMockDeal({ state: { Created: null } });
    const onAction = vi.fn();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer isSeller={false} onAction={onAction} />);
    await userEvent.click(screen.getByRole('button', { name: /cancelar deal/i }));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('recusada')));
    expect(onAction).toHaveBeenCalledWith('done', deal.id);
    alertSpy.mockRestore();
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
    mockFundDeal.mockRejectedValue(new Error('Insufficient balance'));

    // Mock window.alert
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

    const deal = createMockDeal({ state: { Created: null } });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    const fundButton = screen.getByRole('button', { name: /financiar deal/i });
    await userEvent.click(fundButton);

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('Insufficient balance'));
    });

    alertSpy.mockRestore();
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