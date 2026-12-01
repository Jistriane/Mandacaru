import { NavLink, Outlet } from 'react-router-dom';
import { WalletConnect } from './WalletConnect';
import { CONTRACTS, shortAddress } from '../types/contracts';

const NAV_ITEMS = [
  { to: '/', label: 'Painel', end: true },
  { to: '/novo', label: 'Novo escrow' },
  { to: '/tribunal', label: 'Tribunal' },
  { to: '/recibos', label: 'Recibos' },
  { to: '/reputacao', label: 'Reputação' },
];

const CONTRACT_ROWS: Array<{ label: string; id: string }> = [
  { label: 'escrow_core', id: CONTRACTS.escrow_core },
  { label: 'arbiter_court', id: CONTRACTS.arbiter_court },
  { label: 'receipt_token', id: CONTRACTS.receipt_token },
  { label: 'reputation', id: CONTRACTS.reputation },
];

export function Layout() {
  return (
    <div className="min-h-screen flex flex-col bg-[#0b0f0d] text-[#e5e7eb]">
      <a href="#main-content" className="skip-link">
        Pular para o conteúdo
      </a>

      <header className="sticky top-0 z-40 border-b border-[#1f2a25] bg-[#0b0f0d]/95 backdrop-blur">
        <div className="site-header-inner">
          <div className="site-brand">
            <svg viewBox="0 0 32 40" className="site-brand-icon" aria-hidden="true">
              <path d="M16 36V7M16 24H9c-3 0-4-2-4-5v-5M16 17h6c3 0 4-2 4-5V8" fill="none" stroke="#1f6b3a" strokeWidth="5" strokeLinecap="round" />
              <circle cx="9" cy="24" r="2" fill="#e5a00d" />
              <circle cx="22" cy="17" r="2" fill="#e5a00d" />
            </svg>
            <span>MANDACARU</span>
          </div>

          <nav aria-label="Navegação principal" className="site-nav">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `px-3 py-1.5 rounded-md transition-colors ${
                    isActive ? 'bg-[#1f2a25] text-white' : 'text-[#9ca3af] hover:text-white'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="site-header-actions">
            <span className="hidden sm:inline-flex items-center gap-2 rounded-full border border-[#e5a00d] px-3 py-1 text-xs text-[#e5a00d]">
              <span className="h-2 w-2 rounded-full bg-[#e5a00d]" aria-hidden="true" />
              Futurenet — sem auditoria
            </span>
            <WalletConnect />
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 w-full max-w-6xl mx-auto px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-[#1f2a25] mt-12">
        <div className="max-w-6xl mx-auto px-4 py-6 grid gap-4 text-sm text-[#9ca3af]">
          <div>
            <p className="font-semibold text-[#e5e7eb] mb-2">Contratos (Futurenet)</p>
            <ul className="grid gap-1 font-mono text-xs">
              {CONTRACT_ROWS.map((row) => (
                <li key={row.label} className="flex flex-wrap gap-2">
                  <span className="text-[#6b7280]">{row.label}:</span>
                  <span className="underline underline-offset-4">
                    {row.id ? shortAddress(row.id) : 'não configurado'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p>
            Contratos sem auditoria. Não use com fundos reais. Código:{' '}
            <a
              href="https://github.com/Jistriane/Mandacaru"
              target="_blank"
              rel="noopener"
              className="underline text-[#e5a00d]"
            >
              github.com/Jistriane/Mandacaru
            </a>{' '}
            (MIT).
          </p>
        </div>
      </footer>
    </div>
  );
}
