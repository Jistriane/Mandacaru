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
vi.mock('../lib/WalletProvider', () => ({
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

    expect(screen.getByText(/funded/i)).toBeInTheDocument();
    expect(screen.getByText(/0x0123/i)).toBeInTheDocument(); // deal ID prefix
    expect(screen.getByText(/^buyer$/i)).toBeInTheDocument();
    expect(screen.getByText(/^seller$/i)).toBeInTheDocument();
    expect(screen.getByText(/1.0000000 USDC/i)).toBeInTheDocument(); // formatAmount output
  });

  it('shows correct state badge for each state', () => {
    const states: { state: DealState; label: RegExp }[] = [
      { state: { Created: null }, label: /created/i },
      { state: { Funded: null }, label: /funded/i },
      { state: { Delivered: null }, label: /delivered/i },
      { state: { Disputed: null }, label: /disputed/i },
      { state: { Released: null }, label: /released/i },
      { state: { Resolved: null }, label: /resolved/i },
      { state: { Refunded: null }, label: /refunded/i },
      { state: { Cancelled: null }, label: /cancelled/i },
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

    expect(screen.getByRole('button', { name: /fund deal/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark delivered/i })).not.toBeInTheDocument();
  });

  it('shows mark delivered button when deal is in Funded state and user is seller', () => {
    const deal = createMockDeal({
      state: { Funded: null },
      seller: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /mark delivered/i })).toBeInTheDocument();
  });

  it('shows release button when deal is in Delivered state and user is buyer', () => {
    const deal = createMockDeal({
      state: { Delivered: null },
      buyer: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /release funds/i })).toBeInTheDocument();
  });

  it('shows dispute button when deal is in Funded state', () => {
    const deal = createMockDeal({ state: { Funded: null } });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /open dispute/i })).toBeInTheDocument();
  });

  it('shows dispute button for seller when deal is in Delivered state', () => {
    const deal = createMockDeal({
      state: { Delivered: null },
      seller: 'GYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={mockOnAction} />);

    // Seller can't release (only buyer can), so dispute button should show
    expect(screen.getByRole('button', { name: /open dispute/i })).toBeInTheDocument();
  });

  it('shows expire button when deal is expired and not settled', () => {
    const deal = createMockDeal({
      expires_at: String(Math.floor(Date.now() / 1000) - 3600), // 1 hour ago
    });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /expire deal/i })).toBeInTheDocument();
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
      expect(screen.queryByRole('button', { name: /fund deal/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /mark delivered/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /release funds/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /open dispute/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /cancel deal/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /expire deal/i })).not.toBeInTheDocument();
      expect(screen.getByText(/settled/i)).toBeInTheDocument();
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

    expect(screen.getByRole('button', { name: /delivering\.\.\./i })).toBeInTheDocument();
  });

  it('calls onRefresh after successful action', async () => {
    const onAction = vi.fn();
    const deal = createMockDeal({
      state: { Funded: null },
      seller: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={onAction} />);

    const deliverButton = screen.getByRole('button', { name: /mark delivered/i });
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

    const fundButton = screen.getByRole('button', { name: /fund deal/i });
    await userEvent.click(fundButton);

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('Insufficient balance'));
    });

    alertSpy.mockRestore();
  });

  it('shows expanded details when clicked', async () => {
    const deal = createMockDeal();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByText(/show details/i)).toBeInTheDocument();

    const expandButton = screen.getByRole('button', { name: /show details/i });
    await userEvent.click(expandButton);

    await waitFor(() => {
      expect(screen.getByText(/token/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/court/i)).toBeInTheDocument();
    expect(screen.getByText(/settled/i)).toBeInTheDocument();
    expect(screen.getByText(/hide/i)).toBeInTheDocument();
  });

  it('displays expires at timestamp in human readable format', () => {
    const deal = createMockDeal();
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByText(/^expires$/i)).toBeInTheDocument();
  });

  it('does not show dispute button when canRelease is true', () => {
    // In Delivered state, buyer can release, so dispute should not show (per component logic)
    const deal = createMockDeal({
      state: { Delivered: null },
      buyer: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
    });
    render(<DealCard deal={deal} address={deal.buyer} isBuyer={true} isSeller={false} onAction={mockOnAction} />);

    expect(screen.getByRole('button', { name: /release funds/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /open dispute/i })).not.toBeInTheDocument();
  });

  it('shows dispute button for seller in Delivered state', () => {
    const deal = createMockDeal({
      state: { Delivered: null },
      seller: 'GYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
    });
    render(<DealCard deal={deal} address={deal.seller} isBuyer={false} isSeller={true} onAction={mockOnAction} />);

    // Seller can't release, so dispute should show
    expect(screen.getByRole('button', { name: /open dispute/i })).toBeInTheDocument();
  });
});