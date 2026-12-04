import type {
  BillCalculationResult,
  BillItemInput,
  BillType,
  ComputedBillItem,
  ComputedOldGoldItem,
  GstMode,
  OldGoldInput,
  RateUnit,
} from '@/types/models';

/**
 * Round half away from zero to nearest integer (standard Indian retail rounding).
 */
export function roundHalfUp(value: number): number {
  if (value >= 0) return Math.floor(value + 0.5 + 1e-9);
  return Math.ceil(value - 0.5 - 1e-9);
}

/**
 * Round paise to nearest ₹1 (100 paise). E.g., 49950 -> 50000, 49949 -> 49900.
 */
export function roundPaiseToRupee(paise: number): number {
  return roundHalfUp(paise / 100) * 100;
}

/**
 * Convert user rupee string/number (e.g. "106000" or "4248.50") to integer paise.
 */
export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? parseFloat(rupees.replace(/,/g, '').trim()) : rupees;
  if (!Number.isFinite(num)) return 0;
  return roundHalfUp(num * 100);
}

/**
 * Convert user grams string/number (e.g. "0.400") to integer milligrams (400).
 */
export function gramsToMg(grams: number | string): number {
  const num = typeof grams === 'string' ? parseFloat(grams.replace(/,/g, '').trim()) : grams;
  if (!Number.isFinite(num) || num < 0) return 0;
  return roundHalfUp(num * 1000);
}

/**
 * Format integer paise as Indian Rupees string (e.g. 10600000 -> "1,06,000.00").
 */
export function formatPaise(paise: number, showDecimals = true): string {
  const isNeg = paise < 0;
  const absRupees = Math.abs(paise) / 100;
  const formatted = absRupees.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return isNeg ? `-${formatted}` : formatted;
}

export function formatRupees(paise: number, showDecimals = true): string {
  return `₹${formatPaise(paise, showDecimals)}`;
}

/**
 * Format integer milligrams as grams with 3 decimal places (e.g. 400 -> "0.400").
 */
export function formatMg(mg: number): string {
  return (mg / 1000).toFixed(3);
}

export function unitLabel(unit: RateUnit): string {
  switch (unit) {
    case '10gm':
      return '10 gm';
    case '1gm':
      return '1 gm';
    case '1kg':
      return '1 kg';
    case 'pcs':
      return 'Pcs';
  }
}

/**
 * Compute metal value in paise from weight (mg) or piece count and rate (paise per unit).
 * Uses exact integer-scaled division rounded once at the end.
 */
export function computeMetalValuePaise(
  netMg: number,
  pcsCount: number,
  ratePaise: number,
  rateUnit: RateUnit
): number {
  if (ratePaise <= 0) return 0;
  switch (rateUnit) {
    case '10gm':
      // 10 gm = 10,000 mg
      return roundHalfUp((netMg * ratePaise) / 10_000);
    case '1gm':
      // 1 gm = 1,000 mg
      return roundHalfUp((netMg * ratePaise) / 1_000);
    case '1kg':
      // 1 kg = 1,000,000 mg
      return roundHalfUp((netMg * ratePaise) / 1_000_000);
    case 'pcs':
      return roundHalfUp(Math.max(1, pcsCount || 1) * ratePaise);
  }
}

export function computeItemMakingPaise(item: BillItemInput, metalValuePaise: number): number {
  if (item.makingValue <= 0) return 0;
  switch (item.makingMode) {
    case 'fixed':
      return Math.round(item.makingValue);
    case 'per_gm':
      // makingValue is paise per gram; netMg is milligrams
      return roundHalfUp((item.netMg * item.makingValue) / 1_000);
    case 'percent':
      // makingValue is basis points (e.g. 1200 = 12.00%)
      return roundHalfUp((metalValuePaise * item.makingValue) / 10_000);
  }
}

