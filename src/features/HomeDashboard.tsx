import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Coins,
  Edit3,
  FilePlus2,
  FileText,
  IndianRupee,
  Printer,
  Receipt,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react';
import { formatPaise, formatRupees, rupeesToPaise } from '@/lib/calc';
import { UI_COPY } from '@/lib/i18n';
import { useAppStore } from '@/store/useAppStore';
import djEmblem from '@/assets/dj-emblem.png';

interface HomeDashboardProps {
  onQuickStartBill: (mode: 'invoice' | 'estimate') => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({ onQuickStartBill }) => {
  const uiLang = useAppStore((s) => s.uiLang);
  const shopProfile = useAppStore((s) => s.shopProfile);
  const dailyRates = useAppStore((s) => s.dailyRates);
  const fetchingRates = useAppStore((s) => s.fetchingRates);
  const bills = useAppStore((s) => s.bills);
  const updateDailyRates = useAppStore((s) => s.updateDailyRates);
  const fetchLiveRatesNow = useAppStore((s) => s.fetchLiveRatesNow);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const notify = useAppStore((s) => s.notify);

  const t = UI_COPY[uiLang];

  const [editingRates, setEditingRates] = useState(false);
  const [g24, setG24] = useState(String(dailyRates.gold24kPaise / 100));
  const [g22, setG22] = useState(String(dailyRates.gold22kPaise / 100));
  const [g18, setG18] = useState(String(dailyRates.gold18kPaise / 100));
  const [s999, setS999] = useState(String(dailyRates.silver999Paise / 100));
  const [s925, setS925] = useState(String(dailyRates.silver925Paise / 100));
  const [pt950, setPt950] = useState(String((dailyRates.platinum950Paise || 4_200_000) / 100));
  const [dutyPct, setDutyPct] = useState(String(dailyRates.indiaDutyPct ?? 6));

  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  const activeInvoices = bills.filter((b) => b.status === 'final' && b.billType !== 'estimate');
  const todayBills = activeInvoices.filter((b) => b.billDate === todayStr);
  const monthBills = activeInvoices.filter((b) => b.billDate.startsWith(monthPrefix));
  const todaySales = todayBills.reduce((sum, b) => sum + b.netPayablePaise, 0);
  const monthSales = monthBills.reduce((sum, b) => sum + b.netPayablePaise, 0);
  const totalUdhaar = activeInvoices.reduce((sum, b) => sum + b.balancePaise, 0);
  const udhaarCustomersCount = new Set(
    activeInvoices.filter((b) => b.balancePaise > 0).map((b) => b.customerId || b.customerName)
  ).size;

  const missingProfileFields = !shopProfile.gstin || !shopProfile.bankAccountNo || !shopProfile.phone;

  const openEditRates = () => {
    setG24(String(dailyRates.gold24kPaise / 100));
    setG22(String(dailyRates.gold22kPaise / 100));
    setG18(String(dailyRates.gold18kPaise / 100));
    setS999(String(dailyRates.silver999Paise / 100));
    setS925(String(dailyRates.silver925Paise / 100));
    setPt950(String((dailyRates.platinum950Paise || 4_200_000) / 100));
    setDutyPct(String(dailyRates.indiaDutyPct ?? 6));
    setEditingRates(true);
  };

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDuty = Math.max(0, Math.min(20, parseFloat(dutyPct) || 0));
    await updateDailyRates({
      gold24kPaise: rupeesToPaise(g24),
      gold22kPaise: rupeesToPaise(g22),
      gold18kPaise: rupeesToPaise(g18),
      silver999Paise: rupeesToPaise(s999),
      silver925Paise: rupeesToPaise(s925),
      platinum950Paise: rupeesToPaise(pt950),
      indiaDutyPct: parsedDuty,
      source: 'manual',
    });
    setEditingRates(false);
    notify('Rates updated.', 'success');
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(26,23,20,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src={djEmblem}
            alt="Deep Jewellers"
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover shrink-0 border border-[#D4BC82] shadow-sm"
          />
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-[#1A1714] truncate">{shopProfile.shopName}</h1>
            <p className="text-xs text-[#736A5B] truncate">
              {shopProfile.addressLine1} •{' '}
              {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onQuickStartBill('invoice')}
            className="h-10 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-sm font-medium flex items-center justify-center gap-2 transition"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{t.home.newInvoice}</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickStartBill('estimate')}
            className="h-10 px-3.5 rounded-lg border border-[#DDD2B8] bg-[#FAF4E4]/60 hover:bg-[#FAF4E4] text-[#5C410D] text-sm font-medium flex items-center justify-center gap-1.5 transition"
          >
            <FileText className="w-4 h-4" />
            <span>{t.home.newEstimate}</span>
          </button>
        </div>
      </div>

      {/* Compact Setup Reminder */}
      {missingProfileFields && (
        <div className="bg-[#FAF4E4] border border-[#E2CFA0] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-[#4B370D]">
            <AlertCircle className="w-4 h-4 text-[#946B1B] shrink-0" />
            <span>
              <strong className="font-semibold">{t.home.setupBannerTitle}:</strong> {t.home.setupBannerDesc}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className="h-8 px-3 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5" />
            {t.home.openSettings}
          </button>
        </div>
      )}

      {/* Bullion Rates Card */}
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(26,23,20,0.04)] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FAF4E4] text-[#946B1B] flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#1A1714]">{t.home.ratesTitle}</h2>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    dailyRates.source === 'live'
                      ? 'bg-emerald-50 text-[#15803D] border border-emerald-200'
                      : 'bg-[#FAF4E4] text-[#6B4E12] border border-[#E5DCC5]'
                  }`}
                >
                  {dailyRates.source === 'live' ? t.home.liveBadge : t.home.manualBadge}
                </span>
              </div>
              <p className="text-xs text-[#736A5B]">
                {new Date(dailyRates.updatedAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {dailyRates.source === 'live' ? ` • Duty +${dailyRates.indiaDutyPct ?? 6}%` : ''}
              </p>
            </div>
          </div>

          {!editingRates && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="h-8 px-2.5 rounded-lg border border-[#E5DCC5] bg-[#F8F5EE] text-xs font-medium text-[#5C5446] flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={dailyRates.autoFetchOnline ?? true}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    void updateDailyRates({ autoFetchOnline: checked, source: dailyRates.source });
                    if (checked && navigator.onLine) void fetchLiveRatesNow(false);
                  }}
                  className="accent-[#946B1B]"
                />
                <span>{t.home.autoFetch}</span>
              </label>

              <button
                type="button"
                disabled={fetchingRates}
                onClick={() => fetchLiveRatesNow(false)}
                className="h-8 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingRates ? 'animate-spin' : ''}`} />
                <span>{t.common.refresh}</span>
              </button>

