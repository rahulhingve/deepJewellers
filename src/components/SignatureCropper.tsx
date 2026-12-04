import React, { useEffect, useRef, useState } from 'react';
import { Check, Crop, PenTool, Sparkles, Trash2, Upload } from 'lucide-react';

interface SignatureCropperProps {
  mode: 'manual' | 'digital';
  signatureDataUrl: string;
  onChange: (next: { signatureMode: 'manual' | 'digital'; signatureDataUrl: string }) => void;
}

export const SignatureCropper: React.FC<SignatureCropperProps> = ({
  mode,
  signatureDataUrl,
  onChange,
}) => {
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [imgObj, setImgObj] = useState<HTMLImageElement | null>(null);

  // Crop rectangle in normalized 0..100 percentages
  const [cropX, setCropX] = useState(10);
  const [cropY, setCropY] = useState(20);
  const [cropW, setCropW] = useState(80);
  const [cropH, setCropH] = useState(60);
  const [cleanPaper, setCleanPaper] = useState(true);
  const [threshold, setThreshold] = useState(205);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || '');
      setRawImageSrc(src);
      const image = new Image();
      image.onload = () => {
        setImgObj(image);
        setCropX(8);
        setCropY(15);
        setCropW(84);
        setCropH(70);
      };
      image.src = src;
    };
    reader.readAsDataURL(file);
  };

  // Render cropped + background-cleaned signature preview on canvas
  useEffect(() => {
    if (!imgObj || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sx = Math.round((cropX / 100) * imgObj.naturalWidth);
    const sy = Math.round((cropY / 100) * imgObj.naturalHeight);
    const sw = Math.max(10, Math.round((cropW / 100) * imgObj.naturalWidth));
    const sh = Math.max(10, Math.round((cropH / 100) * imgObj.naturalHeight));

    const maxOutW = 480;
    const scale = Math.min(1, maxOutW / sw);
    canvas.width = Math.max(60, Math.round(sw * scale));
    canvas.height = Math.max(30, Math.round(sh * scale));

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(imgObj, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    if (cleanPaper) {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum >= threshold) {
          d[i + 3] = 0; // Transparent white paper background!
        } else {
          // Darken ink slightly for razor-sharp print
          d[i] = Math.max(0, Math.round(d[i] * 0.85));
          d[i + 1] = Math.max(0, Math.round(d[i + 1] * 0.85));
          d[i + 2] = Math.max(0, Math.round(d[i + 2] * 0.85));
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
  }, [imgObj, cropX, cropY, cropW, cropH, cleanPaper, threshold]);

  const applyCroppedSignature = () => {
    if (!previewCanvasRef.current) return;
    const dataUrl = previewCanvasRef.current.toDataURL('image/png');
    onChange({ signatureMode: 'digital', signatureDataUrl: dataUrl });
    setRawImageSrc(null);
    setImgObj(null);
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onChange({ signatureMode: 'manual', signatureDataUrl })}
          className={`p-3.5 rounded-xl border text-left transition ${
            mode === 'manual'
              ? 'border-[#9E7320] bg-[#FBF5E6] ring-1 ring-[#9E7320]'
              : 'border-[#E7DEC8] bg-white hover:bg-[#FAF8F4]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm text-[#1E1B18]">
            <PenTool className="w-4 h-4 text-[#9E7320]" />
            Manual Signature (Pen se Sign)
          </div>
          <p className="text-xs text-neutral-600 mt-1">
            Bill print hone ke baad owner khud pen se sign karenge (khali jagah chhootegi).
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChange({ signatureMode: 'digital', signatureDataUrl })}
          className={`p-3.5 rounded-xl border text-left transition ${
            mode === 'digital'
              ? 'border-[#9E7320] bg-[#FBF5E6] ring-1 ring-[#9E7320]'
              : 'border-[#E7DEC8] bg-white hover:bg-[#FAF8F4]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm text-[#1E1B18]">
            <Crop className="w-4 h-4 text-[#9E7320]" />
            Digital Signature (Auto-Print)
          </div>
          <p className="text-xs text-neutral-600 mt-1">
            White paper par sign ki photo upload &amp; crop karein — har PDF par apne aap lagega.
          </p>
        </button>
      </div>

      {/* Digital Upload & Crop Studio */}
      {mode === 'digital' && (
        <div className="p-4 rounded-xl border border-[#E7DEC8] bg-[#FAF8F4] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-[#1E1B18]">Signature Photo Upload &amp; Crop</h4>
              <p className="text-xs text-neutral-600">
                Saaf white kagaz par blue/black pen se sign karke photo upload karein.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[#9E7320] hover:bg-[#825D15] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Sign Photo
              </button>
              {signatureDataUrl && (
                <button
                  type="button"
                  onClick={() => onChange({ signatureMode: 'digital', signatureDataUrl: '' })}
                  className="px-3 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>

          {/* Interactive Cropper */}
          {rawImageSrc && imgObj && (
            <div className="bg-white border border-[#DFD4B8] rounded-xl p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {/* Original with visual crop frame */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-neutral-700">1. Crop Area Adjust Karein</div>
                  <div className="relative w-full overflow-hidden rounded-lg border border-neutral-300 bg-neutral-100 select-none">
                    <img src={rawImageSrc} alt="Raw signature" className="w-full h-auto block" />
                    <div
                      className="absolute border-2 border-[#9E7320] bg-[#9E7320]/10 pointer-events-none"
                      style={{
                        left: `${cropX}%`,
                        top: `${cropY}%`,
                        width: `${cropW}%`,
                        height: `${cropH}%`,
                        boxShadow: '0 0 0 9999px rgba(0,0,0,0.38)',
                      }}
                    />
                  </div>
                </div>

                {/* Live Cropped & Cleaned Stamp Preview */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-neutral-700">2. Bill Par Aisa Dikhega (Live Preview)</div>
                  <div className="rounded-lg border border-dashed border-[#C7B489] bg-white p-4 flex flex-col items-end justify-center min-h-[120px]">
                    <span className="text-[11px] font-bold text-neutral-800">For M/s. Deep Jewellers</span>
                    <canvas ref={previewCanvasRef} className="max-h-16 max-w-full my-1 object-contain" />
                    <span className="text-[11px] text-neutral-600 border-t border-dotted border-neutral-400 pt-0.5">
                      Authorised Signatory
                    </span>
                  </div>

                  {/* Sliders */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <label className="space-y-1">
                      <span className="text-neutral-600 flex justify-between">
                        <span>Left (X)</span>
                        <span>{cropX}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, 95 - cropW)}
                        value={cropX}
                        onChange={(e) => setCropX(Number(e.target.value))}
                        className="w-full accent-[#9E7320]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 flex justify-between">
                        <span>Top (Y)</span>
                        <span>{cropY}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, 95 - cropH)}
                        value={cropY}
                        onChange={(e) => setCropY(Number(e.target.value))}
                        className="w-full accent-[#9E7320]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 flex justify-between">
                        <span>Width</span>
                        <span>{cropW}%</span>
                      </span>
                      <input
                        type="range"
                        min={15}
                        max={100 - cropX}
                        value={cropW}
                        onChange={(e) => setCropW(Number(e.target.value))}
                        className="w-full accent-[#9E7320]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-neutral-600 flex justify-between">
                        <span>Height</span>
                        <span>{cropH}%</span>
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={100 - cropY}
                        value={cropH}
                        onChange={(e) => setCropH(Number(e.target.value))}
                        className="w-full accent-[#9E7320]"
                      />
                    </label>
                  </div>

                  <div className="pt-1 border-t border-neutral-100 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cleanPaper}
                        onChange={(e) => setCleanPaper(e.target.checked)}
                        className="accent-[#9E7320]"
                      />
                      <Sparkles className="w-3.5 h-3.5 text-[#9E7320]" />
                      White Paper Background Auto-Clean (Transparent Ink)
                    </label>
                    {cleanPaper && (
                      <label className="block text-xs text-neutral-600">
                        Clean Sensitivity ({threshold}):
                        <input
                          type="range"
                          min={120}
                          max={245}
                          value={threshold}
                          onChange={(e) => setThreshold(Number(e.target.value))}
                          className="w-full accent-[#9E7320] mt-1"
                        />
                      </label>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRawImageSrc(null);
                        setImgObj(null);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-neutral-200 text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={applyCroppedSignature}
                      className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Apply Cropped Signature
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Current Saved Signature Preview */}
          {!rawImageSrc && (
            <div className="bg-white border border-[#E7DEC8] rounded-xl p-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-neutral-700">Saved Digital Signature</div>
                <div className="text-[11px] text-neutral-500">
                  {signatureDataUrl
                    ? 'Active — har naye bill par print hoga.'
                    : 'Abhi koi signature upload nahi hai — upar button se upload karein.'}
                </div>
              </div>
              {signatureDataUrl && (
                <div className="border border-dashed border-neutral-300 rounded-lg px-3 py-1.5 bg-white">
                  <img src={signatureDataUrl} alt="Saved Signature" className="h-12 max-w-[160px] object-contain" />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
