import { useState, useEffect, useCallback } from 'react';
import { WalletConnect } from './components/WalletConnect';
import { CreateDeal } from './components/CreateDeal';
import { DealCard } from './components/DealCard';
import { DisputeFlow } from './components/DisputeFlow';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { Deal } from './types/contracts';
import { useWalletContext } from './lib/WalletProvider';
import { getDealsForUser, isContractsConfigured, invalidateDealsCache } from './lib/contracts';
import './App.css';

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
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-green-600 rounded-xl flex items-center justify-center">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">Mandacaru Escrow</h1>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm text-gray-600 dark:text-gray-400" aria-label="Main navigation">
            <span>Testnet</span>
            <span className="px-2 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded-full text-xs">
              v0.1.0
            </span>
          </nav>

          <WalletConnect />
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="max-w-6xl mx-auto px-4 py-8">
        {!address ? (
          // Landing state
          <div className="text-center py-16">
            <div className="w-20 h-20 bg-green-100 dark:bg-green-900/30 rounded-2xl flex items-center justify-center mx-auto mb-6" aria-hidden="true">
              <svg className="w-10 h-10 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
              Composable Escrow with Arbitration
            </h2>
            <p className="text-lg text-gray-600 dark:text-gray-400 max-w-2xl mx-auto mb-8">
              Trustless value exchange on Stellar. Neutral custody, authorized arbitration,
              seller receipts, and on-chain reputation — all composed via Caatinga.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center max-w-md mx-auto">
              <button className="btn-primary px-8 py-3 text-lg">
                Connect Wallet to Start
              </button>
              <a
                href="https://github.com/Dione-b/caatinga"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary px-8 py-3 text-lg"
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
                  <h2 id="deals-heading" className="text-xl font-semibold">Your Deals</h2>
                  <span className="text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
                    {deals.length} active
                  </span>
                </div>

              {dealsLoading ? (
                // Skeleton loading state
                <div className="space-y-4" role="status" aria-label="Loading deals">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="bg-white dark:bg-gray-800 rounded-xl p-5 shadow-sm border border-gray-200 dark:border-gray-700 animate-pulse">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-3 flex-wrap">
                            <div className="h-5 w-20 bg-gray-200 dark:bg-gray-700 rounded-full" />
                            <div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                            <div><div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" /></div>
                            <div><div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" /></div>
                            <div><div className="h-4 w-20 bg-gray-200 dark:bg-gray-700 rounded" /></div>
                            <div><div className="h-4 w-28 bg-gray-200 dark:bg-gray-700 rounded" /></div>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 shrink-0">
                          <div className="h-8 w-28 bg-gray-200 dark:bg-gray-700 rounded" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : deals.length === 0 ? (
                <div className="bg-white dark:bg-gray-800 rounded-xl p-12 text-center border border-gray-200 dark:border-gray-700">
                  <svg className="w-12 h-12 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                  </svg>
                  <p className="text-gray-600 dark:text-gray-400">No deals yet. Create your first escrow above.</p>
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
            <section className="bg-white dark:bg-gray-800 rounded-xl p-6 border border-gray-200 dark:border-gray-700">
              <h3 className="font-semibold mb-3">How it works</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
                <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-lg">
                  <p className="font-medium text-green-600 dark:text-green-400 mb-1">1. Create</p>
                  <p className="text-gray-600 dark:text-gray-400">Buyer creates deal with seller, amount, expiry</p>
                </div>
                <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-lg">
                  <p className="font-medium text-blue-600 dark:text-blue-400 mb-1">2. Fund</p>
                  <p className="text-gray-600 dark:text-gray-400">Buyer funds escrow → receipt minted to seller</p>
                </div>
                <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-lg">
                  <p className="font-medium text-purple-600 dark:text-purple-400 mb-1">3. Deliver</p>
                  <p className="text-gray-600 dark:text-gray-400">Seller marks delivered → buyer releases</p>
                </div>
                <div className="p-3 bg-gray-50 dark:bg-gray-900 rounded-lg">
                  <p className="font-medium text-orange-600 dark:text-orange-400 mb-1">4. Dispute</p>
                  <p className="text-gray-600 dark:text-gray-400">Either party opens dispute → arbiter rules</p>
                </div>
              </div>
            </section>
          </div>
        </ErrorBoundary>
        )}

        {/* Dispute Modal */}
        {disputeDeal && (
          <DisputeFlow
            deal={disputeDeal}
            isArbiter={false}
            onClose={() => setDisputeDeal(null)}
            onAction={handleDisputeAction}
            loadingAction={loadingAction}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 mt-12">
        <div className="max-w-6xl mx-auto px-4 py-6 text-center text-sm text-gray-500 dark:text-gray-400">
          <p>Mandacaru Escrow — Prototype for Stellar Testnet</p>
          <p className="mt-1">
            <a href="https://github.com/Dione-b/caatinga" target="_blank" rel="noopener" className="underline hover:text-green-600">
              Powered by Caatinga
            </a>
            {' | '}
            <a href="https://stellar.org" target="_blank" rel="noopener" className="underline hover:text-green-600">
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