              <button
                type="button"
                onClick={openEditRates}
                className="h-8 px-3 rounded-lg border border-[#DDD2B8] hover:bg-[#FAF4E4] text-[#2A241C] text-xs font-medium flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t.common.edit}</span>
              </button>
            </div>
          )}
        </div>

        {!editingRates ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { label: 'Gold 24K', sub: '10 gm', val: dailyRates.gold24kPaise, tint: 'bg-[#FAF4E4]/70 border-[#E5D4A8]' },
              { label: 'Gold 22K', sub: '10 gm', val: dailyRates.gold22kPaise, tint: 'bg-[#FAF4E4]/70 border-[#E5D4A8]' },
              { label: 'Gold 18K', sub: '10 gm', val: dailyRates.gold18kPaise, tint: 'bg-[#F8F5EE] border-[#E5DCC5]' },
              { label: 'Silver 999', sub: '1 kg', val: dailyRates.silver999Paise, tint: 'bg-[#F7F8FA] border-[#E2E6EC]' },
              { label: 'Silver 925', sub: '10 gm', val: dailyRates.silver925Paise, tint: 'bg-[#F7F8FA] border-[#E2E6EC]' },
              { label: 'Platinum 950', sub: '10 gm', val: dailyRates.platinum950Paise || 4_200_000, tint: 'bg-[#F7F8FA] border-[#E2E6EC]' },
            ].map((r) => (
              <div key={r.label} className={`rounded-lg border p-3 ${r.tint}`}>
                <div className="flex items-center justify-between text-xs text-[#5C5446]">
                  <span className="font-medium">{r.label}</span>
                  <span className="text-[#736A5B]">{r.sub}</span>
                </div>
                <div className="text-base font-semibold tabular-nums text-[#1A1714] mt-1">
                  ₹{formatPaise(r.val, false)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <form onSubmit={handleSaveRates} className="space-y-3 pt-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
              {[
                { label: 'Gold 24K (10g)', val: g24, set: setG24 },
                { label: 'Gold 22K (10g)', val: g22, set: setG22 },
                { label: 'Gold 18K (10g)', val: g18, set: setG18 },
                { label: 'Silver 999 (1kg)', val: s999, set: setS999 },
                { label: 'Silver 925 (10g)', val: s925, set: setS925 },
                { label: 'Platinum (10g)', val: pt950, set: setPt950 },
                { label: 'Duty / Adj (%)', val: dutyPct, set: setDutyPct },
              ].map((f) => (
                <label key={f.label} className="block space-y-1">
                  <span className="text-xs font-medium text-[#5C5446]">{f.label}</span>
                  <input
                    type="number"
                    step="0.01"
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] focus:border-[#946B1B] focus:outline-none text-sm font-medium tabular-nums"
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={fetchingRates}
                onClick={async () => {
                  const d = Math.max(0, Math.min(20, parseFloat(dutyPct) || 0));
                  await fetchLiveRatesNow(false, d);
                  setEditingRates(false);
                }}
                className="h-9 px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-[#15803D] text-xs font-medium flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingRates ? 'animate-spin' : ''}`} />
                Fetch Live (+{dutyPct || 0}%)
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRates(false)}
                  className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium text-[#5C5446]"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  {t.common.save}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#736A5B]">
            <span>{t.home.todaySales}</span>
            <IndianRupee className="w-4 h-4 text-[#946B1B]" />
          </div>
          <div className="text-xl font-semibold tabular-nums text-[#1A1714] mt-1.5">
            {formatRupees(todaySales, false)}
          </div>
          <div className="text-xs text-[#736A5B] mt-0.5">
            {todayBills.length} {t.home.billsCount}
          </div>
        </div>

        <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)]">
          <div className="flex items-center justify-between text-xs font-medium text-[#736A5B]">
            <span>{t.home.monthSales}</span>
            <Receipt className="w-4 h-4 text-[#15803D]" />
          </div>
          <div className="text-xl font-semibold tabular-nums text-[#1A1714] mt-1.5">
            {formatRupees(monthSales, false)}
          </div>
          <div className="text-xs text-[#736A5B] mt-0.5">
            {monthBills.length} {t.home.billsCount}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className="bg-white border border-[#E5DCC5] hover:border-red-300 rounded-xl p-4 text-left shadow-[0_1px_2px_rgba(26,23,20,0.04)] transition"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#736A5B]">
            <span>{t.home.pendingDue}</span>
            <Users className="w-4 h-4 text-[#B91C1C]" />
          </div>
          <div className={`text-xl font-semibold tabular-nums mt-1.5 ${totalUdhaar > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
            {formatRupees(totalUdhaar, false)}
          </div>
          <div className="text-xs text-[#736A5B] mt-0.5">
            {udhaarCustomersCount} {t.home.customersDue}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('bills')}
          className="bg-white border border-[#E5DCC5] hover:border-[#C5A456] rounded-xl p-4 text-left shadow-[0_1px_2px_rgba(26,23,20,0.04)] transition"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#736A5B]">
            <span>{t.home.totalBills}</span>
            <FileText className="w-4 h-4 text-[#946B1B]" />
          </div>
          <div className="text-xl font-semibold tabular-nums text-[#1A1714] mt-1.5">{bills.length}</div>
          <div className="text-xs text-[#736A5B] mt-0.5">{t.nav.bills}</div>
        </button>
      </div>

      {/* Recent Bills */}
      <div className="bg-white border border-[#E5DCC5] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(26,23,20,0.04)]">
        <div className="px-4 py-3 border-b border-[#EFE8D6] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#1A1714]">{t.home.recentBills}</h3>
          {bills.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('bills')}
              className="text-xs font-medium text-[#946B1B] hover:underline"
            >
              {t.home.viewAll} →
            </button>
          )}
        </div>

        {bills.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-[#736A5B]">{t.home.noBillsYet}</p>
            <button
              type="button"
              onClick={() => onQuickStartBill('invoice')}
              className="h-9 px-4 rounded-lg bg-[#946B1B] text-white text-xs font-medium"
            >
              {t.home.createFirstBill}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F2ECE0]">
            {bills.slice(0, 6).map((b) => (
              <div
                key={b.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FAF6EC]/60 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-[#1A1714] truncate">{b.customerName}</span>
                    <span className="text-xs font-mono text-[#736A5B]">{b.billNo}</span>
                    {b.billType === 'estimate' && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-[#FAF4E4] text-[#6B4E12] font-medium">
                        Estimate
                      </span>
                    )}
                    {b.status === 'cancelled' && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-50 text-[#B91C1C] font-medium">
                        Cancelled
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#736A5B] truncate mt-0.5">
                    {b.billDate} • {b.items.map((i) => i.description).join(', ')}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <div className="font-semibold text-sm tabular-nums text-[#1A1714]">
                      {formatRupees(b.netPayablePaise, false)}
                    </div>
                    {b.balancePaise > 0 && b.status === 'final' ? (
                      <div className="text-xs font-medium text-[#B91C1C]">
                        {t.common.due}: {formatRupees(b.balancePaise, false)}
                      </div>
                    ) : (
                      <div className="text-xs text-[#15803D]">
                        {b.billType === 'estimate' ? 'Estimate' : b.status === 'cancelled' ? 'Cancelled' : t.common.paid}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewBillId(b.id)}
                    className="h-9 w-9 rounded-lg border border-[#DDD2B8] hover:bg-[#FAF4E4] text-[#6B4E12] flex items-center justify-center"
                    title="View PDF"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
