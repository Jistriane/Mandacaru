import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./WalletConnect', () => ({
  WalletConnect: () => <button>Conectar carteira</button>,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('Layout', () => {
  it('exibe a rede configurada no desktop, mobile e rodapé sem afirmar verificação', async () => {
    vi.stubEnv('VITE_NETWORK', 'testnet');
    const { Layout } = await import('./Layout');
    const { container } = render(<MemoryRouter><Layout /></MemoryRouter>);

    for (const selector of ['.desktop-network', '.mobile-network']) {
      const indicator = container.querySelector(selector);
      expect(indicator).toHaveTextContent('Rede configurada: testnet — sem auditoria');
    }

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText('Contratos (rede configurada: testnet)')).toBeInTheDocument();
    expect(within(footer).getByText('Rede configurada não verifica a rede da carteira nem do RPC.')).toBeInTheDocument();
    expect(within(footer).getByText(/Contratos sem auditoria\. Não use com fundos reais\./)).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/futurenet/i);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expect(screen.getByRole('navigation', { name: 'Menu mobile' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar menu' }));
    expect(screen.queryByRole('navigation', { name: 'Menu mobile' })).not.toBeInTheDocument();
  });
});