export function computeBillItem(item: BillItemInput, sno: number): ComputedBillItem {
  const safeGross = Math.max(0, Math.round(item.grossMg));
  const safeStone = Math.max(0, Math.round(item.stoneMg));
  const netMg = item.grossMg > 0 ? Math.max(0, safeGross - safeStone) : Math.max(0, Math.round(item.netMg));
  const metalValuePaise = computeMetalValuePaise(netMg, item.pcsCount, item.ratePaise, item.rateUnit);
  const itemMakingPaise = computeItemMakingPaise({ ...item, netMg }, metalValuePaise);
  const lineTotalPaise = metalValuePaise + itemMakingPaise;

  return {
    ...item,
    sno,
    grossMg: safeGross,
    stoneMg: safeStone,
    netMg,
    metalValuePaise,
    itemMakingPaise,
    lineTotalPaise,
  };
}

export function computeOldGoldItem(item: OldGoldInput): ComputedOldGoldItem {
  const safeGross = Math.max(0, Math.round(item.grossMg));
  const safeTouch = Math.max(0, Math.min(10_000, Math.round(item.touchBp)));
  const fineMg = roundHalfUp((safeGross * safeTouch) / 10_000);
  const valuePaise = computeMetalValuePaise(fineMg, 1, item.ratePaise, item.rateUnit);
  return {
    ...item,
    grossMg: safeGross,
    touchBp: safeTouch,
    fineMg,
    valuePaise,
  };
}

export function getGstRatesBp(gstMode: GstMode, billType: BillType): { cgstBp: number; sgstBp: number; igstBp: number } {
  if (billType === 'estimate' || gstMode === 'none') {
    return { cgstBp: 0, sgstBp: 0, igstBp: 0 };
  }
  switch (gstMode) {
    case 'cgst_sgst_3':
      return { cgstBp: 150, sgstBp: 150, igstBp: 0 }; // 1.5% + 1.5% = 3%
    case 'igst_3':
      return { cgstBp: 0, sgstBp: 0, igstBp: 300 }; // 3%
    case 'jobwork_5':
      return { cgstBp: 250, sgstBp: 250, igstBp: 0 }; // 2.5% + 2.5% = 5%
  }
}

export interface CalculateBillParams {
  items: BillItemInput[];
  oldItems?: OldGoldInput[];
  billOtherChargePaise?: number;
  discountPaise?: number;
  gstMode: GstMode;
  billType: BillType;
}

/**
 * Single source of truth for bill totals (exact integer arithmetic).
 */
export function calculateBill(params: CalculateBillParams): BillCalculationResult {
  const computedItems = params.items.map((item, idx) => computeBillItem(item, idx + 1));
  const computedOldItems = (params.oldItems || []).map(computeOldGoldItem);

  const itemsSubtotalPaise = computedItems.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  const itemsMakingPaise = computedItems.reduce((sum, item) => sum + item.itemMakingPaise, 0);
  const billOtherChargePaise = Math.max(0, Math.round(params.billOtherChargePaise || 0));
  const discountPaise = Math.max(0, Math.round(params.discountPaise || 0));

  const taxablePaise = Math.max(0, itemsSubtotalPaise + billOtherChargePaise - discountPaise);

  const { cgstBp, sgstBp, igstBp } = getGstRatesBp(params.gstMode, params.billType);
  const cgstPaise = roundHalfUp((taxablePaise * cgstBp) / 10_000);
  const sgstPaise = roundHalfUp((taxablePaise * sgstBp) / 10_000);
  const igstPaise = roundHalfUp((taxablePaise * igstBp) / 10_000);

  const rawInvoiceTotalPaise = taxablePaise + cgstPaise + sgstPaise + igstPaise;
  const invoiceTotalPaise = roundPaiseToRupee(rawInvoiceTotalPaise);
  const roundOffPaise = invoiceTotalPaise - rawInvoiceTotalPaise;

  const oldGoldTotalPaise = computedOldItems.reduce((sum, oi) => sum + oi.valuePaise, 0);
  const netPayablePaise = invoiceTotalPaise - oldGoldTotalPaise;

  return {
    items: computedItems,
    oldItems: computedOldItems,
    itemsSubtotalPaise,
    itemsMakingPaise,
    billOtherChargePaise,
    totalMakingPaise: itemsMakingPaise + billOtherChargePaise,
    discountPaise,
    taxablePaise,
    cgstBp,
    sgstBp,
    igstBp,
    cgstPaise,
    sgstPaise,
    igstPaise,
    rawInvoiceTotalPaise,
    roundOffPaise,
    invoiceTotalPaise,
    oldGoldTotalPaise,
    netPayablePaise,
  };
}

