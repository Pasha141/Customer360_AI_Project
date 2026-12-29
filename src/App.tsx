import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { BookOpen, Compass, LogOut, Menu, ShieldCheck, User, X } from 'lucide-react';
import { PageId } from './data/sampleData';
import { AuthUser } from './types/auth';
import { authFetch, setCsrfToken } from './utils/authClient';
import {
  DatasetRecord,
  SYNTHETIC_DEMO_NOTICE,
  computeDatasetAnalytics,
  computePredictiveAnalytics,
  createDemoDataset,
  createIndianDemoDataset,
} from './data/universalEngine';
import { AuthModal, AuthModalMode } from './components/AuthModal';
import { GuidedTourGlossary } from './components/GuidedTourGlossary';
import { Sidebar } from './components/Sidebar';
const AccountAdminPage = lazy(() => import('./pages/AccountAdminPage').then((m) => ({ default: m.AccountAdminPage })));
const ExecutiveDashboard = lazy(() => import('./pages/ExecutiveDashboard').then((m) => ({ default: m.ExecutiveDashboard })));
const DataManagement = lazy(() => import('./pages/DataManagement').then((m) => ({ default: m.DataManagement })));
const RfmAnalysis = lazy(() => import('./pages/RfmAnalysis').then((m) => ({ default: m.RfmAnalysis })));
const CustomerSegmentation = lazy(() => import('./pages/CustomerSegmentation').then((m) => ({ default: m.CustomerSegmentation })));
const CustomerAnalytics = lazy(() => import('./pages/CustomerAnalytics').then((m) => ({ default: m.CustomerAnalytics })));
const PredictiveAnalytics = lazy(() => import('./pages/PredictiveAnalytics').then((m) => ({ default: m.PredictiveAnalytics })));
const RetentionMarketing = lazy(() => import('./pages/RetentionMarketing').then((m) => ({ default: m.RetentionMarketing })));
const ReportsExports = lazy(() => import('./pages/ReportsExports').then((m) => ({ default: m.ReportsExports })));

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [datasets, setDatasets] = useState<DatasetRecord[]>(() => [
    createIndianDemoDataset(),
    createDemoDataset(),
  ]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>('indian-demo-dataset');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [guideTab, setGuideTab] = useState<'guide' | 'glossary'>('guide');
  const [showWelcomeStrip, setShowWelcomeStrip] = useState<boolean>(true);

  // Auth sessions use HttpOnly cookies with in-memory CSRF header (never localStorage/sessionStorage)
  // Uploaded datasets reside strictly in active browser session memory and are cleared on sign-out or reset.
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');

  const isAuthenticated = Boolean(currentUser);

  useEffect(() => {
    let cancelled = false;
    const hydrateSession = async () => {
      try {
        const res = await authFetch('/api/auth/session');
        if (!res.ok) return;
        const data = (await res.json()) as { authenticated?: boolean; user?: AuthUser | null; csrfToken?: string };
        if (data.csrfToken) setCsrfToken(data.csrfToken);
        if (!cancelled && data.authenticated && data.user) {
          setCurrentUser(data.user);
        }
      } catch {
        // Guest demo mode stays active
      }
    };
    void hydrateSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === activeDatasetId) ?? datasets[0],
    [datasets, activeDatasetId]
  );

  const analytics = useMemo(
    () => computeDatasetAnalytics(activeDataset),
    [activeDataset]
  );

  const predictive = useMemo(
    () => computePredictiveAnalytics(activeDataset, analytics, 90),
    [activeDataset, analytics]
  );

  const openAuthModal = (mode: AuthModalMode = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  const handleAuthenticated = (user: AuthUser) => {
    setCurrentUser(user);
  };

  const clearUploadedDatasetsFromSession = () => {
    setSelectedCustomerId(null);
    setDatasets((prev) => {
      const demoOnly = prev.filter((d) => d.isDemo);
      return demoOnly.length > 0 ? demoOnly : [createIndianDemoDataset(), createDemoDataset()];
    });
    setActiveDatasetId('indian-demo-dataset');
  };

  const handleSignOut = () => {
    if (currentUser) {
      void authFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    }
    setCurrentUser(null);
    clearUploadedDatasetsFromSession();
  };

  const handleSaveUploadedDataset = (record: DatasetRecord) => {
    setDatasets((prev) => {
      if (prev.some((d) => d.id === record.id)) return prev;
      return [record, ...prev];
    });
    setSelectedCustomerId(null);
    setActiveDatasetId(record.id);
  };

  const handleSelectDataset = (id: string) => {
    setSelectedCustomerId(null);
    setActiveDatasetId(id);
  };

  const handleDeleteDataset = (id: string) => {
    setDatasets((prev) => {
      const remaining = prev.filter((d) => d.id !== id);
      if (remaining.length === 0) return [createIndianDemoDataset()];
      if (activeDatasetId === id) {
        setActiveDatasetId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleConfirmCurrency = (
    datasetId: string,
    code: string,
    symbol: string,
    customFxRates?: Record<string, number>
  ) => {
    setDatasets((prev) =>
      prev.map((d) => {
        if (d.id !== datasetId) return d;
        return {
          ...d,
          sourceCurrencyCode:
            d.sourceCurrencyCode ??
            (d.currencyStatus === 'detected_single' ? d.currencyCode : null),
          currencyCode: code,
          currencySymbol: symbol,
          currencyStatus: 'user_selected',
          customFxRates: customFxRates ?? d.customFxRates,
        };
      })
    );
  };

  const handleInspectCustomer = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setActivePage('customer-analytics');
  };

  const openGuide = (tab: 'guide' | 'glossary') => {
    setGuideTab(tab);
    setGuideOpen(true);
  };

  const renderPage = () => {
    const dsKey = activeDataset.id;
    switch (activePage) {
      case 'dashboard':
        return (
          <ExecutiveDashboard
            key={dsKey}
            dataset={activeDataset}
            analytics={analytics}
            predictive={predictive}
            onNavigate={setActivePage}
            onConfirmCurrency={handleConfirmCurrency}
            onOpenGlossary={() => openGuide('glossary')}
            isAuthenticated={isAuthenticated}
          />
        );
      case 'data-management':
        return (
          <DataManagement
            datasets={datasets}
            activeDataset={activeDataset}
            analytics={analytics}
            predictive={predictive}
            onSelectDataset={handleSelectDataset}
            onSaveUploadedDataset={handleSaveUploadedDataset}
            onDeleteDataset={handleDeleteDataset}
          />
        );
      case 'rfm-analysis':
        return (
          <RfmAnalysis
            key={dsKey}
            dataset={activeDataset}
            onConfirmCurrency={handleConfirmCurrency}
          />
        );
      case 'segmentation':
        return (
          <CustomerSegmentation
            key={dsKey}
            dataset={activeDataset}
            analytics={analytics}
            onConfirmCurrency={handleConfirmCurrency}
            onInspectCustomer={handleInspectCustomer}
          />
        );
      case 'customer-analytics':
        return (
          <CustomerAnalytics
            key={`${dsKey}-${selectedCustomerId ?? ''}`}
            dataset={activeDataset}
            analytics={analytics}
            initialCustomerId={selectedCustomerId}
            onConfirmCurrency={handleConfirmCurrency}
          />
        );
      case 'predictive-analytics':
        return (
          <PredictiveAnalytics
            key={dsKey}
            dataset={activeDataset}
            analytics={analytics}
            onConfirmCurrency={handleConfirmCurrency}
            onInspectCustomer={handleInspectCustomer}
            onSelectDataset={handleSelectDataset}
          />
        );
      case 'retention-marketing':
        return (
          <RetentionMarketing
            key={dsKey}
            dataset={activeDataset}
            analytics={analytics}
            onConfirmCurrency={handleConfirmCurrency}
          />
        );
      case 'reports-settings':
        return (
          <ReportsExports
            key={dsKey}
            dataset={activeDataset}
            datasets={datasets}
            analytics={analytics}
            predictive={predictive}
            onSelectDataset={handleSelectDataset}
            onConfirmCurrency={handleConfirmCurrency}
          />
        );
      case 'account-admin':
        return (
          <AccountAdminPage
            currentUser={currentUser}
            onOpenAuthModal={(mode) => openAuthModal(mode)}
            onUserUpdated={setCurrentUser}
            onSignedOut={handleSignOut}
          />
        );
      default:
        return (
          <ExecutiveDashboard
            key={dsKey}
            dataset={activeDataset}
            analytics={analytics}
            predictive={predictive}
            onNavigate={setActivePage}
            onConfirmCurrency={handleConfirmCurrency}
            onOpenGlossary={() => openGuide('glossary')}
            isAuthenticated={isAuthenticated}
          />
        );
    }
  };

  return (
    <div className="min-h-screen flex bg-[#E9DFC9] text-[#343126]">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        datasets={datasets}
        activeDataset={activeDataset}
        onSelectDataset={handleSelectDataset}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-[#F8F4E9] border-b border-[#D5C8AF] px-4 sm:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#D5C8AF] text-[#343126] hover:bg-[#E9DFC9]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-[#827968] truncate">
              <span className="font-semibold text-[#343126]">
                {activeDataset.isSyntheticDemo
                  ? SYNTHETIC_DEMO_NOTICE
                  : activeDataset.isDemo
                  ? 'DEMO DATA'
                  : 'USER-UPLOADED DATA'}
              </span>
              {' · '}
              {activeDataset.filename}
              {' · '}
              {activeDataset.currencyCode ?? 'Currency Unset'}
              {' · '}
              {activeDataset.qualitySummary.cleanRows.toLocaleString()} records
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-[#827968] shrink-0">
            <button
              type="button"
              onClick={() => setActivePage('data-management')}
              className="hidden xl:inline-block hover:text-[#343126] underline-offset-2 hover:underline whitespace-nowrap shrink-0"
            >
              Upload / Switch Dataset
            </button>
            <button
              type="button"
              onClick={() => openGuide('glossary')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D5C8AF] text-[#343126] hover:bg-[#E9DFC9] transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#76543B]" />
              <span className="hidden sm:inline">Glossary</span>
            </button>
            <button
              type="button"
              onClick={() => openGuide('guide')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#343B27] text-[#F8F4E9] hover:bg-[#4E563C] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 text-[#A58A5A]" />
              <span className="hidden sm:inline">User Guide</span>
            </button>

            {currentUser ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActivePage('account-admin')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#A58A5A]/70 bg-[#E9DFC9]/60 text-[#343126] hover:bg-[#E9DFC9] font-medium whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#343B27]" />
                  <span className="max-w-[110px] truncate">{currentUser.fullName}</span>
                  <span className="text-[10px] uppercase font-semibold text-[#76543B]">
                    {currentUser.role}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  aria-label="Sign out"
                  title="Sign out"
                  className="p-1.5 rounded-md border border-[#D5C8AF] text-[#76543B] hover:bg-[#E9DFC9]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D5C8AF] bg-[#F8F4E9] hover:bg-[#E9DFC9] text-[#343126] font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <User className="w-3.5 h-3.5 text-[#343B27]" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#A58A5A] hover:bg-[#76543B] text-white font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Sign Up</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto space-y-6">
          {showWelcomeStrip && (
            <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-[#343126] leading-relaxed">
                <span className="font-semibold text-[#343B27]">New to Customer360 AI? </span>
                Follow our 8-step tour to upload data, read RFM scores, explore customer profiles, and simulate campaigns in plain English. Uploaded datasets stay temporary in your active session only and are never saved to disk.
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openGuide('guide')}
                  className="px-3 py-1.5 rounded-md bg-[#A58A5A] hover:bg-[#76543B] text-white font-semibold transition-colors whitespace-nowrap"
                >
                  Open 8-Step Guide
                </button>
                <button
                  type="button"
                  onClick={() => setShowWelcomeStrip(false)}
                  aria-label="Dismiss welcome guide"
                  className="p-1 text-[#827968] hover:text-[#343126]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <Suspense
            fallback={
              <div className="rounded-xl border border-[#D5C8AF] bg-[#F8F4E9] px-4 py-8 text-center text-sm text-[#343126]">
                Loading Customer360 AI workspace...
              </div>
            }
          >
            {renderPage()}
          </Suspense>
        </main>
      </div>

      <GuidedTourGlossary
        open={guideOpen}
        initialTab={guideTab}
        onClose={() => setGuideOpen(false)}
        onNavigate={setActivePage}
      />

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => handleAuthenticated(user)}
      />
    </div>
  );
}

