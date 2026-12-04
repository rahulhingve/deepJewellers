import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { MessageCircle, Printer, X } from 'lucide-react';
import type { AppLang, BillRecord, PaperSize, PrintTheme } from '@/types/models';
import { formatMg, formatPaise, formatRupees, unitLabel } from '@/lib/calc';
import { paiseToWordsEn, paiseToWordsHi } from '@/lib/numToWords';
import { openExternalLink } from '@/lib/platform';
import { useAppStore } from '@/store/useAppStore';
import shopLogo from '@/assets/deep-jewellers-logo.png';

interface InvoicePreviewModalProps {
  bill: BillRecord | null;
  onClose: () => void;
}

const LABELS: Record<AppLang, Record<string, string>> = {
  en: {
    taxInvoice: 'TAX INVOICE',
    estimate: 'ESTIMATE / QUOTATION',
    jobwork: 'JOB WORK / REPAIR INVOICE',
    origTag: 'Original for Recipient',
    dupTag: 'Duplicate for Supplier',
    invNo: 'Invoice No.',
    estNo: 'Estimate No.',
    invDate: 'Invoice Date',
    supplyDate: 'Date of Supply',
    place: 'Place of Supply',
    name: 'Name',
    mobile: 'Mobile',
    address: 'Address',
    sno: 'S.No',
    desc: 'Description of Goods',
    hsn: 'HSN',
    qty: 'Qty / Wt.',
    rate: 'Rate',
    per: 'Per',
    amt: 'Amount (₹)',
    itemsTotal: 'Total',
    making: 'Add: Making / Other Charge',
    discount: 'Less: Discount',
    taxable: 'Taxable Value',
    roundOff: 'Round Off',
    oldGold: 'Less: Old Gold Exchange',
    grandTotal: 'Total Invoice Amount',
    netPayable: 'Net Payable Amount',
    estTotal: 'Estimated Total',
    inWords: 'Amount in Words',
    bankTitle: 'Bank & Payment Details',
    termsTitle: 'Terms & Conditions',
    signFor: 'For',
    authSign: 'Authorised Signatory',
  },
  hi: {
    taxInvoice: 'कर बीजक (टैक्स इनवॉइस)',
    estimate: 'कच्चा अनुमान (एस्टीमेट)',
    jobwork: 'जॉब वर्क / मरम्मत बिल',
    origTag: 'ग्राहक प्रति',
    dupTag: 'दुकान प्रति',
    invNo: 'बिल संख्या',
    estNo: 'अनुमान संख्या',
    invDate: 'दिनांक',
    supplyDate: 'सप्लाई दिनांक',
    place: 'सप्लाई का स्थान',
    name: 'ग्राहक का नाम',
    mobile: 'मोबाइल',
    address: 'पता',
    sno: 'क्र.',
    desc: 'सामान का विवरण',
    hsn: 'HSN',
    qty: 'वज़न / मात्रा',
    rate: 'दर',
    per: 'प्रति',
    amt: 'राशि (₹)',
    itemsTotal: 'कुल राशि',
    making: 'मजदूरी / अन्य शुल्क (+)',
    discount: 'छूट (−)',
    taxable: 'कर योग्य राशि',
    roundOff: 'राउंड ऑफ',
    oldGold: 'पुराना सोना वापसी (−)',
    grandTotal: 'कुल बिल राशि',
    netPayable: 'कुल देय राशि',
    estTotal: 'अनुमानित कुल राशि',
    inWords: 'राशि शब्दों में',
    bankTitle: 'बैंक व भुगतान विवरण',
    termsTitle: 'नियम एवं शर्तें',
    signFor: 'वास्ते',
    authSign: 'अधिकृत हस्ताक्षर',
  },
  bilingual: {
    taxInvoice: 'TAX INVOICE / कर बीजक',
    estimate: 'ESTIMATE / कच्चा अनुमान',
    jobwork: 'JOB WORK / मरम्मत बिल',
    origTag: 'Original / ग्राहक प्रति',
    dupTag: 'Duplicate / दुकान प्रति',
    invNo: 'Invoice No. / बिल सं.',
    estNo: 'Estimate No. / अनुमान सं.',
    invDate: 'Date / दिनांक',
    supplyDate: 'Supply Date / सप्लाई तिथि',
    place: 'Place / स्थान',
    name: 'Name / नाम',
    mobile: 'Mobile / मोबाइल',
    address: 'Address / पता',
    sno: 'S.No',
    desc: 'Description / सामान विवरण',
    hsn: 'HSN',
    qty: 'Qty/Wt / वज़न',
    rate: 'Rate / दर',
    per: 'Per / प्रति',
    amt: 'Amount / राशि (₹)',
    itemsTotal: 'Total / कुल राशि',
    making: 'Making / मजदूरी (+)',
    discount: 'Discount / छूट (−)',
    taxable: 'Taxable / कर योग्य',
    roundOff: 'Round Off / राउंड ऑफ',
    oldGold: 'Old Gold / पुराना सोना (−)',
    grandTotal: 'Grand Total / कुल राशि',
    netPayable: 'Net Payable / कुल देय',
    estTotal: 'Estimated Total / अनुमानित राशि',
    inWords: 'Amount in Words / राशि शब्दों में',
    bankTitle: 'Bank & UPI / बैंक विवरण',
    termsTitle: 'Terms & Conditions / नियम व शर्तें',
    signFor: 'For / वास्ते',
    authSign: 'Authorised Signatory / हस्ताक्षर',
  },
};

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({ bill, onClose }) => {
  const shopProfile = useAppStore((s) => s.shopProfile);
  const [paperSize, setPaperSize] = useState<PaperSize>(shopProfile.defaultPaperSize || 'a4');
  const [theme, setTheme] = useState<PrintTheme>(shopProfile.defaultPrintTheme || 'gold');
  const [lang, setLang] = useState<AppLang>(shopProfile.defaultInvoiceLang || 'bilingual');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    setPaperSize(shopProfile.defaultPaperSize || 'a4');
    setTheme(shopProfile.defaultPrintTheme || 'gold');
    setLang(shopProfile.defaultInvoiceLang || 'bilingual');
  }, [bill?.id, shopProfile.defaultPaperSize, shopProfile.defaultPrintTheme, shopProfile.defaultInvoiceLang]);

  useEffect(() => {
    if (!bill) return;
    const upi = bill.snapshot.shop.upiId?.trim();
    if (!upi || !bill.snapshot.shop.showUpiQr) {
      setQrDataUrl('');
      return;
    }
    const amtRupees = (Math.max(0, bill.netPayablePaise) / 100).toFixed(2);
    const upiUrl = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(
      bill.snapshot.shop.shopName
    )}&am=${amtRupees}&cu=INR&tn=${encodeURIComponent(`Bill ${bill.billNo}`)}`;

    QRCode.toDataURL(upiUrl, { width: 132, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [bill]);

  if (!bill) return null;

  const shop = bill.snapshot.shop;
  const t = LABELS[lang];
  const isEstimate = bill.billType === 'estimate';
  const isA4Full = paperSize === 'a4';
  const isTwoUp = paperSize === 'a4_2up';

  const handlePrint = () => {
    // Inject dynamic @page rule matching selected paper size
    const styleId = 'dj-dynamic-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent =
      paperSize === 'a5'
        ? '@page { size: A5 portrait; margin: 6mm; }'
        : '@page { size: A4 portrait; margin: 8mm; }';

    window.print();
  };

  const handleWhatsAppShare = async () => {
    const cleanPhone = bill.customerPhone.replace(/\D/g, '');
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const itemsText = bill.items
      .map(
        (i, idx) =>
          `${idx + 1}. ${i.description} (${i.rateUnit === 'pcs' ? `${i.pcsCount} Pcs` : `${formatMg(i.netMg)} gm`}) - ${formatRupees(i.lineTotalPaise)}`
      )
      .join('\n');
    const msg = [
      `🙏 नमस्ते ${bill.customerName} जी,`,
      `*${shop.shopName}* से आपका ${isEstimate ? 'Estimate' : 'Tax Invoice'} विवरण:`,
      `• Bill No: *${bill.billNo}* (${formatDisplayDate(bill.billDate)})`,
      itemsText,
      bill.oldGoldTotalPaise > 0 ? `• Old Gold Exchange: −${formatRupees(bill.oldGoldTotalPaise)}` : '',
      `• *Total Amount: ${formatRupees(bill.netPayablePaise)}*`,
      bill.balancePaise > 0 ? `• Paid: ${formatRupees(bill.paidPaise)} | Balance Udhaar: ${formatRupees(bill.balancePaise)}` : `• Status: Paid ✓`,
      shop.upiId ? `• UPI Pay: ${shop.upiId}` : '',
      `धन्यवाद! — ${shop.shopName}${shop.phone ? ` (${shop.phone})` : ''}`,
    ]
      .filter(Boolean)
      .join('\n');

    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    await openExternalLink(url);
  };

  const renderSingleSheet = (copyLabel: string, compactMode: boolean) => {
    const textSm = isA4Full && !compactMode ? 'text-[12.5px]' : 'text-[10.5px]';
    const textXs = isA4Full && !compactMode ? 'text-[11px]' : 'text-[9.5px]';
    const minRows = isA4Full && !compactMode ? 6 : 3;
    const blankRows = Math.max(0, minRows - bill.items.length);

    const addressFull = [shop.addressLine1, shop.addressLine2, shop.pincode ? `PIN: ${shop.pincode}` : '']
      .filter(Boolean)
      .join(', ');

    const headerTitle =
      bill.billType === 'estimate'
        ? t.estimate
        : bill.billType === 'jobwork'
          ? t.jobwork
          : t.taxInvoice;

    const finalLabel = isEstimate
      ? t.estTotal
      : bill.oldGoldTotalPaise > 0
        ? t.netPayable
        : t.grandTotal;

    const wordsEn = paiseToWordsEn(bill.netPayablePaise);
    const wordsHi = paiseToWordsHi(bill.netPayablePaise);

    return (
      <div
        className={`bg-white text-[#1B1916] relative overflow-hidden ${
          theme === 'gold' ? 'inv-theme-gold' : 'inv-theme-bw'
        }`}
      >
        <div className="border-2 inv-border-strong relative">
          {/* Cancelled Stamp */}
          {bill.status === 'cancelled' && (
            <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
              <div className="border-4 border-red-600 text-red-600 font-black text-3xl tracking-widest px-6 py-2 -rotate-12 bg-white/85 uppercase">
                CANCELLED
              </div>
            </div>
          )}

          {/* Watermark */}
          {shopProfile.showWatermark && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.055] z-0">
              <img
                src={shopLogo}
                alt=""
                className={`${isA4Full && !compactMode ? 'w-64 h-64' : 'w-44 h-44'} object-contain`}
              />
            </div>
          )}

          {/* Top Strip */}
          <div className="relative z-10 flex items-center justify-between px-2.5 py-1 inv-tint-deep border-b inv-border">
            <span className={`${textXs} font-medium text-neutral-700`}>
              {isEstimate
                ? 'Rough Estimate — Not a Tax Invoice'
                : shop.gstin
                  ? `GSTIN: ${shop.gstin}`
                  : `State: ${shop.stateName} (${shop.stateCode})`}
            </span>
            <span className="inv-badge px-2.5 py-0.5 rounded-sm font-bold tracking-wider text-[10px]">
              {headerTitle}
            </span>
            <span className={`${textXs} text-neutral-700 font-medium`}>
              {shopProfile.showCopyTag && !isEstimate ? copyLabel : shop.phone ? `Mob: ${shop.phone}` : ''}
            </span>
          </div>

          {/* Shop Header Band */}
          <div className="relative z-10 grid grid-cols-12 gap-2 p-2.5 border-b inv-border items-center">
            <div className="col-span-3 sm:col-span-2 flex items-center justify-center">
              <img
                src={shopLogo}
                alt={shop.shopName}
                className={`inv-logo-img ${isA4Full && !compactMode ? 'h-20' : 'h-16'} w-auto object-contain`}
              />
            </div>

            <div className="col-span-9 sm:col-span-6 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className={`${isA4Full && !compactMode ? 'text-xl' : 'text-base'} font-bold tracking-tight inv-accent-dark leading-tight`}>
                  {shop.shopName}
                </h2>
                {shop.subtitle && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide border inv-border inv-tint inv-accent-dark">
                    {shop.subtitle}
                  </span>
                )}
              </div>
              <p className={`${textSm} font-medium text-neutral-800`}>{addressFull}</p>
              <p className={`${textXs} text-neutral-600`}>
                State Code: {shop.stateCode}
                {shop.phone ? ` • Mob: ${shop.phone}` : ''}
                {shop.bisLicense ? ` • BIS: ${shop.bisLicense}` : ''}
              </p>
            </div>

            <div className={`col-span-12 sm:col-span-4 border inv-border rounded-sm inv-tint p-1.5 ${textXs} space-y-0.5`}>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-600">{isEstimate ? t.estNo : t.invNo}:</span>
                <span className="font-bold tabular-nums text-neutral-900">{bill.billNo}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-600">{t.invDate}:</span>
                <span className="font-semibold tabular-nums">{formatDisplayDate(bill.billDate)}</span>
              </div>
              {!isEstimate && (
                <>
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-600">{t.supplyDate}:</span>
                    <span className="tabular-nums">{formatDisplayDate(bill.supplyDate)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-600">{t.place}:</span>
                    <span className="text-right truncate">{bill.placeOfSupply}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Customer Band */}
          <div className={`relative z-10 px-2.5 py-1.5 border-b inv-border ${textSm} bg-white/80`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <div>
                <span className={`${textXs} uppercase tracking-wide font-semibold inv-accent mr-1.5`}>
                  {t.name}:
                </span>
                <span className="font-bold text-neutral-900">{bill.customerName}</span>
              </div>
              {bill.customerPhone && (
                <div>
                  <span className={`${textXs} text-neutral-600`}>{t.mobile}:</span>
                  <span className="font-medium tabular-nums ml-1">{bill.customerPhone}</span>
                </div>
              )}
              {bill.customerKyc && (
                <div className={`${textXs} font-medium text-neutral-700`}>KYC/PAN: {bill.customerKyc}</div>
              )}
            </div>
            {bill.customerAddress && (
              <div className={`${textXs} text-neutral-700 mt-0.5`}>
                <span className="text-neutral-500">{t.address}:</span> {bill.customerAddress}
              </div>
            )}
          </div>

          {/* Line Items Table */}
          <div className="relative z-10">
            <table className={`inv-table w-full border-collapse ${textSm}`}>
              <thead>
                <tr className={`inv-tint-deep border-b inv-border font-bold inv-accent-dark ${textXs}`}>
                  <th className="py-1 px-1 w-7 text-center">{t.sno}</th>
                  <th className="py-1 px-2 text-left">{t.desc}</th>
                  <th className="py-1 px-1 w-11 text-center">{t.hsn}</th>
                  <th className="py-1 px-1.5 w-20 text-right">{t.qty}</th>
                  <th className="py-1 px-1.5 w-20 text-right">{t.rate}</th>
                  <th className="py-1 px-1 w-12 text-center">{t.per}</th>
                  <th className="py-1 px-2 w-24 text-right">{t.amt}</th>
                </tr>
              </thead>
              <tbody>
                {bill.items.map((item) => {
                  const subDetails: string[] = [];
                  if (item.purity) subDetails.push(item.purity);
                  if (item.huid) subDetails.push(`HUID: ${item.huid}`);
                  if (item.grossMg > 0 && item.stoneMg > 0) {
                    subDetails.push(`Gross: ${formatMg(item.grossMg)}g | Less: ${formatMg(item.stoneMg)}g`);
                  }
                  if (item.itemMakingPaise > 0) {
                    subDetails.push(`Incl. Making: ${formatRupees(item.itemMakingPaise)}`);
                  }

                  return (
                    <tr key={item.id} className="align-top border-b border-dashed inv-border">
                      <td className="py-1.5 px-1 text-center tabular-nums">{item.sno}</td>
                      <td className="py-1.5 px-2">
                        <div className="font-semibold text-[#181613]">{item.description}</div>
                        {subDetails.length > 0 && (
                          <div className={`${textXs} text-neutral-600 mt-0.5`}>{subDetails.join(' • ')}</div>
                        )}
                      </td>
                      <td className="py-1.5 px-1 text-center tabular-nums text-neutral-700">{item.hsn}</td>
                      <td className="py-1.5 px-1.5 text-right tabular-nums font-medium">
                        {item.rateUnit === 'pcs' ? `${item.pcsCount} Pcs` : `${formatMg(item.netMg)} gm`}
                      </td>
                      <td className="py-1.5 px-1.5 text-right tabular-nums">
                        {formatPaise(item.ratePaise, false)}
                      </td>
                      <td className="py-1.5 px-1 text-center text-neutral-700">{unitLabel(item.rateUnit)}</td>
                      <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                        {formatPaise(item.lineTotalPaise)}
                      </td>
                    </tr>
                  );
                })}
                {Array.from({ length: blankRows }).map((_, idx) => (
                  <tr key={`blank-${idx}`} className="h-6">
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Old Gold Exchange Section (only if present) */}
            {bill.oldItems.length > 0 && (
              <div className={`border-t inv-border inv-tint px-2.5 py-1.5 ${textXs} space-y-1`}>
                {bill.oldItems.map((oi) => (
                  <div key={oi.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold inv-accent-dark">{oi.description}: </span>
                      <span className="text-neutral-700">
                        Gross {formatMg(oi.grossMg)} gm × Touch {(oi.touchBp / 100).toFixed(1)}% = Fine{' '}
                        <strong>{formatMg(oi.fineMg)} gm</strong> @ ₹{formatPaise(oi.ratePaise, false)} /{' '}
                        {unitLabel(oi.rateUnit)}
                      </span>
                    </div>
                    <div className="font-semibold tabular-nums">− {formatRupees(oi.valuePaise)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Split (Words + Bank/QR + Terms | Tax Totals + Signatory) */}
          <div className="relative z-10 grid grid-cols-12 border-t-2 inv-border-strong">
            <div className="col-span-7 border-r inv-border p-2 flex flex-col justify-between gap-2">
              <div className="inv-tint border inv-border rounded-sm px-2 py-1">
                <div className={`${textXs} uppercase tracking-wide font-semibold inv-accent`}>{t.inWords}</div>
                <div className={`${textSm} font-semibold text-neutral-900 mt-0.5 leading-snug`}>
                  {lang === 'bilingual'
                    ? `${wordsEn} / ${wordsHi}`
                    : lang === 'hi'
                      ? wordsHi
                      : wordsEn}
                </div>
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className={`${textXs} space-y-0.5 text-neutral-800`}>
                  {(shop.bankName || shop.bankAccountNo || shop.upiId) && (
                    <>
                      <div className="font-bold inv-accent-dark uppercase tracking-wide">{t.bankTitle}</div>
                      {shop.bankName && (
                        <div>
                          <span className="text-neutral-600">Bank: </span>
                          <strong>{shop.bankName}</strong>
                        </div>
                      )}
                      {shop.bankAccountNo && (
                        <div>
                          <span className="text-neutral-600">A/c No.: </span>
                          <span className="tabular-nums font-semibold">{shop.bankAccountNo}</span>
                        </div>
                      )}
                      {shop.bankIfsc && (
                        <div>
                          <span className="text-neutral-600">IFSC: </span>
                          <span className="tabular-nums font-semibold">{shop.bankIfsc}</span>
                        </div>
                      )}
                      {shop.upiId && (
                        <div>
                          <span className="text-neutral-600">UPI: </span>
                          <span className="font-semibold">{shop.upiId}</span>
                        </div>
                      )}
                    </>
                  )}
                  <div className="pt-0.5">
                    <span className="inline-block px-1.5 py-0.5 rounded-sm border inv-border inv-tint font-semibold text-neutral-800">
                      {bill.paymentSummary}
                    </span>
                  </div>
                </div>

                {qrDataUrl && (
                  <div className="flex flex-col items-center shrink-0">
                    <img src={qrDataUrl} alt="UPI QR" className="w-14 h-14 border border-neutral-300 bg-white" />
                    <span className="text-[8.5px] font-semibold text-neutral-600 mt-0.5">Scan to Pay UPI</span>
                  </div>
                )}
              </div>

              <div className="pt-1 border-t border-dashed inv-border text-[9px] text-neutral-600 leading-snug">
                <div className="font-bold text-neutral-800">{t.termsTitle}:</div>
                {shop.terms.map((line, i) => (
                  <div key={i}>
                    {i + 1}. {line}
                  </div>
                ))}
              </div>
            </div>

            <div className="col-span-5 flex flex-col justify-between">
              <div className={`${textSm} divide-y divide-neutral-200`}>
                <div className="flex justify-between px-2 py-1">
                  <span className="text-neutral-700">{t.itemsTotal}</span>
                  <span className="tabular-nums font-semibold">{formatPaise(bill.itemsSubtotalPaise)}</span>
                </div>
                {bill.billOtherChargePaise > 0 && (
                  <div className="flex justify-between px-2 py-1">
                    <span className="text-neutral-700">{t.making}</span>
                    <span className="tabular-nums">{formatPaise(bill.billOtherChargePaise)}</span>
                  </div>
                )}
                {bill.discountPaise > 0 && (
                  <div className="flex justify-between px-2 py-1">
                    <span className="text-neutral-700">{t.discount}</span>
                    <span className="tabular-nums">− {formatPaise(bill.discountPaise)}</span>
                  </div>
                )}
                {!isEstimate && (
                  <div className="flex justify-between px-2 py-1 inv-tint font-semibold">
                    <span>{t.taxable}</span>
                    <span className="tabular-nums">{formatPaise(bill.taxablePaise)}</span>
                  </div>
                )}
                {bill.cgstPaise > 0 && (
                  <div className="flex justify-between px-2 py-0.5 text-neutral-700">
                    <span>CGST @ {(bill.cgstBp / 100).toFixed(1)}%</span>
                    <span className="tabular-nums">{formatPaise(bill.cgstPaise)}</span>
                  </div>
                )}
                {bill.sgstPaise > 0 && (
                  <div className="flex justify-between px-2 py-0.5 text-neutral-700">
                    <span>SGST @ {(bill.sgstBp / 100).toFixed(1)}%</span>
                    <span className="tabular-nums">{formatPaise(bill.sgstPaise)}</span>
                  </div>
                )}
                {bill.igstPaise > 0 && (
                  <div className="flex justify-between px-2 py-0.5 text-neutral-700">
                    <span>IGST @ {(bill.igstBp / 100).toFixed(1)}%</span>
                    <span className="tabular-nums">{formatPaise(bill.igstPaise)}</span>
                  </div>
                )}
                {bill.roundOffPaise !== 0 && (
                  <div className="flex justify-between px-2 py-0.5 text-neutral-600">
                    <span>{t.roundOff}</span>
                    <span className="tabular-nums">
                      {bill.roundOffPaise > 0 ? '+' : ''}
                      {formatPaise(bill.roundOffPaise)}
                    </span>
                  </div>
                )}
                {bill.oldGoldTotalPaise > 0 && (
                  <div className="flex justify-between px-2 py-1 text-neutral-800">
                    <span>{t.oldGold}</span>
                    <span className="tabular-nums font-medium">− {formatPaise(bill.oldGoldTotalPaise)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center px-2 py-1.5 inv-tint-deep border-t-2 inv-border-strong font-bold inv-accent-dark">
                  <span>{finalLabel}</span>
                  <span className="tabular-nums text-sm sm:text-base">₹ {formatPaise(bill.netPayablePaise)}</span>
                </div>
              </div>

              {/* Authorised Signatory (Digital or Manual Space) */}
              <div className="px-2 pt-2 pb-1.5 text-right border-t inv-border flex flex-col justify-between min-h-[68px]">
                <div className={`${textXs} font-bold text-neutral-800`}>
                  {t.signFor} {shop.shopName}
                </div>
                {shop.signatureMode === 'digital' && shop.signatureDataUrl ? (
                  <div className="flex justify-end my-0.5">
                    <img
                      src={shop.signatureDataUrl}
                      alt="Signature"
                      className="h-9 max-w-[130px] object-contain"
                    />
                  </div>
                ) : (
                  <div className="h-8" />
                )}
                <div className={`${textXs} font-semibold text-neutral-700 border-t border-dotted border-neutral-400 pt-0.5 inline-block ml-auto`}>
                  {t.authSign}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] overflow-y-auto flex flex-col items-center p-2 sm:p-5 print:static print:bg-white print:p-0">
      {/* Action Toolbar (Hidden when printing) */}
      <div className="no-print w-full max-w-4xl bg-white border border-[#E7DEC8] rounded-2xl p-3 mb-4 shadow-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex rounded-lg border border-[#E7DEC8] p-0.5 bg-[#FAF8F4]">
            {(['a4', 'a5', 'a4_2up'] as PaperSize[]).map((ps) => (
              <button
                key={ps}
                type="button"
                onClick={() => setPaperSize(ps)}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  paperSize === ps ? 'bg-[#9E7320] text-white' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {ps === 'a4' ? 'A4 Full' : ps === 'a5' ? 'A5' : '2-on-A4'}
              </button>
            ))}
          </div>

          <div className="flex rounded-lg border border-[#E7DEC8] p-0.5 bg-[#FAF8F4]">
            <button
              type="button"
              onClick={() => setTheme('gold')}
              className={`px-2.5 py-1 rounded-md font-semibold ${
                theme === 'gold' ? 'bg-[#9E7320] text-white' : 'text-neutral-600'
              }`}
            >
              Color Gold
            </button>
            <button
              type="button"
              onClick={() => setTheme('bw')}
              className={`px-2.5 py-1 rounded-md font-semibold ${
                theme === 'bw' ? 'bg-neutral-900 text-white' : 'text-neutral-600'
              }`}
            >
              B&amp;W Laser
            </button>
          </div>

          <div className="flex rounded-lg border border-[#E7DEC8] p-0.5 bg-[#FAF8F4]">
            {(
              [
                { id: 'en', label: 'English' },
                { id: 'hi', label: 'हिन्दी' },
                { id: 'bilingual', label: 'Both (हिं+Eng)' },
              ] as { id: AppLang; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLang(opt.id)}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  lang === opt.id ? 'bg-[#9E7320] text-white' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleWhatsAppShare}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border border-neutral-200 hover:bg-neutral-100 text-neutral-600"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Printable Invoice Paper Container */}
      <div
        id="printable-invoice-root"
        className={`w-full bg-white shadow-2xl p-3 sm:p-5 rounded-sm ${
          paperSize === 'a5' ? 'max-w-[580px]' : 'max-w-[794px]'
        }`}
      >
        {isTwoUp ? (
          <div className="space-y-4">
            {renderSingleSheet(t.origTag, true)}
            <div className="border-t-2 border-dashed border-neutral-300 text-center text-[10px] text-neutral-400 py-0.5">
              ✂ Cut Here — Duplicate Copy Below
            </div>
            {renderSingleSheet(t.dupTag, true)}
          </div>
        ) : (
          renderSingleSheet(t.origTag, false)
        )}
      </div>
    </div>
  );
};
