// Unit tests for CreateDeal component
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreateDeal } from './CreateDeal';

// Valid 56-char Stellar addresses (G + 55 chars = 56 total)
const BUYER_ADDRESS = 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX';
const SELLER_ADDRESS = 'GYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY';

// Define mocks using vi.hoisted to avoid hoisting issues
const { mockCreateDeal, mockIsContractsConfigured, mockSignTransaction } = vi.hoisted(() => ({
  mockCreateDeal: vi.fn().mockResolvedValue('0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  mockIsContractsConfigured: vi.fn().mockReturnValue(true),
  mockSignTransaction: vi.fn().mockResolvedValue({ signedTxXdr: 'signed-xdr' }),
}));

// Mock the contracts module
vi.mock('../lib/contracts', () => ({
  createDeal: mockCreateDeal,
  isContractsConfigured: mockIsContractsConfigured,
}));

// Mock WalletProvider
vi.mock('../lib/WalletProvider', () => ({
  useWalletContext: () => ({
    address: BUYER_ADDRESS,
    signTransaction: mockSignTransaction,
  }),
}));

describe('CreateDeal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders form with all required fields', () => {
    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    expect(screen.getByLabelText(/seller address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/amount/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/expiration \(days\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/token/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create deal/i })).toBeInTheDocument();
  });

  it('shows validation error when seller address is invalid', async () => {
    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, 'invalid');
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '30');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/invalid stellar address/i)).toBeInTheDocument();
    });
  });

  it('shows validation error when seller is same as buyer', async () => {
    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, BUYER_ADDRESS);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '30');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/cannot create deal with yourself/i)).toBeInTheDocument();
    });
  });

  it('validates amount is positive', async () => {
    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, SELLER_ADDRESS);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '-100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '30');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/amount must be positive/i)).toBeInTheDocument();
    });
  });

  it('validates expiration is between 1 and 365 days', async () => {
    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, SELLER_ADDRESS);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '0');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/expiration must be 1-365 days/i)).toBeInTheDocument();
    });
  });

  it('shows loading state during submission', async () => {
    mockCreateDeal.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve('0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'), 100)));

    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, SELLER_ADDRESS);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '30');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /creating.../i })).toBeInTheDocument();
    });
  });

  it('displays success message with deal ID after creation', async () => {
    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, SELLER_ADDRESS);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '30');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/deal created/i)).toBeInTheDocument();
      expect(screen.getByText(/0x0123456789abcd/i)).toBeInTheDocument();
    });
  });

  it('displays error message on failure', async () => {
    mockCreateDeal.mockRejectedValue(new Error('Network error'));

    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, SELLER_ADDRESS);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '30');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/failed to create deal/i)).toBeInTheDocument();
      expect(screen.getByText(/network error/i)).toBeInTheDocument();
    });
  });

  it('shows error when contracts not configured', async () => {
    mockIsContractsConfigured.mockReturnValue(false);

    render(<CreateDeal address={BUYER_ADDRESS} onDealCreated={vi.fn()} />);

    const sellerInput = screen.getByLabelText(/seller address/i);
    const amountInput = screen.getByLabelText(/amount/i);
    const expiresInput = screen.getByLabelText(/expiration \(days\)/i);

    await userEvent.clear(sellerInput);
    await userEvent.type(sellerInput, SELLER_ADDRESS);
    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, '100');
    await userEvent.clear(expiresInput);
    await userEvent.type(expiresInput, '30');

    const submitButton = screen.getByRole('button', { name: /create deal/i });
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/contracts not configured/i)).toBeInTheDocument();
    });
  });
});