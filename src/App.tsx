import React, { useEffect, useState } from 'react';
import {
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
import { checkForUpdates, installDesktopUpdate, openExternalLink, type UpdateCheckResult } from '@/lib/platform';
import { InvoicePreviewModal } from '@/components/InvoicePreviewModal';
import { BillsListPage } from '@/features/BillsListPage';
import { CustomersPage } from '@/features/CustomersPage';
import { HomeDashboard } from '@/features/HomeDashboard';
import { NewBillPage } from '@/features/NewBillPage';
import { ReportsSettingsPage } from '@/features/ReportsSettingsPage';
import { useAppStore, type NavTab } from '@/store/useAppStore';
import shopLogo from '@/assets/deep-jewellers-logo.png';

const NAV_ITEMS: { id: NavTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home (डैशबोर्ड)', shortLabel: 'Home', icon: Home },
  { id: 'new-bill', label: 'Naya Bill (F2)', shortLabel: 'New Bill', icon: FilePlus2 },
  { id: 'bills', label: 'Sabhi Bills', shortLabel: 'Bills', icon: Receipt },
  { id: 'customers', label: 'Grahak / Udhaar', shortLabel: 'Udhaar', icon: Users },
  { id: 'reports', label: 'Reports & Settings', shortLabel: 'Settings', icon: Settings },
];

export const App: React.FC = () => {
  const ready = useAppStore((s) => s.ready);
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const bills = useAppStore((s) => s.bills);
  const previewBillId = useAppStore((s) => s.previewBillId);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const outbox = useAppStore((s) => s.outbox);
  const syncMeta = useAppStore((s) => s.syncMeta);
  const syncNow = useAppStore((s) => s.syncNow);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const init = useAppStore((s) => s.init);

  const [newBillMode, setNewBillMode] = useState<BillType>('invoice');
  const [updateBanner, setUpdateBanner] = useState<UpdateCheckResult | null>(null);
  const [updatingPct, setUpdatingPct] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  useEffect(() => {
    void init();
  }, [init]);

  // Listen to online/offline connectivity & auto-sync + auto-fetch rates on reconnect
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      const st = useAppStore.getState();
      if (st.syncMeta.cloudEmail) {
        void st.syncNow(true);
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

  // Auto-fetch live daily Gold/Silver/Platinum rates on app open if online & autoFetchOnline is ON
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

    // Fetch if never fetched live yet, or last live fetch was > 30 mins ago (respecting same-day manual edits)
    if (!isManualToday && (!lastFetchMs || nowMs - lastFetchMs > 30 * 60 * 1000)) {
      void st.fetchLiveRatesNow(true);
    }
  }, [ready]);

  // Periodic background sync every 60s when cloud is connected
  useEffect(() => {
    if (!ready || !syncMeta.cloudEmail) return;
    const timer = setInterval(() => {
      if (navigator.onLine) {
        void syncNow(true);
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, [ready, syncMeta.cloudEmail, syncNow]);

  // Quiet background check for app update 4s after launch
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      if (!navigator.onLine) return;
      checkForUpdates()
        .then((res) => {
          if (res.available) setUpdateBanner(res);
        })
        .catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, [ready]);

  // Global keyboard shortcut: F2 -> New Bill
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
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF8F4] gap-3">
        <img src={shopLogo} alt="Deep Jewellers" className="w-20 h-20 object-contain animate-pulse" />
        <p className="text-sm font-semibold text-[#6E4F12]">M/s. Deep Jewellers khul raha hai...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#FAF8F4] text-[#1E1B18]">
      {/* Desktop Left Sidebar (Hidden on print & small mobile) */}
      <aside className="no-print hidden md:flex md:flex-col w-60 shrink-0 bg-white border-r border-[#E7DEC8] min-h-screen sticky top-0 h-screen justify-between">
        <div className="p-4 space-y-6">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[#F1E8D4]">
            <img src={shopLogo} alt="DJ" className="w-11 h-11 object-contain" />
            <div className="min-w-0">
              <div className="font-bold text-sm text-[#5E410B] truncate">Deep Jewellers</div>
              <div className="text-[11px] text-neutral-500 truncate">Ramgarh, Sonbhadra</div>
            </div>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition ${
                    active
                      ? 'bg-[#9E7320] text-white shadow-sm'
                      : 'text-neutral-700 hover:bg-[#FBF5E6] hover:text-[#6E4F12]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sync & Offline Status Footer */}
        <div className="p-4 border-t border-[#F1E8D4] space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold">
              {isOnline ? (
                <Cloud className="w-4 h-4 text-emerald-600" />
              ) : (
                <CloudOff className="w-4 h-4 text-amber-600" />
              )}
              {!isOnline
                ? 'Offline (Safe Local)'
                : syncMeta.cloudEmail
                  ? syncStatus === 'syncing'
                    ? 'Syncing...'
                    : outbox.length > 0
                      ? `${outbox.length} Pending`
                      : 'Cloud Synced ✓'
                  : 'Local Mode ✓'}
            </span>
            {isOnline && syncMeta.cloudEmail && (
              <button
                type="button"
                onClick={() => syncNow(false)}
                className="p-1 rounded-lg hover:bg-[#FAF8F4] text-[#9E7320]"
                title="Sync Now"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
          <div className="text-[10.5px] text-neutral-500">
            100% Offline-First • Local SQLite Safe
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <main className="flex-1 min-w-0 pb-20 md:pb-6">
        {/* Mobile Top Bar */}
        <header className="no-print md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E7DEC8] px-3.5 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src={shopLogo} alt="DJ" className="w-8 h-8 object-contain" />
            <span className="font-bold text-sm text-[#5E410B]">Deep Jewellers</span>
          </div>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FBF5E6] text-[#6E4F12]">
            {isOnline ? (syncMeta.cloudEmail ? 'Synced ✓' : 'Online') : 'Offline Safe'}
          </span>
        </header>

        {/* Remote Auto-Update Notification Banner */}
        {updateBanner && (
          <div className="no-print mx-3 sm:mx-6 mt-3 p-3 rounded-xl bg-emerald-700 text-white flex flex-wrap items-center justify-between gap-2 text-xs shadow-md">
            <div className="flex items-center gap-2 font-medium">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                Naya Update Available hai (<strong>v{updateBanner.latestVersion}</strong>)! Aapka data bilkul safe rahega.
              </span>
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
                className="px-3 py-1 rounded-lg bg-white text-emerald-800 font-bold"
              >
                {updatingPct !== null ? `Installing ${updatingPct}%...` : '1-Click Update Karein'}
              </button>
              <button type="button" onClick={() => setUpdateBanner(null)} className="p-1 opacity-80 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active Screen */}
        <div className="no-print max-w-6xl mx-auto p-3 sm:p-5 lg:p-6">
          {activeTab === 'home' && <HomeDashboard onQuickStartBill={handleQuickStartBill} />}
          {activeTab === 'new-bill' && <NewBillPage initialType={newBillMode} />}
          {activeTab === 'bills' && <BillsListPage />}
          {activeTab === 'customers' && <CustomersPage />}
          {activeTab === 'reports' && <ReportsSettingsPage />}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (Android & Phone Friendly!) */}
      <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-[#E7DEC8] grid grid-cols-5 py-1.5 px-1 shadow-lg">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center py-1 rounded-lg gap-0.5 text-[10.5px] font-semibold ${
                active ? 'text-[#9E7320]' : 'text-neutral-500'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'stroke-[2.4]' : ''}`} />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Invoice Print / PDF / WhatsApp Modal */}
      <InvoicePreviewModal bill={previewBill} onClose={() => setPreviewBillId(null)} />

      {/* Toast Notifications */}
      <div className="no-print fixed bottom-16 md:bottom-5 right-4 z-50 space-y-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold flex items-center justify-between gap-3 border ${
              t.tone === 'success'
                ? 'bg-emerald-800 text-white border-emerald-700'
                : t.tone === 'error'
                  ? 'bg-red-700 text-white border-red-600'
                  : 'bg-neutral-900 text-white border-neutral-800'
            }`}
          >
            <span>{t.text}</span>
            <button type="button" onClick={() => dismissToast(t.id)} className="opacity-75 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
