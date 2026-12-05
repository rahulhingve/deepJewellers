import React, { useMemo, useState } from 'react';
import { IndianRupee, Phone, Printer, Search, UserPlus } from 'lucide-react';
import { formatRupees, rupeesToPaise } from '@/lib/calc';
import { UI_COPY } from '@/lib/i18n';
import { useAppStore } from '@/store/useAppStore';

export const CustomersPage: React.FC = () => {
  const uiLang = useAppStore((s) => s.uiLang);
  const customers = useAppStore((s) => s.customers);
  const bills = useAppStore((s) => s.bills);
  const payments = useAppStore((s) => s.payments);
  const upsertCustomer = useAppStore((s) => s.upsertCustomer);
  const recordPayment = useAppStore((s) => s.recordPayment);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const notify = useAppStore((s) => s.notify);

  const t = UI_COPY[uiLang];

  const [search, setSearch] = useState('');
  const [onlyUdhaar, setOnlyUdhaar] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newKyc, setNewKyc] = useState('');

  const [payRs, setPayRs] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'upi' | 'bank' | 'card'>('cash');

  const customerSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => !c.deletedAt)
      .map((c) => {
        const custBills = bills.filter((b) => b.customerId === c.id && b.status === 'final');
        const totalBought = custBills.reduce((s, b) => s + b.netPayablePaise, 0);
        const totalDue = custBills.reduce((s, b) => s + b.balancePaise, 0);
        return { customer: c, billCount: custBills.length, totalBought, totalDue };
      })
      .filter((item) => {
        if (onlyUdhaar && item.totalDue <= 0) return false;
        if (!q) return true;
        return (
          item.customer.name.toLowerCase().includes(q) ||
          item.customer.phone.includes(q) ||
          item.customer.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.totalDue - a.totalDue);
  }, [customers, bills, search, onlyUdhaar]);

  const activeCust = customerSummaries.find((x) => x.customer.id === selectedId) || customerSummaries[0] || null;
  const activeBills = activeCust ? bills.filter((b) => b.customerId === activeCust.customer.id) : [];
  const activePayments = activeCust ? payments.filter((p) => p.customerId === activeCust.customer.id) : [];

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const saved = await upsertCustomer({
      name: newName,
      phone: newPhone,
      address: newAddress,
      aadhaarPan: newKyc,
    });
    setSelectedId(saved.id);
    setNewName('');
    setNewPhone('');
    setNewAddress('');
    setNewKyc('');
    setShowAddForm(false);
    notify(`Customer "${saved.name}" saved.`, 'success');
  };

  const handleReceiveUdhaar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCust) return;
    const amt = rupeesToPaise(payRs);
    if (amt <= 0) return;
    await recordPayment({
      billId: null,
      customerId: activeCust.customer.id,
      customerName: activeCust.customer.name,
      mode: payMode,
      amountPaise: amt,
      notes: 'Ledger Payment',
    });
    setPayRs('');
    notify(`Recorded ${formatRupees(amt, false)}.`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)] flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight text-[#1A1714]">{t.customers.title}</h1>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="h-9 px-3.5 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
        >
          <UserPlus className="w-4 h-4" />
          {t.customers.addCustomer}
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddCustomer}
          className="bg-white border border-[#E5DCC5] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-[#5C5446] mb-1">Name *</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Full name"
              className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5446] mb-1">Mobile</label>
            <input
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Phone number"
              className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5446] mb-1">Address</label>
            <input
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="City / Market"
              className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C5446] mb-1">PAN / Aadhaar</label>
            <input
              value={newKyc}
              onChange={(e) => setNewKyc(e.target.value.toUpperCase())}
              placeholder={t.common.optional}
              className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm uppercase"
            />
          </div>
          <button
            type="submit"
            className="h-10 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium"
          >
            {t.common.save}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Directory */}
        <div className="lg:col-span-5 bg-white border border-[#E5DCC5] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(26,23,20,0.04)]">
          <div className="p-3 border-b border-[#EFE8D6] flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#736A5B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.customers.searchPlaceholder}
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#DDD2B8] text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyUdhaar((v) => !v)}
              className={`h-9 px-3 rounded-lg text-xs font-medium border shrink-0 ${
                onlyUdhaar ? 'bg-[#B91C1C] border-[#B91C1C] text-white' : 'border-[#DDD2B8] text-[#5C5446]'
              }`}
            >
              {t.customers.onlyDue}
            </button>
          </div>

          <div className="divide-y divide-[#F2ECE0] max-h-[520px] overflow-y-auto">
            {customerSummaries.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#736A5B]">{t.customers.noCustomers}</div>
            ) : (
              customerSummaries.map((item) => (
                <button
                  key={item.customer.id}
                  type="button"
                  onClick={() => setSelectedId(item.customer.id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition ${
                    activeCust?.customer.id === item.customer.id ? 'bg-[#FAF4E4]' : 'hover:bg-[#F8F5EE]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#1A1714] truncate">{item.customer.name}</div>
                    <div className="text-xs text-[#736A5B] truncate">
                      {item.customer.phone || item.customer.address || `${item.billCount} bills`}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {item.totalDue > 0 ? (
                      <div className="text-xs font-semibold text-[#B91C1C] tabular-nums">
                        {formatRupees(item.totalDue, false)}
                      </div>
                    ) : (
                      <div className="text-xs font-medium text-[#15803D]">{t.common.clear}</div>
                    )}
                    <div className="text-xs text-[#736A5B] tabular-nums">
                      {formatRupees(item.totalBought, false)}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Ledger Panel */}
        <div className="lg:col-span-7 bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)] space-y-4">
          {!activeCust ? (
            <div className="p-8 text-center text-sm text-[#736A5B]">{t.customers.selectCustomer}</div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#EFE8D6]">
                <div>
                  <h2 className="font-semibold text-base text-[#1A1714]">{activeCust.customer.name}</h2>
                  <div className="text-xs text-[#5C5446] flex flex-wrap items-center gap-3 mt-1">
                    {activeCust.customer.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-[#946B1B]" /> {activeCust.customer.phone}
                      </span>
                    )}
                    {activeCust.customer.address && <span>{activeCust.customer.address}</span>}
                    {activeCust.customer.aadhaarPan && <span>KYC: {activeCust.customer.aadhaarPan}</span>}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-[#736A5B]">{t.customers.pendingBalance}</div>
                  <div className={`text-xl font-semibold tabular-nums ${activeCust.totalDue > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                    {formatRupees(activeCust.totalDue, false)}
                  </div>
                </div>
              </div>

              {activeCust.totalDue > 0 && (
                <form
                  onSubmit={handleReceiveUdhaar}
                  className="bg-emerald-50/60 border border-emerald-200 rounded-lg p-3 flex flex-wrap items-end gap-2"
                >
                  <div className="flex-1 min-w-[120px]">
                    <label className="block text-xs font-medium text-[#166534] mb-1">
                      {t.customers.receiveDue}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={payRs}
                      onChange={(e) => setPayRs(e.target.value)}
                      placeholder={String(Math.round(activeCust.totalDue / 100))}
                      className="w-full h-9 px-3 rounded-lg border border-emerald-300 bg-white text-sm font-semibold tabular-nums"
                    />
                  </div>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as 'cash' | 'upi' | 'bank' | 'card')}
                    className="h-9 px-2.5 rounded-lg border border-emerald-300 bg-white text-xs font-medium"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank</option>
                  </select>
                  <button
                    type="submit"
                    className="h-9 px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium flex items-center gap-1"
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    {t.customers.recordPayment}
                  </button>
                </form>
              )}

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#736A5B]">
                  {t.customers.billsHistory} ({activeBills.length})
                </h3>
                <div className="divide-y divide-[#F2ECE0] border border-[#EFE8D6] rounded-lg">
                  {activeBills.map((b) => (
                    <div key={b.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-[#1A1714]">{b.billNo}</span>
                        <span className="text-[#736A5B] ml-2">{b.billDate}</span>
                        {b.status === 'cancelled' && <span className="ml-2 text-[#B91C1C]">Cancelled</span>}
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="text-right tabular-nums">
                          <div className="font-semibold">{formatRupees(b.netPayablePaise, false)}</div>
                          {b.balancePaise > 0 && b.status === 'final' && (
                            <div className="text-[#B91C1C] font-medium">
                              {t.common.due}: {formatRupees(b.balancePaise, false)}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewBillId(b.id)}
                          className="h-8 w-8 rounded-lg border border-[#DDD2B8] hover:bg-[#FAF4E4] flex items-center justify-center"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#6B4E12]" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {activePayments.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#736A5B]">
                    {t.customers.paymentsHistory} ({activePayments.length})
                  </h3>
                  <div className="divide-y divide-[#F2ECE0] border border-[#EFE8D6] rounded-lg">
                    {activePayments.map((p) => (
                      <div key={p.id} className="px-3 py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-[#15803D]">{p.mode.toUpperCase()}</span>
                          <span className="text-[#736A5B] ml-2">
                            {new Date(p.paidAt).toLocaleDateString('en-IN')} • {p.notes}
                          </span>
                        </div>
                        <span className="font-semibold text-[#15803D] tabular-nums">
                          +{formatRupees(p.amountPaise, false)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
