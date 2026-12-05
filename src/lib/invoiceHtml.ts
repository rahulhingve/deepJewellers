import type { AppLang, BillRecord, PaperSize, PrintTheme } from '@/types/models';
import { formatMg, formatPaise, formatRupees, unitLabel } from '@/lib/calc';
import { paiseToWordsEn, paiseToWordsHi } from '@/lib/numToWords';

export interface RenderInvoiceHtmlOptions {
  bill: BillRecord;
  paperSize: PaperSize;
  theme: PrintTheme;
  lang: AppLang;
  logoSrc: string;
  qrDataUrl: string;
  showWatermark: boolean;
  showCopyTag: boolean;
}

const LABELS: Record<AppLang, Record<string, string>> = {
  en: {
    taxInvoice: 'TAX INVOICE',
    estimate: 'ESTIMATE / QUOTATION',
    jobwork: 'JOB WORK INVOICE',
    estimateNote: 'Estimate Only — Not a Tax Invoice',
    origTag: 'Original for Recipient',
    dupTag: 'Duplicate for Supplier',
    invNo: 'Invoice No.',
    estNo: 'Estimate No.',
    invDate: 'Invoice Date',
    supplyDate: 'Date of Supply',
    place: 'Place of Supply',
    name: 'Bill To',
    mobile: 'Mobile',
    address: 'Address',
    sno: 'S.No',
    desc: 'Description of Goods',
    hsn: 'HSN',
    qty: 'Net Wt. / Qty',
    rate: 'Rate',
    per: 'Per',
    amt: 'Amount (₹)',
    itemsTotal: 'Sub Total',
    making: 'Making / Other Charges',
    discount: 'Less: Discount',
    taxable: 'Taxable Value',
    roundOff: 'Round Off',
    oldGold: 'Less: Old Gold Exchange',
    grandTotal: 'Total Invoice Amount',
    netPayable: 'Net Payable',
    estTotal: 'Estimated Total',
    inWords: 'Amount in Words',
    bankTitle: 'Bank & Payment Details',
    bankNameLbl: 'Bank',
    accNoLbl: 'A/c No.',
    ifscLbl: 'IFSC',
    scanPay: 'Scan to Pay',
    termsTitle: 'Terms & Conditions',
    signFor: 'For',
    authSign: 'Authorised Signatory',
  },
  hi: {
    taxInvoice: 'कर बीजक',
    estimate: 'अनुमान पत्र',
    jobwork: 'मरम्मत / जॉब वर्क बिल',
    estimateNote: 'केवल अनुमान — यह कर बीजक नहीं है',
    origTag: 'ग्राहक प्रति',
    dupTag: 'दुकान प्रति',
    invNo: 'बिल क्र.',
    estNo: 'अनुमान क्र.',
    invDate: 'दिनांक',
    supplyDate: 'आपूर्ति दिनांक',
    place: 'स्थान',
    name: 'ग्राहक नाम',
    mobile: 'मोबाइल',
    address: 'पता',
    sno: 'क्र.',
    desc: 'वस्तु का विवरण',
    hsn: 'HSN',
    qty: 'शुद्ध वज़न',
    rate: 'दर',
    per: 'प्रति',
    amt: 'राशि (₹)',
    itemsTotal: 'योग',
    making: 'मज़दूरी / अन्य शुल्क',
    discount: 'छूट (−)',
    taxable: 'कर योग्य मूल्य',
    roundOff: 'राउंड ऑफ',
    oldGold: 'पुराना सोना वापसी (−)',
    grandTotal: 'कुल बिल राशि',
    netPayable: 'शुद्ध देय राशि',
    estTotal: 'अनुमानित राशि',
    inWords: 'राशि शब्दों में',
    bankTitle: 'बैंक एवं भुगतान विवरण',
    bankNameLbl: 'बैंक',
    accNoLbl: 'खाता सं.',
    ifscLbl: 'IFSC',
    scanPay: 'UPI से भुगतान',
    termsTitle: 'नियम व शर्तें',
    signFor: 'वास्ते',
    authSign: 'अधिकृत हस्ताक्षर',
  },
  bilingual: {
    taxInvoice: 'TAX INVOICE / कर बीजक',
    estimate: 'ESTIMATE / अनुमान पत्र',
    jobwork: 'JOB WORK / मरम्मत बिल',
    estimateNote: 'Estimate / केवल अनुमान (Not a Tax Invoice)',
    origTag: 'Original / ग्राहक प्रति',
    dupTag: 'Duplicate / दुकान प्रति',
    invNo: 'Invoice No. / बिल क्र.',
    estNo: 'Estimate No. / क्र.',
    invDate: 'Date / दिनांक',
    supplyDate: 'Supply Date / तिथि',
    place: 'Place / स्थान',
    name: 'Name / नाम',
    mobile: 'Mobile / मोबाइल',
    address: 'Address / पता',
    sno: 'S.No',
    desc: 'Description / विवरण',
    hsn: 'HSN',
    qty: 'Net Wt. / वज़न',
    rate: 'Rate / दर',
    per: 'Per / प्रति',
    amt: 'Amount / राशि (₹)',
    itemsTotal: 'Sub Total / योग',
    making: 'Making / मज़दूरी',
    discount: 'Discount / छूट (−)',
    taxable: 'Taxable / कर योग्य',
    roundOff: 'Round Off / राउंड ऑफ',
    oldGold: 'Old Gold / पुराना सोना (−)',
    grandTotal: 'Grand Total / कुल राशि',
    netPayable: 'Net Payable / शुद्ध देय',
    estTotal: 'Estimated Total / अनुमानित',
    inWords: 'Amount in Words / शब्दों में',
    bankTitle: 'Bank & UPI / बैंक विवरण',
    bankNameLbl: 'Bank',
    accNoLbl: 'A/c No.',
    ifscLbl: 'IFSC',
    scanPay: 'Scan to Pay',
    termsTitle: 'Terms & Conditions / नियम व शर्तें',
    signFor: 'For / वास्ते',
    authSign: 'Authorised Signatory / हस्ताक्षर',
  },
};

