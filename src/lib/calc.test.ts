import { describe, expect, it } from 'vitest';
import {
  calculateBill,
  computeMetalValuePaise,
  formatMg,
  formatPaise,
  getFinancialYear,
  gramsToMg,
  reverseCalculateForTargetTotal,
  roundHalfUp,
  roundPaiseToRupee,
  rupeesToPaise,
} from './calc';
import { paiseToWordsEn, paiseToWordsHi } from './numToWords';
import { validateGstin, validateIfsc } from './gstin';
import type { BillItemInput } from '@/types/models';

function makeItem(overrides: Partial<BillItemInput> = {}): BillItemInput {
  return {
    id: 'item-1',
    description: 'सोने का जेवर',
    hsn: '7113',
    metal: 'gold',
    purity: '',
    huid: '',
    grossMg: 0,
    stoneMg: 0,
    netMg: 400, // 0.400 gm
    pcsCount: 1,
    ratePaise: 10_600_000, // ₹1,06,000
    rateUnit: '10gm',
    makingMode: 'fixed',
    makingValue: 0,
    ...overrides,
  };
}

describe('Integer Accounting & Unit Conversion', () => {
  it('converts rupees to exact paise without float errors', () => {
    expect(rupeesToPaise('4248')).toBe(424_800);
    expect(rupeesToPaise('106000')).toBe(10_600_000);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('1,06,000.50')).toBe(10_600_050);
    expect(rupeesToPaise('')).toBe(0);
  });

  it('converts grams to exact milligrams', () => {
    expect(gramsToMg('0.400')).toBe(400);
    expect(gramsToMg('10.255')).toBe(10_255);
    expect(gramsToMg('0')).toBe(0);
    expect(formatMg(400)).toBe('0.400');
    expect(formatMg(12_500)).toBe('12.500');
  });

  it('formats Indian currency cleanly', () => {
    expect(formatPaise(500_000)).toBe('5,000.00');
    expect(formatPaise(10_600_000, false)).toBe('1,06,000');
    expect(formatPaise(-12_345)).toBe('-123.45');
  });

  it('rounds half-up consistently', () => {
    expect(roundHalfUp(72.5)).toBe(73);
    expect(roundHalfUp(72.49)).toBe(72);
    expect(roundPaiseToRupee(499_950)).toBe(500_000);
    expect(roundPaiseToRupee(499_949)).toBe(499_900);
  });

  it('computes metal value for 10gm, 1gm, 1kg, and pcs', () => {
    expect(computeMetalValuePaise(400, 1, 10_600_000, '10gm')).toBe(424_000); // ₹4,240
    expect(computeMetalValuePaise(10_000, 1, 10_600_000, '10gm')).toBe(10_600_000);
    expect(computeMetalValuePaise(4_500, 1, 1_060_000, '1gm')).toBe(4_770_000);
    expect(computeMetalValuePaise(40_000, 1, 9_500_000, '1kg')).toBe(380_000); // 40gm silver @ ₹95,000/kg = ₹3,800
    expect(computeMetalValuePaise(0, 2, 150_000, 'pcs')).toBe(300_000);
  });
});

describe('Real M/s. Deep Jewellers Paper Bill & Reverse Calc Tests', () => {
  it('matches the real ₹5,000 paper bill calculation (Arun - Sone ka Jevar)', () => {
    // 0.400 gm @ ₹1,06,000 / 10 gm = ₹4,240; with ₹614 making -> ₹4,854 taxable
    // CGST 1.5% = ₹72.81, SGST 1.5% = ₹72.81 -> raw ₹4,999.62 -> rounded to ₹5,000!
    const res = calculateBill({
      items: [makeItem()],
      billOtherChargePaise: 61_400,
      gstMode: 'cgst_sgst_3',
      billType: 'invoice',
    });

    expect(res.itemsSubtotalPaise).toBe(424_000);
    expect(res.taxablePaise).toBe(485_400);
    expect(res.cgstPaise).toBe(7_281);
    expect(res.sgstPaise).toBe(7_281);
    expect(res.invoiceTotalPaise).toBe(500_000); // Exact ₹5,000!
  });

  it('reverse calculates exact ₹5,000 target invoice cleanly', () => {
    const rev = reverseCalculateForTargetTotal({
      itemsSubtotalPaise: 424_000,
      targetInvoiceTotalPaise: 500_000,
      gstMode: 'cgst_sgst_3',
      billType: 'invoice',
    });

    expect(rev.taxablePaise).toBe(485_400); // ₹4,854
    expect(rev.billOtherChargePaise).toBe(61_400); // ₹614
    expect(rev.discountPaise).toBe(0);
    expect(rev.invoiceTotalPaise).toBe(500_000); // Exact ₹5,000!
  });

  it('reverse calculates target total across many negotiated prices', () => {
    const targets = [100_000, 250_000, 500_000, 1_100_000, 2_500_000, 5_100_000, 10_000_000];
    for (const target of targets) {
      const rev = reverseCalculateForTargetTotal({
        itemsSubtotalPaise: Math.round(target * 0.8),
        targetInvoiceTotalPaise: target,
        gstMode: 'cgst_sgst_3',
        billType: 'invoice',
      });
      expect(rev.invoiceTotalPaise).toBe(target);
    }
  });

  it('reverse calculates discount when target is lower than metal value', () => {
    const rev = reverseCalculateForTargetTotal({
      itemsSubtotalPaise: 1_000_000,
      targetInvoiceTotalPaise: 950_000,
      gstMode: 'cgst_sgst_3',
      billType: 'invoice',
    });
    expect(rev.billOtherChargePaise).toBe(0);
    expect(rev.discountPaise).toBeGreaterThan(0);
    expect(rev.invoiceTotalPaise).toBe(950_000);
  });
});

