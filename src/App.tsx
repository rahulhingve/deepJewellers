import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudOff,
  FilePlus2,
  Home,
  Receipt,
  RefreshCw,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { BillType } from '@/types/models';
import { UI_COPY } from '@/lib/i18n';
import { checkForUpdates, installDesktopUpdate, openExternalLink, type UpdateCheckResult } from '@/lib/platform';
import { getActiveCloudUser, startRealtimeSync, stopRealtimeSync } from '@/lib/sync/supabaseSync';
import { InvoicePreviewModal } from '@/components/InvoicePreviewModal';
import { BillsListPage } from '@/features/BillsListPage';
import { CustomersPage } from '@/features/CustomersPage';
import { HomeDashboard } from '@/features/HomeDashboard';
import { NewBillPage } from '@/features/NewBillPage';
import { ReportsSettingsPage } from '@/features/ReportsSettingsPage';
import { useAppStore, type NavTab } from '@/store/useAppStore';
import shopLogo from '@/assets/deep-jewellers-logo.png';

export const App: React.FC = () => {
  const ready = useAppStore((s) => s.ready);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const uiLang = useAppStore((s) => s.uiLang);
  const setUiLang = useAppStore((s) => s.setUiLang);
  const bills = useAppStore((s) => s.bills);
  const previewBillId = useAppStore((s) => s.previewBillId);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const syncMessage = useAppStore((s) => s.syncMessage);
  const outbox = useAppStore((s) => s.outbox);
  const syncMeta = useAppStore((s) => s.syncMeta);
  const syncNow = useAppStore((s) => s.syncNow);
  const setCloudAccount = useAppStore((s) => s.setCloudAccount);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const init = useAppStore((s) => s.init);

  const [newBillMode, setNewBillMode] = useState<BillType>('invoice');
  const [updateBanner, setUpdateBanner] = useState<UpdateCheckResult | null>(null);
  const [updatingPct, setUpdatingPct] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  const t = UI_COPY[uiLang];

  const navItems: {
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: t.nav.home, shortLabel: t.nav.shortHome, icon: Home },
    { id: 'new-bill', label: t.nav.newBill, shortLabel: t.nav.shortNewBill, icon: FilePlus2 },
    { id: 'bills', label: t.nav.bills, shortLabel: t.nav.shortBills, icon: Receipt },
    { id: 'customers', label: t.nav.customers, shortLabel: t.nav.shortCustomers, icon: Users },
    { id: 'reports', label: t.nav.reports, shortLabel: t.nav.shortReports, icon: Settings },
  ];

  useEffect(() => {
    void init();
  }, [init]);

  // Restore active Supabase session & start Realtime live sync between Windows & Android
  useEffect(() => {
    if (!ready) return;
    let active = true;
    getActiveCloudUser()
      .then((user) => {
        if (!active || !user) return;
        if (syncMeta.shopUserId !== user.userId || syncMeta.cloudEmail !== user.email) {
          void setCloudAccount(user.email, user.userId);
        }
        if (navigator.onLine) {
          void syncNow({ silent: true, fullPull: !syncMeta.lastPulledAt });
        }
        startRealtimeSync(user.userId, () => {
          if (navigator.onLine) {
            void useAppStore.getState().syncNow({ silent: true });
          }
        });
      })
      .catch(() => {});

    return () => {
      active = false;
      stopRealtimeSync();
    };
  }, [ready, syncMeta.shopUserId, syncMeta.cloudEmail, syncMeta.lastPulledAt, setCloudAccount, syncNow]);

  // Reconnect watcher: auto-sync pending offline queue + refresh rates
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      const st = useAppStore.getState();
      if (st.syncMeta.cloudEmail) {
        void st.syncNow({ silent: true });
      }
      if (st.dailyRates.autoFetchOnline) {
        const updatedToday = st.dailyRates.updatedAt.slice(0, 10) === new Date().toISOString().slice(0, 10);
        if (st.dailyRates.source !== 'manual' || !updatedToday || !st.dailyRates.liveFetchedAt) {
          void st.fetchLiveRatesNow(true);
        }
      }
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Auto-fetch live daily rates on launch when online
  useEffect(() => {
    if (!ready || !navigator.onLine) return;
    const st = useAppStore.getState();
    if (!st.dailyRates.autoFetchOnline) return;
    const nowMs = Date.now();
    const lastFetchMs = st.dailyRates.liveFetchedAt ? new Date(st.dailyRates.liveFetchedAt).getTime() : 0;
    const isManualToday =
      st.dailyRates.source === 'manual' &&
      st.dailyRates.liveFetchedAt !== null &&
      st.dailyRates.updatedAt.slice(0, 10) === new Date().toISOString().slice(0, 10);

    if (!isManualToday && (!lastFetchMs || nowMs - lastFetchMs > 30 * 60 * 1000)) {
      void st.fetchLiveRatesNow(true);
    }
  }, [ready]);

  // Periodic background fallback sync every 45s
  useEffect(() => {
    if (!ready || !syncMeta.cloudEmail) return;
    const timer = setInterval(() => {
      if (navigator.onLine) {
        void syncNow({ silent: true });
      }
    }, 45_000);
    return () => clearInterval(timer);
  }, [ready, syncMeta.cloudEmail, syncNow]);

  // Quiet background check for updates
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      if (!navigator.onLine) return;
      checkForUpdates()
        .then((res) => {
          if (res.available) setUpdateBanner(res);
        })
        .catch(() => {});
    }, 4000);
    return () => clearTimeout(timer);
  }, [ready]);

  // Desktop shortcut: F2 -> New Bill
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        setNewBillMode('invoice');
        setActiveTab('new-bill');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setActiveTab]);

  const previewBill = previewBillId ? bills.find((b) => b.id === previewBillId) || null : null;

  const handleQuickStartBill = (mode: 'invoice' | 'estimate') => {
    setNewBillMode(mode);
    setActiveTab('new-bill');
  };

  if (!ready) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8F5EE] gap-3">
        <img src={shopLogo} alt="Deep Jewellers" className="w-16 h-16 object-contain" />
        <p className="text-sm font-medium text-[#5C5446]">M/s. Deep Jewellers</p>
      </div>
    );
  }

  const syncLabel = !isOnline
    ? outbox.length > 0
      ? `${t.common.offline} (${outbox.length} ${t.common.pending})`
      : t.common.offline
    : !syncMeta.cloudEmail
      ? t.common.localOnly
      : syncStatus === 'syncing'
        ? t.common.syncing
        : syncStatus === 'error'
          ? 'Sync Error'
          : outbox.length > 0
            ? `${outbox.length} ${t.common.pending}`
            : t.common.synced;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F8F5EE] text-[#1A1714]">
      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden md:flex md:flex-col w-60 shrink-0 bg-white border-r border-[#E5DCC5] sticky top-0 h-screen justify-between">
        <div className="p-4 space-y-5">
          <div className="flex items-center gap-3 pb-3.5 border-b border-[#EFE8D6]">
            <img src={shopLogo} alt="Deep Jewellers" className="w-10 h-10 object-contain shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-sm text-[#1A1714] truncate">Deep Jewellers</div>
              <div className="text-xs text-[#736A5B] truncate">Ramgarh, Sonbhadra</div>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center gap-2.5 transition ${
                    active
                      ? 'bg-[#946B1B] text-white shadow-sm'
                      : 'text-[#4B4338] hover:bg-[#FAF4E4] hover:text-[#1A1714]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: Language Switch + Live Sync Status */}
        <div className="p-4 border-t border-[#EFE8D6] space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#736A5B] font-medium">Language</span>
            <div className="flex rounded-lg border border-[#E5DCC5] p-0.5 bg-[#F8F5EE]">
              <button
                type="button"
                onClick={() => setUiLang('en')}
                className={`px-2 py-0.5 rounded-md font-medium ${
                  uiLang === 'en' ? 'bg-[#946B1B] text-white' : 'text-[#5C5446]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setUiLang('hi')}
                className={`px-2 py-0.5 rounded-md font-medium ${
                  uiLang === 'hi' ? 'bg-[#946B1B] text-white' : 'text-[#5C5446]'
                }`}
              >
                हिं
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className="flex items-center gap-1.5 font-medium truncate text-left"
              title={syncMessage || syncLabel}
            >
              {syncStatus === 'error' ? (
                <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0" />
              ) : isOnline && syncMeta.cloudEmail ? (
                <Cloud className="w-4 h-4 text-[#15803D] shrink-0" />
              ) : (
                <CloudOff className="w-4 h-4 text-[#946B1B] shrink-0" />
              )}
              <span className={syncStatus === 'error' ? 'text-[#B91C1C]' : 'text-[#4B4338]'}>{syncLabel}</span>
            </button>

            {isOnline && syncMeta.cloudEmail && (
              <button
                type="button"
                onClick={() => syncNow({ silent: false })}
                className="p-1.5 rounded-lg hover:bg-[#FAF4E4] text-[#946B1B]"
                title={t.common.syncNow}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <main className="flex-1 min-w-0 pb-20 md:pb-8">
        {/* Mobile Header (Safe-Area Aware) */}
        <header className="no-print md:hidden sticky top-0 z-30 bg-white border-b border-[#E5DCC5] safe-top">
          <div className="h-13 px-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img src={shopLogo} alt="DJ" className="w-8 h-8 object-contain shrink-0" />
              <span className="font-semibold text-sm text-[#1A1714] truncate">Deep Jewellers</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => (isOnline && syncMeta.cloudEmail ? syncNow({ silent: false }) : setActiveTab('reports'))}
                className={`h-7 px-2 rounded-full text-[11px] font-medium flex items-center gap-1 border ${
                  syncStatus === 'error'
                    ? 'bg-red-50 border-red-200 text-[#B91C1C]'
                    : isOnline && syncMeta.cloudEmail
                      ? 'bg-emerald-50 border-emerald-200 text-[#15803D]'
                      : 'bg-[#FAF4E4] border-[#E5DCC5] text-[#6B4E12]'
                }`}
              >
                {syncStatus === 'syncing' ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : isOnline && syncMeta.cloudEmail ? (
                  <Cloud className="w-3 h-3" />
                ) : (
                  <CloudOff className="w-3 h-3" />
                )}
                <span>{syncLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setUiLang(uiLang === 'en' ? 'hi' : 'en')}
                className="h-7 px-2 rounded-lg border border-[#E5DCC5] bg-[#F8F5EE] text-[11px] font-semibold text-[#4B4338]"
              >
                {uiLang === 'en' ? 'हिं' : 'EN'}
              </button>
            </div>
          </div>
        </header>

        {/* Update Banner */}
        {updateBanner && (
          <div className="no-print mx-3 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-xl bg-[#15803D] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Version {updateBanner.latestVersion} available</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (updateBanner.canAutoInstall) {
                    setUpdatingPct(1);
                    await installDesktopUpdate((p) => setUpdatingPct(p));
                  } else if (updateBanner.downloadUrl) {
                    await openExternalLink(updateBanner.downloadUrl);
                  }
                }}
                className="h-7 px-3 rounded-lg bg-white text-[#15803D] font-semibold"
              >
                {updatingPct !== null ? `Updating ${updatingPct}%` : 'Update Now'}
              </button>
              <button type="button" onClick={() => setUpdateBanner(null)} className="p-1 opacity-80 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active Screen */}
        <div className="no-print max-w-6xl mx-auto px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
          {activeTab === 'home' && <HomeDashboard onQuickStartBill={handleQuickStartBill} />}
          {activeTab === 'new-bill' && <NewBillPage initialType={newBillMode} />}
          {activeTab === 'bills' && <BillsListPage />}
          {activeTab === 'customers' && <CustomersPage />}
          {activeTab === 'reports' && <ReportsSettingsPage />}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (Safe-Area Aware) */}
      <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#E5DCC5] safe-bottom shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
        <div className="grid grid-cols-5 px-1 py-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center py-1 rounded-lg gap-0.5 text-[11px] font-medium ${
                  active ? 'text-[#946B1B]' : 'text-[#736A5B]'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.25]' : ''}`} />
                <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <InvoicePreviewModal bill={previewBill} onClose={() => setPreviewBillId(null)} />

      {/* Crisp Toast Notifications */}
      <div className="no-print fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-50 space-y-2 max-w-sm">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-3.5 py-2.5 rounded-xl shadow-lg text-xs font-medium flex items-center justify-between gap-3 border ${
              toast.tone === 'success'
                ? 'bg-[#166534] text-white border-[#15803D]'
                : toast.tone === 'error'
                  ? 'bg-[#991B1B] text-white border-[#B91C1C]'
                  : 'bg-[#1A1714] text-white border-[#332E28]'
            }`}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => dismissToast(toast.id)} className="opacity-75 hover:opacity-100 shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
