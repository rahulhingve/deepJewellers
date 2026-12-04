import { describe, expect, it } from 'vitest';
import { buildStandaloneInvoiceHtml } from './invoiceHtml';
import { DEFAULT_DAILY_RATES, DEFAULT_SHOP_PROFILE } from './defaults';
import type { BillRecord } from '@/types/models';

const sampleBill: BillRecord = {
  id: 'bill-test-1',
  billNo: 'DJ/2026-27/0001',
  fyYear: '2026-27',
  billType: 'invoice',
  devicePlatform: 'windows',
  customerId: 'cust-1',
  customerName: 'अरुण',
  customerPhone: '9451622878',
  customerAddress: 'Ramgarh',
  customerKyc: '',
  billDate: '2026-11-16',
  supplyDate: '2026-11-16',
  placeOfSupply: 'Sonbhadra, U.P. (09)',
  gstMode: 'cgst_sgst_3',
  items: [
    {
      id: 'i-1',
      sno: 1,
      description: 'सोने का जेवर',
      hsn: '7113',
      metal: 'gold',
      purity: '',
      huid: '',
      grossMg: 0,
      stoneMg: 0,
      netMg: 400,
      pcsCount: 1,
      ratePaise: 10_600_000,
      rateUnit: '10gm',
      makingMode: 'fixed',
      makingValue: 0,
      metalValuePaise: 424_000,
      itemMakingPaise: 0,
      lineTotalPaise: 424_000,
    },
  ],
  oldItems: [],
  itemsSubtotalPaise: 424_000,
  billOtherChargePaise: 61_400,
  discountPaise: 0,
  taxablePaise: 485_400,
  cgstBp: 150,
  sgstBp: 150,
  igstBp: 0,
  cgstPaise: 7_281,
  sgstPaise: 7_281,
  igstPaise: 0,
  roundOffPaise: 38,
  invoiceTotalPaise: 500_000,
  oldGoldTotalPaise: 0,
  netPayablePaise: 500_000,
  paidPaise: 500_000,
  balancePaise: 0,
  paymentMode: 'cash',
  paymentSummary: 'Paid (CASH): ₹5,000.00',
  notes: '',
  status: 'final',
  cancelReason: '',
  cancelledAt: null,
  snapshot: {
    templateVersion: 1,
    shop: { ...DEFAULT_SHOP_PROFILE },
    ratesUsed: { ...DEFAULT_DAILY_RATES },
  },
  prevHash: 'GENESIS',
  billHash: 'abc',
  createdAt: '2026-11-16T10:00:00Z',
  updatedAt: '2026-11-16T10:00:00Z',
  deletedAt: null,
  version: 1,
};

describe('Standalone Print HTML Generator (A4, A5, 2-on-A4 & 3 Languages)', () => {
  it('generates exact @page size rules for A4, A5, and 2-on-A4', () => {
    const a4 = buildStandaloneInvoiceHtml({
      bill: sampleBill,
      paperSize: 'a4',
      theme: 'gold',
      lang: 'en',
      logoSrc: '',
      qrDataUrl: '',
      showWatermark: true,
      showCopyTag: true,
    });
    expect(a4).toContain('@page { size: A4 portrait; margin: 10mm; }');
    expect(a4).toContain('Rupees Five Thousand Only');

    const a5 = buildStandaloneInvoiceHtml({
      bill: sampleBill,
      paperSize: 'a5',
      theme: 'bw',
      lang: 'hi',
      logoSrc: '',
      qrDataUrl: '',
      showWatermark: true,
      showCopyTag: true,
    });
    expect(a5).toContain('@page { size: A5 portrait; margin: 6mm; }');
    expect(a5).toContain('पाँच हज़ार रुपये मात्र');

    const twoUp = buildStandaloneInvoiceHtml({
      bill: sampleBill,
      paperSize: 'a4_2up',
      theme: 'gold',
      lang: 'bilingual',
      logoSrc: '',
      qrDataUrl: '',
      showWatermark: true,
      showCopyTag: true,
    });
    expect(twoUp).toContain('Cut Here — Duplicate Copy Below');
    expect(twoUp).toContain('Rupees Five Thousand Only / पाँच हज़ार रुपये मात्र');
  });
});
