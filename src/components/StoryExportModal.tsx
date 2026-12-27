import React, { useEffect, useState } from 'react';
import { Copy, Download, Loader2, Share2, X } from 'lucide-react';
import { buildAvailableText, copyTextToClipboard } from '../lib/shareUtils.ts';
import { exportStoryBlob } from '../lib/storyRenderer.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import type { StoryDesignDoc } from '../shared/storyTypes.ts';

export const StoryExportModal: React.FC<{
  open: boolean;
  doc: StoryDesignDoc;
  designName: string;
  product: Product | null;
  settings: AppSettings;
  onClose: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, doc, designName, product, settings, onClose, onNotify }) => {
  const [format, setFormat] = useState<'png' | 'jpeg'>('png');
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sizeText, setSizeText] = useState('');
  const [blob, setBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let createdUrl: string | null = null;
    setBusy(true);
    exportStoryBlob(doc, format, 0.94)
      .then((b) => {
        if (!active || !b) return;
        createdUrl = URL.createObjectURL(b);
        setBlob(b);
        setPreviewUrl(createdUrl);
        setSizeText(`${(b.size / (1024 * 1024)).toFixed(2)} MB`);
      })
      .catch(() => {
        if (active) onNotify('error', 'تعذر تجهيز معاينة الصورة.');
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, doc, format, onNotify]);

  if (!open) return null;

  const safeFileName = `ilia-story-${(designName || product?.code || 'design').replace(/[^\w\u0600-\u06FF-]+/g, '-')}.${format === 'jpeg' ? 'jpg' : 'png'}`;

  const handleDownload = () => {
    if (!blob || !previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = safeFileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onNotify('success', 'تم حفظ صورة الستوري بجودة عالية (1080×1920).');
  };

  const handleShare = async () => {
    if (!blob) return;
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const file = new File([blob], safeFileName, { type: mime });
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
      try {
        await nav.share({
          files: [file],
          title: designName || doc.brandName,
          text: product ? buildAvailableText(product, settings) : doc.brandName,
        });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    handleDownload();
  };

  const handleCopyText = async () => {
    if (!product) return;
    const ok = await copyTextToClipboard(buildAvailableText(product, settings));
    onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ قائمة المتوفر.' : 'تعذر النسخ.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4 no-print">
      <div className="flex max-h-[94vh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:max-w-xl sm:rounded-3xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#6B4249]/10 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#4A3336]">معاينة وتصدير الستوري</h2>
            <p className="text-xs text-[#6B4249]/70">دقة عالية 1080 × 1920 · لن يتم النشر تلقائياً</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B4249]/70 hover:bg-[#FDF5F2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="mx-auto flex w-full max-w-[260px] items-center justify-center rounded-2xl border border-[#6B4249]/12 bg-[#FDF5F2] aspect-[9/16] overflow-hidden shadow-md">
            {busy ? (
              <Loader2 className="h-7 w-7 animate-spin text-[#B86F82]" />
            ) : previewUrl ? (
              <img src={previewUrl} alt="معاينة الستوري النهائية" className="h-full w-full object-contain" />
            ) : null}
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-[#FDF5F2] p-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFormat('png')}
                className={`min-h-[38px] rounded-xl px-4 text-xs font-bold transition cursor-pointer ${
                  format === 'png' ? 'bg-[#B86F82] text-white' : 'text-[#6B4249]'
                }`}
              >
                PNG (أعلى جودة)
              </button>
              <button
                type="button"
                onClick={() => setFormat('jpeg')}
                className={`min-h-[38px] rounded-xl px-4 text-xs font-bold transition cursor-pointer ${
                  format === 'jpeg' ? 'bg-[#B86F82] text-white' : 'text-[#6B4249]'
                }`}
              >
                JPG (حجم أصغر)
              </button>
            </div>
            {sizeText && (
              <span className="px-2 font-mono text-xs font-semibold text-[#6B4249]/80">{sizeText}</span>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={busy || !blob}
              onClick={handleDownload}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#4A3336] px-5 text-sm font-semibold text-white hover:bg-[#3A2729] disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>حفظ الصورة</span>
            </button>
            <button
              type="button"
              disabled={busy || !blob}
              onClick={() => void handleShare()}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#B86F82] px-5 text-sm font-semibold text-white hover:bg-[#A65D71] disabled:opacity-50 cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              <span>مشاركة من الهاتف</span>
            </button>
          </div>

          {product && (
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#F6F3EE] px-4 text-xs font-semibold text-[#4A3336] hover:bg-[#EFEAE2] cursor-pointer"
            >
              <Copy className="h-4 w-4" />
              <span>نسخ نص المتوفر لإرساله مع الستوري</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
