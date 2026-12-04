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
  Wifi,
} from 'lucide-react';
import { formatPaise, formatRupees, rupeesToPaise } from '@/lib/calc';
import { useAppStore } from '@/store/useAppStore';
import shopLogo from '@/assets/deep-jewellers-logo.png';

interface HomeDashboardProps {
  onQuickStartBill: (mode: 'invoice' | 'estimate') => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({ onQuickStartBill }) => {
  const shopProfile = useAppStore((s) => s.shopProfile);
  const dailyRates = useAppStore((s) => s.dailyRates);
  const fetchingRates = useAppStore((s) => s.fetchingRates);
  const bills = useAppStore((s) => s.bills);
  const updateDailyRates = useAppStore((s) => s.updateDailyRates);
  const fetchLiveRatesNow = useAppStore((s) => s.fetchLiveRatesNow);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const notify = useAppStore((s) => s.notify);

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
  const todaySales = activeInvoices
    .filter((b) => b.billDate === todayStr)
    .reduce((sum, b) => sum + b.netPayablePaise, 0);
  const monthSales = activeInvoices
    .filter((b) => b.billDate.startsWith(monthPrefix))
    .reduce((sum, b) => sum + b.netPayablePaise, 0);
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
    notify('Manual Gold / Silver / Platinum rates save ho gaye!', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-[#FFFDF8] via-[#FBF5E6] to-[#F6EBD0] border border-[#E6D7B3] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={shopLogo}
            alt="Deep Jewellers"
            className="w-14 h-14 sm:w-16 sm:h-16 object-contain shrink-0"
          />
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#5E410B]">{shopProfile.shopName}</h1>
            <p className="text-xs sm:text-sm text-[#7A6130]">
              {shopProfile.addressLine1} • {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onQuickStartBill('invoice')}
            className="flex-1 sm:flex-none px-5 py-3 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white font-semibold text-sm shadow-md shadow-[#9E7320]/20 flex items-center justify-center gap-2 transition active:scale-[0.99]"
          >
            <FilePlus2 className="w-4 h-4" />
            + Naya Bill (F2)
          </button>
          <button
            type="button"
            onClick={() => onQuickStartBill('estimate')}
            className="flex-1 sm:flex-none px-4 py-3 rounded-xl bg-white hover:bg-[#FFFDF8] border border-[#D9C493] text-[#6E4F12] font-semibold text-sm flex items-center justify-center gap-2 transition"
          >
            <FileText className="w-4 h-4" />
            + Estimate
          </button>
        </div>
      </div>

      {/* Gentle One-Time Setup Reminder */}
      {missingProfileFields && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              <strong>Shop Setup Baaki Hai:</strong> Settings me jakar apna <strong>GSTIN, Mobile, Bank IFSC &amp; UPI ID</strong> aur <strong>Owner PIN</strong> save kar lein taaki har bill par sahi details aur QR print ho.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5" />
            Settings Kholein
          </button>
        </div>
      )}

      {/* Today's Rates Card */}
      <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#FBF5E6] text-[#9E7320] flex items-center justify-center">
              <Coins className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-bold text-sm sm:text-base text-[#1E1B18]">
                  Aaj Ka Bhav (Gold, Silver &amp; Platinum Rates)
                </h2>
                <span
                  className={`text-[10.5px] px-2 py-0.5 rounded-full font-semibold ${
                    dailyRates.source === 'live'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {dailyRates.source === 'live' ? 'Live Online ✓' : 'Manual Rate'}
                </span>
              </div>
              <p className="text-[11px] text-neutral-500">
                Bill me apne aap fill honge • Updated:{' '}
                {new Date(dailyRates.updatedAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {dailyRates.source === 'live' ? ` • India Duty/Market +${dailyRates.indiaDutyPct ?? 6}%` : ''}
              </p>
            </div>
          </div>

          {!editingRates && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E7DEC8] bg-[#FAF8F4] text-[11px] font-semibold text-neutral-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={dailyRates.autoFetchOnline ?? true}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    void updateDailyRates({
                      autoFetchOnline: checked,
                      source: dailyRates.source,
                    });
                    if (checked && navigator.onLine) {
                      void fetchLiveRatesNow(false);
                    }
                  }}
                  className="accent-[#9E7320]"
                />
                <Wifi className="w-3 h-3 text-emerald-600" />
                Auto Online
              </label>

              <button
                type="button"
                disabled={fetchingRates}
                onClick={() => fetchLiveRatesNow(false)}
                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingRates ? 'animate-spin' : ''}`} />
                {fetchingRates ? 'Fetching...' : 'Live Rate Lao'}
              </button>

              <button
                type="button"
                onClick={openEditRates}
                className="px-3 py-1.5 rounded-xl border border-[#DFD4B8] hover:bg-[#FAF8F4] text-xs font-semibold text-[#6E4F12] flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Manual Edit
              </button>
            </div>
          )}
        </div>

        {!editingRates ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { label: 'Gold 24K (999)', sub: 'per 10 gm', val: dailyRates.gold24kPaise, tone: 'bg-[#FBF6E8] border-[#E7D5A8]' },
              { label: 'Gold 22K (916)', sub: 'per 10 gm', val: dailyRates.gold22kPaise, tone: 'bg-[#FBF6E8] border-[#E7D5A8]' },
              { label: 'Gold 18K (750)', sub: 'per 10 gm', val: dailyRates.gold18kPaise, tone: 'bg-[#FAF8F4] border-[#E7DEC8]' },
              { label: 'Silver 999', sub: 'per 1 kg', val: dailyRates.silver999Paise, tone: 'bg-slate-50 border-slate-200' },
              { label: 'Silver 925', sub: 'per 10 gm', val: dailyRates.silver925Paise, tone: 'bg-slate-50 border-slate-200' },
              { label: 'Platinum 950', sub: 'per 10 gm', val: dailyRates.platinum950Paise || 4_200_000, tone: 'bg-zinc-50 border-zinc-200' },
            ].map((r) => (
              <div key={r.label} className={`rounded-xl border p-3 ${r.tone}`}>
                <div className="text-[11px] font-semibold text-neutral-600">{r.label}</div>
                <div className="text-base sm:text-lg font-bold tabular-nums text-[#1E1B18] mt-0.5">
                  ₹{formatPaise(r.val, false)}
                </div>
                <div className="text-[10px] text-neutral-500">{r.sub}</div>
              </div>
            ))}
          </div>
        ) : (
          <form onSubmit={handleSaveRates} className="space-y-3 pt-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
              {[
                { label: 'Gold 24K (₹/10g)', val: g24, set: setG24 },
                { label: 'Gold 22K (₹/10g)', val: g22, set: setG22 },
                { label: 'Gold 18K (₹/10g)', val: g18, set: setG18 },
                { label: 'Silver 999 (₹/1kg)', val: s999, set: setS999 },
                { label: 'Silver 925 (₹/10g)', val: s925, set: setS925 },
                { label: 'Platinum 950 (₹/10g)', val: pt950, set: setPt950 },
                { label: 'India Duty / Adj %', val: dutyPct, set: setDutyPct },
              ].map((f) => (
                <label key={f.label} className="block space-y-1">
                  <span className="text-[11px] font-medium text-neutral-600">{f.label}</span>
                  <input
                    type="number"
                    step="0.01"
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#DFD4B8] focus:border-[#9E7320] focus:outline-none text-sm font-semibold tabular-nums"
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={fetchingRates}
                onClick={async () => {
                  const d = Math.max(0, Math.min(20, parseFloat(dutyPct) || 0));
                  await fetchLiveRatesNow(false, d);
                  setEditingRates(false);
                }}
                className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingRates ? 'animate-spin' : ''}`} />
                Live Online Rate Se Bharo (+{dutyPct || 0}% Duty)
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRates(false)}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  Save Manual Rates
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-neutral-500 font-medium">
            <span>Aaj ki Bikri (Today)</span>
            <IndianRupee className="w-4 h-4 text-[#9E7320]" />
          </div>
          <div className="text-xl font-bold tabular-nums text-[#1E1B18] mt-1.5">
            {formatRupees(todaySales, false)}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {activeInvoices.filter((b) => b.billDate === todayStr).length} bills today
          </div>
        </div>

        <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-neutral-500 font-medium">
            <span>Is Mahine (Month)</span>
            <Receipt className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold tabular-nums text-[#1E1B18] mt-1.5">
            {formatRupees(monthSales, false)}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {activeInvoices.filter((b) => b.billDate.startsWith(monthPrefix)).length} invoices this month
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('customers')}
          className="bg-white border border-[#E7DEC8] hover:border-red-300 rounded-2xl p-4 text-left transition"
        >
          <div className="flex items-center justify-between text-xs text-neutral-500 font-medium">
            <span>Kul Baki Udhaar</span>
            <Users className="w-4 h-4 text-red-500" />
          </div>
          <div className={`text-xl font-bold tabular-nums mt-1.5 ${totalUdhaar > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
            {formatRupees(totalUdhaar, false)}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {udhaarCustomersCount} customer{udhaarCustomersCount === 1 ? '' : 's'} pending
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('bills')}
          className="bg-white border border-[#E7DEC8] hover:border-[#C5A456] rounded-2xl p-4 text-left transition"
        >
          <div className="flex items-center justify-between text-xs text-neutral-500 font-medium">
            <span>Total Saved Bills</span>
            <FileText className="w-4 h-4 text-[#9E7320]" />
          </div>
          <div className="text-xl font-bold tabular-nums text-[#1E1B18] mt-1.5">{bills.length}</div>
          <div className="text-[11px] text-neutral-500 mt-0.5">100% offline safe in local DB</div>
        </button>
      </div>

      {/* Recent Bills */}
      <div className="bg-white border border-[#E7DEC8] rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EFE8D6] flex items-center justify-between">
          <h3 className="font-bold text-sm text-[#1E1B18]">Haal ke Bills (Recent Bills)</h3>
          {bills.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('bills')}
              className="text-xs font-semibold text-[#9E7320] hover:underline"
            >
              Sabhi Dekhein →
            </button>
          )}
        </div>

        {bills.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-neutral-600">Abhi koi bill nahi bana hai. Pehla bill 30 second me banayein!</p>
            <button
              type="button"
              onClick={() => onQuickStartBill('invoice')}
              className="px-4 py-2 rounded-xl bg-[#9E7320] text-white text-xs font-semibold"
            >
              + Pehla Bill Banayein
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#F3EDE0]">
            {bills.slice(0, 6).map((b) => (
              <div
                key={b.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-[#FAF8F4] transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-[#1E1B18]">{b.customerName}</span>
                    <span className="text-xs font-mono text-neutral-500">{b.billNo}</span>
                    {b.billType === 'estimate' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                        ESTIMATE
                      </span>
                    )}
                    {b.status === 'cancelled' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-semibold">
                        CANCELLED
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-neutral-500 mt-0.5">
                    {b.billDate} • {b.items.map((i) => i.description).join(', ')}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="font-bold text-sm tabular-nums text-[#1E1B18]">
                      {formatRupees(b.netPayablePaise, false)}
                    </div>
                    {b.balancePaise > 0 && b.status === 'final' ? (
                      <div className="text-[11px] font-semibold text-red-600">
                        Udhaar: {formatRupees(b.balancePaise, false)}
                      </div>
                    ) : (
                      <div className="text-[11px] text-emerald-700 font-medium">
                        {b.billType === 'estimate' ? 'Estimate' : b.status === 'cancelled' ? 'Cancelled' : 'Paid ✓'}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewBillId(b.id)}
                    className="p-2 rounded-xl border border-[#DFD4B8] hover:bg-[#FBF5E6] text-[#7A5714]"
                    title="Print / PDF"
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