describe('Making Charges, Gross/Stone Weight, GST & Old Gold Exchange', () => {
  it('computes net weight from gross minus stone weight', () => {
    const res = calculateBill({
      items: [
        makeItem({
          grossMg: 42_000,
          stoneMg: 2_000,
          netMg: 0,
          ratePaise: 9_500_000,
          rateUnit: '1kg',
        }),
      ],
      gstMode: 'cgst_sgst_3',
      billType: 'invoice',
    });
    expect(res.items[0].netMg).toBe(40_000);
    expect(res.items[0].metalValuePaise).toBe(380_000);
  });

  it('supports per_gm, percent, and fixed item making charges', () => {
    const resPerGm = calculateBill({
      items: [makeItem({ netMg: 5_000, makingMode: 'per_gm', makingValue: 60_000 })], // ₹600/gm * 5gm = ₹3,000
      gstMode: 'none',
      billType: 'invoice',
    });
    expect(resPerGm.items[0].itemMakingPaise).toBe(300_000);

    const resPercent = calculateBill({
      items: [makeItem({ netMg: 10_000, ratePaise: 10_000_000, makingMode: 'percent', makingValue: 1200 })], // 12% of ₹1,00,000 = ₹12,000
      gstMode: 'none',
      billType: 'invoice',
    });
    expect(resPercent.items[0].itemMakingPaise).toBe(1_200_000);
  });

  it('handles IGST 3%, Job Work 5%, and Estimate 0% GST properly', () => {
    const baseItem = makeItem({ netMg: 10_000, ratePaise: 10_000_000 }); // ₹1,00,000

    const igst = calculateBill({ items: [baseItem], gstMode: 'igst_3', billType: 'invoice' });
    expect(igst.cgstPaise).toBe(0);
    expect(igst.sgstPaise).toBe(0);
    expect(igst.igstPaise).toBe(300_000); // ₹3,000
    expect(igst.invoiceTotalPaise).toBe(10_300_000);

    const jw = calculateBill({ items: [baseItem], gstMode: 'jobwork_5', billType: 'jobwork' });
    expect(jw.cgstPaise).toBe(250_000);
    expect(jw.sgstPaise).toBe(250_000);
    expect(jw.invoiceTotalPaise).toBe(10_500_000);

    const est = calculateBill({ items: [baseItem], gstMode: 'cgst_sgst_3', billType: 'estimate' });
    expect(est.cgstPaise).toBe(0);
    expect(est.sgstPaise).toBe(0);
    expect(est.invoiceTotalPaise).toBe(10_000_000);
  });

  it('deducts Old Gold exchange after GST (as per Indian jewellery practice)', () => {
    const res = calculateBill({
      items: [makeItem({ netMg: 4_500, ratePaise: 10_600_000, rateUnit: '10gm' })], // ₹47,700
      billOtherChargePaise: 230_000, // ₹2,300 -> Taxable ₹50,000 -> GST ₹1,500 -> Invoice ₹51,500
      oldItems: [
        {
          id: 'old-1',
          metal: 'gold',
          description: 'Old Chain',
          grossMg: 2_000, // 2.000 gm
          touchBp: 8500, // 85% -> Fine 1.700 gm
          ratePaise: 10_400_000, // ₹1,04,000 / 10gm -> ₹17,680
          rateUnit: '10gm',
        },
      ],
      gstMode: 'cgst_sgst_3',
      billType: 'invoice',
    });

    expect(res.taxablePaise).toBe(5_000_000);
    expect(res.invoiceTotalPaise).toBe(5_150_000);
    expect(res.oldItems[0].fineMg).toBe(1_700);
    expect(res.oldGoldTotalPaise).toBe(1_768_000);
    expect(res.netPayablePaise).toBe(3_382_000); // ₹33,820
  });
});

describe('Number to Words (English + Hindi), Financial Year & GSTIN/IFSC Validators', () => {
  it('converts amounts to Indian English and Hindi words', () => {
    expect(paiseToWordsEn(500_000)).toBe('Rupees Five Thousand Only');
    expect(paiseToWordsEn(3_897_000)).toBe('Rupees Thirty Eight Thousand Nine Hundred Seventy Only');
    expect(paiseToWordsEn(12_500_000)).toBe('Rupees One Lakh Twenty Five Thousand Only');
    expect(paiseToWordsHi(500_000)).toBe('पाँच हज़ार रुपये मात्र');
    expect(paiseToWordsHi(12_500_000)).toBe('एक लाख पच्चीस हज़ार रुपये मात्र');
  });

  it('computes Indian financial year accurately', () => {
    expect(getFinancialYear('2026-11-16')).toBe('2026-27');
    expect(getFinancialYear('2026-04-01')).toBe('2026-27');
    expect(getFinancialYear('2026-03-31')).toBe('2025-26');
  });

  it('validates Indian GSTIN format + checksum and flags old Allahabad Bank IFSC', () => {
    // Blank allowed
    expect(validateGstin('').valid).toBe(true);
    // Short length rejected
    expect(validateGstin('09ALRPK6722').valid).toBe(false);
    // Checksum check returns expected char cleanly
    const check = validateGstin('09ALRPK6722H1Z0');
    expect(check.expectedCheckChar).toBeTruthy();
    if (check.expectedCheckChar) {
      expect(validateGstin(`09ALRPK6722H1Z${check.expectedCheckChar}`).valid).toBe(true);
    }

    // Old Allahabad Bank IFSC flagged!
    expect(validateIfsc('ALLA0210331').valid).toBe(false);
    expect(validateIfsc('IDIB000R123').valid).toBe(true);
  });
});
