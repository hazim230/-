import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { formatNumber, formatPrice, mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings } from '../shared/types.ts';
import type {
  AssistantChatMessage,
  AssistantChatResponse,
  AssistantProductCard,
} from '../shared/featuresTypes.ts';
import { ProductThumbnail } from './StockBadge.tsx';

const QUICK_PROMPTS = [
  'شنو البضاعة اللي قربت تنفد؟',
  'شنو البضاعة اللي ما انباعت من فترة؟',
  'شنو المنتجات المتوفرة باللون البيجي؟',
  'شكد بعنا من أكثر منتج مطلوب؟',
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const AssistantProductMiniCard = memo<{
  card: AssistantProductCard;
  currencyLabel: string;
  onOpenProduct: (productId: string) => void;
}>(({ card, currencyLabel, onOpenProduct }) => {
  const statusBadge =
    card.stockStatus === 'out_of_stock'
      ? { label: 'نفد', cls: 'bg-[#FEF2F2] text-[#B91C1C]' }
      : card.stockStatus === 'low_stock'
        ? { label: 'قريب النفاد', cls: 'bg-[#FFFBEB] text-[#B45309]' }
        : { label: 'متوفر', cls: 'bg-[#ECFDF5] text-[#15803D]' };

  return (
    <div className="rounded-2xl border border-[#14213D]/10 bg-white p-3 space-y-2 shadow-sm">
      <div className="flex items-start gap-2.5">
        <ProductThumbnail
          src={mediaUrl(card.imageId)}
          alt={card.name}
          className="h-12 w-12 shrink-0 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="font-display text-xs font-extrabold text-[#14213D] leading-snug break-words">
              {card.name}
            </p>
            <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${statusBadge.cls}`}>
              {statusBadge.label}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#14213D]/70">
            <span className="font-mono font-bold text-[#14213D]">
              المتوفر: {formatNumber(card.totalStock)}
            </span>
            <span className="font-mono font-bold text-[#8F485E]">
              {formatPrice(card.salePrice, currencyLabel || 'د.ع')}
            </span>
            {typeof card.soldCount === 'number' && card.soldCount > 0 && (
              <span className="text-[#15803D] font-semibold">
                المبيع: {formatNumber(card.soldCount)}
              </span>
            )}
          </div>
        </div>
      </div>

      {card.availableBranches.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {card.availableBranches.slice(0, 6).map((b, i) => (
            <span
              key={i}
              className="rounded-lg bg-[#F3EEFF] px-2 py-0.5 text-[10px] font-semibold text-[#5B21B6]"
            >
              {b.label}: {b.quantity}
            </span>
          ))}
          {card.availableBranches.length > 6 && (
            <span className="rounded-lg bg-[#F6F3EE] px-2 py-0.5 text-[10px] font-semibold text-[#14213D]/60">
              +{card.availableBranches.length - 6} فرع
            </span>
          )}
        </div>
      )}

      {card.locationNote && (
        <p className="text-[11px] text-[#14213D]/65 bg-[#FAF8F5] rounded-lg px-2 py-1">
          المكان / ملاحظة: {card.locationNote}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="font-mono text-[10px] text-[#14213D]/45">{card.code}</span>
        <button
          type="button"
          onClick={() => onOpenProduct(card.id)}
          className="rounded-lg bg-[#14213D] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1E2F54] cursor-pointer"
        >
          فتح المنتج والشجرة
        </button>
      </div>
    </div>
  );
});
AssistantProductMiniCard.displayName = 'AssistantProductMiniCard';

export const WarehouseAssistantWidget: React.FC<{
  settings: AppSettings;
  liftForCartBar?: boolean;
  onOpenProduct: (productId: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ settings, liftForCartBar = false, onOpenProduct, onNotify }) => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `هلا بيك! أني مساعد مخزن «${settings.storeName || 'ايليا للالبسة التركية'}». اسألني باللهجة العراقية أو الفصحى عن أي منتج، كمياته، القياسات والألوان، البضاعة القريبة تنفد، أو البضاعة الراكدة.`,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.stop();
    };
  }, []);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  }, []);

  const toggleVoice = useCallback(() => {
    if (listening) {
      stopListening();
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      onNotify('error', 'ميزة الإدخال الصوتي غير مدعومة في هذا المتصفح، يمكنك الكتابة مباشرة.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'ar-IQ';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      onNotify('error', 'تعذر تشغيل الميكروفون، تأكد من صلاحية الصوت بالمتصفح.');
    }
  }, [listening, onNotify, stopListening]);

  const sendQuestion = useCallback(
    async (textOverride?: string) => {
      const q = (textOverride ?? input).trim();
      if (!q || loading) return;
      if (listening) stopListening();

      const userMsg: AssistantChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: q,
        createdAt: new Date().toISOString(),
      };
      const nextHistory = [...messages, userMsg]
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      if (!textOverride) setInput('');
      setLoading(true);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await authFetch('/api/ai/assistant', {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({ question: q, history: nextHistory }),
        });
        const data = (await res.json()) as AssistantChatResponse & { error?: string };
        if (!res.ok) throw new Error(data.error || 'تعذر الحصول على رد المساعد.');
        if (controller.signal.aborted) return;

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.reply,
            matchedProducts: data.matchedProducts,
            needsClarification: data.needsClarification,
            readOnlyWarning: data.readOnlyWarning,
            createdAt: new Date().toISOString(),
          },
        ]);
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالمساعد.';
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: msg,
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        setLoading(false);
      }
    },
    [input, loading, listening, messages, stopListening]
  );

  const handleOpenProductFromChat = useCallback(
    (productId: string) => {
      setOpen(false);
      onOpenProduct(productId);
    },
    [onOpenProduct]
  );

  return (
    <>
      {/* Floating Access Button (visible on every page, neatly above bottom bar on mobile) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="مساعد المخزن الذكي"
          className={`fixed left-4 z-40 flex h-12 items-center gap-2 rounded-full bg-[#6D28D9] px-4 text-xs font-extrabold text-white shadow-lg transition hover:bg-[#5B21B6] active:scale-95 lg:left-6 cursor-pointer no-print ${
            liftForCartBar
              ? 'bottom-[calc(154px+max(8px,env(safe-area-inset-bottom,0px)))] lg:bottom-[108px]'
              : 'bottom-[calc(74px+max(8px,env(safe-area-inset-bottom,0px)))] lg:bottom-6'
          }`}
        >
          <Bot className="h-5 w-5" />
          <span className="hidden sm:inline">مساعد المخزن</span>
        </button>
      )}

      {/* Assistant Chat Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-end sm:justify-start sm:p-5 no-print">
          <div className="flex h-[84dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-[#F6F3EE] shadow-2xl sm:h-[600px] sm:w-[430px] sm:rounded-3xl">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 bg-[#14213D] px-4 py-3.5 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#6D28D9]">
                  <Sparkles className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-extrabold truncate">مساعد المخزن الذكي</p>
                  <p className="text-[10px] text-white/70 truncate">
                    بحث مباشر باللهجة العراقية والفصحى · قراءة آمنة فقط
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق المساعد"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${
                    msg.role === 'user' ? 'items-start' : 'items-end'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#6D28D9] text-white rounded-br-sm'
                        : 'bg-white text-[#14213D] shadow-sm rounded-bl-sm'
                    }`}
                  >
                    {msg.readOnlyWarning && msg.role === 'assistant' && (
                      <div className="mb-2 flex items-start gap-1.5 rounded-xl bg-[#FFFBEB] p-2 text-[11px] font-bold text-[#92400E]">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>لا يُسمح بتعديل أو حذف المخزون تلقائياً — التعديل يدوي بتأكيدك فقط.</span>
                      </div>
                    )}
                    {msg.text}
                  </div>

                  {msg.matchedProducts && msg.matchedProducts.length > 0 && (
                    <div className="w-full space-y-2">
                      {msg.matchedProducts.map((card) => (
                        <AssistantProductMiniCard
                          key={card.id}
                          card={card}
                          currencyLabel={settings.currencyLabel}
                          onOpenProduct={handleOpenProductFromChat}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-xs font-semibold text-[#6D28D9] shadow-sm">
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري البحث داخل قاعدة البيانات...</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      abortRef.current?.abort();
                      setLoading(false);
                    }}
                    className="flex items-center gap-1 rounded-lg bg-[#FEF2F2] px-2 py-1 text-[11px] text-[#B91C1C] cursor-pointer"
                  >
                    <Square className="h-3 w-3" />
                    <span>إيقاف</span>
                  </button>
                </div>
              )}

              <div ref={listEndRef} />
            </div>

            {/* Quick Suggestion Chips */}
            {messages.length <= 2 && (
              <div className="flex gap-1.5 overflow-x-auto px-3.5 pb-2">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={loading}
                    onClick={() => void sendQuestion(chip)}
                    className="shrink-0 rounded-xl border border-[#6D28D9]/20 bg-white px-3 py-1.5 text-[11px] font-bold text-[#6D28D9] hover:bg-[#F3EEFF] cursor-pointer whitespace-nowrap"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {/* Input Row */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendQuestion();
              }}
              className="flex items-center gap-2 border-t border-[#14213D]/10 bg-white p-3 pb-safe"
            >
              <button
                type="button"
                onClick={toggleVoice}
                aria-label={listening ? 'إيقاف التسجيل الصوتي' : 'تحدث بالصوت'}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                  listening
                    ? 'bg-[#B91C1C] text-white animate-pulse'
                    : 'bg-[#F3EEFF] text-[#6D28D9] hover:bg-[#E7DCFF]'
                }`}
              >
                {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="اكتب سؤالك... مثلاً: شكد بقى من الفستان الوردي؟"
                className="min-h-[44px] flex-1 rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-sm text-[#14213D] focus:border-[#6D28D9] focus:bg-white focus:outline-none"
              />

              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="إرسال السؤال"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#6D28D9] text-white hover:bg-[#5B21B6] disabled:opacity-45 cursor-pointer"
              >
                <Send className="h-4.5 w-4.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