/**
 * Reverse Calculator ("पक्का राउंड बिल / Target Final Amount"):
 * Given a target final invoice amount (inclusive of GST) and current items subtotal,
 * calculates the exact `billOtherChargePaise` (or `discountPaise` if target is lower)
 * so that `Taxable + CGST + SGST/IGST` hits `targetInvoiceTotalPaise` accurately!
 */
export function reverseCalculateForTargetTotal(params: {
  itemsSubtotalPaise: number;
  targetInvoiceTotalPaise: number;
  gstMode: GstMode;
  billType: BillType;
}): {
  billOtherChargePaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  invoiceTotalPaise: number;
} {
  const target = Math.max(0, roundPaiseToRupee(params.targetInvoiceTotalPaise));
  const { cgstBp, sgstBp, igstBp } = getGstRatesBp(params.gstMode, params.billType);
  const totalGstBp = cgstBp + sgstBp + igstBp;

  // Desired taxable in whole rupees first (matching shopkeeper's paper bill style: 5000 / 1.03 = 4854)
  const approxTaxableRupees = Math.round((target / 100) / (1 + totalGstBp / 10_000));
  let bestTaxablePaise = approxTaxableRupees * 100;

  // Search nearby rupee values (-2..+2) to find the cleanest exact hit with minimal round-off
  let bestErr = Number.MAX_SAFE_INTEGER;
  for (let delta = -2; delta <= 2; delta++) {
    const candidate = Math.max(0, (approxTaxableRupees + delta) * 100);
    const c = roundHalfUp((candidate * cgstBp) / 10_000);
    const s = roundHalfUp((candidate * sgstBp) / 10_000);
    const ig = roundHalfUp((candidate * igstBp) / 10_000);
    const raw = candidate + c + s + ig;
    const rounded = roundPaiseToRupee(raw);
    if (rounded === target) {
      const err = Math.abs(raw - target);
      if (err < bestErr) {
        bestErr = err;
        bestTaxablePaise = candidate;
      }
    }
  }

  const diff = bestTaxablePaise - params.itemsSubtotalPaise;
  const billOtherChargePaise = diff > 0 ? diff : 0;
  const discountPaise = diff < 0 ? Math.abs(diff) : 0;

  const cgstPaise = roundHalfUp((bestTaxablePaise * cgstBp) / 10_000);
  const sgstPaise = roundHalfUp((bestTaxablePaise * sgstBp) / 10_000);
  const igstPaise = roundHalfUp((bestTaxablePaise * igstBp) / 10_000);
  const invoiceTotalPaise = roundPaiseToRupee(bestTaxablePaise + cgstPaise + sgstPaise + igstPaise);

  return {
    billOtherChargePaise,
    discountPaise,
    taxablePaise: bestTaxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    invoiceTotalPaise,
  };
}

/**
 * Compute Indian Financial Year string for a given date (April 1 -> March 31).
 * E.g. 2026-11-16 -> "2026-27", 2026-02-10 -> "2025-26".
 */
export function getFinancialYear(dateStr: string): string {
  const d = new Date(dateStr);
  const year = Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
  const month = Number.isNaN(d.getTime()) ? new Date().getMonth() + 1 : d.getMonth() + 1;
  if (month >= 4) {
    return `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  }
  return `${year - 1}-${String(year % 100).padStart(2, '0')}`;
}
