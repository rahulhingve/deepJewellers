import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Loader2, MessageCircle, Printer, X } from 'lucide-react';
import type { AppLang, BillRecord, PaperSize, PrintTheme } from '@/types/models';
import { buildStandaloneInvoiceHtml } from '@/lib/invoiceHtml';
import { generateInvoicePdfBytes, sanitizeBillFileName } from '@/lib/pdfGenerator';
import { hasAndroidBridge, saveBinaryToDownloads, sharePdfViaWhatsApp } from '@/lib/platform';
import { useAppStore } from '@/store/useAppStore';
import shopLogoUrl from '@/assets/deep-jewellers-logo.png';

interface InvoicePreviewModalProps {
  bill: BillRecord | null;
  onClose: () => void;
}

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

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({ bill, onClose }) => {
  const shopProfile = useAppStore((s) => s.shopProfile);
  const notify = useAppStore((s) => s.notify);

  const [paperSize, setPaperSize] = useState<PaperSize>(shopProfile.defaultPaperSize || 'a4');
  const [theme, setTheme] = useState<PrintTheme>(shopProfile.defaultPrintTheme || 'gold');
  const [lang, setLang] = useState<AppLang>(shopProfile.defaultInvoiceLang || 'bilingual');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [logoSrc, setLogoSrc] = useState<string>(cachedLogoDataUrl || '');
  const [stageWidth, setStageWidth] = useState<number>(820);
  const [busyAction, setBusyAction] = useState<'pdf' | 'whatsapp' | null>(null);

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

  useEffect(() => {
    const updateWidth = () => {
      if (stageRef.current) setStageWidth(stageRef.current.clientWidth);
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
    if (!bill) return;
    // Android WebView ignores window.print(); use native Android PrintManager bridge!
    if (hasAndroidBridge() && window.AndroidBridge?.printHtml) {
      window.AndroidBridge.printHtml(invoiceHtml, sanitizeBillFileName(bill.billNo));
      return;
    }
    const frame = iframeRef.current;
    if (!frame || !frame.contentWindow) return;
    frame.contentWindow.focus();
    frame.contentWindow.print();
  }, [bill, invoiceHtml]);

  const handleSavePdf = async () => {
    if (!bill || busyAction) return;
    setBusyAction('pdf');
    try {
      const pdfBytes = await generateInvoicePdfBytes(invoiceHtml, paperSize);
      const fileName = sanitizeBillFileName(bill.billNo);
      const res = await saveBinaryToDownloads(fileName, pdfBytes, 'application/pdf', true);
      notify(`PDF saved: ${res.location}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'PDF generation failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleWhatsAppPdf = async () => {
    if (!bill || busyAction) return;
    setBusyAction('whatsapp');
    try {
      const shop = bill.snapshot.shop;
      const isEstimate = bill.billType === 'estimate';
      const pdfBytes = await generateInvoicePdfBytes(invoiceHtml, paperSize);
      const fileName = sanitizeBillFileName(bill.billNo);

      // Clean, warm, short greeting ONLY (no ugly amount/item text dump!)
      const greeting = `नमस्ते ${bill.customerName} जी 🙏\n${shop.shopName} की ओर से आपका ${
        isEstimate ? 'अनुमान पत्र (Estimate)' : 'बिल (Invoice)'
      } (${bill.billNo}) संलग्न है।\nधन्यवाद!`;

      const result = await sharePdfViaWhatsApp({
        pdfBytes,
        fileName,
        phone: bill.customerPhone,
        greeting,
      });

      if (result.mode === 'windows_saved' || result.mode === 'web_fallback') {
        notify(`PDF saved in Downloads/DeepJewellers (${fileName}) — attach it in WhatsApp.`, 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'WhatsApp PDF share failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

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

  const nativeW = paperSize === 'a5' ? 559 : 794;
  const nativeH = paperSize === 'a5' ? 794 : 1123;
  const availableW = Math.max(280, stageWidth - 12);
  const scale = Math.min(1, availableW / nativeW);
  const scaledW = Math.round(nativeW * scale);
  const scaledH = Math.round(nativeH * scale);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] overflow-y-auto flex flex-col items-center p-2 sm:p-4 no-print">
      {/* Compact Responsive Action Bar */}
      <div className="w-full max-w-4xl bg-white border border-[#E5DCC5] rounded-xl p-2.5 sm:p-3 mb-3 shadow-xl space-y-2.5 sticky top-0 z-10">
        {/* Row 1: Primary Actions + Close */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-[#1A1714] truncate">
            {bill.billNo} <span className="text-[#736A5B] font-normal">• {bill.customerName}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleWhatsAppPdf}
              className="h-9 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-xs font-medium flex items-center gap-1.5"
            >
              {busyAction === 'whatsapp' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />}
              WhatsApp PDF
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSavePdf}
              className="h-9 px-3 rounded-lg border border-[#DDD2B8] bg-white hover:bg-[#FAF6EC] disabled:opacity-60 text-[#2A241C] text-xs font-medium flex items-center gap-1.5"
            >
              {busyAction === 'pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Save PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="h-9 px-3.5 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-lg border border-[#E5DCC5] hover:bg-[#F8F5EE] text-[#5C5446] flex items-center justify-center"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Row 2: Format / Theme / Language Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F0E9D8] text-xs">
          <div className="flex rounded-lg border border-[#E5DCC5] p-0.5 bg-[#F8F5EE]">
            {(['a4', 'a5', 'a4_2up'] as PaperSize[]).map((ps) => (
              <button
                key={ps}
                type="button"
                onClick={() => setPaperSize(ps)}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  paperSize === ps ? 'bg-[#946B1B] text-white' : 'text-[#5C5446] hover:text-[#1A1714]'
                }`}
              >
                {ps === 'a4' ? 'A4' : ps === 'a5' ? 'A5' : '2-on-A4'}
              </button>
            ))}
          </div>

          <div className="flex rounded-lg border border-[#E5DCC5] p-0.5 bg-[#F8F5EE]">
            <button
              type="button"
              onClick={() => setTheme('gold')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                theme === 'gold' ? 'bg-[#946B1B] text-white' : 'text-[#5C5446]'
              }`}
            >
              Gold
            </button>
            <button
              type="button"
              onClick={() => setTheme('bw')}
              className={`px-2.5 py-1 rounded-md font-medium ${
                theme === 'bw' ? 'bg-[#1A1714] text-white' : 'text-[#5C5446]'
              }`}
            >
              B&amp;W
            </button>
          </div>

          <div className="flex rounded-lg border border-[#E5DCC5] p-0.5 bg-[#F8F5EE]">
            {(
              [
                { id: 'en', label: 'EN' },
                { id: 'hi', label: 'हिन्दी' },
                { id: 'bilingual', label: 'EN + हिं' },
              ] as { id: AppLang; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLang(opt.id)}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  lang === opt.id ? 'bg-[#946B1B] text-white' : 'text-[#5C5446] hover:text-[#1A1714]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Exact WYSIWYG Paper Preview */}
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
      </div>
    </div>
  );
};
