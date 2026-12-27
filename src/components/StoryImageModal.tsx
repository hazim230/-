import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, Loader2, Share2, X } from 'lucide-react';
import {
  buildAvailableText,
  copyTextToClipboard,
  renderStoryCanvas,
  type StoryOptions,
  type StoryTheme,
} from '../lib/shareUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';

export const StoryImageModal: React.FC<{
  open: boolean;
  product: Product | null;
  settings: AppSettings;
  onClose: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, product, settings, onClose, onNotify }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [theme, setTheme] = useState<StoryTheme>('beige');
  const [showPrice, setShowPrice] = useState(true);
  const [showQuantities, setShowQuantities] = useState(true);
  const [showSpecs, setShowSpecs] = useState(true);
  const [showCode, setShowCode] = useState(false);
  const [footerNote, setFooterNote] = useState('للطلب والاستفسار تواصل معنا');

  useEffect(() => {
    if (!open || !product || !canvasRef.current) return;
    let cancelled = false;
    setRendering(true);
    const options: StoryOptions = {
      theme,
      showPrice,
      showQuantities,
      showSpecs,
      showCode,
      footerNote,
    };
    renderStoryCanvas(canvasRef.current, product, settings, options)
      .catch(() => {
        if (!cancelled) onNotify('error', 'تعذر إنشاء صورة الستوري.');
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, product, settings, theme, showPrice, showQuantities, showSpecs, showCode, footerNote, onNotify]);

  if (!open || !product) return null;

  const getBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      canvasRef.current?.toBlob((blob) => resolve(blob), 'image/png', 1);
    });

  const handleDownload = async () => {
    const blob = await getBlob();
    if (!blob) {
      onNotify('error', 'تعذر حفظ الصورة.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = product.code || 'product';
    a.download = `story-${safeName}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('success', 'تم حفظ صورة الستوري بنجاح.');
  };

  const handleNativeShare = async () => {
    const blob = await getBlob();
    if (!blob) {
      onNotify('error', 'تعذر تجهيز الصورة للمشاركة.');
      return;
    }
    const file = new File([blob], `story-${product.code || 'product'}.png`, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
      try {
        await nav.share({
          files: [file],
          title: product.name,
          text: buildAvailableText(product, settings),
        });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    await handleDownload();
  };

  const handleCopyText = async () => {
    const ok = await copyTextToClipboard(buildAvailableText(product, settings));
    onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ قائمة المتوفر.' : 'تعذر النسخ.');
  };

  const themes: Array<{ id: StoryTheme; label: string; swatch: string }> = [
    { id: 'beige', label: 'بيج فاتح', swatch: 'bg-[#EDE6DB] border-[#14213D]/20' },
    { id: 'navy', label: 'كحلي', swatch: 'bg-[#14213D] border-white/20' },
    { id: 'purple', label: 'بنفسجي', swatch: 'bg-[#4C1D95] border-white/20' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4 no-print">
      <div className="flex max-h-[94vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:max-w-3xl sm:rounded-3xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-[#14213D]/8 px-6 py-4">
          <h2 className="font-display text-lg font-bold text-[#14213D]">إنشاء صورة للستوري (9:16)</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#14213D]/60 hover:bg-[#F6F3EE] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          <div className="grid gap-6 md:grid-cols-[260px_1fr] items-start">
            {/* Live Preview */}
            <div className="relative mx-auto w-full max-w-[260px] overflow-hidden rounded-2xl border border-[#14213D]/12 bg-[#F6F3EE] shadow-sm aspect-[9/16]">
              <canvas ref={canvasRef} className="h-full w-full block object-contain" />
              {rendering && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/55 backdrop-blur-[1px]">
                  <Loader2 className="h-7 w-7 animate-spin text-[#6D28D9]" />
                </div>
              )}
            </div>

            {/* Controls */}
            <div className="space-y-5">
              <div className="space-y-2">
                <p className="text-sm font-bold text-[#14213D]">خلفية الستوري</p>
                <div className="flex flex-wrap items-center gap-2">
                  {themes.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      className={`flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold transition cursor-pointer ${
                        theme === t.id
                          ? 'border-[#6D28D9] bg-[#F3EEFF] text-[#6D28D9]'
                          : 'border-[#14213D]/12 bg-white text-[#14213D]'
                      }`}
                    >
                      <span className={`h-4 w-4 rounded-full border ${t.swatch}`} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-bold text-[#14213D]">محتوى الصورة</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="flex min-h-[44px] items-center gap-2.5 rounded-xl bg-[#F6F3EE] px-3.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPrice}
                      onChange={(e) => setShowPrice(e.target.checked)}
                      className="h-4 w-4 accent-[#6D28D9]"
                    />
                    <span>إظهار سعر البيع</span>
                  </label>
                  <label className="flex min-h-[44px] items-center gap-2.5 rounded-xl bg-[#F6F3EE] px-3.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showQuantities}
                      onChange={(e) => setShowQuantities(e.target.checked)}
                      className="h-4 w-4 accent-[#6D28D9]"
                    />
                    <span>إظهار الكميات المتوفرة</span>
                  </label>
                  <label className="flex min-h-[44px] items-center gap-2.5 rounded-xl bg-[#F6F3EE] px-3.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showSpecs}
                      onChange={(e) => setShowSpecs(e.target.checked)}
                      className="h-4 w-4 accent-[#6D28D9]"
                    />
                    <span>إظهار المواصفات</span>
                  </label>
                  <label className="flex min-h-[44px] items-center gap-2.5 rounded-xl bg-[#F6F3EE] px-3.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCode}
                      onChange={(e) => setShowCode(e.target.checked)}
                      className="h-4 w-4 accent-[#6D28D9]"
                    />
                    <span>إظهار رقم المنتج</span>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-bold text-[#14213D]">عبارة أسفل الستوري</label>
                <input
                  type="text"
                  value={footerNote}
                  onChange={(e) => setFooterNote(e.target.value)}
                  placeholder="للطلب والاستفسار تواصل معنا"
                  className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-3.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap">
                <button
                  type="button"
                  disabled={rendering}
                  onClick={() => void handleDownload()}
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#14213D] px-5 text-sm font-semibold text-white hover:bg-[#1E2F54] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Download className="h-4 w-4" />
                  <span>حفظ الصورة</span>
                </button>
                <button
                  type="button"
                  disabled={rendering}
                  onClick={() => void handleNativeShare()}
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-5 text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="h-4 w-4" />
                  <span>مشاركة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#F6F3EE] px-4 text-sm font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
                >
                  <Copy className="h-4 w-4" />
                  <span>نسخ النص أيضاً</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
