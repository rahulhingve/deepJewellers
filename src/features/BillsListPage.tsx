import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  Ban,
  CheckCircle2,
  IndianRupee,
  Printer,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { BillRecord } from '@/types/models';
import { formatRupees, rupeesToPaise } from '@/lib/calc';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { useAppStore } from '@/store/useAppStore';

type BillFilter = 'all' | 'invoice' | 'estimate' | 'udhaar' | 'cancelled';

export const BillsListPage: React.FC = () => {
  const bills = useAppStore((s) => s.bills);
  const shopProfile = useAppStore((s) => s.shopProfile);
  const settingsUnlockedUntil = useAppStore((s) => s.settingsUnlockedUntil);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const convertEstimateToInvoice = useAppStore((s) => s.convertEstimateToInvoice);
  const cancelBill = useAppStore((s) => s.cancelBill);
  const recordPayment = useAppStore((s) => s.recordPayment);
  const verifyBillHashChain = useAppStore((s) => s.verifyBillHashChain);
  const notify = useAppStore((s) => s.notify);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<BillFilter>('all');

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<BillRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [pinGateAction, setPinGateAction] = useState<(() => void) | null>(null);

  // Payment receive modal state
  const [payTarget, setPayTarget] = useState<BillRecord | null>(null);
  const [payAmountRs, setPayAmountRs] = useState('');
  const [payMode, setPayMode] = useState<'cash' | 'upi' | 'bank' | 'card'>('cash');
  const [payRef, setPayRef] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bills.filter((b) => {
      if (filter === 'invoice' && (b.billType === 'estimate' || b.status === 'cancelled')) return false;
      if (filter === 'estimate' && b.billType !== 'estimate') return false;
      if (filter === 'udhaar' && (b.balancePaise <= 0 || b.status !== 'final')) return false;
      if (filter === 'cancelled' && b.status !== 'cancelled') return false;
      if (!q) return true;
      return (
        b.billNo.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.customerPhone.includes(q) ||
        b.billDate.includes(q)
      );
    });
  }, [bills, query, filter]);

  const requestCancel = (bill: BillRecord) => {
    const openDialog = () => {
      setCancelTarget(bill);
      setCancelReason('');
    };
    if (shopProfile.ownerPinHash && Date.now() > settingsUnlockedUntil) {
      setPinGateAction(() => openDialog);
    } else {
      openDialog();
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    await cancelBill(cancelTarget.id, cancelReason || 'Cancelled by owner');
    notify(`Bill ${cancelTarget.billNo} cancelled (record safely preserved in audit log).`, 'info');
    setCancelTarget(null);
  };

  const openReceivePay = (bill: BillRecord) => {
    setPayTarget(bill);
    setPayAmountRs(String(Math.round(bill.balancePaise / 100)));
    setPayMode('cash');
    setPayRef('');
  };

  const confirmReceivePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amt = rupeesToPaise(payAmountRs);
    if (amt <= 0) return;
    await recordPayment({
      billId: payTarget.id,
      customerId: payTarget.customerId,
      customerName: payTarget.customerName,
      mode: payMode,
      amountPaise: amt,
      reference: payRef,
      notes: `Udhaar payment for ${payTarget.billNo}`,
    });
    notify(`${formatRupees(amt, false)} jama ho gaya (${payTarget.customerName})!`, 'success');
    setPayTarget(null);
  };

  const handleVerifyIntegrity = async () => {
    const res = await verifyBillHashChain();
    if (res.valid) {
      notify(`Tamper Check Passed ✓ (${res.checked} bills verified via SHA-256 hash chain)`, 'success');
    } else {
      notify(`Warning: Hash mismatch in ${res.brokenBillNos.join(', ')}`, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E7DEC8] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base text-[#1E1B18]">Sabhi Bills (All Invoices &amp; Estimates)</h2>
          <button
            type="button"
            onClick={handleVerifyIntegrity}
            className="px-3 py-1.5 rounded-xl border border-[#DFD4B8] hover:bg-[#FAF8F4] text-xs font-semibold text-emerald-800 flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            Verify Bill Integrity
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Customer naam, mobile, bill no. ya date (2026-12) search karein..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DFD4B8] text-sm focus:border-[#9E7320] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1 bg-[#FAF8F4] p-1 rounded-xl border border-[#E7DEC8]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'invoice', label: 'Tax Invoices' },
                { id: 'estimate', label: 'Estimates' },
                { id: 'udhaar', label: 'Udhaar' },
                { id: 'cancelled', label: 'Cancelled' },
              ] as { id: BillFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                  filter === tab.id ? 'bg-[#9E7320] text-white' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* List */}
      <div className="bg-white border border-[#E7DEC8] rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-neutral-500">Koi bill match nahi hua.</div>
        ) : (
          <div className="divide-y divide-[#F3EDE0]">
            {filtered.map((b) => (
              <div
                key={b.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF8F4]/70 transition"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-[#1E1B18]">{b.customerName}</span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#FAF8F4] border border-[#E7DEC8] text-[#6E4F12]">
                      {b.billNo}
                    </span>
                    {b.billType === 'estimate' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                        ESTIMATE
                      </span>
                    )}
                    {b.status === 'cancelled' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                        CANCELLED
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-neutral-500">
                    {b.billDate} {b.customerPhone ? `• ${b.customerPhone}` : ''} •{' '}
                    {b.items.map((i) => i.description).join(', ')}
                  </div>
                  {b.status === 'cancelled' && b.cancelReason && (
                    <div className="text-xs text-red-600">Reason: {b.cancelReason}</div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <div className="text-right mr-2">
                    <div className="font-bold text-base tabular-nums text-[#1E1B18]">
                      {formatRupees(b.netPayablePaise, false)}
                    </div>
                    {b.status === 'final' && b.balancePaise > 0 ? (
                      <div className="text-xs font-semibold text-red-600">
                        Udhaar: {formatRupees(b.balancePaise, false)}
                      </div>
                    ) : b.status === 'final' && b.billType !== 'estimate' ? (
                      <div className="text-[11px] font-medium text-emerald-700 flex items-center justify-end gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Paid
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => setPreviewBillId(b.id)}
                    className="px-3 py-1.5 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    PDF / Print
                  </button>

                  {b.status === 'final' && b.balancePaise > 0 && (
                    <button
                      type="button"
                      onClick={() => openReceivePay(b)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <IndianRupee className="w-3.5 h-3.5" />
                      Jama
                    </button>
                  )}

                  {b.status === 'final' && b.billType === 'estimate' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const inv = await convertEstimateToInvoice(b.id);
                        if (inv) notify(`Pakka Tax Invoice ${inv.billNo} ban gaya!`, 'success');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-[#DFD4B8] bg-[#FBF5E6] hover:bg-[#F3E5C2] text-[#6E4F12] text-xs font-semibold flex items-center gap-1"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" />
                      Pakka Bill
                    </button>
                  )}

                  {b.status === 'final' && (
                    <button
                      type="button"
                      onClick={() => requestCancel(b)}
                      className="p-1.5 rounded-xl border border-red-200 hover:bg-red-50 text-red-600"
                      title="Cancel Bill"
                    >
                      <Ban className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cancel Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl border border-[#E7DEC8] max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <h3 className="font-bold text-base text-red-700">Bill Cancel Karein: {cancelTarget.billNo}</h3>
            <p className="text-xs text-neutral-600">
              GST rules ke hisab se finalized bill delete nahi hota — <strong>CANCELLED</strong> mark hokar record me surakshit rehta hai.
            </p>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Cancel ka karan (e.g. Wrong weight / Return)"
              className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-3.5 py-2 rounded-xl border text-xs font-semibold"
              >
                Wapas Jayein
              </button>
              <button
                type="button"
                onClick={confirmCancel}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receive Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={confirmReceivePay}
            className="bg-white rounded-2xl border border-[#E7DEC8] max-w-sm w-full p-5 space-y-3.5 shadow-2xl"
          >
            <h3 className="font-bold text-base text-[#1E1B18]">
              Udhaar Paisa Jama ({payTarget.customerName})
            </h3>
            <p className="text-xs text-neutral-600">
              Bill <strong>{payTarget.billNo}</strong> • Pending:{' '}
              <strong className="text-red-600">{formatRupees(payTarget.balancePaise)}</strong>
            </p>
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1">Amount Received (₹)</label>
              <input
                type="number"
                step="0.01"
                required
                value={payAmountRs}
                onChange={(e) => setPayAmountRs(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-base font-bold tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Mode</label>
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as 'cash' | 'upi' | 'bank' | 'card')}
                  className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank Transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 mb-1">Ref / Note</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 rounded-xl border border-[#DFD4B8] text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3.5 py-2 rounded-xl border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}

      <OwnerPinModal
        open={Boolean(pinGateAction)}
        title="Owner PIN Required"
        description="Finalized bill cancel karne ke liye Owner PIN dalein."
        onClose={() => setPinGateAction(null)}
        onSuccess={() => {
          const fn = pinGateAction;
          setPinGateAction(null);
          fn?.();
        }}
      />
    </div>
  );
};
