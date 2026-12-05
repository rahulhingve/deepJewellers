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
import { UI_COPY } from '@/lib/i18n';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { useAppStore } from '@/store/useAppStore';

type BillFilter = 'all' | 'invoice' | 'estimate' | 'udhaar' | 'cancelled';

export const BillsListPage: React.FC = () => {
  const uiLang = useAppStore((s) => s.uiLang);
  const bills = useAppStore((s) => s.bills);
  const shopProfile = useAppStore((s) => s.shopProfile);
  const settingsUnlockedUntil = useAppStore((s) => s.settingsUnlockedUntil);
  const setPreviewBillId = useAppStore((s) => s.setPreviewBillId);
  const convertEstimateToInvoice = useAppStore((s) => s.convertEstimateToInvoice);
  const cancelBill = useAppStore((s) => s.cancelBill);
  const recordPayment = useAppStore((s) => s.recordPayment);
  const verifyBillHashChain = useAppStore((s) => s.verifyBillHashChain);
  const notify = useAppStore((s) => s.notify);

  const t = UI_COPY[uiLang];

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<BillFilter>('all');

  const [cancelTarget, setCancelTarget] = useState<BillRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [pinGateAction, setPinGateAction] = useState<(() => void) | null>(null);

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
    await cancelBill(cancelTarget.id, cancelReason || 'Cancelled');
    notify(`${cancelTarget.billNo} cancelled.`, 'info');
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
      notes: `Payment for ${payTarget.billNo}`,
    });
    notify(`Recorded ${formatRupees(amt, false)} for ${payTarget.customerName}.`, 'success');
    setPayTarget(null);
  };

  const handleVerifyIntegrity = async () => {
    const res = await verifyBillHashChain();
    if (res.valid) {
      notify(`All ${res.checked} invoices verified.`, 'success');
    } else {
      notify(`Mismatch detected: ${res.brokenBillNos.join(', ')}`, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold tracking-tight text-[#1A1714]">{t.bills.title}</h1>
          <button
            type="button"
            onClick={handleVerifyIntegrity}
            className="h-8 px-3 rounded-lg border border-[#DDD2B8] hover:bg-[#FAF4E4] text-xs font-medium text-[#15803D] flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {t.bills.verifyIntegrity}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#736A5B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.bills.searchPlaceholder}
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#DDD2B8] text-sm focus:border-[#946B1B] focus:outline-none"
            />
          </div>

          <div className="flex overflow-x-auto gap-1 bg-[#F8F5EE] p-1 rounded-lg border border-[#E5DCC5]">
            {(
              [
                { id: 'all', label: t.bills.tabAll },
                { id: 'invoice', label: t.bills.tabInvoices },
                { id: 'estimate', label: t.bills.tabEstimates },
                { id: 'udhaar', label: t.bills.tabDue },
                { id: 'cancelled', label: t.bills.tabCancelled },
              ] as { id: BillFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  filter === tab.id ? 'bg-[#946B1B] text-white' : 'text-[#5C5446] hover:text-[#1A1714]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#E5DCC5] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(26,23,20,0.04)]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#736A5B]">{t.bills.noMatches}</div>
        ) : (
          <div className="divide-y divide-[#F2ECE0]">
            {filtered.map((b) => (
              <div
                key={b.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF6EC]/50 transition"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-[#1A1714]">{b.customerName}</span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#F8F5EE] border border-[#E5DCC5] text-[#5C410D]">
                      {b.billNo}
                    </span>
                    {b.billType === 'estimate' && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAF4E4] text-[#6B4E12] font-medium">
                        Estimate
                      </span>
                    )}
                    {b.status === 'cancelled' && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-50 text-[#B91C1C] font-medium">
                        Cancelled
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#736A5B]">
                    {b.billDate}
                    {b.customerPhone ? ` • ${b.customerPhone}` : ''} • {b.items.map((i) => i.description).join(', ')}
                  </div>
                  {b.status === 'cancelled' && b.cancelReason && (
                    <div className="text-xs text-[#B91C1C]">{b.cancelReason}</div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <div className="text-right mr-1">
                    <div className="font-semibold text-base tabular-nums text-[#1A1714]">
                      {formatRupees(b.netPayablePaise, false)}
                    </div>
                    {b.status === 'final' && b.balancePaise > 0 ? (
                      <div className="text-xs font-medium text-[#B91C1C]">
                        {t.common.due}: {formatRupees(b.balancePaise, false)}
                      </div>
                    ) : b.status === 'final' && b.billType !== 'estimate' ? (
                      <div className="text-xs text-[#15803D] flex items-center justify-end gap-1">
                        <CheckCircle2 className="w-3 h-3" /> {t.common.paid}
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => setPreviewBillId(b.id)}
                    className="h-9 px-3 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    PDF
                  </button>

                  {b.status === 'final' && b.balancePaise > 0 && (
                    <button
                      type="button"
                      onClick={() => openReceivePay(b)}
                      className="h-9 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium flex items-center gap-1"
                    >
                      <IndianRupee className="w-3.5 h-3.5" />
                      {t.bills.receivePayment}
                    </button>
                  )}

                  {b.status === 'final' && b.billType === 'estimate' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const inv = await convertEstimateToInvoice(b.id);
                        if (inv) notify(`Created invoice ${inv.billNo}.`, 'success');
                      }}
                      className="h-9 px-3 rounded-lg border border-[#DDD2B8] bg-[#FAF4E4] hover:bg-[#F3E5C2] text-[#5C410D] text-xs font-medium flex items-center gap-1"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" />
                      {t.bills.convertInvoice}
                    </button>
                  )}

                  {b.status === 'final' && (
                    <button
                      type="button"
                      onClick={() => requestCancel(b)}
                      className="h-9 w-9 rounded-lg border border-red-200 hover:bg-red-50 text-[#B91C1C] flex items-center justify-center"
                      title={t.bills.cancelBill}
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
          <div className="bg-white rounded-xl border border-[#E5DCC5] max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <h3 className="font-semibold text-base text-[#B91C1C]">
              {t.bills.cancelBill}: {cancelTarget.billNo}
            </h3>
            <p className="text-xs text-[#5C5446]">{t.bills.cancelDesc}</p>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={t.bills.cancelReasonPlaceholder}
              className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium"
              >
                {t.common.close}
              </button>
              <button
                type="button"
                onClick={confirmCancel}
                className="h-9 px-4 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-medium"
              >
                {t.bills.confirmCancel}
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
            className="bg-white rounded-xl border border-[#E5DCC5] max-w-sm w-full p-5 space-y-3.5 shadow-2xl"
          >
            <h3 className="font-semibold text-base text-[#1A1714]">
              {t.bills.receivePayment} — {payTarget.customerName}
            </h3>
            <p className="text-xs text-[#5C5446]">
              {payTarget.billNo} • {t.common.due}:{' '}
              <strong className="text-[#B91C1C]">{formatRupees(payTarget.balancePaise)}</strong>
            </p>
            <div>
              <label className="block text-xs font-medium text-[#5C5446] mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                required
                value={payAmountRs}
                onChange={(e) => setPayAmountRs(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-semibold tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">Mode</label>
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as 'cash' | 'upi' | 'bank' | 'card')}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">Reference</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder={t.common.optional}
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#DDD2B8] text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      <OwnerPinModal
        open={Boolean(pinGateAction)}
        title="Owner PIN Required"
        description="Enter PIN to cancel a finalized invoice."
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
