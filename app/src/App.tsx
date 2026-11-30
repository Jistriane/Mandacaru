import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { WalletConnect } from './components/WalletConnect';
import { CreateDeal } from './components/CreateDeal';
import { DealCard } from './components/DealCard';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { Deal } from './types/contracts';
import { useWalletContext } from './lib/WalletProvider';
import { getDealsForUser, isContractsConfigured, invalidateDealsCache } from './lib/contracts';
import './App.css';

const DisputeFlow = lazy(() =>
  import('./components/DisputeFlow').then((module) => ({ default: module.DisputeFlow })),
);

function AppContent() {
  const { address } = useWalletContext();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [disputeDeal, setDisputeDeal] = useState<Deal | null>(null);
  const [dealsLoading, setDealsLoading] = useState(false);
  const contractsReady = isContractsConfigured();

  const fetchDeals = useCallback(async () => {
    if (address && contractsReady) {
      setDealsLoading(true);
      try {
        const userDeals = await getDealsForUser(address);
        setDeals(userDeals);
      } catch (err) {
        console.error('Failed to fetch deals:', err);
        setDeals([]);
      } finally {
        setDealsLoading(false);
      }
    } else {
      setDeals([]);
      setDealsLoading(false);
    }
  }, [address, contractsReady]);

  // Fetch on mount and when address/contractsReady changes
  useEffect(() => {
    fetchDeals();
  }, [fetchDeals]);

  const handleDealCreated = (dealId: string) => {
    console.log('Deal created:', dealId);
    // Invalidate cache and refetch deals after creation
    if (address) {
      invalidateDealsCache(address);
      getDealsForUser(address).then(setDeals).catch(console.error);
    }
  };

  const handleAction = (action: string, dealId: string) => {
    setLoadingAction(dealId);
    if (action === 'dispute') {
      const deal = deals.find(d => d.id === dealId);
      if (deal) setDisputeDeal(deal);
    } else if (action === 'done') {
      // Action completed, invalidate cache and refetch deals
      if (address) {
        invalidateDealsCache(address);
        getDealsForUser(address).then(setDeals).catch(console.error);
      }
      setLoadingAction(null);
    }
  };

  const handleDisputeAction = (action: string, data: any) => {
    setLoadingAction(data.dealId);
    if (action === 'rule' || action === 'done') {
      setDisputeDeal(null);
      // Invalidate cache and refetch deals after resolution
      if (address) {
        invalidateDealsCache(address);
        getDealsForUser(address).then(setDeals).catch(console.error);
      }
      setLoadingAction(null);
    }
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      {/* Header */}
      <header className="sticky top-0 z-40 glass border-b" style={{ borderColor: 'var(--border-light)' }}>
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo-mandacaru.png" alt="Mandacaru Escrow" className="h-10 w-auto" />
            <h1 className="sr-only">Mandacaru Escrow</h1>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm" style={{ color: 'var(--text-tertiary)' }} aria-label="Main navigation">
            <span>Futurenet</span>
            <span className="px-2 py-1 badge badge-success text-xs">v0.1.0</span>
          </nav>

          <WalletConnect />
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="max-w-6xl mx-auto px-4 py-8">
        {!address ? (
          // Landing state
          <div className="text-center py-16" style={{ maxWidth: '48rem', margin: '0 auto' }}>
            <div className="w-20 h-20 rounded-2xl flex items-center justify-center mx-auto mb-6" style={{ backgroundColor: 'var(--color-primary-light)', marginBottom: '1.5rem' }} aria-hidden="true">
              <svg className="w-10 h-10" style={{ color: 'var(--color-primary)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h2 className="text-3xl font-bold mb-4" style={{ color: 'var(--text-primary)' }}>
              Composable Escrow with Arbitration
            </h2>
            <p className="text-lg max-w-2xl mx-auto mb-8" style={{ color: 'var(--text-secondary)' }}>
              Trustless value exchange on Stellar. Neutral custody, authorized arbitration,
              seller receipts, and on-chain reputation — all composed via Caatinga.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center max-w-md mx-auto">
              <button className="btn btn-primary btn-lg px-8 py-3">
                Connect Wallet to Start
              </button>
              <a
                href="https://github.com/Dione-b/caatinga"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-lg px-8 py-3"
              >
                Learn about Caatinga
              </a>
            </div>
          </div>
        ) : (
          // Authenticated dashboard
          <ErrorBoundary>
            <div className="space-y-8">
              {/* Create Deal */}
              <CreateDeal address={address} onDealCreated={handleDealCreated} />

              {/* Active Deals */}
              <section aria-labelledby="deals-heading">
                <div className="flex items-center justify-between mb-4">
                  <h2 id="deals-heading" className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Your Deals</h2>
                  <span className="text-sm badge badge-neutral" aria-live="polite">
                    {deals.length} active
                  </span>
                </div>

              {dealsLoading ? (
                // Skeleton loading state
                <div className="space-y-4" role="status" aria-label="Loading deals">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="card animate-pulse p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-3 flex-wrap">
                            <div className="skeleton h-5 w-20 rounded-full" />
                            <div className="skeleton h-4 w-24 rounded" />
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                            <div><div className="skeleton h-4 w-24 rounded" /></div>
                            <div><div className="skeleton h-4 w-24 rounded" /></div>
                            <div><div className="skeleton h-4 w-20 rounded" /></div>
                            <div><div className="skeleton h-4 w-28 rounded" /></div>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 shrink-0">
                          <div className="skeleton h-8 w-28 rounded" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : deals.length === 0 ? (
                <div className="card p-12 text-center">
                  <svg className="w-12 h-12 mx-auto mb-4" style={{ color: 'var(--text-tertiary)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                  </svg>
                  <p className="mb-4" style={{ color: 'var(--text-secondary)' }}>No deals yet. Create your first escrow above.</p>
                  <p className="text-sm" style={{ color: 'var(--text-tertiary)' }}>Deals you create or participate in will appear here.</p>
                </div>
              ) : (
                <div className="space-y-4" role="list" aria-label="Active deals">
                  {deals.map(deal => (
                    <DealCard
                      key={deal.id}
                      deal={deal}
                      address={address}
                      isBuyer={deal.buyer === address}
                      isSeller={deal.seller === address}
                      onAction={handleAction}
                      loadingAction={loadingAction}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Info */}
            <section className="card p-6">
              <h3 className="font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>How it works</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                <div className="p-3 rounded-lg" style={{ backgroundColor: 'var(--color-success-light)' }}>
                  <p className="font-medium mb-1" style={{ color: 'var(--color-success)' }}>1. Create</p>
                  <p style={{ color: 'var(--text-secondary)' }}>Buyer creates deal with seller, amount, expiry</p>
                </div>
                <div className="p-3 rounded-lg" style={{ backgroundColor: 'var(--color-info-light)' }}>
                  <p className="font-medium mb-1" style={{ color: 'var(--color-info)' }}>2. Fund</p>
                  <p style={{ color: 'var(--text-secondary)' }}>Buyer funds escrow → receipt minted to seller</p>
                </div>
                <div className="p-3 rounded-lg" style={{ backgroundColor: 'var(--color-primary-light)' }}>
                  <p className="font-medium mb-1" style={{ color: 'var(--color-primary)' }}>3. Deliver</p>
                  <p style={{ color: 'var(--text-secondary)' }}>Seller marks delivered → buyer releases</p>
                </div>
                <div className="p-3 rounded-lg" style={{ backgroundColor: 'var(--color-warning-light)' }}>
                  <p className="font-medium mb-1" style={{ color: 'var(--color-warning)' }}>4. Dispute</p>
                  <p style={{ color: 'var(--text-secondary)' }}>Either party opens dispute → arbiter rules</p>
                </div>
              </div>
            </section>
          </div>
        </ErrorBoundary>
        )}

        {/* Dispute Modal */}
        {disputeDeal && (
          <Suspense fallback={null}>
            <DisputeFlow
              deal={disputeDeal}
              isArbiter={false}
              onClose={() => setDisputeDeal(null)}
              onAction={handleDisputeAction}
              loadingAction={loadingAction}
            />
          </Suspense>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t mt-12 glass" style={{ borderColor: 'var(--border-light)' }}>
        <div className="max-w-6xl mx-auto px-4 py-6 text-center text-sm" style={{ color: 'var(--text-tertiary)' }}>
          <p>Mandacaru Escrow — Prototype for Stellar Futurenet</p>
          <p className="mt-1">
            <a href="https://github.com/Dione-b/caatinga" target="_blank" rel="noopener" className="underline" style={{ color: 'var(--color-primary)' }}>
              Powered by Caatinga
            </a>
            {' | '}
            <a href="https://stellar.org" target="_blank" rel="noopener" className="underline" style={{ color: 'var(--color-primary)' }}>
              Stellar Network
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}

import { WalletProviderComponent } from './lib/WalletProvider';

export default function App() {
  return (
    <WalletProviderComponent>
      <AppContent />
    </WalletProviderComponent>
  );
}