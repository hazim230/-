import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { copyTextToClipboard } from '../lib/shareUtils.ts';
import { renderOrderCardBlob, type OrderCardData } from '../lib/orderCardRenderer.ts';

function isAndroidDevice(): boolean {
  return typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
}

function isMobileDevice(): boolean {
  return typeof navigator !== 'undefined' && /android|iphone|ipad|ipod/i.test(navigator.userAgent);
}

function openExternalLink(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const OrderSendModal: React.FC<{
  open: boolean;
  messageText: string;
  orderNumber: string | null;
  onClose: () => void;
  onOpenCard: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, messageText, orderNumber, onClose, onOpenCard, onNotify }) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) setCopied(false);
  }, [open]);

  if (!open) return null;

  const encoded = encodeURIComponent(messageText);

  const handleCopyOnly = async () => {
    const ok = await copyTextToClipboard(messageText);
    if (ok) {
      setCopied(true);
      onNotify('success', 'تم نسخ رسالة الطلب الكاملة إلى الحافظة.');
      setTimeout(() => setCopied(false), 2000);
    } else {
      onNotify('error', 'تعذر النسخ إلى الحافظة.');
    }
  };

  const handleWhatsApp = () => {
    // Always open WhatsApp with pre-filled text without sending automatically
    if (isMobileDevice()) {
      openExternalLink(`https://api.whatsapp.com/send?text=${encoded}`);
    } else {
      openExternalLink(`https://wa.me/?text=${encoded}`);
    }
    onNotify('success', 'تم تجهيز الرسالة وفتح واتساب.');
  };

  const handleWhatsAppBusiness = async () => {
    // Copy as safety fallback so user never loses text if app switcher behaves differently
    await copyTextToClipboard(messageText);
    if (isAndroidDevice()) {
      // Android explicit intent targeting WhatsApp Business package
      const intentUrl = `intent://send?text=${encoded}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;end`;
      window.location.href = intentUrl;
      onNotify('success', 'جاري فتح WhatsApp Business (تم نسخ الرسالة كنسخة احتياطية).');
    } else {
      // On iOS/desktop browsers, URL scheme cannot target W4B separately from personal WA reliably,
      // so open universal link + keep text copied for instant paste in WhatsApp Business.
      openExternalLink(`https://api.whatsapp.com/send?text=${encoded}`);
      onNotify(
        'success',
        'تم نسخ الرسالة وفتح واتساب — على آيفون اختر WhatsApp Business أو الصق الرسالة مباشرة.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14213D]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#14213D]">
              إرسال الطلب
            </h2>
            <p className="text-xs text-[#14213D]/60">
              {orderNumber ? `رقم الطلب: ${orderNumber}` : 'معاينة رسالة الطلب قبل الإرسال'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Message Preview */}
        <pre className="whitespace-pre-wrap rounded-2xl border border-[#14213D]/10 bg-[#FAF8F5] p-4 font-sans text-xs leading-relaxed text-[#14213D] max-h-56 overflow-y-auto">
          {messageText}
        </pre>

        {/* 3 Main Send Options */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleWhatsApp}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#16A34A] px-4 text-sm font-bold text-white transition hover:bg-[#15803D] cursor-pointer"
          >
            <MessageCircle className="h-5 w-5" />
            <span>الإرسال عبر WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => void handleWhatsAppBusiness()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0F766E] px-4 text-sm font-bold text-white transition hover:bg-[#115E59] cursor-pointer"
          >
            <Smartphone className="h-5 w-5" />
            <span>الإرسال عبر WhatsApp Business</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyOnly()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#F6F3EE] px-4 text-sm font-bold text-[#14213D] transition hover:bg-[#EFEAE2] cursor-pointer"
          >
            {copied ? <Check className="h-5 w-5 text-[#15803D]" /> : <Copy className="h-5 w-5" />}
            <span>{copied ? 'تم النسخ!' : 'نسخ الرسالة فقط'}</span>
          </button>
        </div>

        {/* Separate Image Card Share */}
        <div className="border-t border-[#14213D]/10 pt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCard();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[#B86F82]/35 bg-[#FCEEF2] px-4 text-xs font-bold text-[#8F485E] transition hover:bg-[#F7DCE4] cursor-pointer"
          >
            <ImageIcon className="h-4 w-4" />
            <span>مشاركة بطاقة الطلب المصورة بشكل منفصل</span>
          </button>
          <p className="mt-2 text-center text-[11px] text-[#14213D]/55">
            لا يتم إرسال أي رسالة تلقائياً — يفتح التطبيق بالرسالة الجاهزة لتأكيد الإرسال بنفسك.
          </p>
        </div>
      </div>
    </div>
  );
};

export const OrderCardModal: React.FC<{
  open: boolean;
  cardData: OrderCardData | null;
  onClose: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, cardData, onClose, onNotify }) => {
  const [loading, setLoading] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !cardData) return;
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBlob(null);
    setPreviewUrl(null);

    renderOrderCardBlob(cardData)
      .then((rendered) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(rendered);
        setBlob(rendered);
        setPreviewUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذر إنشاء بطاقة الطلب.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, cardData]);

  if (!open || !cardData) return null;

  const fileName = `order-${(cardData.orderNumber || 'draft').replace(/[^a-zA-Z0-9_-]/g, '')}.png`;

  const handleDownload = () => {
    if (!previewUrl) return;
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onNotify('success', 'تم حفظ صورة بطاقة الطلب.');
  };

  const handleShare = async () => {
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare({ files: [file] }))
    ) {
      try {
        await navigator.share({
          files: [file],
          title: `بطاقة طلب ${cardData.orderNumber || ''} — ايليا للالبسة التركية`,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    handleDownload();
    onNotify('success', 'جهازك لا يدعم المشاركة المباشرة، تم حفظ البطاقة بدلاً من ذلك.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14213D]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-t-3xl bg-white p-4 shadow-2xl sm:rounded-3xl sm:p-5 space-y-4 max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#8F485E]">
              بطاقة الطلب المصورة
            </h2>
            <p className="text-xs text-[#14213D]/60">
              {cardData.orderNumber || 'مسودة طلب'} — ايليا للالبسة التركية
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto rounded-2xl border border-[#B86F82]/25 bg-[#FDF4F6] p-3 flex items-center justify-center min-h-[260px]">
          {loading && (
            <div className="flex flex-col items-center gap-2 text-[#8F485E]">
              <Loader2 className="h-7 w-7 animate-spin" />
              <span className="text-xs font-semibold">جاري تصميم بطاقة الطلب...</span>
            </div>
          )}
          {!loading && error && (
            <p className="text-sm font-semibold text-[#B91C1C] text-center">{error}</p>
          )}
          {!loading && previewUrl && (
            <img
              src={previewUrl}
              alt="بطاقة الطلب"
              className="w-full max-w-md rounded-xl shadow-md"
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!blob}
            onClick={() => void handleShare()}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#B86F82] px-4 text-sm font-bold text-white transition hover:bg-[#A65D71] disabled:opacity-40 cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            <span>مشاركة البطاقة</span>
          </button>
          <button
            type="button"
            disabled={!previewUrl}
            onClick={handleDownload}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#F6F3EE] px-4 text-sm font-bold text-[#14213D] transition hover:bg-[#EFEAE2] disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>حفظ الصورة</span>
          </button>
        </div>
      </div>
    </div>
  );
};