function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function renderSingleCopyHtml(opts: RenderInvoiceHtmlOptions, copyLabel: string): string {
  const { bill, paperSize, lang, logoSrc, qrDataUrl, showWatermark, showCopyTag } = opts;
  const shop = bill.snapshot.shop;
  const t = LABELS[lang];
  const isEstimate = bill.billType === 'estimate';
  const isTwoUp = paperSize === 'a4_2up';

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

  const addressFull = [shop.addressLine1, shop.addressLine2, shop.pincode ? `PIN: ${shop.pincode}` : '']
    .filter(Boolean)
    .join(', ');

  const wordsEn = paiseToWordsEn(bill.netPayablePaise);
  const wordsHi = paiseToWordsHi(bill.netPayablePaise);
  const wordsText =
    lang === 'bilingual' ? `${wordsEn} / ${wordsHi}` : lang === 'hi' ? wordsHi : wordsEn;

  const rowsHtml = bill.items
    .map((item) => {
      const subDetails: string[] = [];
      if (item.purity) subDetails.push(item.purity);
      if (item.huid) subDetails.push(`HUID: ${item.huid}`);
      if (item.grossMg > 0 && item.stoneMg > 0) {
        subDetails.push(`Gross: ${formatMg(item.grossMg)}g | Less: ${formatMg(item.stoneMg)}g`);
      }
      if (item.itemMakingPaise > 0) {
        subDetails.push(`Incl. Making: ${formatRupees(item.itemMakingPaise)}`);
      }

      const qtyText = item.rateUnit === 'pcs' ? `${item.pcsCount} Pcs` : `${formatMg(item.netMg)} gm`;

      return `
        <tr>
          <td class="col-sno">${item.sno}</td>
          <td class="col-desc">
            <div class="item-title">${esc(item.description)}</div>
            ${subDetails.length ? `<div class="item-sub">${esc(subDetails.join(' • '))}</div>` : ''}
          </td>
          <td class="col-hsn">${esc(item.hsn)}</td>
          <td class="col-qty">${esc(qtyText)}</td>
          <td class="col-rate">${esc(formatPaise(item.ratePaise, false))}</td>
          <td class="col-per">${esc(unitLabel(item.rateUnit))}</td>
          <td class="col-amt">${esc(formatPaise(item.lineTotalPaise))}</td>
        </tr>
      `;
    })
    .join('');

  const oldGoldHtml = bill.oldItems.length
    ? `
      <div class="old-gold-box">
        ${bill.oldItems
          .map(
            (oi) => `
            <div class="old-gold-row">
              <div>
                <strong>${esc(oi.description)}:</strong>
                Gross ${esc(formatMg(oi.grossMg))} gm × Touch ${(oi.touchBp / 100).toFixed(1)}% = Fine
                <strong>${esc(formatMg(oi.fineMg))} gm</strong> @ ₹${esc(formatPaise(oi.ratePaise, false))} / ${esc(
                  unitLabel(oi.rateUnit)
                )}
              </div>
              <div class="old-gold-val">− ${esc(formatRupees(oi.valuePaise))}</div>
            </div>
          `
          )
          .join('')}
      </div>
    `
    : '';

  const bankHasAny = Boolean(shop.bankName || shop.bankAccountNo || shop.upiId);
  const bankHtml = bankHasAny
    ? `
      <div class="bank-title">${esc(t.bankTitle)}</div>
      ${shop.bankName ? `<div><span class="muted">${esc(t.bankNameLbl)}:</span> <strong>${esc(shop.bankName)}</strong></div>` : ''}
      ${shop.bankAccountNo ? `<div><span class="muted">${esc(t.accNoLbl)}:</span> <strong class="num">${esc(shop.bankAccountNo)}</strong></div>` : ''}
      ${shop.bankIfsc ? `<div><span class="muted">${esc(t.ifscLbl)}:</span> <strong class="num">${esc(shop.bankIfsc)}</strong></div>` : ''}
      ${shop.upiId ? `<div><span class="muted">UPI:</span> <strong>${esc(shop.upiId)}</strong></div>` : ''}
    `
    : '';

  const termsList = (isTwoUp ? shop.terms.slice(0, 2) : shop.terms)
    .map((line, i) => `<div>${i + 1}. ${esc(line)}</div>`)
    .join('');

  return `
    <section class="invoice-box">
      ${
        bill.status === 'cancelled'
          ? `<div class="cancelled-stamp"><span>CANCELLED</span></div>`
          : ''
      }
      ${
        showWatermark && logoSrc
          ? `<div class="watermark"><img src="${logoSrc}" alt="" /></div>`
          : ''
      }

      <!-- Top Strip -->
      <div class="top-strip">
        <div class="top-left">
          ${
            isEstimate
              ? esc(t.estimateNote)
              : shop.gstin
                ? `<strong>GSTIN:</strong> ${esc(shop.gstin)}`
                : `State: ${esc(shop.stateName)} (${esc(shop.stateCode)})`
          }
        </div>
        <div class="top-badge">${esc(headerTitle)}</div>
        <div class="top-right">
          ${showCopyTag && !isEstimate ? esc(copyLabel) : shop.phone ? `Mob: ${esc(shop.phone)}` : ''}
        </div>
      </div>

      <!-- Shop Header Band (Fixed 3-column print grid — never stacks vertically!) -->
      <div class="header-band">
        <div class="logo-cell">
          ${logoSrc ? `<img class="shop-logo" src="${logoSrc}" alt="${esc(shop.shopName)}" />` : ''}
        </div>

        <div class="shop-cell">
          <div class="shop-title-row">
            <h1 class="shop-name">${esc(shop.shopName)}</h1>
            ${shop.subtitle ? `<span class="shop-sub-pill">${esc(shop.subtitle)}</span>` : ''}
          </div>
          <div class="shop-addr">${esc(addressFull)}</div>
          <div class="shop-meta">
            State Code: ${esc(shop.stateCode)}${shop.phone ? ` • Mob: ${esc(shop.phone)}` : ''}${
              shop.bisLicense ? ` • BIS: ${esc(shop.bisLicense)}` : ''
            }
          </div>
        </div>

        <div class="meta-box">
          <div class="meta-row">
            <span class="muted">${esc(isEstimate ? t.estNo : t.invNo)}:</span>
            <strong class="num">${esc(bill.billNo)}</strong>
          </div>
          <div class="meta-row">
            <span class="muted">${esc(t.invDate)}:</span>
            <strong class="num">${esc(formatDisplayDate(bill.billDate))}</strong>
          </div>
          ${
            !isEstimate
              ? `
                <div class="meta-row">
                  <span class="muted">${esc(t.supplyDate)}:</span>
                  <span class="num">${esc(formatDisplayDate(bill.supplyDate))}</span>
                </div>
                <div class="meta-row">
                  <span class="muted">${esc(t.place)}:</span>
                  <span>${esc(bill.placeOfSupply)}</span>
                </div>
              `
              : ''
          }
        </div>
      </div>

      <!-- Customer Band -->
      <div class="customer-band">
        <div class="cust-top">
          <div>
            <span class="cust-label">${esc(t.name)}:</span>
            <strong class="cust-name">${esc(bill.customerName)}</strong>
          </div>
          ${
            bill.customerPhone
              ? `<div><span class="muted">${esc(t.mobile)}:</span> <strong class="num">${esc(bill.customerPhone)}</strong></div>`
              : ''
          }
          ${bill.customerKyc ? `<div><span class="muted">KYC/PAN:</span> <strong>${esc(bill.customerKyc)}</strong></div>` : ''}
        </div>
        ${
          bill.customerAddress
            ? `<div class="cust-addr"><span class="muted">${esc(t.address)}:</span> ${esc(bill.customerAddress)}</div>`
            : ''
        }
      </div>

      <!-- Items Table Area (flex: 1 stretches cleanly to fill single page!) -->
      <div class="table-area">
        <table class="items-table">
          <thead>
            <tr>
              <th class="col-sno">${esc(t.sno)}</th>
              <th class="col-desc">${esc(t.desc)}</th>
              <th class="col-hsn">${esc(t.hsn)}</th>
              <th class="col-qty">${esc(t.qty)}</th>
              <th class="col-rate">${esc(t.rate)}</th>
              <th class="col-per">${esc(t.per)}</th>
              <th class="col-amt">${esc(t.amt)}</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr class="spacer-row">
              <td></td><td></td><td></td><td></td><td></td><td></td><td></td>
            </tr>
          </tbody>
        </table>
      </div>

      ${oldGoldHtml}

      <!-- Lower Split Footer -->
      <div class="footer-split">
        <div class="footer-left">
          <div class="words-box">
            <div class="words-label">${esc(t.inWords)}</div>
            <div class="words-val">${esc(wordsText)}</div>
          </div>

          <div class="bank-qr-row">
            <div class="bank-info">
              ${bankHtml}
              <div class="pay-badge">${esc(bill.paymentSummary)}</div>
            </div>
            ${
              qrDataUrl
                ? `
                  <div class="qr-box">
                    <img src="${qrDataUrl}" alt="UPI QR" />
                    <span>${esc(t.scanPay)}</span>
                  </div>
                `
                : ''
            }
          </div>

          <div class="terms-box">
            <div class="terms-title">${esc(t.termsTitle)}:</div>
            ${termsList}
          </div>
        </div>

        <div class="footer-right">
          <div class="totals-list">
            <div class="tot-row">
              <span>${esc(t.itemsTotal)}</span>
              <strong class="num">${esc(formatPaise(bill.itemsSubtotalPaise))}</strong>
            </div>
            ${
              bill.billOtherChargePaise > 0
                ? `<div class="tot-row"><span>${esc(t.making)}</span><span class="num">${esc(formatPaise(bill.billOtherChargePaise))}</span></div>`
                : ''
            }
            ${
              bill.discountPaise > 0
                ? `<div class="tot-row"><span>${esc(t.discount)}</span><span class="num">− ${esc(formatPaise(bill.discountPaise))}</span></div>`
                : ''
            }
            ${
              !isEstimate
                ? `<div class="tot-row tot-tint"><strong>${esc(t.taxable)}</strong><strong class="num">${esc(formatPaise(bill.taxablePaise))}</strong></div>`
                : ''
            }
            ${
              bill.cgstPaise > 0
                ? `<div class="tot-row"><span>CGST @ ${(bill.cgstBp / 100).toFixed(1)}%</span><span class="num">${esc(formatPaise(bill.cgstPaise))}</span></div>`
                : ''
            }
            ${
              bill.sgstPaise > 0
                ? `<div class="tot-row"><span>SGST @ ${(bill.sgstBp / 100).toFixed(1)}%</span><span class="num">${esc(formatPaise(bill.sgstPaise))}</span></div>`
                : ''
            }
            ${
              bill.igstPaise > 0
                ? `<div class="tot-row"><span>IGST @ ${(bill.igstBp / 100).toFixed(1)}%</span><span class="num">${esc(formatPaise(bill.igstPaise))}</span></div>`
                : ''
            }
            ${
              bill.roundOffPaise !== 0
                ? `<div class="tot-row"><span>${esc(t.roundOff)}</span><span class="num">${bill.roundOffPaise > 0 ? '+' : ''}${esc(formatPaise(bill.roundOffPaise))}</span></div>`
                : ''
            }
            ${
              bill.oldGoldTotalPaise > 0
                ? `<div class="tot-row"><span>${esc(t.oldGold)}</span><span class="num">− ${esc(formatPaise(bill.oldGoldTotalPaise))}</span></div>`
                : ''
            }
            <div class="tot-grand">
              <span>${esc(finalLabel)}</span>
              <span class="num grand-amt">₹ ${esc(formatPaise(bill.netPayablePaise))}</span>
            </div>
          </div>

          <div class="sign-box">
            <div class="sign-for">${esc(t.signFor)} ${esc(shop.shopName)}</div>
            ${
              shop.signatureMode === 'digital' && shop.signatureDataUrl
                ? `<div class="sign-img-wrap"><img src="${shop.signatureDataUrl}" alt="Signature" /></div>`
                : `<div class="sign-space"></div>`
            }
            <div class="sign-line">${esc(t.authSign)}</div>
          </div>
        </div>
      </div>
    </section>
  `;
}

