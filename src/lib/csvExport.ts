import type { BillRecord } from '@/types/models';
import { formatMg, formatPaise } from '@/lib/calc';

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Generates a UTF-8 BOM CSV file ready to open directly in Microsoft Excel (with Hindi support)
 * for CA GST filing (GSTR-1 B2C/B2B style bill register).
 */
export function buildGstBillsCsv(bills: BillRecord[]): string {
  const headers = [
    'Invoice No',
    'Date',
    'Type',
    'Status',
    'Customer Name',
    'Mobile',
    'Customer KYC / GSTIN',
    'Place of Supply',
    'Items Summary',
    'HSN Codes',
    'Total Net Weight (gm)',
    'Items Subtotal (INR)',
    'Making / Other Charges (INR)',
    'Discount (INR)',
    'Taxable Value (INR)',
    'CGST (INR)',
    'SGST (INR)',
    'IGST (INR)',
    'Round Off (INR)',
    'Invoice Total (INR)',
    'Old Gold Exchange (INR)',
    'Net Payable (INR)',
    'Paid (INR)',
    'Balance Udhaar (INR)',
    'Payment Mode',
  ];

  const rows = bills.map((b) => {
    const hsnSet = Array.from(new Set(b.items.map((i) => i.hsn).filter(Boolean))).join('; ');
    const itemDesc = b.items.map((i) => `${i.description} (${formatMg(i.netMg)}g)`).join(' + ');
    const totalNetMg = b.items.reduce((s, i) => s + i.netMg, 0);
    return [
      b.billNo,
      b.billDate,
      b.billType.toUpperCase(),
      b.status.toUpperCase(),
      b.customerName,
      b.customerPhone,
      b.customerKyc,
      b.placeOfSupply,
      itemDesc,
      hsnSet,
      formatMg(totalNetMg),
      (b.itemsSubtotalPaise / 100).toFixed(2),
      (b.billOtherChargePaise / 100).toFixed(2),
      (b.discountPaise / 100).toFixed(2),
      (b.taxablePaise / 100).toFixed(2),
      (b.cgstPaise / 100).toFixed(2),
      (b.sgstPaise / 100).toFixed(2),
      (b.igstPaise / 100).toFixed(2),
      (b.roundOffPaise / 100).toFixed(2),
      (b.invoiceTotalPaise / 100).toFixed(2),
      (b.oldGoldTotalPaise / 100).toFixed(2),
      (b.netPayablePaise / 100).toFixed(2),
      (b.paidPaise / 100).toFixed(2),
      (b.balancePaise / 100).toFixed(2),
      b.paymentMode.toUpperCase(),
    ].map(csvCell);
  });

  // Add totals footer row for active non-cancelled bills
  const active = bills.filter((b) => b.status === 'final');
  const sum = (fn: (b: BillRecord) => number) => (active.reduce((s, b) => s + fn(b), 0) / 100).toFixed(2);
  rows.push(
    [
      'TOTAL (ACTIVE BILLS)',
      `${active.length} bills`,
      '', '', '', '', '', '', '', '',
      formatMg(active.reduce((s, b) => s + b.items.reduce((a, i) => a + i.netMg, 0), 0)),
      sum((b) => b.itemsSubtotalPaise),
      sum((b) => b.billOtherChargePaise),
      sum((b) => b.discountPaise),
      sum((b) => b.taxablePaise),
      sum((b) => b.cgstPaise),
      sum((b) => b.sgstPaise),
      sum((b) => b.igstPaise),
      sum((b) => b.roundOffPaise),
      sum((b) => b.invoiceTotalPaise),
      sum((b) => b.oldGoldTotalPaise),
      sum((b) => b.netPayablePaise),
      sum((b) => b.paidPaise),
      sum((b) => b.balancePaise),
      '',
    ].map(csvCell)
  );

  // UTF-8 BOM for Microsoft Excel Hindi support
  return '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function buildHsnSummaryCsv(bills: BillRecord[]): string {
  const activeInvoices = bills.filter((b) => b.status === 'final' && b.billType !== 'estimate');
  const byHsn = new Map<string, { qtyMg: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; count: number }>();

  for (const b of activeInvoices) {
    const billItemsTotal = b.items.reduce((s, i) => s + i.lineTotalPaise, 0) || 1;
    for (const item of b.items) {
      const hsn = item.hsn || '7113';
      const ratio = item.lineTotalPaise / billItemsTotal;
      const prev = byHsn.get(hsn) || { qtyMg: 0, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, count: 0 };
      prev.qtyMg += item.netMg;
      prev.taxablePaise += Math.round(b.taxablePaise * ratio);
      prev.cgstPaise += Math.round(b.cgstPaise * ratio);
      prev.sgstPaise += Math.round(b.sgstPaise * ratio);
      prev.igstPaise += Math.round(b.igstPaise * ratio);
      prev.count += 1;
      byHsn.set(hsn, prev);
    }
  }

  const headers = ['HSN Code', 'Line Count', 'Total Net Weight (gm)', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'Total Tax (INR)'];
  const rows = Array.from(byHsn.entries()).map(([hsn, v]) =>
    [
      hsn,
      v.count,
      formatMg(v.qtyMg),
      formatPaise(v.taxablePaise).replace(/,/g, ''),
      formatPaise(v.cgstPaise).replace(/,/g, ''),
      formatPaise(v.sgstPaise).replace(/,/g, ''),
      formatPaise(v.igstPaise).replace(/,/g, ''),
      formatPaise(v.cgstPaise + v.sgstPaise + v.igstPaise).replace(/,/g, ''),
    ].map(csvCell)
  );

  return '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}
