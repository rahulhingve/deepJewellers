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
          d[i + 3] = 0;
        } else {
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
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onChange({ signatureMode: 'manual', signatureDataUrl })}
          className={`p-3 rounded-lg border text-left transition ${
            mode === 'manual'
              ? 'border-[#946B1B] bg-[#FAF4E4]'
              : 'border-[#E5DCC5] bg-white hover:bg-[#F8F5EE]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm text-[#1A1714]">
            <PenTool className="w-4 h-4 text-[#946B1B]" />
            Manual Sign
          </div>
          <p className="text-xs text-[#736A5B] mt-0.5">Leaves blank space on printed bills for pen signature.</p>
        </button>

        <button
          type="button"
          onClick={() => onChange({ signatureMode: 'digital', signatureDataUrl })}
          className={`p-3 rounded-lg border text-left transition ${
            mode === 'digital'
              ? 'border-[#946B1B] bg-[#FAF4E4]'
              : 'border-[#E5DCC5] bg-white hover:bg-[#F8F5EE]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold text-sm text-[#1A1714]">
            <Crop className="w-4 h-4 text-[#946B1B]" />
            Digital Signature
          </div>
          <p className="text-xs text-[#736A5B] mt-0.5">Prints your cropped signature automatically on PDFs.</p>
        </button>
      </div>

      {mode === 'digital' && (
        <div className="p-3.5 rounded-lg border border-[#E5DCC5] bg-[#F8F5EE] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5C5446]">Upload a clear signature photo on white paper</span>
            <div className="flex items-center gap-2">
              <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileSelect} className="hidden" />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3 rounded-lg bg-[#946B1B] hover:bg-[#7A5712] text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Photo
              </button>
              {signatureDataUrl && (
                <button
                  type="button"
                  onClick={() => onChange({ signatureMode: 'digital', signatureDataUrl: '' })}
                  className="h-9 px-3 rounded-lg border border-red-200 bg-white text-[#B91C1C] hover:bg-red-50 text-xs font-medium flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>

          {rawImageSrc && imgObj && (
            <div className="bg-white border border-[#DDD2B8] rounded-lg p-3.5 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[#5C5446]">Crop Selection</div>
                  <div className="relative w-full overflow-hidden rounded-lg border border-[#DDD2B8] bg-neutral-100 select-none">
                    <img src={rawImageSrc} alt="Raw signature" className="w-full h-auto block" />
                    <div
                      className="absolute border-2 border-[#946B1B] bg-[#946B1B]/10 pointer-events-none"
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

                <div className="space-y-3">
                  <div className="text-xs font-medium text-[#5C5446]">Invoice Preview</div>
                  <div className="rounded-lg border border-dashed border-[#C7B489] bg-white p-3.5 flex flex-col items-end justify-center min-h-[108px]">
                    <span className="text-xs font-semibold text-[#1A1714]">For M/s. Deep Jewellers</span>
                    <canvas ref={previewCanvasRef} className="max-h-14 max-w-full my-1 object-contain" />
                    <span className="text-xs text-[#736A5B] border-t border-dotted border-neutral-400 pt-0.5">
                      Authorised Signatory
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    {[
                      { label: 'Left', val: cropX, min: 0, max: Math.max(0, 95 - cropW), set: setCropX },
                      { label: 'Top', val: cropY, min: 0, max: Math.max(0, 95 - cropH), set: setCropY },
                      { label: 'Width', val: cropW, min: 15, max: 100 - cropX, set: setCropW },
                      { label: 'Height', val: cropH, min: 10, max: 100 - cropY, set: setCropH },
                    ].map((s) => (
                      <label key={s.label} className="space-y-1">
                        <span className="text-[#5C5446] flex justify-between">
                          <span>{s.label}</span>
                          <span className="tabular-nums">{s.val}%</span>
                        </span>
                        <input
                          type="range"
                          min={s.min}
                          max={s.max}
                          value={s.val}
                          onChange={(e) => s.set(Number(e.target.value))}
                          className="w-full accent-[#946B1B]"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-[#F0E9D8] space-y-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-[#4B4338] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cleanPaper}
                        onChange={(e) => setCleanPaper(e.target.checked)}
                        className="accent-[#946B1B]"
                      />
                      <Sparkles className="w-3.5 h-3.5 text-[#946B1B]" />
                      Remove white paper background
                    </label>
                    {cleanPaper && (
                      <label className="block text-xs text-[#5C5446]">
                        Clean level ({threshold})
                        <input
                          type="range"
                          min={120}
                          max={245}
                          value={threshold}
                          onChange={(e) => setThreshold(Number(e.target.value))}
                          className="w-full accent-[#946B1B] mt-1"
                        />
                      </label>
                    )}
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRawImageSrc(null);
                        setImgObj(null);
                      }}
                      className="h-9 px-3 rounded-lg border border-[#DDD2B8] text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={applyCroppedSignature}
                      className="h-9 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Apply Signature
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!rawImageSrc && signatureDataUrl && (
            <div className="bg-white border border-[#E5DCC5] rounded-lg p-3 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#5C5446]">Saved Signature</span>
              <img src={signatureDataUrl} alt="Saved Signature" className="h-11 max-w-[150px] object-contain" />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
