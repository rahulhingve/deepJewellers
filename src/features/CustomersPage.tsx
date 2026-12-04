import React, { useMemo, useState } from 'react';
import { IndianRupee, Phone, Printer, Search, UserPlus } from 'lucide-react';
import { formatRupees, rupeesToPaise } from '@/lib/calc';
import { useAppStore } from '@/store/useAppStore';

export const CustomersPage: React.FC = () => {
  const customers = useAppStore((s) => s.customers);
  const bills = useAppStore((s) => s.bills);
  const payments = useAppStore((s) => s.payments);
  const upsertCustomer = useAppStore((s) => s.upsertCustomer);
  const recordPayment = useAppStore((s) => s.recordPayment);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const notify = useAppStore((s) => s.notify);

  const [search, setSearch] = useState('');
  const [onlyUdhaar, setOnlyUdhaar] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add customer fields
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newKyc, setNewKyc] = useState('');

  // Receive udhaar payment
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
    notify(`Customer "${saved.name}" saved!`, 'success');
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
      notes: 'Khata Payment Received',
    });
    setPayRs('');
    notify(`${formatRupees(amt, false)} jama ho gaya!`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-base text-[#1E1B18]">Grahak aur Udhaar Khata (Customers)</h2>
          <p className="text-xs text-neutral-500">
            Har bill se customer apne aap save hota hai — dobara bill banate waqt details auto-fill hongi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="px-3.5 py-2 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold flex items-center gap-1.5"
        >
          <UserPlus className="w-4 h-4" />
          Naya Customer
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddCustomer}
          className="bg-white border border-[#E7DEC8] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
        >
          <div>
            <label className="block text-xs text-neutral-600 mb-1">Name *</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Customer Name"
              className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-600 mb-1">Mobile</label>
            <input
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="10-digit mobile"
              className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-600 mb-1">Address</label>
            <input
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="Village / City"
              className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-neutral-600 mb-1">Aadhaar / PAN</label>
            <input
              value={newKyc}
              onChange={(e) => setNewKyc(e.target.value.toUpperCase())}
              placeholder="Optional"
              className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
          >
            Save
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Customer List */}
        <div className="lg:col-span-5 bg-white border border-[#E7DEC8] rounded-2xl overflow-hidden">
          <div className="p-3 border-b border-[#EFE8D6] flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#DFD4B8] text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyUdhaar((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border ${
                onlyUdhaar ? 'bg-red-600 border-red-600 text-white' : 'border-[#DFD4B8] text-neutral-600'
              }`}
            >
              Only Udhaar
            </button>
          </div>

          <div className="divide-y divide-[#F3EDE0] max-h-[540px] overflow-y-auto">
            {customerSummaries.length === 0 ? (
              <div className="p-6 text-center text-xs text-neutral-500">Abhi koi customer nahi hai.</div>
            ) : (
              customerSummaries.map((item) => (
                <button
                  key={item.customer.id}
                  type="button"
                  onClick={() => setSelectedId(item.customer.id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition ${
                    activeCust?.customer.id === item.customer.id ? 'bg-[#FBF5E6]' : 'hover:bg-[#FAF8F4]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#1E1B18] truncate">{item.customer.name}</div>
                    <div className="text-xs text-neutral-500 truncate">
                      {item.customer.phone || item.customer.address || `${item.billCount} bills`}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {item.totalDue > 0 ? (
                      <div className="text-xs font-bold text-red-600 tabular-nums">
                        Udhaar: {formatRupees(item.totalDue, false)}
                      </div>
                    ) : (
                      <div className="text-xs font-medium text-emerald-700">Clear ✓</div>
                    )}
                    <div className="text-[11px] text-neutral-500 tabular-nums">
                      Total: {formatRupees(item.totalBought, false)}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Customer Khata Detail */}
        <div className="lg:col-span-7 bg-white border border-[#E7DEC8] rounded-2xl p-4 space-y-4">
          {!activeCust ? (
            <div className="p-8 text-center text-sm text-neutral-500">
              Left list se kisi customer ko select karein unka khata dekhne ke liye.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#EFE8D6]">
                <div>
                  <h3 className="font-bold text-lg text-[#1E1B18]">{activeCust.customer.name}</h3>
                  <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-3 mt-1">
                    {activeCust.customer.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-[#9E7320]" /> {activeCust.customer.phone}
                      </span>
                    )}
                    {activeCust.customer.address && <span>{activeCust.customer.address}</span>}
                    {activeCust.customer.aadhaarPan && <span>KYC: {activeCust.customer.aadhaarPan}</span>}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-neutral-500">Pending Udhaar</div>
                  <div className={`text-xl font-extrabold tabular-nums ${activeCust.totalDue > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {formatRupees(activeCust.totalDue, false)}
                  </div>
                </div>
              </div>

              {activeCust.totalDue > 0 && (
                <form
                  onSubmit={handleReceiveUdhaar}
                  className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-end gap-2"
                >
                  <div className="flex-1 min-w-[120px]">
                    <label className="block text-[11px] font-semibold text-emerald-900 mb-1">
                      Udhaar Paisa Jama Karein (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={payRs}
                      onChange={(e) => setPayRs(e.target.value)}
                      placeholder={String(Math.round(activeCust.totalDue / 100))}
                      className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-sm font-bold tabular-nums"
                    />
                  </div>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as 'cash' | 'upi' | 'bank' | 'card')}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-xs font-semibold"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank</option>
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <IndianRupee className="w-3.5 h-3.5" />
                    Jama Karein
                  </button>
                </form>
              )}

              {/* Bills History */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wide text-neutral-500">Bills ({activeBills.length})</h4>
                <div className="divide-y divide-[#F3EDE0] border border-[#EFE8D6] rounded-xl">
                  {activeBills.map((b) => (
                    <div key={b.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-bold text-[#1E1B18]">{b.billNo}</span>
                        <span className="text-neutral-500 ml-2">{b.billDate}</span>
                        {b.status === 'cancelled' && (
                          <span className="ml-2 text-red-600 font-semibold">(CANCELLED)</span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right tabular-nums">
                          <div className="font-bold">{formatRupees(b.netPayablePaise, false)}</div>
                          {b.balancePaise > 0 && b.status === 'final' && (
                            <div className="text-red-600 font-semibold">Due: {formatRupees(b.balancePaise, false)}</div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewBillId(b.id)}
                          className="p-1.5 rounded-lg border border-[#DFD4B8] hover:bg-[#FBF5E6]"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#7A5714]" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Payments History */}
              {activePayments.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-neutral-500">
                    Payments Received ({activePayments.length})
                  </h4>
                  <div className="divide-y divide-[#F3EDE0] border border-[#EFE8D6] rounded-xl">
                    {activePayments.map((p) => (
                      <div key={p.id} className="px-3 py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-emerald-800">{p.mode.toUpperCase()}</span>
                          <span className="text-neutral-500 ml-2">
                            {new Date(p.paidAt).toLocaleDateString('en-IN')} • {p.notes}
                          </span>
                        </div>
                        <span className="font-bold text-emerald-700 tabular-nums">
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
