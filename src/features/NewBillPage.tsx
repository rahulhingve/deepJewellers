import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronUp,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  BillItemInput,
  BillType,
  Customer,
  GstMode,
  ItemPreset,
  MakingMode,
  OldGoldInput,
  PaymentMode,
  RateUnit,
} from '@/types/models';
import {
  calculateBill,
  formatMg,
  formatPaise,
  formatRupees,
  gramsToMg,
  reverseCalculateForTargetTotal,
  rupeesToPaise,
} from '@/lib/calc';
import { HSN_OPTIONS, INDIAN_STATES, PURITY_OPTIONS } from '@/lib/defaults';
import { UI_COPY } from '@/lib/i18n';
import { paiseToWordsEn, paiseToWordsHi } from '@/lib/numToWords';
import { uuidv7 } from '@/lib/uuid';
import { useAppStore } from '@/store/useAppStore';

interface NewBillPageProps {
  initialType?: BillType;
}

interface DraftRow {
  id: string;
  description: string;
  hsn: string;
  metal: 'gold' | 'silver' | 'platinum' | 'other';
  purity: string;
  huid: string;
  grossGm: string;
  stoneGm: string;
  netGm: string;
  pcsCount: string;
  rateRs: string;
  rateUnit: RateUnit;
  makingMode: MakingMode;
  makingInput: string;
}

interface OldGoldDraft {
  id: string;
  metal: 'gold' | 'silver';
  description: string;
  grossGm: string;
  touchPct: string;
  rateRs: string;
  rateUnit: RateUnit;
}

function makeDraftRow(defaultGoldRatePaise: number): DraftRow {
  return {
    id: uuidv7(),
    description: 'सोने का जेवर',
    hsn: '7113',
    metal: 'gold',
    purity: '',
    huid: '',
    grossGm: '',
    stoneGm: '',
    netGm: '',
    pcsCount: '1',
    rateRs: String(Math.round(defaultGoldRatePaise / 100)),
    rateUnit: '10gm',
    makingMode: 'fixed',
    makingInput: '',
  };
}

