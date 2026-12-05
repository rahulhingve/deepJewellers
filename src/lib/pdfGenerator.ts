import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { PaperSize } from '@/types/models';

/**
 * Converts our exact standalone invoice HTML into a real, razor-sharp 1-page PDF (`Uint8Array`).
 * Renders Hindi Devanagari, golden logo, watermark, UPI QR & signature via the OS text engine
 * so ligatures and matras NEVER break on Windows, Android, or Browser!
 */
export async function generateInvoicePdfBytes(
  standaloneHtml: string,
  paperSize: PaperSize
): Promise<Uint8Array> {
  const isA5 = paperSize === 'a5';
  const pageWidthMm = isA5 ? 148 : 210;
  const pageHeightMm = isA5 ? 210 : 297;
  const renderWidthPx = isA5 ? 559 : 794;
  const renderHeightPx = isA5 ? 794 : 1123;

  // Render inside an isolated offscreen iframe so app CSS never leaks
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = `${renderWidthPx}px`;
  iframe.style.height = `${renderHeightPx}px`;
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    await new Promise<void>((resolve, reject) => {
      iframe.onload = () => resolve();
      iframe.onerror = () => reject(new Error('PDF render frame failed'));
      iframe.srcdoc = standaloneHtml;
    });

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) throw new Error('Unable to access invoice frame');

    // Wait for all images (logo, QR, signature) & fonts to finish decoding
    const imgs = Array.from(doc.images);
    await Promise.all(
      imgs.map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.onload = () => res();
                img.onerror = () => res();
              })
      )
    );
    if (doc.fonts?.ready) {
      await doc.fonts.ready;
    }

    const canvas = await html2canvas(doc.body, {
      scale: 2.2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      width: renderWidthPx,
      height: Math.min(renderHeightPx, Math.max(renderHeightPx, doc.body.scrollHeight)),
      windowWidth: renderWidthPx,
      windowHeight: renderHeightPx,
      logging: false,
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: isA5 ? 'a5' : 'a4',
      compress: true,
    });

    // Fit cleanly inside exact 1-page physical dimensions preserving aspect ratio
    const canvasRatio = canvas.width / canvas.height;
    const pageRatio = pageWidthMm / pageHeightMm;
    let drawW = pageWidthMm;
    let drawH = pageHeightMm;
    if (canvasRatio > pageRatio) {
      drawH = pageWidthMm / canvasRatio;
    } else {
      drawW = pageHeightMm * canvasRatio;
    }
    const offsetX = (pageWidthMm - drawW) / 2;

    pdf.addImage(imgData, 'JPEG', offsetX, 0, drawW, drawH, undefined, 'FAST');
    const arrayBuffer = pdf.output('arraybuffer');
    return new Uint8Array(arrayBuffer);
  } finally {
    document.body.removeChild(iframe);
  }
}

export function sanitizeBillFileName(billNo: string): string {
  const clean = billNo.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return `${clean || 'Deep-Jewellers-Bill'}.pdf`;
}
