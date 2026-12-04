import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { MessageCircle, Printer, X } from 'lucide-react';
import type { AppLang, BillRecord, PaperSize, PrintTheme } from '@/types/models';
import { formatMg, formatRupees } from '@/lib/calc';
import { buildStandaloneInvoiceHtml } from '@/lib/invoiceHtml';
import { openExternalLink } from '@/lib/platform';
import { useAppStore } from '@/store/useAppStore';
import shopLogoUrl from '@/assets/deep-jewellers-logo.png';

interface InvoicePreviewModalProps {
  bill: BillRecord | null;
  onClose: () => void;
}

// Cache logo as data URL once so srcDoc iframe & print NEVER depend on relative paths
let cachedLogoDataUrl: string | null = null;

async function getLogoDataUrl(): Promise<string> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const resp = await fetch(shopLogoUrl);
    const blob = await resp.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return new URL(shopLogoUrl, window.location.origin).href;
  }
}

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
  const [logoSrc, setLogoSrc] = useState<string>(cachedLogoDataUrl || '');
  const [stageWidth, setStageWidth] = useState<number>(820);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void getLogoDataUrl().then(setLogoSrc);
  }, []);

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

    QRCode.toDataURL(upiUrl, { width: 140, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [bill]);

  // Measure preview stage width so paper scales smoothly on mobile / narrow laptops
  useEffect(() => {
    const updateWidth = () => {
      if (stageRef.current) {
        setStageWidth(stageRef.current.clientWidth);
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [bill]);

  const invoiceHtml = useMemo(() => {
    if (!bill) return '';
    return buildStandaloneInvoiceHtml({
      bill,
      paperSize,
      theme,
      lang,
      logoSrc,
      qrDataUrl,
      showWatermark: shopProfile.showWatermark,
      showCopyTag: shopProfile.showCopyTag,
    });
  }, [bill, paperSize, theme, lang, logoSrc, qrDataUrl, shopProfile.showWatermark, shopProfile.showCopyTag]);

  const handlePrint = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame || !frame.contentWindow) return;
    frame.contentWindow.focus();
    frame.contentWindow.print();
  }, []);

  // Intercept Ctrl+P while preview modal is open so it prints ONLY the clean invoice iframe!
  useEffect(() => {
    if (!bill) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePrint();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bill, handlePrint, onClose]);

  if (!bill) return null;

  const shop = bill.snapshot.shop;
  const isEstimate = bill.billType === 'estimate';

  // Exact 96-DPI physical sheet dimensions for 100% WYSIWYG screen preview
  // A4: 210mm x 297mm -> ~794px x 1123px | A5: 148mm x 210mm -> ~559px x 794px
  const nativeW = paperSize === 'a5' ? 559 : 794;
  const nativeH = paperSize === 'a5' ? 794 : 1123;
  const availableW = Math.max(280, stageWidth - 16);
  const scale = Math.min(1, availableW / nativeW);
  const scaledW = Math.round(nativeW * scale);
  const scaledH = Math.round(nativeH * scale);

  const handleWhatsAppShare = async () => {
    const cleanPhone = bill.customerPhone.replace(/\D/g, '');
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const itemsText = bill.items
      .map(
        (i, idx) =>
          `${idx + 1}. ${i.description} (${
            i.rateUnit === 'pcs' ? `${i.pcsCount} Pcs` : `${formatMg(i.netMg)} gm`
          }) - ${formatRupees(i.lineTotalPaise)}`
      )
      .join('\n');
    const msg = [
      `🙏 नमस्ते ${bill.customerName} जी,`,
      `*${shop.shopName}* से आपका ${isEstimate ? 'Estimate' : 'Tax Invoice'} विवरण:`,
      `• Bill No: *${bill.billNo}* (${formatDisplayDate(bill.billDate)})`,
      itemsText,
      bill.oldGoldTotalPaise > 0 ? `• Old Gold Exchange: −${formatRupees(bill.oldGoldTotalPaise)}` : '',
      `• *Total Amount: ${formatRupees(bill.netPayablePaise)}*`,
      bill.balancePaise > 0
        ? `• Paid: ${formatRupees(bill.paidPaise)} | Balance Udhaar: ${formatRupees(bill.balancePaise)}`
        : `• Status: Paid ✓`,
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

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] overflow-y-auto flex flex-col items-center p-2 sm:p-4 no-print">
      {/* Action Toolbar */}
      <div className="w-full max-w-4xl bg-white border border-[#E7DEC8] rounded-2xl p-3 mb-3 shadow-xl flex flex-wrap items-center justify-between gap-2.5 sticky top-0 z-10">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Paper Size: A4 Full FIRST */}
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

          {/* Printer Color Mode */}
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

          {/* 3 Language Modes */}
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
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Exact WYSIWYG Paper Preview Stage */}
      <div ref={stageRef} className="w-full max-w-4xl flex flex-col items-center pb-6">
        <div
          className="bg-white shadow-2xl rounded-sm overflow-hidden border border-neutral-300"
          style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
        >
          <iframe
            ref={iframeRef}
            title={`Invoice ${bill.billNo}`}
            srcDoc={invoiceHtml}
            className="border-0 bg-white block"
            style={{
              width: `${nativeW}px`,
              height: `${nativeH}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          />
        </div>
        <p className="text-[11px] text-neutral-200 mt-2.5 text-center">
          Exact 1-Page Print Layout ({paperSize === 'a4' ? 'A4 Portrait • 210×297 mm' : paperSize === 'a5' ? 'A5 Portrait • 148×210 mm' : '2-on-A4 Original + Duplicate • 210×297 mm'}) — Print dialog me Margins: Default &amp; Background Graphics: ON rakhein.
        </p>
      </div>
    </div>
  );
};