export const NewBillPage: React.FC<NewBillPageProps> = ({ initialType = 'invoice' }) => {
  const uiLang = useAppStore((s) => s.uiLang);
  const dailyRates = useAppStore((s) => s.dailyRates);
  const shopProfile = useAppStore((s) => s.shopProfile);
  const presets = useAppStore((s) => s.presets);
  const customers = useAppStore((s) => s.customers);
  const bills = useAppStore((s) => s.bills);
  const createBill = useAppStore((s) => s.createBill);
  const notify = useAppStore((s) => s.notify);

  const t = UI_COPY[uiLang];
  const today = new Date().toISOString().slice(0, 10);

  const [billType, setBillType] = useState<BillType>(initialType);
  const [billDate, setBillDate] = useState(today);
  const [supplyDate, setSupplyDate] = useState(today);
  const [placeOfSupply, setPlaceOfSupply] = useState(
    `${shopProfile.city || 'Sonbhadra'}, ${shopProfile.stateName || 'Uttar Pradesh'} (${shopProfile.stateCode || '09'})`
  );
  const [gstMode, setGstMode] = useState<GstMode>(initialType === 'estimate' ? 'none' : 'cgst_sgst_3');

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerKyc, setCustomerKyc] = useState('');
  const [showCustDropdown, setShowCustDropdown] = useState(false);

  const [rows, setRows] = useState<DraftRow[]>(() => [makeDraftRow(dailyRates.gold24kPaise)]);
  const [showAdvancedCols, setShowAdvancedCols] = useState(false);
  const [showOldGold, setShowOldGold] = useState(false);
  const [oldRows, setOldRows] = useState<OldGoldDraft[]>([]);

  const [billOtherChargeRs, setBillOtherChargeRs] = useState('');
  const [discountRs, setDiscountRs] = useState('');
  const [targetTotalRs, setTargetTotalRs] = useState('');
  const [showReverseBox, setShowReverseBox] = useState(false);

  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [customPaidRs, setCustomPaidRs] = useState('');
  const [splitCashRs, setSplitCashRs] = useState('');
  const [splitUpiRs, setSplitUpiRs] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBillType(initialType);
    if (initialType === 'estimate') setGstMode('none');
    else if (initialType === 'jobwork') setGstMode('jobwork_5');
    else setGstMode('cgst_sgst_3');
  }, [initialType]);

  const matchedCustomers = useMemo(() => {
    const q = customerName.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter((c) => !c.deletedAt && (c.name.toLowerCase().includes(q) || (c.phone && c.phone.includes(q))))
      .slice(0, 5);
  }, [customerName, customers]);

  const existingCustomerUdhaar = useMemo(() => {
    if (!selectedCustomerId && !customerName.trim()) return 0;
    return bills
      .filter(
        (b) =>
          b.status === 'final' &&
          b.balancePaise > 0 &&
          ((selectedCustomerId && b.customerId === selectedCustomerId) ||
            (customerName.trim() && b.customerName.toLowerCase() === customerName.trim().toLowerCase()))
      )
      .reduce((s, b) => s + b.balancePaise, 0);
  }, [bills, selectedCustomerId, customerName]);

  const itemInputs: BillItemInput[] = useMemo(
    () =>
      rows.map((r) => {
        const makingValue =
          r.makingMode === 'percent'
            ? Math.round((parseFloat(r.makingInput || '0') || 0) * 100)
            : rupeesToPaise(r.makingInput || '0');
        return {
          id: r.id,
          description: r.description.trim() || 'Jewellery Item',
          hsn: r.hsn || '7113',
          metal: r.metal,
          purity: r.purity,
          huid: r.huid.trim().toUpperCase(),
          grossMg: gramsToMg(r.grossGm),
          stoneMg: gramsToMg(r.stoneGm),
          netMg: gramsToMg(r.netGm),
          pcsCount: Math.max(1, parseInt(r.pcsCount || '1', 10) || 1),
          ratePaise: rupeesToPaise(r.rateRs),
          rateUnit: r.rateUnit,
          makingMode: r.makingMode,
          makingValue,
        };
      }),
    [rows]
  );

  const oldInputs: OldGoldInput[] = useMemo(
    () =>
      showOldGold
        ? oldRows
            .filter((o) => gramsToMg(o.grossGm) > 0)
            .map((o) => ({
              id: o.id,
              metal: o.metal,
              description: o.description.trim() || (o.metal === 'gold' ? 'Old Gold Exchange' : 'Old Silver Exchange'),
              grossMg: gramsToMg(o.grossGm),
              touchBp: Math.round((parseFloat(o.touchPct || '0') || 0) * 100),
              ratePaise: rupeesToPaise(o.rateRs),
              rateUnit: o.rateUnit,
            }))
        : [],
    [showOldGold, oldRows]
  );

  const calc = useMemo(
    () =>
      calculateBill({
        items: itemInputs,
        oldItems: oldInputs,
        billOtherChargePaise: rupeesToPaise(billOtherChargeRs),
        discountPaise: rupeesToPaise(discountRs),
        gstMode,
        billType,
      }),
    [itemInputs, oldInputs, billOtherChargeRs, discountRs, gstMode, billType]
  );

  const effectivePaidPaise = useMemo(() => {
    const net = Math.max(0, calc.netPayablePaise);
    if (billType === 'estimate' || paymentMode === 'udhaar') return 0;
    if (paymentMode === 'split') {
      return Math.min(net, rupeesToPaise(splitCashRs) + rupeesToPaise(splitUpiRs));
    }
    if (customPaidRs.trim() !== '') {
      return Math.min(net, Math.max(0, rupeesToPaise(customPaidRs)));
    }
    return net;
  }, [billType, paymentMode, calc.netPayablePaise, customPaidRs, splitCashRs, splitUpiRs]);

  const balancePreviewPaise = billType === 'estimate' ? 0 : Math.max(0, calc.netPayablePaise - effectivePaidPaise);
  const needsPanWarning =
    billType !== 'estimate' &&
    paymentMode === 'cash' &&
    effectivePaidPaise >= 20_000_000 &&
    !customerKyc.trim();

  const rateForPreset = (preset: ItemPreset): { rateRs: string; unit: RateUnit } => {
    if (preset.metal === 'platinum') {
      return { rateRs: String(Math.round((dailyRates.platinum950Paise || 4_200_000) / 100)), unit: preset.defaultUnit };
    }
    if (preset.metal === 'silver') {
      if (preset.defaultUnit === '1kg') {
        return { rateRs: String(Math.round(dailyRates.silver999Paise / 100)), unit: '1kg' };
      }
      return { rateRs: String(Math.round(dailyRates.silver925Paise / 100)), unit: preset.defaultUnit };
    }
    if (preset.defaultPurity.includes('22K')) {
      return { rateRs: String(Math.round(dailyRates.gold22kPaise / 100)), unit: preset.defaultUnit };
    }
    if (preset.defaultPurity.includes('18K')) {
      return { rateRs: String(Math.round(dailyRates.gold18kPaise / 100)), unit: preset.defaultUnit };
    }
    return { rateRs: String(Math.round(dailyRates.gold24kPaise / 100)), unit: preset.defaultUnit };
  };

  const applyPresetToNewOrBlankRow = (preset: ItemPreset) => {
    const { rateRs, unit } = rateForPreset(preset);
    const newRow: DraftRow = {
      id: uuidv7(),
      description: preset.name,
      hsn: preset.hsn,
      metal: preset.metal,
      purity: preset.defaultPurity,
      huid: '',
      grossGm: '',
      stoneGm: '',
      netGm: '',
      pcsCount: '1',
      rateRs,
      rateUnit: unit,
      makingMode: 'fixed',
      makingInput: '',
    };
    if (rows.length === 1 && !rows[0].netGm && !rows[0].grossGm) {
      setRows([newRow]);
    } else {
      setRows((prev) => [...prev, newRow]);
    }
  };

  const updateRow = (id: string, patch: Partial<DraftRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleSelectCustomer = (c: Customer) => {
    setSelectedCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerPhone(c.phone);
    setCustomerAddress(c.address);
    setCustomerKyc(c.aadhaarPan || c.gstin);
    setShowCustDropdown(false);
  };

  const handleReverseApply = () => {
    const targetPaise = rupeesToPaise(targetTotalRs);
    if (targetPaise <= 0) {
      notify('Enter a valid target amount.', 'error');
      return;
    }
    const rev = reverseCalculateForTargetTotal({
      itemsSubtotalPaise: calc.itemsSubtotalPaise,
      targetInvoiceTotalPaise: targetPaise,
      gstMode,
      billType,
    });
    setBillOtherChargeRs(rev.billOtherChargePaise > 0 ? String(rev.billOtherChargePaise / 100) : '');
    setDiscountRs(rev.discountPaise > 0 ? String(rev.discountPaise / 100) : '');
    setShowReverseBox(false);
    notify(`Bill adjusted to ${formatRupees(rev.invoiceTotalPaise, false)}.`, 'success');
  };

  const addOldGoldRow = () => {
    setShowOldGold(true);
    setOldRows((prev) => [
      ...prev,
      {
        id: uuidv7(),
        metal: 'gold',
        description: 'पुराना सोना वापसी (Old Gold)',
        grossGm: '',
        touchPct: '85',
        rateRs: String(Math.round(dailyRates.gold24kPaise / 100)),
        rateUnit: '10gm',
      },
    ]);
  };

  const resetForm = () => {
    setSelectedCustomerId(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerKyc('');
    setRows([makeDraftRow(dailyRates.gold24kPaise)]);
    setShowOldGold(false);
    setOldRows([]);
    setBillOtherChargeRs('');
    setDiscountRs('');
    setTargetTotalRs('');
    setPaymentMode('cash');
    setCustomPaidRs('');
    setSplitCashRs('');
    setSplitUpiRs('');
    setNotes('');
  };

  const handleSaveBill = async () => {
    const validItems = itemInputs.filter(
      (i) => i.netMg > 0 || i.grossMg > 0 || (i.rateUnit === 'pcs' && i.ratePaise > 0)
    );
    if (validItems.length === 0 || calc.itemsSubtotalPaise <= 0) {
      notify('Enter weight and rate for at least one item.', 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await createBill({
        billType,
        billDate,
        supplyDate,
        placeOfSupply,
        gstMode,
        customerId: selectedCustomerId,
        customerName: customerName.trim() || 'Walk-in Customer',
        customerPhone,
        customerAddress,
        customerKyc,
        items: validItems,
        oldItems: oldInputs,
        billOtherChargePaise: rupeesToPaise(billOtherChargeRs),
        discountPaise: rupeesToPaise(discountRs),
        paymentMode,
        paidPaise: effectivePaidPaise,
        splitBreakdown:
          paymentMode === 'split'
            ? [
                { mode: 'cash', amountPaise: rupeesToPaise(splitCashRs) },
                { mode: 'upi', amountPaise: rupeesToPaise(splitUpiRs) },
              ]
            : undefined,
        notes,
      });
      notify(`Bill ${saved.billNo} saved.`, 'success');
      resetForm();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save bill', 'error');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        void handleSaveBill();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="bg-white border border-[#E5DCC5] rounded-xl p-3 sm:p-3.5 shadow-[0_1px_2px_rgba(26,23,20,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-3 sm:flex items-center gap-1 bg-[#F8F5EE] p-1 rounded-lg border border-[#E5DCC5]">
          {[
            { id: 'invoice' as BillType, label: t.newBill.taxInvoice },
            { id: 'estimate' as BillType, label: t.newBill.estimate },
            { id: 'jobwork' as BillType, label: t.newBill.jobWork },
          ].map((bt) => (
            <button
              key={bt.id}
              type="button"
              onClick={() => {
                setBillType(bt.id);
                if (bt.id === 'estimate') setGstMode('none');
                else if (bt.id === 'jobwork') setGstMode('jobwork_5');
                else setGstMode('cgst_sgst_3');
              }}
              className={`h-8 px-2.5 rounded-md text-xs font-medium transition truncate ${
                billType === bt.id ? 'bg-[#946B1B] text-white' : 'text-[#5C5446] hover:text-[#1A1714]'
              }`}
            >
              {bt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 text-xs">
          <input
            type="date"
            value={billDate}
            onChange={(e) => {
              setBillDate(e.target.value);
              setSupplyDate(e.target.value);
            }}
            className="h-9 px-2.5 rounded-lg border border-[#DDD2B8] bg-white font-medium text-[#1A1714]"
          />
          <select
            value={placeOfSupply}
            onChange={(e) => setPlaceOfSupply(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-[#DDD2B8] bg-white font-medium text-[#1A1714] sm:max-w-[190px]"
          >
            <option value={`${shopProfile.city || 'Sonbhadra'}, U.P. (09)`}>
              {shopProfile.city || 'Sonbhadra'}, U.P. (09)
            </option>
            {INDIAN_STATES.map((st) => (
              <option key={st.code} value={`${st.name} (${st.code})`}>
                {st.code} — {st.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Customer + Items + Old Gold */}
        <div className="xl:col-span-8 space-y-4">
          {/* Customer */}
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1A1714]">{t.newBill.customerTitle}</h2>
              {existingCustomerUdhaar > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-[#B91C1C] text-xs font-medium">
                  {t.newBill.previousDue}: {formatRupees(existingCustomerUdhaar, false)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.newBill.name}</label>
                <input
                  type="text"
                  value={customerName}
                  onFocus={() => setShowCustDropdown(true)}
                  onBlur={() => setTimeout(() => setShowCustDropdown(false), 180)}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setSelectedCustomerId(null);
                    setShowCustDropdown(true);
                  }}
                  placeholder="Name (Hindi / English)"
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] focus:border-[#946B1B] focus:outline-none text-sm font-medium"
                />
                {showCustDropdown && matchedCustomers.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-[#DDD2B8] rounded-lg shadow-lg overflow-hidden">
                    {matchedCustomers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={() => handleSelectCustomer(c)}
                        className="w-full px-3 py-2 text-left hover:bg-[#FAF4E4] flex items-center justify-between text-xs border-b last:border-none border-[#F2ECE0]"
                      >
                        <span className="font-medium text-[#1A1714] flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5 text-[#946B1B]" />
                          {c.name}
                        </span>
                        <span className="text-[#736A5B] tabular-nums">{c.phone || c.address}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.newBill.mobile}</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder={t.common.optional}
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] focus:border-[#946B1B] focus:outline-none text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.newBill.address}</label>
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder={t.common.optional}
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] focus:border-[#946B1B] focus:outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.newBill.kyc}</label>
                <input
                  type="text"
                  value={customerKyc}
                  onChange={(e) => setCustomerKyc(e.target.value.toUpperCase())}
                  placeholder={t.common.optional}
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] focus:border-[#946B1B] focus:outline-none text-sm uppercase"
                />
              </div>
            </div>
          </div>

          {/* Items */}
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1A1714]">{t.newBill.itemsTitle}</h2>
              <button
                type="button"
                onClick={() => setShowAdvancedCols((v) => !v)}
                className="h-8 px-2.5 rounded-lg bg-[#FAF4E4] hover:bg-[#F3E5C2] text-[#6B4E12] text-xs font-medium flex items-center gap-1"
              >
                {showAdvancedCols ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {t.newBill.moreOptions}
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex overflow-x-auto sm:flex-wrap gap-1.5 pb-1 sm:pb-0">
              {presets
                .filter((p) => p.active)
                .slice(0, 10)
                .map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPresetToNewOrBlankRow(preset)}
                    className="px-2.5 py-1 rounded-full text-xs font-medium border border-[#E5DCC5] bg-[#F8F5EE] hover:bg-[#FAF4E4] text-[#4B370D] whitespace-nowrap transition"
                  >
                    + {preset.name.split(' (')[0]}
                  </button>
                ))}
            </div>

            <div className="space-y-3">
              {rows.map((row, idx) => {
                const computed = calc.items[idx];
                return (
                  <div
                    key={row.id}
                    className="rounded-lg border border-[#E5DCC5] bg-[#F8F5EE]/70 p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-12 gap-2 items-end">
                      <div className="col-span-12 sm:col-span-4">
                        <label className="block text-xs font-medium text-[#5C5446] mb-1">
                          #{idx + 1} Description
                        </label>
                        <input
                          list="dj-item-presets"
                          value={row.description}
                          onChange={(e) => {
                            const val = e.target.value;
                            const found = presets.find((p) => p.name === val);
                            if (found) {
                              const { rateRs, unit } = rateForPreset(found);
                              updateRow(row.id, {
                                description: val,
                                hsn: found.hsn,
                                metal: found.metal,
                                purity: found.defaultPurity,
                                rateRs,
                                rateUnit: unit,
                              });
                            } else {
                              updateRow(row.id, { description: val });
                            }
                          }}
                          className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm font-medium focus:border-[#946B1B] focus:outline-none"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-xs font-medium text-[#5C5446] mb-1">HSN</label>
                        <select
                          value={row.hsn}
                          onChange={(e) => updateRow(row.id, { hsn: e.target.value })}
                          className="w-full h-10 px-2 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                        >
                          {HSN_OPTIONS.map((h) => (
                            <option key={h.code} value={h.code}>
                              {h.code}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-8 sm:col-span-2">
                        <label className="block text-xs font-medium text-[#5C5446] mb-1">
                          {row.rateUnit === 'pcs' ? 'Qty' : 'Weight (gm)'}
                        </label>
                        {row.rateUnit === 'pcs' ? (
                          <input
                            type="number"
                            min={1}
                            value={row.pcsCount}
                            onChange={(e) => updateRow(row.id, { pcsCount: e.target.value })}
                            className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm font-semibold tabular-nums focus:border-[#946B1B] focus:outline-none"
                          />
                        ) : (
                          <input
                            type="number"
                            step="0.001"
                            min={0}
                            value={row.grossGm ? formatMg(computed?.netMg || 0) : row.netGm}
                            disabled={Boolean(row.grossGm)}
                            onChange={(e) => updateRow(row.id, { netGm: e.target.value })}
                            placeholder="0.400"
                            className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white disabled:bg-neutral-100 text-sm font-semibold tabular-nums focus:border-[#946B1B] focus:outline-none"
                          />
                        )}
                      </div>

                      <div className="col-span-7 sm:col-span-2">
                        <label className="block text-xs font-medium text-[#5C5446] mb-1">Rate (₹)</label>
                        <input
                          type="number"
                          step="1"
                          value={row.rateRs}
                          onChange={(e) => updateRow(row.id, { rateRs: e.target.value })}
                          className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-sm font-medium tabular-nums focus:border-[#946B1B] focus:outline-none"
                        />
                      </div>

                      <div className="col-span-5 sm:col-span-2">
                        <label className="block text-xs font-medium text-[#5C5446] mb-1">Per</label>
                        <select
                          value={row.rateUnit}
                          onChange={(e) => updateRow(row.id, { rateUnit: e.target.value as RateUnit })}
                          className="w-full h-10 px-2 rounded-lg border border-[#DDD2B8] bg-white text-sm"
                        >
                          <option value="10gm">10 gm</option>
                          <option value="1gm">1 gm</option>
                          <option value="1kg">1 kg</option>
                          <option value="pcs">Pcs</option>
                        </select>
                      </div>
                    </div>

                    {showAdvancedCols && (
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-dashed border-[#DDD2B8]">
                        <div>
                          <label className="block text-xs text-[#736A5B] mb-1">Gross (gm)</label>
                          <input
                            type="number"
                            step="0.001"
                            value={row.grossGm}
                            onChange={(e) => updateRow(row.id, { grossGm: e.target.value })}
                            placeholder="0.000"
                            className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#736A5B] mb-1">Stone (gm)</label>
                          <input
                            type="number"
                            step="0.001"
                            value={row.stoneGm}
                            onChange={(e) => updateRow(row.id, { stoneGm: e.target.value })}
                            placeholder="0.000"
                            className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#736A5B] mb-1">Purity</label>
                          <select
                            value={row.purity}
                            onChange={(e) => updateRow(row.id, { purity: e.target.value })}
                            className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs"
                          >
                            {PURITY_OPTIONS.map((p) => (
                              <option key={p} value={p}>
                                {p || '—'}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-[#736A5B] mb-1">HUID</label>
                          <input
                            type="text"
                            maxLength={6}
                            value={row.huid}
                            onChange={(e) => updateRow(row.id, { huid: e.target.value.toUpperCase() })}
                            placeholder="6-char"
                            className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs uppercase font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#736A5B] mb-1">Making Type</label>
                          <select
                            value={row.makingMode}
                            onChange={(e) => updateRow(row.id, { makingMode: e.target.value as MakingMode })}
                            className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs"
                          >
                            <option value="fixed">Fixed ₹</option>
                            <option value="per_gm">₹ / gm</option>
                            <option value="percent">%</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-[#736A5B] mb-1">
                            Making ({row.makingMode === 'percent' ? '%' : '₹'})
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={row.makingInput}
                            onChange={(e) => updateRow(row.id, { makingInput: e.target.value })}
                            placeholder="0"
                            className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="text-[#5C5446]">
                        Amount:{' '}
                        <strong className="text-sm text-[#1A1714] tabular-nums">
                          {formatRupees(computed?.lineTotalPaise || 0)}
                        </strong>
                      </span>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((x) => x.id !== row.id))}
                          className="text-[#B91C1C] hover:underline font-medium flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t.common.delete}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <datalist id="dj-item-presets">
                {presets.filter((p) => p.active).map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, makeDraftRow(dailyRates.gold24kPaise)])}
                className="h-9 px-3.5 rounded-lg border border-dashed border-[#C7AC6E] hover:bg-[#FAF4E4] text-[#6B4E12] text-xs font-medium flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {t.newBill.addItem}
              </button>

              <button
                type="button"
                onClick={() => (showOldGold ? setShowOldGold(false) : addOldGoldRow())}
                className={`h-9 px-3.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition ${
                  showOldGold
                    ? 'border-[#C7AC6E] bg-[#FAF4E4] text-[#5C410D]'
                    : 'border-[#DDD2B8] hover:bg-[#F8F5EE] text-[#4B4338]'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {showOldGold ? t.newBill.oldGoldClose : t.newBill.oldGoldToggle}
              </button>
            </div>
          </div>

          {/* Old Gold Exchange */}
          {showOldGold && (
            <div className="bg-[#FAF4E4]/70 border border-[#E2CFA0] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#4B370D]">{t.newBill.oldGoldTitle}</h3>
                <button
                  type="button"
                  onClick={addOldGoldRow}
                  className="text-xs font-medium text-[#7A5712] hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>

              {oldRows.map((o, idx) => {
                const fine = (gramsToMg(o.grossGm) * Math.round((parseFloat(o.touchPct || '0') || 0) * 100)) / 10_000;
                const matched = calc.oldItems.find((x) => x.id === o.id);
                return (
                  <div key={o.id} className="bg-white border border-[#E5DCC5] rounded-lg p-3 space-y-2.5">
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                      <div>
                        <label className="block text-xs text-[#5C5446] mb-1">Metal</label>
                        <select
                          value={o.metal}
                          onChange={(e) => {
                            const metal = e.target.value as 'gold' | 'silver';
                            setOldRows((prev) =>
                              prev.map((x) =>
                                x.id === o.id
                                  ? {
                                      ...x,
                                      metal,
                                      description: metal === 'gold' ? 'पुराना सोना वापसी (Old Gold)' : 'पुरानी चाँदी वापसी (Old Silver)',
                                      rateRs: String(Math.round((metal === 'gold' ? dailyRates.gold24kPaise : dailyRates.silver999Paise) / 100)),
                                      rateUnit: metal === 'gold' ? '10gm' : '1kg',
                                    }
                                  : x
                              )
                            );
                          }}
                          className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] bg-white text-xs font-medium"
                        >
                          <option value="gold">Gold</option>
                          <option value="silver">Silver</option>
                        </select>
                      </div>
                      <div className="col-span-2">
                        <label className="block text-xs text-[#5C5446] mb-1">Description</label>
                        <input
                          type="text"
                          value={o.description}
                          onChange={(e) =>
                            setOldRows((prev) => prev.map((x) => (x.id === o.id ? { ...x, description: e.target.value } : x)))
                          }
                          className="w-full h-9 px-2.5 rounded-lg border border-[#DDD2B8] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#5C5446] mb-1">Gross (gm)</label>
                        <input
                          type="number"
                          step="0.001"
                          value={o.grossGm}
                          onChange={(e) =>
                            setOldRows((prev) => prev.map((x) => (x.id === o.id ? { ...x, grossGm: e.target.value } : x)))
                          }
                          placeholder="2.000"
                          className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] text-xs font-semibold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#5C5446] mb-1">Touch %</label>
                        <input
                          type="number"
                          step="0.1"
                          value={o.touchPct}
                          onChange={(e) =>
                            setOldRows((prev) => prev.map((x) => (x.id === o.id ? { ...x, touchPct: e.target.value } : x)))
                          }
                          className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] text-xs font-semibold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#5C5446] mb-1">Rate (/{o.rateUnit})</label>
                        <input
                          type="number"
                          value={o.rateRs}
                          onChange={(e) =>
                            setOldRows((prev) => prev.map((x) => (x.id === o.id ? { ...x, rateRs: e.target.value } : x)))
                          }
                          className="w-full h-9 px-2 rounded-lg border border-[#DDD2B8] text-xs tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['91.6', '85', '80', '75', '70'].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() =>
                              setOldRows((prev) => prev.map((x) => (x.id === o.id ? { ...x, touchPct: pct } : x)))
                            }
                            className="px-2 py-0.5 rounded bg-[#FAF4E4] hover:bg-[#F0E2BE] text-[#5C410D] text-xs font-medium"
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[#5C5446]">
                          Fine: <strong>{formatMg(Math.round(fine))}g</strong> •{' '}
                          <strong className="text-[#4B370D]">−{formatRupees(matched?.valuePaise || 0)}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = oldRows.filter((_, i) => i !== idx);
                            setOldRows(next);
                            if (next.length === 0) setShowOldGold(false);
                          }}
                          className="text-[#B91C1C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Sticky Summary & Payment */}
        <div className="xl:col-span-4 xl:sticky xl:top-4">
          <div className="bg-white border border-[#E5DCC5] rounded-xl p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1A1714]">{t.newBill.summaryTitle}</h2>
              <button
                type="button"
                onClick={() => setShowReverseBox((v) => !v)}
                className="h-8 px-2.5 rounded-lg bg-[#FAF4E4] hover:bg-[#F3E5C2] text-[#6B4E12] text-xs font-medium flex items-center gap-1"
              >
                <Calculator className="w-3.5 h-3.5" />
                {t.newBill.targetTotalBtn}
              </button>
            </div>

            {showReverseBox && (
              <div className="p-3 rounded-lg bg-[#FAF4E4] border border-[#E2CFA0] space-y-2">
                <p className="text-xs text-[#5C410D]">{t.newBill.targetTotalHint}</p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={targetTotalRs}
                    onChange={(e) => setTargetTotalRs(e.target.value)}
                    placeholder="e.g. 5000"
                    className="flex-1 h-9 px-3 rounded-lg border border-[#D4BC82] bg-white text-sm font-semibold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleReverseApply}
                    className="h-9 px-3.5 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium"
                  >
                    {t.newBill.apply}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.newBill.makingOther}</label>
                <input
                  type="number"
                  step="0.01"
                  value={billOtherChargeRs}
                  onChange={(e) => setBillOtherChargeRs(e.target.value)}
                  placeholder="0"
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-medium tabular-nums focus:border-[#946B1B] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.newBill.discount}</label>
                <input
                  type="number"
                  step="0.01"
                  value={discountRs}
                  onChange={(e) => setDiscountRs(e.target.value)}
                  placeholder="0"
                  className="w-full h-10 px-3 rounded-lg border border-[#DDD2B8] text-sm font-medium tabular-nums focus:border-[#946B1B] focus:outline-none"
                />
              </div>
            </div>

            {billType !== 'estimate' && (
              <div>
                <label className="block text-xs font-medium text-[#5C5446] mb-1">{t.newBill.gstMode}</label>
                <select
                  value={gstMode}
                  onChange={(e) => setGstMode(e.target.value as GstMode)}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#DDD2B8] bg-white text-xs font-medium"
                >
                  <option value="cgst_sgst_3">CGST 1.5% + SGST 1.5% (3%)</option>
                  <option value="igst_3">IGST 3% (Inter-State)</option>
                  <option value="jobwork_5">Job Work: CGST 2.5% + SGST 2.5% (5%)</option>
                  <option value="none">No GST (0%)</option>
                </select>
              </div>
            )}

            <div className="rounded-lg border border-[#EFE6D2] bg-[#F8F5EE] p-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#5C5446]">{t.newBill.itemsSubtotal}</span>
                <span className="font-medium tabular-nums">{formatRupees(calc.itemsSubtotalPaise)}</span>
              </div>
              {calc.billOtherChargePaise > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#5C5446]">Making / Other</span>
                  <span className="tabular-nums">+ {formatRupees(calc.billOtherChargePaise)}</span>
                </div>
              )}
              {calc.discountPaise > 0 && (
                <div className="flex justify-between text-[#15803D]">
                  <span>Discount</span>
                  <span className="tabular-nums">− {formatRupees(calc.discountPaise)}</span>
                </div>
              )}
              {billType !== 'estimate' && (
                <>
                  <div className="flex justify-between pt-1.5 border-t border-[#E5DCC5] font-medium">
                    <span>{t.newBill.taxableValue}</span>
                    <span className="tabular-nums">{formatRupees(calc.taxablePaise)}</span>
                  </div>
                  {calc.cgstPaise > 0 && (
                    <div className="flex justify-between text-[#5C5446]">
                      <span>CGST @ {(calc.cgstBp / 100).toFixed(1)}%</span>
                      <span className="tabular-nums">{formatRupees(calc.cgstPaise)}</span>
                    </div>
                  )}
                  {calc.sgstPaise > 0 && (
                    <div className="flex justify-between text-[#5C5446]">
                      <span>SGST @ {(calc.sgstBp / 100).toFixed(1)}%</span>
                      <span className="tabular-nums">{formatRupees(calc.sgstPaise)}</span>
                    </div>
                  )}
                  {calc.igstPaise > 0 && (
                    <div className="flex justify-between text-[#5C5446]">
                      <span>IGST @ {(calc.igstBp / 100).toFixed(1)}%</span>
                      <span className="tabular-nums">{formatRupees(calc.igstPaise)}</span>
                    </div>
                  )}
                  {calc.roundOffPaise !== 0 && (
                    <div className="flex justify-between text-[#736A5B]">
                      <span>{t.newBill.roundOff}</span>
                      <span className="tabular-nums">
                        {calc.roundOffPaise > 0 ? '+' : ''}
                        {formatPaise(calc.roundOffPaise)}
                      </span>
                    </div>
                  )}
                </>
              )}
              {calc.oldGoldTotalPaise > 0 && (
                <div className="flex justify-between text-[#6B4E12] font-medium pt-1 border-t border-[#E5DCC5]">
                  <span>{t.newBill.oldGoldLess}</span>
                  <span className="tabular-nums">− {formatRupees(calc.oldGoldTotalPaise)}</span>
                </div>
              )}

              <div className="flex justify-between items-center pt-2 border-t border-[#D4BC82] text-[#1A1714]">
                <span className="font-semibold text-sm">
                  {calc.oldGoldTotalPaise > 0 ? t.newBill.netPayable : t.newBill.finalTotal}
                </span>
                <span className="font-bold text-lg tabular-nums text-[#6B4E12]">
                  {formatRupees(calc.netPayablePaise, false)}
                </span>
              </div>
              <div className="text-xs text-[#736A5B] leading-snug">
                {uiLang === 'hi' ? paiseToWordsHi(calc.netPayablePaise) : paiseToWordsEn(calc.netPayablePaise)}
              </div>
            </div>

            {needsPanWarning && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{t.newBill.panWarning}</span>
              </div>
            )}

            {billType !== 'estimate' && (
              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-[#5C5446]">{t.newBill.paymentMode}</label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {(
                    [
                      { id: 'cash', label: 'Cash' },
                      { id: 'upi', label: 'UPI' },
                      { id: 'bank', label: 'Bank' },
                      { id: 'udhaar', label: 'Udhaar' },
                      { id: 'split', label: 'Split' },
                    ] as { id: PaymentMode; label: string }[]
                  ).map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => {
                        setPaymentMode(pm.id);
                        setCustomPaidRs('');
                      }}
                      className={`h-9 rounded-lg text-xs font-medium border transition ${
                        paymentMode === pm.id
                          ? 'bg-[#946B1B] border-[#946B1B] text-white'
                          : 'bg-white border-[#DDD2B8] text-[#5C5446] hover:bg-[#FAF4E4]'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>

                {paymentMode === 'split' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs text-[#736A5B] mb-1">Cash (₹)</label>
                      <input
                        type="number"
                        value={splitCashRs}
                        onChange={(e) => setSplitCashRs(e.target.value)}
                        placeholder="0"
                        className="w-full h-9 px-2.5 rounded-lg border border-[#DDD2B8] text-xs font-medium tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#736A5B] mb-1">UPI / Bank (₹)</label>
                      <input
                        type="number"
                        value={splitUpiRs}
                        onChange={(e) => setSplitUpiRs(e.target.value)}
                        placeholder="0"
                        className="w-full h-9 px-2.5 rounded-lg border border-[#DDD2B8] text-xs font-medium tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {paymentMode !== 'udhaar' && paymentMode !== 'split' && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#5C5446] font-medium">{t.newBill.receivedNow}</span>
                    <input
                      type="number"
                      value={customPaidRs}
                      onChange={(e) => setCustomPaidRs(e.target.value)}
                      placeholder={`${Math.round(Math.max(0, calc.netPayablePaise) / 100)}`}
                      className="w-32 h-9 px-2.5 rounded-lg border border-[#DDD2B8] text-right font-semibold tabular-nums"
                    />
                  </div>
                )}

                {balancePreviewPaise > 0 && (
                  <div className="text-xs font-medium text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg px-3 py-2 flex justify-between">
                    <span>{t.newBill.balanceToUdhaar}</span>
                    <span className="tabular-nums">{formatRupees(balancePreviewPaise, false)}</span>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveBill}
              className="w-full h-11 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
            >
              <Printer className="w-4 h-4" />
              {saving ? 'Saving...' : t.newBill.saveAndPreview}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