/**
 * Generates a 100% isolated, print-safe standalone HTML document with exact physical millimeter dimensions
 * for A4 Full (1 page), A5 Portrait (1 page), and 2-on-A4 Original+Duplicate (1 page).
 */
export function buildStandaloneInvoiceHtml(opts: RenderInvoiceHtmlOptions): string {
  const { paperSize, theme, lang, bill } = opts;
  const t = LABELS[lang];

  const isGold = theme === 'gold';
  const palette = isGold
    ? {
        accent: '#9e7320',
        accentDark: '#6b4a0d',
        border: '#d6bf8d',
        borderStrong: '#b5892e',
        tint: '#fbf7ee',
        tintDeep: '#f3e8ce',
        badgeBg: '#8a6216',
        logoFilter: 'none',
      }
    : {
        accent: '#1a1a1a',
        accentDark: '#000000',
        border: '#8c8c8c',
        borderStrong: '#111111',
        tint: '#f5f5f5',
        tintDeep: '#e8e8e8',
        badgeBg: '#111111',
        logoFilter: 'grayscale(100%) contrast(155%) brightness(0.75)',
      };

  // Exact paper dimensions with safe margin cushion so browsers NEVER spill blank page 2/3!
  const pageRule =
    paperSize === 'a5'
      ? '@page { size: A5 portrait; margin: 6mm; }'
      : paperSize === 'a4_2up'
        ? '@page { size: A4 portrait; margin: 7mm; }'
        : '@page { size: A4 portrait; margin: 10mm; }';

  const sizing =
    paperSize === 'a5'
      ? {
          pageW: '136mm',
          boxHeightRule: 'min-height: 188mm;',
          baseFont: '9.5px',
          xsFont: '8.5px',
          shopTitle: '14.5px',
          logoCol: '56px',
          logoH: '52px',
          metaCol: '156px',
          qrSize: '46px',
          pad: '6px',
          signH: '26px',
          grandAmt: '13px',
        }
      : paperSize === 'a4_2up'
        ? {
            pageW: '196mm',
            boxHeightRule: 'height: 132mm; max-height: 132mm; overflow: hidden;',
            baseFont: '9.5px',
            xsFont: '8.5px',
            shopTitle: '14px',
            logoCol: '56px',
            logoH: '48px',
            metaCol: '192px',
            qrSize: '42px',
            pad: '5px',
            signH: '20px',
            grandAmt: '12.5px',
          }
        : {
            pageW: '190mm',
            boxHeightRule: 'min-height: 266mm;',
            baseFont: '12px',
            xsFont: '10.5px',
            shopTitle: '19px',
            logoCol: '78px',
            logoH: '72px',
            metaCol: '228px',
            qrSize: '60px',
            pad: '9px',
            signH: '36px',
            grandAmt: '15.5px',
          };

  const bodyHtml =
    paperSize === 'a4_2up'
      ? `
        <div class="sheet sheet-2up">
          ${renderSingleCopyHtml(opts, t.origTag)}
          <div class="cut-line"><span>✂ Cut Here — Duplicate Copy Below</span></div>
          ${renderSingleCopyHtml(opts, t.dupTag)}
        </div>
      `
      : `
        <div class="sheet">
          ${renderSingleCopyHtml(opts, t.origTag)}
        </div>
      `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(bill.billNo)} - ${esc(bill.snapshot.shop.shopName)}</title>
  <style>
    ${pageRule}

    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #1b1916;
      font-family: 'Segoe UI', 'Nirmala UI', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif;
      font-size: ${sizing.baseFont};
      line-height: 1.35;
    }

    .sheet {
      width: ${sizing.pageW};
      margin: 0 auto;
      background: #ffffff;
    }

    @media screen {
      body {
        padding: ${paperSize === 'a5' ? '6mm' : paperSize === 'a4_2up' ? '7mm' : '10mm'};
      }
    }

    @media print {
      html, body {
        width: 100%;
        height: auto;
        margin: 0 !important;
        padding: 0 !important;
      }
      .sheet {
        width: 100%;
        margin: 0 !important;
      }
    }

    .invoice-box {
      position: relative;
      width: 100%;
      ${sizing.boxHeightRule}
      border: 1.8px solid ${palette.borderStrong};
      display: flex;
      flex-direction: column;
      background: #ffffff;
      overflow: hidden;
    }

    .cut-line {
      height: 8mm;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    }
    .cut-line::before {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      top: 50%;
      border-top: 1px dashed #999999;
    }
    .cut-line span {
      position: relative;
      background: #ffffff;
      padding: 0 10px;
      font-size: 9px;
      color: #666666;
    }

    .watermark {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      opacity: ${isGold ? '0.055' : '0.04'};
      z-index: 0;
    }
    .watermark img {
      width: ${paperSize === 'a4' ? '230px' : paperSize === 'a4_2up' ? '118px' : '155px'};
      height: auto;
      object-fit: contain;
      filter: ${palette.logoFilter};
    }

    .cancelled-stamp {
      position: absolute;
      inset: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    .cancelled-stamp span {
      border: 4px solid #dc2626;
      color: #dc2626;
      font-size: 28px;
      font-weight: 900;
      letter-spacing: 5px;
      padding: 6px 20px;
      transform: rotate(-14deg);
      background: rgba(255, 255, 255, 0.85);
    }

    .top-strip {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px ${sizing.pad};
      background: ${palette.tintDeep};
      border-bottom: 1px solid ${palette.border};
      font-size: ${sizing.xsFont};
      line-height: 1.3;
    }
    .top-left, .top-right {
      flex: 1;
      color: #333333;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .top-right {
      text-align: right;
    }
    .top-badge {
      background: ${palette.badgeBg};
      color: #ffffff;
      font-weight: 700;
      letter-spacing: 0.5px;
      padding: 3px 11px;
      border-radius: 2px;
      white-space: nowrap;
      line-height: 1.25;
    }

    .header-band {
      position: relative;
      z-index: 2;
      display: grid;
      grid-template-columns: ${sizing.logoCol} minmax(0, 1fr) ${sizing.metaCol};
      gap: 8px;
      align-items: center;
      padding: ${sizing.pad};
      border-bottom: 1px solid ${palette.border};
    }
    .logo-cell {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .shop-logo {
      max-height: ${sizing.logoH};
      max-width: 100%;
      object-fit: contain;
      filter: ${palette.logoFilter};
    }
    .shop-title-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .shop-name {
      margin: 0;
      font-size: ${sizing.shopTitle};
      font-weight: 800;
      color: ${palette.accentDark};
      line-height: 1.15;
    }
    .shop-sub-pill {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 1px 5px;
      border: 1px solid ${palette.border};
      background: ${palette.tint};
      color: ${palette.accentDark};
      border-radius: 2px;
    }
    .shop-addr {
      font-weight: 600;
      color: #222222;
      margin-top: 2px;
    }
    .shop-meta {
      font-size: ${sizing.xsFont};
      color: #555555;
      margin-top: 1px;
    }

    .meta-box {
      border: 1px solid ${palette.border};
      background: ${palette.tint};
      border-radius: 2px;
      padding: 5px 7px;
      font-size: ${sizing.xsFont};
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      margin-bottom: 2px;
    }
    .meta-row strong,
    .meta-row span:last-child {
      text-align: right;
    }
    .meta-row .num {
      white-space: nowrap;
    }
    .meta-row:last-child { margin-bottom: 0; }

    .customer-band {
      position: relative;
      z-index: 2;
      padding: 5px ${sizing.pad};
      border-bottom: 1px solid ${palette.border};
      background: rgba(255, 255, 255, 0.85);
    }
    .cust-top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px 14px;
    }
    .cust-label {
      font-size: ${sizing.xsFont};
      font-weight: 700;
      text-transform: uppercase;
      color: ${palette.accent};
      margin-right: 4px;
    }
    .cust-name {
      font-size: calc(${sizing.baseFont} + 1px);
      color: #111111;
    }
    .cust-addr {
      font-size: ${sizing.xsFont};
      color: #333333;
      margin-top: 2px;
    }

    .table-area {
      position: relative;
      z-index: 2;
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
    }
    .items-table {
      width: 100%;
      height: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .items-table thead {
      display: table-header-group;
    }
    .items-table th {
      background: ${palette.tintDeep};
      color: ${palette.accentDark};
      font-size: ${sizing.xsFont};
      font-weight: 700;
      padding: 5px 5px;
      border-bottom: 1px solid ${palette.border};
      border-right: 1px solid ${palette.border};
    }
    .items-table td {
      padding: 6px 5px;
      vertical-align: top;
      border-right: 1px solid ${palette.border};
      border-bottom: 1px dashed ${palette.border};
    }
    .items-table tr.spacer-row {
      height: 100%;
    }
    .items-table tr.spacer-row td {
      padding: 0;
      border-bottom: none;
    }
    .items-table tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .items-table th:last-child, .items-table td:last-child {
      border-right: none;
    }
    .items-table tbody tr:last-child td {
      border-bottom: none;
    }
    .col-sno { width: 6%; text-align: center; }
    .col-desc { width: 34%; text-align: left; }
    .col-hsn { width: 9%; text-align: center; }
    .col-qty { width: 13%; text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
    .col-rate { width: 13%; text-align: right; font-variant-numeric: tabular-nums; }
    .col-per { width: 9%; text-align: center; }
    .col-amt { width: 16%; text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }

    .item-title { font-weight: 700; color: #161412; }
    .item-sub { font-size: ${sizing.xsFont}; color: #555555; margin-top: 2px; }

    .old-gold-box {
      position: relative;
      z-index: 2;
      border-top: 1px solid ${palette.border};
      background: ${palette.tint};
      padding: 4px ${sizing.pad};
      font-size: ${sizing.xsFont};
    }
    .old-gold-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }
    .old-gold-val {
      font-weight: 700;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }

    .footer-split {
      position: relative;
      z-index: 2;
      display: grid;
      grid-template-columns: 58% 42%;
      border-top: 1.6px solid ${palette.borderStrong};
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .footer-left {
      border-right: 1px solid ${palette.border};
      padding: ${sizing.pad};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 6px;
    }
    .words-box {
      background: ${palette.tint};
      border: 1px solid ${palette.border};
      border-radius: 2px;
      padding: 4px 6px;
    }
    .words-label {
      font-size: ${sizing.xsFont};
      font-weight: 700;
      text-transform: uppercase;
      color: ${palette.accent};
    }
    .words-val {
      font-weight: 700;
      color: #161412;
      margin-top: 1px;
    }

    .bank-qr-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
      font-size: ${sizing.xsFont};
    }
    .bank-title {
      font-weight: 700;
      text-transform: uppercase;
      color: ${palette.accentDark};
      margin-bottom: 2px;
    }
    .pay-badge {
      display: inline-block;
      margin-top: 4px;
      padding: 2px 6px;
      border: 1px solid ${palette.border};
      background: ${palette.tint};
      font-weight: 700;
      border-radius: 2px;
    }
    .qr-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      flex-shrink: 0;
    }
    .qr-box img {
      width: ${sizing.qrSize};
      height: ${sizing.qrSize};
      border: 1px solid #cccccc;
      background: #ffffff;
      display: block;
    }
    .qr-box span {
      font-size: 8px;
      font-weight: 700;
      color: #444444;
      margin-top: 2px;
    }

    .terms-box {
      border-top: 1px dashed ${palette.border};
      padding-top: 4px;
      font-size: 8.5px;
      color: #555555;
      line-height: 1.3;
    }
    .terms-title {
      font-weight: 700;
      color: #222222;
    }

    .footer-right {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .tot-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 3.5px 7px;
      border-bottom: 1px solid #ececec;
    }
    .tot-tint {
      background: ${palette.tint};
    }
    .tot-grand {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 5px 7px;
      background: ${palette.tintDeep};
      border-top: 1.5px solid ${palette.borderStrong};
      color: ${palette.accentDark};
      font-weight: 800;
    }
    .grand-amt {
      font-size: ${sizing.grandAmt};
    }

    .sign-box {
      border-top: 1px solid ${palette.border};
      padding: 5px 7px;
      text-align: right;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .sign-for {
      font-size: ${sizing.xsFont};
      font-weight: 700;
      color: #222222;
    }
    .sign-space {
      height: ${sizing.signH};
    }
    .sign-img-wrap {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      height: ${sizing.signH};
      margin: 2px 0;
    }
    .sign-img-wrap img {
      max-height: 100%;
      max-width: 130px;
      object-fit: contain;
    }
    .sign-line {
      font-size: ${sizing.xsFont};
      font-weight: 600;
      color: #444444;
      border-top: 1px dotted #888888;
      padding-top: 2px;
      display: inline-block;
      margin-left: auto;
    }

    .muted { color: #5c5c5c; }
    .num { font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}
