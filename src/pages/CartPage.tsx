import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Copy,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Send,
  ShoppingCart,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { getCartMessageDraftKey } from '../lib/useCart.ts';
import {
  buildCustomerInfoText,
  buildOrderMessageText,
  DEFAULT_DELIVERY_FEE_IQD,
  formatIqd,
  formatOrderSourceLabel,
  formatPaymentMethodLabel,
  ORDER_SOURCE_OPTIONS,
  PAYMENT_METHOD_OPTIONS,
  type AiParsedOrderResult,
  type CartItem,
  type CustomerInfo,
  type CustomerLookupResult,
  type OrderRecord,
  type OrderSource,
  type ParsedAiItem,
  type PaymentMethod,
} from '../shared/orderTypes.ts';
import { mediaUrl } from '../shared/treeUtils.ts';
import type { Product, ProductNode } from '../shared/types.ts';
import { ProductThumbnail } from '../components/StockBadge.tsx';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import {
  OrderCardModal,
  OrderSendModal,
} from '../components/OrderSendAndCardModals.tsx';
import type { OrderCardData } from '../lib/orderCardRenderer.ts';

interface ProductIndexEntry {
  product: Product;
  nodesMap: Map<string, ProductNode>;
}

function getAvailableFromIndex(
  item: CartItem,
  index: Map<string, ProductIndexEntry>
): number | null {
  const entry = index.get(item.productId);
  if (!entry) return null;
  if (item.nodeId) {
    const node = entry.nodesMap.get(item.nodeId);
    return node ? node.quantity : null;
  }
  return entry.product.nodes.length === 0 ? entry.product.baseStock : null;
}

function readMessageDraft(userId?: number | null): string {
  try {
    const key = getCartMessageDraftKey(userId);
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeMessageDraft(text: string, userId?: number | null) {
  try {
    const key = getCartMessageDraftKey(userId);
    if (text) window.localStorage.setItem(key, text);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function buildDirectWhatsappUrl(phone: string, text: string): string {
  let digits = (phone || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\d]/g, '');
  if (digits.startsWith('07') && digits.length === 11) {
    digits = `964${digits.slice(1)}`;
  } else if (digits.startsWith('7') && digits.length === 10) {
    digits = `964${digits}`;
  }
  const encoded = encodeURIComponent(text);
  return digits.length >= 10
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

/* -------------------------------------------------------------------------- */
/* Isolated Cart Item Row (React.memo)                                        */
/* -------------------------------------------------------------------------- */
const CartItemRow = memo<{
  item: CartItem;
  availableQty: number | null;
  onUpdateQty: (key: string, qty: number) => void;
  onRemoveItem: (key: string) => void;
}>(({ item, availableQty, onUpdateQty, onRemoveItem }) => {
  const insufficient = availableQty === null || availableQty < item.quantity;
  const atMax = availableQty !== null && item.quantity >= availableQty;
  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-2.5 ${
        insufficient
          ? 'border-[#B91C1C]/35 bg-[#FEF2F2]/60'
          : 'border-[#14213D]/10 bg-[#FAF8F5]'
      }`}
    >
      <div className="flex items-start gap-3">
        <ProductThumbnail
          src={mediaUrl(item.imageId)}
          alt={item.productName}
          className="h-14 w-14 shrink-0 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-extrabold text-[#14213D] break-words">
            {item.productName}
          </p>
          <p className="mt-0.5 text-xs text-[#6D28D9] font-semibold break-words">
            {item.branchPath}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
            <span className="font-mono font-bold text-[#14213D]">
              {formatIqd(item.unitPrice)}
            </span>
            <span
              className={`font-semibold tabular-nums ${
                insufficient ? 'text-[#B91C1C]' : 'text-[#15803D]'
              }`}
            >
              {availableQty === null
                ? 'غير متوفر'
                : `المتوفر بالمخزن: ${availableQty}`}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRemoveItem(item.key)}
          aria-label="حذف من السلة"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[#14213D]/8 pt-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateQty(item.key, item.quantity - 1)}
            aria-label="تقليل الكمية"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#B91C1C] shadow-sm hover:bg-[#FEE2E2] cursor-pointer"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-[2.5rem] text-center font-mono text-base font-extrabold tabular-nums text-[#14213D]">
            {item.quantity}
          </span>
          <button
            type="button"
            disabled={atMax}
            onClick={() => {
              if (!atMax) onUpdateQty(item.key, item.quantity + 1);
            }}
            aria-label="زيادة الكمية"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#15803D] shadow-sm hover:bg-[#D1FAE5] disabled:opacity-40 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="text-left">
          <p className="text-[11px] text-[#14213D]/55">المجموع</p>
          <p className="font-mono text-sm font-extrabold tabular-nums text-[#8F485E]">
            {formatIqd(item.unitPrice * item.quantity)}
          </p>
        </div>
      </div>
    </div>
  );
});
CartItemRow.displayName = 'CartItemRow';

/* -------------------------------------------------------------------------- */
/* Isolated AI Message Parser Card (Fixed, Abortable, Suggestions Only)       */
/* -------------------------------------------------------------------------- */
const AiMessageParserCard = memo<{
  userId?: number | null;
  resetVersion: number;
  onApplyParsedCustomer: (patch: Partial<CustomerInfo>) => void;
  onAddMatchedAiItem: (aiItem: ParsedAiItem) => boolean;
  onNotify: (type: 'success' | 'error', text: string) => void;
}>(({ userId, resetVersion, onApplyParsedCustomer, onAddMatchedAiItem, onNotify }) => {
  const [rawMessage, setRawMessage] = useState<string>(() => readMessageDraft(userId));
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiWarnings, setAiWarnings] = useState<string[]>([]);
  const [suggestedAttrs, setSuggestedAttrs] = useState<{ color?: string; size?: string }>({});
  const [aiDetectedItems, setAiDetectedItems] = useState<ParsedAiItem[]>([]);

  const messageRef = useRef(rawMessage);
  messageRef.current = rawMessage;
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const lastResetRef = useRef(resetVersion);

  const flushDraft = useCallback(() => {
    if (draftTimerRef.current) {
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    writeMessageDraft(messageRef.current, userId);
  }, [userId]);

  const handleChangeMessage = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const val = e.target.value;
      setRawMessage(val);
      messageRef.current = val;
      setAiError((prev) => (prev ? null : prev));
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      draftTimerRef.current = setTimeout(() => {
        draftTimerRef.current = null;
        writeMessageDraft(messageRef.current, userId);
      }, 350);
    },
    [userId]
  );

  useEffect(() => {
    if (resetVersion !== lastResetRef.current) {
      lastResetRef.current = resetVersion;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      if (draftTimerRef.current) {
        clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
      }
      setRawMessage('');
      messageRef.current = '';
      setAiDetectedItems([]);
      setAiWarnings([]);
      setSuggestedAttrs({});
      setAiError(null);
      setAiLoading(false);
      writeMessageDraft('', userId);
    }
  }, [resetVersion, userId]);

  useEffect(() => {
    mountedRef.current = true;
    const handleBeforeUnload = () => flushDraft();
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibility);
      flushDraft();
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [flushDraft]);

  const handleCancelAnalyze = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setAiLoading(false);
  }, []);

  const handleAnalyzeMessage = useCallback(async () => {
    const trimmed = messageRef.current.trim();
    if (!trimmed) {
      setAiError('الصق معلومات الزبون أولاً قبل الترتيب التلقائي.');
      onNotify('error', 'الصق معلومات الزبون أولاً.');
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    // Client-side safety timeout so the button never stays stuck
    const clientTimer = setTimeout(() => {
      controller.abort();
    }, 20000);

    flushDraft();
    setAiError(null);
    setAiWarnings([]);
    setSuggestedAttrs({});
    setAiLoading(true);

    try {
      const res = await authFetch('/api/ai/parse-customer-message', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({ message: trimmed }),
      });
      const data = (await res.json()) as { parsed?: AiParsedOrderResult; error?: string };
      if (!res.ok || !data.parsed) {
        throw new Error(data.error || 'تعذر ترتيب معلومات الزبون.');
      }
      if (!mountedRef.current || controller.signal.aborted) return;

      const p = data.parsed;
      const patch: Partial<CustomerInfo> = {};
      if (p.customerName) patch.name = p.customerName;
      if (p.phone) patch.phone = p.phone;
      if (p.phone2) patch.phone2 = p.phone2;
      if (p.governorate) patch.governorate = p.governorate;
      if (p.area) patch.area = p.area;
      if (p.address) patch.address = p.address;
      if (p.notes) patch.notes = p.notes;

      if (Object.keys(patch).length > 0) {
        onApplyParsedCustomer(patch);
      }
      setAiWarnings(Array.isArray(p.warnings) ? p.warnings : []);
      setSuggestedAttrs({
        color: p.requestedColor || undefined,
        size: p.requestedSize || undefined,
      });
      setAiDetectedItems(Array.isArray(p.items) ? p.items : []);
      onNotify(
        'success',
        'تم ترتيب معلومات الزبون بنجاح — راجعها وعدّل أي حقل قبل تثبيت الطلب.'
      );
    } catch (err) {
      if (!mountedRef.current) return;
      if (controller.signal.aborted) {
        const msg = 'تم إلغاء الطلب أو استغرق وقتاً أطول من اللازم. حاول مرة أخرى أو أدخل الحقول يدوياً.';
        setAiError(msg);
        onNotify('error', msg);
        return;
      }
      const msg = err instanceof Error ? err.message : 'تعذر ترتيب معلومات الزبون.';
      setAiError(msg);
      onNotify('error', msg);
    } finally {
      clearTimeout(clientTimer);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (mountedRef.current) {
        setAiLoading(false);
      }
    }
  }, [flushDraft, onApplyParsedCustomer, onNotify]);

  const handleAddItemClick = useCallback(
    (item: ParsedAiItem, idx: number) => {
      if (onAddMatchedAiItem(item)) {
        setAiDetectedItems((prev) => prev.filter((_, i) => i !== idx));
      }
    },
    [onAddMatchedAiItem]
  );

  return (
    <div className="rounded-3xl border border-[#B86F82]/25 bg-white p-4 shadow-sm sm:p-5 space-y-3 no-print">
      <div className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-[#B86F82]" />
        <h2 className="font-display text-base font-extrabold text-[#14213D]">
          لصق معلومات الزبون
        </h2>
      </div>
      <p className="text-xs text-[#14213D]/60">
        الصق رسالة الزبون غير المرتبة أو باللهجة العراقية ثم اضغط «ترتيب المعلومات تلقائياً» — لن تُضاف أي معلومة أو منتج للسلة تلقائياً بدون مراجعتك.
      </p>
      <textarea
        value={rawMessage}
        onChange={handleChangeMessage}
        onBlur={flushDraft}
        rows={3}
        placeholder="مثال: اسمي زهراء بغداد المنصور رقمي 0770... رقم ثاني 0780... اريد فستان تركي اسود قياس L وملاحظة التوصيل العصر"
        className="w-full resize-y rounded-2xl border border-[#14213D]/15 bg-[#FAF8F5] p-3.5 text-sm text-[#14213D] placeholder:text-[#14213D]/40 focus:border-[#B86F82] focus:bg-white focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={aiLoading}
          onClick={() => void handleAnalyzeMessage()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#8F485E] px-5 text-sm font-bold text-white transition hover:bg-[#7A3B4E] disabled:opacity-60 cursor-pointer"
        >
          {aiLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>{aiLoading ? 'جاري ترتيب المعلومات...' : 'ترتيب المعلومات تلقائياً'}</span>
        </button>

        {aiLoading && (
          <button
            type="button"
            onClick={handleCancelAnalyze}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-4 text-xs font-bold text-[#14213D]/75 hover:bg-[#EFEAE2] cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span>إلغاء</span>
          </button>
        )}
      </div>

      {aiError && !aiLoading && (
        <div className="flex items-start gap-2 rounded-xl border border-[#B91C1C]/25 bg-[#FEF2F2] px-3 py-2.5 text-xs font-semibold text-[#991B1B]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#B91C1C]" />
          <p className="leading-relaxed">{aiError}</p>
        </div>
      )}

      {aiWarnings.length > 0 && !aiLoading && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 space-y-1 text-xs text-amber-900">
          <p className="font-extrabold">تنبيهات للمراجعة:</p>
          <ul className="list-disc pr-4 space-y-0.5">
            {aiWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {(suggestedAttrs.color || suggestedAttrs.size) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#6D28D9]/20 bg-[#F3EEFF]/60 px-3.5 py-2 text-xs font-bold text-[#4C1D95]">
          <span>اقتراحات من الرسالة (لا تُضاف تلقائياً):</span>
          {suggestedAttrs.color && (
            <span className="rounded-lg bg-white px-2.5 py-1 border border-[#6D28D9]/20">
              اللون: {suggestedAttrs.color}
            </span>
          )}
          {suggestedAttrs.size && (
            <span className="rounded-lg bg-white px-2.5 py-1 border border-[#6D28D9]/20">
              القياس: {suggestedAttrs.size}
            </span>
          )}
        </div>
      )}

      {aiDetectedItems.length > 0 && (
        <div className="rounded-2xl bg-[#FCEEF2]/65 p-3.5 space-y-2 border border-[#B86F82]/25">
          <p className="text-xs font-extrabold text-[#8F485E]">
            اقتراحات المنتجات من الرسالة (تُضاف يدوياً عند الضغط):
          </p>
          {aiDetectedItems.map((it, idx) => (
            <div
              key={`${it.productName}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-2.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="font-bold text-[#14213D]">
                  {it.productName || 'منتج غير محدد'}
                  {it.branchName ? ` — ${it.branchName}` : ''} (العدد: {it.quantity})
                </p>
                {it.matchedProductId ? (
                  <p className="text-[11px] font-semibold text-[#15803D]">
                    مطابق في المخزن: {it.matchedProductName}
                    {it.matchedBranchPath ? ` · ${it.matchedBranchPath}` : ''}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#B45309]">
                    لم نجد مطابقة تلقائية — اختره يدوياً من شجرة المنتج
                  </p>
                )}
              </div>
              {it.matchedProductId && (it.matchedNodeId || it.matchedBranchPath === 'المنتج الرئيسي') && (
                <button
                  type="button"
                  onClick={() => handleAddItemClick(it, idx)}
                  className="min-h-[34px] rounded-lg bg-[#8F485E] px-3 text-xs font-bold text-white hover:bg-[#7A3B4E] cursor-pointer"
                >
                  أضف للسلة
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
});
AiMessageParserCard.displayName = 'AiMessageParserCard';

/* -------------------------------------------------------------------------- */
/* Isolated Customer Info Form with Returning Customer Lookup                 */
/* -------------------------------------------------------------------------- */
interface CustomerInfoFormHandle {
  flushAndGet: () => CustomerInfo;
}

const CustomerInfoForm = memo(
  forwardRef<
    CustomerInfoFormHandle,
    {
      externalCustomer: CustomerInfo;
      syncVersion: number;
      onCommitCustomer: (patch: Partial<CustomerInfo>) => void;
      onApplyReturningSource: (source: OrderSource, other: string) => void;
    }
  >(({ externalCustomer, syncVersion, onCommitCustomer, onApplyReturningSource }, ref) => {
    const [draft, setDraft] = useState<CustomerInfo>(() => ({ ...externalCustomer }));
    const [returningMatch, setReturningMatch] = useState<CustomerLookupResult | null>(null);
    const [lookingUp, setLookingUp] = useState(false);

    const draftRef = useRef(draft);
    draftRef.current = draft;
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lookupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastQueriedPhoneRef = useRef('');
    const dirtyRef = useRef(false);
    const lastSyncRef = useRef(syncVersion);

    const flush = useCallback(() => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        onCommitCustomer(draftRef.current);
      }
      return draftRef.current;
    }, [onCommitCustomer]);

    useImperativeHandle(ref, () => ({ flushAndGet: flush }), [flush]);

    useEffect(() => {
      if (syncVersion !== lastSyncRef.current) {
        lastSyncRef.current = syncVersion;
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        dirtyRef.current = false;
        const next = { ...externalCustomer };
        draftRef.current = next;
        setDraft(next);
        if (!next.phone) {
          setReturningMatch(null);
          lastQueriedPhoneRef.current = '';
        }
      }
    }, [syncVersion, externalCustomer]);

    useEffect(() => {
      return () => {
        if (timerRef.current) clearTimeout(timerRef.current);
        if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current);
        if (dirtyRef.current) {
          dirtyRef.current = false;
          onCommitCustomer(draftRef.current);
        }
      };
    }, [onCommitCustomer]);

    const triggerPhoneLookup = useCallback((phoneRaw: string) => {
      if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current);
      const digits = phoneRaw
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/[^\d]/g, '');
      if (digits.length < 9) {
        setReturningMatch(null);
        return;
      }
      if (digits === lastQueriedPhoneRef.current) return;
      lookupTimerRef.current = setTimeout(async () => {
        lastQueriedPhoneRef.current = digits;
        setLookingUp(true);
        try {
          const res = await authFetch(
            `/api/orders/customer-lookup?phone=${encodeURIComponent(digits)}`
          );
          if (!res.ok) return;
          const data = (await res.json()) as { customer?: CustomerLookupResult | null };
          setReturningMatch(data.customer ?? null);
        } catch {
          // silently ignore lookup failures
        } finally {
          setLookingUp(false);
        }
      }, 450);
    }, []);

    const updateField = useCallback(
      (field: keyof CustomerInfo, value: string) => {
        dirtyRef.current = true;
        setDraft((prev) => {
          const next = { ...prev, [field]: value };
          draftRef.current = next;
          return next;
        });
        if (field === 'phone') {
          triggerPhoneLookup(value);
        }
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          if (dirtyRef.current) {
            dirtyRef.current = false;
            onCommitCustomer(draftRef.current);
          }
        }, 300);
      },
      [onCommitCustomer, triggerPhoneLookup]
    );

    const handleUseReturningCustomer = () => {
      if (!returningMatch) return;
      const merged: CustomerInfo = {
        ...draftRef.current,
        name: returningMatch.customerName || draftRef.current.name,
        phone: returningMatch.customerPhone || draftRef.current.phone,
        phone2: returningMatch.customerPhone2 || draftRef.current.phone2,
        governorate: returningMatch.governorate || draftRef.current.governorate,
        area: returningMatch.area || draftRef.current.area,
        address: returningMatch.address || draftRef.current.address,
      };
      draftRef.current = merged;
      setDraft(merged);
      dirtyRef.current = false;
      onCommitCustomer(merged);
      onApplyReturningSource(returningMatch.orderSource, returningMatch.orderSourceOther);
      setReturningMatch(null);
    };

    return (
      <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-extrabold text-[#14213D]">
            معلومات الزبون
          </h2>
          {lookingUp && <Loader2 className="h-4 w-4 animate-spin text-[#6D28D9]" />}
        </div>

        {/* Returning customer banner */}
        {returningMatch && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <UserCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 space-y-0.5">
                <p className="font-extrabold">
                  زبون سابق: {returningMatch.customerName || 'بدون اسم'} ({returningMatch.orderCount} طلب سابق)
                </p>
                <p className="text-emerald-800/80">
                  {[returningMatch.governorate, returningMatch.area, returningMatch.address]
                    .filter(Boolean)
                    .join(' · ') || 'توجد بيانات محفوظة لهذا الرقم'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleUseReturningCustomer}
                className="h-9 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                تعبئة المعلومات
              </button>
              <button
                type="button"
                onClick={() => setReturningMatch(null)}
                className="h-9 w-9 flex items-center justify-center rounded-xl text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs font-bold text-[#14213D]/75">الاسم الكامل</span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => updateField('name', e.target.value)}
              onBlur={flush}
              placeholder="الاسم الكامل للزبون"
              className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-[#14213D]/75">رقم الهاتف الأول</span>
            <input
              type="tel"
              dir="ltr"
              value={draft.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              onBlur={flush}
              placeholder="07xxxxxxxxx"
              className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-right font-mono text-sm text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-[#14213D]/75">رقم الهاتف الثاني (اختياري)</span>
            <input
              type="tel"
              dir="ltr"
              value={draft.phone2}
              onChange={(e) => updateField('phone2', e.target.value)}
              onBlur={flush}
              placeholder="07xxxxxxxxx"
              className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-right font-mono text-sm text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-[#14213D]/75">المحافظة</span>
            <input
              type="text"
              value={draft.governorate}
              onChange={(e) => updateField('governorate', e.target.value)}
              onBlur={flush}
              placeholder="بغداد، البصرة، أربيل..."
              className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-[#14213D]/75">المنطقة</span>
            <input
              type="text"
              value={draft.area}
              onChange={(e) => updateField('area', e.target.value)}
              onBlur={flush}
              placeholder="المنصور، الكرادة، العشار..."
              className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs font-bold text-[#14213D]/75">العنوان التفصيلي</span>
            <input
              type="text"
              value={draft.address}
              onChange={(e) => updateField('address', e.target.value)}
              onBlur={flush}
              placeholder="الشارع، رقم الدار، أقرب نقطة دالة"
              className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-xs font-bold text-[#14213D]/75">ملاحظات الطلب (اختياري)</span>
            <input
              type="text"
              value={draft.notes}
              onChange={(e) => updateField('notes', e.target.value)}
              onBlur={flush}
              placeholder="ملاحظات التوصيل أو وقت الاتصال"
              className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
            />
          </label>
        </div>
      </div>
    );
  })
);
CustomerInfoForm.displayName = 'CustomerInfoForm';

/* -------------------------------------------------------------------------- */
/* Isolated Numeric Input (Delivery Fee / Discount)                           */
/* -------------------------------------------------------------------------- */
interface NumericFeeHandle {
  flushAndGet: () => number;
}

const NumericFeeInput = memo(
  forwardRef<
    NumericFeeHandle,
    {
      value: number;
      fallback: number;
      label: string;
      onCommit: (val: number) => void;
    }
  >(({ value, fallback, label, onCommit }, ref) => {
    const [draft, setDraft] = useState(() => String(value));
    const draftRef = useRef(draft);
    draftRef.current = draft;
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const focusedRef = useRef(false);

    useEffect(() => {
      if (!focusedRef.current) {
        const next = String(value);
        draftRef.current = next;
        setDraft(next);
      }
    }, [value]);

    const parseSafe = (val: string) => {
      const n = Number(val);
      return val.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
    };

    const flush = useCallback(() => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const safe = parseSafe(draftRef.current);
      const nextStr = String(safe);
      draftRef.current = nextStr;
      setDraft(nextStr);
      onCommit(safe);
      return safe;
    }, [onCommit, fallback]);

    useImperativeHandle(ref, () => ({ flushAndGet: flush }), [flush]);

    useEffect(() => {
      return () => {
        if (timerRef.current) clearTimeout(timerRef.current);
      };
    }, []);

    return (
      <input
        type="number"
        min="0"
        step="500"
        inputMode="numeric"
        value={draft}
        onFocus={() => {
          focusedRef.current = true;
        }}
        onChange={(e) => {
          const val = e.target.value;
          draftRef.current = val;
          setDraft(val);
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            const n = Number(draftRef.current);
            if (draftRef.current.trim() !== '' && Number.isFinite(n) && n >= 0) {
              onCommit(Math.round(n));
            }
          }, 200);
        }}
        onBlur={() => {
          focusedRef.current = false;
          flush();
        }}
        aria-label={label}
        className="min-h-[42px] w-32 rounded-xl border border-[#B86F82]/40 bg-white px-3 text-center font-mono text-sm font-bold tabular-nums text-[#3D262E] focus:border-[#8F485E] focus:outline-none"
      />
    );
  })
);
NumericFeeInput.displayName = 'NumericFeeInput';

/* -------------------------------------------------------------------------- */
/* Clean Printable Receipt View (shown only when printing)                    */
/* -------------------------------------------------------------------------- */
const PrintableReceipt: React.FC<{ order: OrderRecord | null }> = ({ order }) => {
  if (!order) return null;
  const totalQty = order.items.reduce((s, it) => s + it.quantity, 0);
  return (
    <div className="hidden print:block p-6 bg-white text-black space-y-4" dir="rtl">
      <div className="text-center border-b border-black pb-3">
        <h1 className="text-2xl font-bold">ايليا للالبسة التركية</h1>
        <p className="text-sm mt-1">وصل طلب رقم: {order.orderNumber}</p>
        <p className="text-xs text-stone-600">
          {new Date(order.createdAt).toLocaleString('ar-IQ')}
        </p>
      </div>
      <div className="text-sm space-y-1 border-b border-stone-300 pb-3">
        <p><strong>الزبون:</strong> {order.customerName || '-'}</p>
        <p><strong>الهاتف:</strong> {order.customerPhone || '-'}{order.customerPhone2 ? ` / ${order.customerPhone2}` : ''}</p>
        <p><strong>العنوان:</strong> {[order.governorate, order.area, order.address].filter(Boolean).join(' - ') || '-'}</p>
        <p><strong>مصدر الطلب:</strong> {formatOrderSourceLabel(order.orderSource, order.orderSourceOther)}</p>
        <p><strong>طريقة الدفع:</strong> {formatPaymentMethodLabel(order.paymentMethod)}</p>
        {order.notes && <p><strong>ملاحظات:</strong> {order.notes}</p>}
      </div>
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b border-black text-right">
            <th className="py-1">المنتج</th>
            <th className="py-1">العدد</th>
            <th className="py-1">السعر</th>
            <th className="py-1">المجموع</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((it, idx) => (
            <tr key={idx} className="border-b border-stone-200">
              <td className="py-1.5">{it.productName} – {it.branchPath}</td>
              <td className="py-1.5">{it.quantity}</td>
              <td className="py-1.5">{formatIqd(it.unitPrice)}</td>
              <td className="py-1.5">{formatIqd(it.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="text-sm space-y-1 pt-2">
        <div className="flex justify-between"><span>عدد القطع:</span><span>{totalQty}</span></div>
        <div className="flex justify-between"><span>مجموع المنتجات:</span><span>{formatIqd(order.subtotal)}</span></div>
        {order.discount > 0 && (
          <div className="flex justify-between"><span>الخصم:</span><span>- {formatIqd(order.discount)}</span></div>
        )}
        <div className="flex justify-between"><span>أجور التوصيل:</span><span>{formatIqd(order.deliveryFee)}</span></div>
        <div className="flex justify-between text-lg font-bold border-t border-black pt-2">
          <span>المبلغ النهائي المطلوب:</span>
          <span>{formatIqd(order.totalAmount)}</span>
        </div>
      </div>
      <p className="text-center text-xs pt-4 border-t border-stone-300">
        شكراً لتعاملكم معنا • الموظف: {order.createdByName}
      </p>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Orders History List with Status/Source Filters, Stats & Admin Delete       */
/* -------------------------------------------------------------------------- */
const OrdersHistoryList = memo<{
  orders: OrderRecord[];
  loadingOrders: boolean;
  canCancelOrders: boolean;
  isAdmin: boolean;
  statusFilter: 'all' | 'confirmed' | 'cancelled';
  onStatusFilterChange: (next: 'all' | 'confirmed' | 'cancelled') => void;
  sourceFilter: 'all' | OrderSource;
  onSourceFilterChange: (next: 'all' | OrderSource) => void;
  onSendOrder: (ord: OrderRecord) => void;
  onOpenCardForOrder: (ord: OrderRecord) => void;
  onPrintOrder: (ord: OrderRecord) => void;
  onCancelOrder: (ord: OrderRecord) => void;
  onDeleteOrder?: (ord: OrderRecord) => void;
}>(({
  orders,
  loadingOrders,
  canCancelOrders,
  isAdmin,
  statusFilter,
  onStatusFilterChange,
  sourceFilter,
  onSourceFilterChange,
  onSendOrder,
  onOpenCardForOrder,
  onPrintOrder,
  onCancelOrder,
  onDeleteOrder,
}) => {
  const sourceStats = useMemo(() => {
    const map = new Map<
      OrderSource,
      { source: OrderSource; label: string; count: number; confirmedCount: number; sales: number }
    >();
    for (const opt of ORDER_SOURCE_OPTIONS) {
      map.set(opt.value, {
        source: opt.value,
        label: opt.label,
        count: 0,
        confirmedCount: 0,
        sales: 0,
      });
    }
    for (const ord of orders) {
      const entry = map.get(ord.orderSource) ?? map.get('direct')!;
      entry.count += 1;
      if (ord.status === 'confirmed') {
        entry.confirmedCount += 1;
        entry.sales += Number(ord.totalAmount) || 0;
      }
    }
    return Array.from(map.values());
  }, [orders]);

  const activeSources = useMemo(() => sourceStats.filter((s) => s.count > 0), [sourceStats]);

  const filteredOrders = useMemo(() => {
    return orders.filter((ord) => {
      if (statusFilter !== 'all' && ord.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && ord.orderSource !== sourceFilter) return false;
      return true;
    });
  }, [orders, statusFilter, sourceFilter]);

  if (loadingOrders) {
    return (
      <div className="flex items-center justify-center rounded-3xl bg-white py-12 shadow-sm">
        <Loader2 className="h-6 w-6 animate-spin text-[#8F485E]" />
      </div>
    );
  }
  if (orders.length === 0) {
    return (
      <div className="rounded-3xl bg-white p-10 text-center shadow-sm">
        <p className="font-display text-base font-bold text-[#14213D]">لا توجد طلبات مؤكدة بعد</p>
        <p className="mt-1 text-xs text-[#14213D]/60">
          عند تأكيد أي طلب من السلة سيظهر هنا مع مصدره ورقمه الكامل وإمكانية إرساله أو طباعته.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-4 no-print">
      {activeSources.length > 0 && (
        <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-extrabold text-[#14213D]">
              ملخص الطلبات والمبيعات حسب المصدر
            </h2>
            {sourceFilter !== 'all' && (
              <button
                type="button"
                onClick={() => onSourceFilterChange('all')}
                className="text-xs font-bold text-[#6D28D9] hover:underline cursor-pointer"
              >
                عرض كل المصادر
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {activeSources.map((s) => {
              const isSelected = sourceFilter === s.source;
              return (
                <button
                  key={s.source}
                  type="button"
                  onClick={() => onSourceFilterChange(isSelected ? 'all' : s.source)}
                  className={`rounded-2xl border p-3 text-right transition cursor-pointer ${
                    isSelected
                      ? 'border-[#6D28D9] bg-[#F3EEFF]'
                      : 'border-[#14213D]/10 bg-[#FAF8F5] hover:bg-[#EFEAE2]'
                  }`}
                >
                  <p className="text-xs font-bold text-[#14213D] truncate">{s.label}</p>
                  <p className="mt-1 font-mono text-sm font-extrabold tabular-nums text-[#8F485E]">
                    {formatIqd(s.sales)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#14213D]/60 tabular-nums">
                    {s.count} طلب{s.confirmedCount !== s.count ? ` (${s.confirmedCount} مؤكد)` : ''}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'confirmed', label: 'المكتملة' },
              { id: 'cancelled', label: 'الملغاة / المرتجعة' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onStatusFilterChange(item.id)}
              className={`min-h-[36px] rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
                statusFilter === item.id
                  ? 'bg-[#14213D] text-white'
                  : 'bg-[#F6F3EE] text-[#14213D]/70 hover:text-[#14213D]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-[#14213D]/70">
          <span className="shrink-0">المصدر:</span>
          <select
            value={sourceFilter}
            onChange={(e) => onSourceFilterChange(e.target.value as 'all' | OrderSource)}
            className="min-h-[38px] rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-xs font-bold text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
          >
            <option value="all">جميع المصادر</option>
            {ORDER_SOURCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="rounded-3xl bg-white p-8 text-center shadow-sm">
          <p className="font-display text-sm font-bold text-[#14213D]">
            لا توجد طلبات مطابقة للفلتر المحدد
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((ord) => {
            const isCancelled = ord.status === 'cancelled';
            const sourceLabel = formatOrderSourceLabel(ord.orderSource, ord.orderSourceOther);
            return (
              <div
                key={ord.id}
                className={`rounded-3xl bg-white p-4 shadow-sm border space-y-3 ${
                  isCancelled ? 'border-[#B91C1C]/20 opacity-85' : 'border-[#14213D]/8'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-extrabold text-[#14213D]">
                        {ord.orderNumber}
                      </span>
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                          isCancelled
                            ? 'bg-[#FEF2F2] text-[#B91C1C]'
                            : 'bg-[#ECFDF5] text-[#15803D]'
                        }`}
                      >
                        {isCancelled ? 'ملغي / مرتجع (أُرجعت الكميات)' : 'مؤكد'}
                      </span>
                      <span className="rounded-lg bg-[#F3EEFF] px-2 py-0.5 text-[11px] font-bold text-[#6D28D9]">
                        المصدر: {sourceLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#14213D]/60">
                      الموظف: {ord.createdByName} ·{' '}
                      {new Date(ord.createdAt).toLocaleString('ar-IQ', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>

                  <div className="text-left">
                    <p className="text-[11px] text-[#14213D]/55">المبلغ النهائي</p>
                    <p className="font-mono text-base font-extrabold text-[#8F485E]">
                      {formatIqd(ord.totalAmount)}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#FAF8F5] p-3 text-xs space-y-1">
                  {ord.items.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span className="text-[#14213D] font-semibold">
                        {it.productName} – {it.branchPath} × {it.quantity}
                      </span>
                      <span className="font-mono font-bold text-[#14213D]/80 shrink-0">
                        {formatIqd(it.lineTotal)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1.5 mt-1.5 border-t border-[#14213D]/8 text-[#14213D]/70 space-y-0.5">
                    {(ord.customerName || ord.customerPhone || ord.governorate || ord.area || ord.address) && (
                      <p>
                        {[
                          ord.customerName,
                          ord.customerPhone,
                          ord.customerPhone2,
                          ord.governorate,
                          ord.area,
                          ord.address,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    <p className="text-[11px]">
                      الدفع: {formatPaymentMethodLabel(ord.paymentMethod)}
                      {ord.discount > 0 ? ` · الخصم: ${formatIqd(ord.discount)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSendOrder(ord)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-bold text-white hover:bg-[#15803D] cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>إرسال</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPrintOrder(ord)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-bold text-[#14213D] hover:bg-stone-50 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>طباعة الوصل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCardForOrder(ord)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3.5 text-xs font-bold text-[#8F485E] hover:bg-[#F6DCE4] cursor-pointer"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>بطاقة الطلب</span>
                  </button>
                  {!isCancelled && canCancelOrders && (
                    <button
                      type="button"
                      onClick={() => onCancelOrder(ord)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#B91C1C]/30 bg-[#FEF2F2] px-3.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer mr-auto"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>إلغاء وإرجاع الكميات</span>
                    </button>
                  )}
                  {isAdmin && onDeleteOrder && (
                    <button
                      type="button"
                      onClick={() => onDeleteOrder(ord)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
OrdersHistoryList.displayName = 'OrdersHistoryList';

/* -------------------------------------------------------------------------- */
/* Main Quick CartPage (Replaces old cart UI seamlessly)                      */
/* -------------------------------------------------------------------------- */
export const CartPage = memo<{
  userId?: number | null;
  isAdmin?: boolean;
  products: Product[];
  items: CartItem[];
  distinctCount: number;
  totalUnits: number;
  deliveryFee: number;
  discount: number;
  effectiveDiscount: number;
  paymentMethod: PaymentMethod;
  customer: CustomerInfo;
  orderSource: OrderSource;
  orderSourceOther: string;
  customerSyncVersion: number;
  draftResetVersion: number;
  clientRequestId: string;
  subtotal: number;
  totalAmount: number;
  lastConfirmedOrder: OrderRecord | null;
  orders: OrderRecord[];
  loadingOrders: boolean;
  canAdjustStock: boolean;
  canCancelOrders: boolean;
  initialTab?: 'cart' | 'orders';
  initialOrderStatusFilter?: 'all' | 'confirmed' | 'cancelled';
  initialNavTick?: number;
  onAddItem: (payload: {
    productId: string;
    nodeId: string | null;
    productName: string;
    productCode: string;
    branchPath: string;
    unitPrice: number;
    quantity?: number;
    imageId: string | null;
    maxAvailable?: number;
  }) => { ok: boolean; reason?: string } | void;
  onUpdateQty: (key: string, qty: number) => void;
  onRemoveItem: (key: string) => void;
  onSetDeliveryFee: (fee: number) => void;
  onSetDiscount: (discount: number) => void;
  onSetPaymentMethod: (method: PaymentMethod) => void;
  onUpdateCustomer: (patch: Partial<CustomerInfo>, syncForm?: boolean) => void;
  onSetOrderSource: (source: OrderSource, otherText?: string) => void;
  onSetOrderSourceOther: (text: string) => void;
  onClearCart: () => void;
  onStartNewOrder: () => void;
  onOrderConfirmed: (order: OrderRecord) => void;
  onRefreshOrders: () => void;
  onCancelOrder: (order: OrderRecord) => void;
  onDeleteOrder?: (order: OrderRecord) => void;
  onBrowseProducts: () => void;
  linkedConversationId?: string | null;
  linkedConversationLabel?: string | null;
  onClearLinkedConversation?: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}>(({
  userId,
  isAdmin = false,
  products,
  items,
  distinctCount,
  totalUnits,
  deliveryFee,
  discount,
  effectiveDiscount,
  paymentMethod,
  customer,
  orderSource,
  orderSourceOther,
  customerSyncVersion,
  draftResetVersion,
  clientRequestId,
  subtotal,
  totalAmount,
  lastConfirmedOrder,
  orders,
  loadingOrders,
  canAdjustStock,
  canCancelOrders,
  initialTab,
  initialOrderStatusFilter,
  initialNavTick = 0,
  onAddItem,
  onUpdateQty,
  onRemoveItem,
  onSetDeliveryFee,
  onSetDiscount,
  onSetPaymentMethod,
  onUpdateCustomer,
  onSetOrderSource,
  onSetOrderSourceOther,
  onClearCart,
  onStartNewOrder,
  onOrderConfirmed,
  onRefreshOrders,
  onCancelOrder,
  onDeleteOrder,
  onBrowseProducts,
  linkedConversationId,
  linkedConversationLabel,
  onClearLinkedConversation,
  onNotify,
}) => {
  const [tab, setTab] = useState<'cart' | 'orders'>(initialTab ?? 'cart');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'confirmed' | 'cancelled'>(
    initialOrderStatusFilter ?? 'all'
  );
  const [orderSourceFilter, setOrderSourceFilter] = useState<'all' | OrderSource>('all');
  const [printOrder, setPrintOrder] = useState<OrderRecord | null>(null);

  useEffect(() => {
    if (initialNavTick > 0) {
      if (initialTab) setTab(initialTab);
      if (initialOrderStatusFilter) setOrderStatusFilter(initialOrderStatusFilter);
    }
  }, [initialNavTick, initialTab, initialOrderStatusFilter]);

  const customerFormRef = useRef<CustomerInfoFormHandle | null>(null);
  const deliveryFeeRef = useRef<NumericFeeHandle | null>(null);
  const discountRef = useRef<NumericFeeHandle | null>(null);

  const [confirmingOrder, setConfirmingOrder] = useState(false);
  const confirmingRef = useRef(false);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [sendTargetOrder, setSendTargetOrder] = useState<OrderRecord | null>(null);
  const [sendSnapshotText, setSendSnapshotText] = useState('');
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardTargetData, setCardTargetData] = useState<OrderCardData | null>(null);

  const onRefreshOrdersRef = useRef(onRefreshOrders);
  onRefreshOrdersRef.current = onRefreshOrders;
  useEffect(() => {
    if (tab === 'orders') {
      onRefreshOrdersRef.current();
    }
  }, [tab]);

  const productsIndex = useMemo(() => {
    const map = new Map<string, ProductIndexEntry>();
    for (let i = 0; i < products.length; i += 1) {
      const p = products[i];
      const nodesMap = new Map<string, ProductNode>();
      for (let j = 0; j < p.nodes.length; j += 1) {
        nodesMap.set(p.nodes[j].id, p.nodes[j]);
      }
      map.set(p.id, { product: p, nodesMap });
    }
    return map;
  }, [products]);

  const itemAvailabilityMap = useMemo(() => {
    const map = new Map<string, number | null>();
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      map.set(it.key, getAvailableFromIndex(it, productsIndex));
    }
    return map;
  }, [items, productsIndex]);

  const shortageCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      const avail = itemAvailabilityMap.get(it.key) ?? null;
      if (avail === null || avail < it.quantity) count += 1;
    }
    return count;
  }, [items, itemAvailabilityMap]);

  const productsIndexRef = useRef(productsIndex);
  productsIndexRef.current = productsIndex;

  const handleApplyParsedCustomer = useCallback(
    (patch: Partial<CustomerInfo>) => {
      const latestLocal = customerFormRef.current?.flushAndGet();
      onUpdateCustomer(latestLocal ? { ...latestLocal, ...patch } : patch, true);
    },
    [onUpdateCustomer]
  );

  const handleCommitCustomer = useCallback(
    (patch: Partial<CustomerInfo>) => {
      onUpdateCustomer(patch, false);
    },
    [onUpdateCustomer]
  );

  const handleAddMatchedAiItem = useCallback(
    (aiItem: ParsedAiItem): boolean => {
      if (!aiItem.matchedProductId) return false;
      const entry = productsIndexRef.current.get(aiItem.matchedProductId);
      if (!entry) return false;
      const prod = entry.product;
      const avail = aiItem.matchedNodeId
        ? entry.nodesMap.get(aiItem.matchedNodeId)?.quantity
        : prod.nodes.length === 0
          ? prod.baseStock
          : undefined;
      const res = onAddItem({
        productId: prod.id,
        nodeId: aiItem.matchedNodeId,
        productName: prod.name,
        productCode: prod.code,
        branchPath: aiItem.matchedBranchPath || 'المنتج الرئيسي',
        unitPrice: aiItem.matchedUnitPrice ?? prod.salePrice,
        quantity: aiItem.quantity,
        imageId: aiItem.matchedImageId ?? prod.imageId,
        maxAvailable: avail,
      });
      if (res && res.ok === false) {
        onNotify('error', res.reason || 'الكمية غير متوفرة بالمخزن.');
        return false;
      }
      onNotify('success', `تمت إضافة «${prod.name}» إلى السلة.`);
      return true;
    },
    [onAddItem, onNotify]
  );

  const buildOrderText = useCallback(
    (targetOrder: OrderRecord | null): string => {
      const formatRecord = (ord: OrderRecord) =>
        buildOrderMessageText({
          orderNumber: ord.orderNumber,
          orderSource: ord.orderSource,
          orderSourceOther: ord.orderSourceOther,
          items: ord.items,
          subtotal: ord.subtotal,
          discount: ord.discount,
          deliveryFee: ord.deliveryFee,
          paymentMethod: ord.paymentMethod,
          totalAmount: ord.totalAmount,
          customer: {
            name: ord.customerName,
            phone: ord.customerPhone,
            phone2: ord.customerPhone2,
            governorate: ord.governorate,
            area: ord.area,
            address: ord.address,
            notes: ord.notes,
          },
        });
      if (targetOrder) {
        return formatRecord(targetOrder);
      }
      const latestCustomer = customerFormRef.current?.flushAndGet() ?? customer;
      const latestFee = deliveryFeeRef.current?.flushAndGet() ?? deliveryFee;
      const latestDiscount = discountRef.current?.flushAndGet() ?? discount;
      const effDiscount = Math.min(Math.max(0, latestDiscount), subtotal);
      const sourceOrder = items.length === 0 && lastConfirmedOrder ? lastConfirmedOrder : null;
      if (sourceOrder) return formatRecord(sourceOrder);
      return buildOrderMessageText({
        orderNumber: null,
        orderSource,
        orderSourceOther,
        items,
        subtotal,
        discount: effDiscount,
        deliveryFee: latestFee,
        paymentMethod,
        totalAmount: Math.max(0, subtotal - effDiscount) + latestFee,
        customer: latestCustomer,
      });
    },
    [
      customer,
      deliveryFee,
      discount,
      items,
      lastConfirmedOrder,
      orderSource,
      orderSourceOther,
      paymentMethod,
      subtotal,
    ]
  );

  const openSendForCurrent = useCallback(() => {
    setSendTargetOrder(null);
    setSendSnapshotText(buildOrderText(null));
    setSendModalOpen(true);
  }, [buildOrderText]);

  const openSendForOrder = useCallback(
    (order: OrderRecord) => {
      setSendTargetOrder(order);
      setSendSnapshotText(buildOrderText(order));
      setSendModalOpen(true);
    },
    [buildOrderText]
  );

  const handlePrintOrder = useCallback((order: OrderRecord) => {
    setPrintOrder(order);
    setTimeout(() => {
      try {
        window.print();
      } catch {
        // ignore print errors
      }
    }, 120);
  }, []);

  const handleCopyFinalMessage = useCallback(
    async (order: OrderRecord) => {
      const ok = await copyTextSafe(buildOrderText(order));
      onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ الرسالة النهائية.' : 'تعذر النسخ.');
    },
    [buildOrderText, onNotify]
  );

  const handleCopyCustomerOnly = useCallback(
    async (order: OrderRecord) => {
      const text = buildCustomerInfoText({
        name: order.customerName,
        phone: order.customerPhone,
        phone2: order.customerPhone2,
        governorate: order.governorate,
        area: order.area,
        address: order.address,
        notes: order.notes,
      });
      const ok = await copyTextSafe(text);
      onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ معلومات الزبون.' : 'تعذر النسخ.');
    },
    [onNotify]
  );

  const openCardForCurrent = useCallback(() => {
    const sourceOrder = items.length === 0 && lastConfirmedOrder ? lastConfirmedOrder : null;
    if (sourceOrder) {
      setCardTargetData({
        orderNumber: sourceOrder.orderNumber,
        createdAt: sourceOrder.createdAt,
        items: sourceOrder.items,
        subtotal: sourceOrder.subtotal,
        deliveryFee: sourceOrder.deliveryFee,
        totalAmount: sourceOrder.totalAmount,
        customer: {
          name: sourceOrder.customerName,
          phone: sourceOrder.customerPhone,
          phone2: sourceOrder.customerPhone2,
          governorate: sourceOrder.governorate,
          area: sourceOrder.area,
          address: sourceOrder.address,
          notes: sourceOrder.notes,
        },
      });
    } else {
      const latestCustomer = customerFormRef.current?.flushAndGet() ?? customer;
      const latestFee = deliveryFeeRef.current?.flushAndGet() ?? deliveryFee;
      const latestDiscount = discountRef.current?.flushAndGet() ?? discount;
      const effDiscount = Math.min(Math.max(0, latestDiscount), subtotal);
      setCardTargetData({
        orderNumber: 'مسودة',
        items,
        subtotal,
        deliveryFee: latestFee,
        totalAmount: Math.max(0, subtotal - effDiscount) + latestFee,
        customer: latestCustomer,
      });
    }
    setCardModalOpen(true);
  }, [items, lastConfirmedOrder, customer, deliveryFee, discount, subtotal]);

  const openCardForOrder = useCallback((order: OrderRecord) => {
    setCardTargetData({
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      items: order.items,
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      totalAmount: order.totalAmount,
      customer: {
        name: order.customerName,
        phone: order.customerPhone,
        phone2: order.customerPhone2,
        governorate: order.governorate,
        area: order.area,
        address: order.address,
        notes: order.notes,
      },
    });
    setCardModalOpen(true);
  }, []);

  const handleConfirmOrder = async () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    const latestCustomer = customerFormRef.current?.flushAndGet() ?? customer;
    const latestFee = deliveryFeeRef.current?.flushAndGet() ?? deliveryFee;
    const latestDiscount = discountRef.current?.flushAndGet() ?? discount;
    const effDiscount = Math.min(Math.max(0, latestDiscount), subtotal);

    setConfirmModalOpen(false);
    setConfirmingOrder(true);
    setConfirmError(null);
    try {
      const res = await authFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          clientRequestId,
          customerName: latestCustomer.name.trim(),
          customerPhone: latestCustomer.phone.trim(),
          customerPhone2: (latestCustomer.phone2 || '').trim(),
          governorate: latestCustomer.governorate.trim(),
          area: (latestCustomer.area || '').trim(),
          address: latestCustomer.address.trim(),
          notes: latestCustomer.notes.trim(),
          deliveryFee: latestFee,
          discount: effDiscount,
          paymentMethod,
          orderSource,
          orderSourceOther: orderSource === 'other' ? orderSourceOther.trim() : '',
          conversationId: linkedConversationId ?? null,
          items: items.map((it) => ({
            productId: it.productId,
            nodeId: it.nodeId,
            quantity: it.quantity,
          })),
        }),
      });
      const data = (await res.json()) as {
        order?: OrderRecord;
        duplicate?: boolean;
        error?: string;
      };
      if (!res.ok || !data.order) {
        throw new Error(data.error || 'تعذر تأكيد الطلب.');
      }
      onClearLinkedConversation?.();
      onOrderConfirmed(data.order);
      onNotify(
        'success',
        data.duplicate
          ? `تم تسجيل الطلب ${data.order.orderNumber} مسبقاً بدون تكرار الخصم.`
          : `تم تثبيت الطلب ${data.order.orderNumber} وخصم الكميات من المخزون.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تأكيد الطلب. تم الحفاظ على بيانات السلة.';
      setConfirmError(msg);
      onNotify('error', msg);
    } finally {
      confirmingRef.current = false;
      setConfirmingOrder(false);
    }
  };

  return (
    <>
      <PrintableReceipt order={printOrder} />

      <div className="mx-auto max-w-4xl space-y-4 inventory-stable-scroll no-print">
        {/* Top Tabs Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FCEEF2] text-[#8F485E]">
              <ShoppingCart className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold text-[#14213D] sm:text-xl">
                السلة السريعة
              </h1>
              <p className="text-xs text-[#14213D]/60">
                مستقلة عن الأشجار — محفوظة تلقائياً لكل موظف بشكل منفصل.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-[#F6F3EE] p-1">
            <button
              type="button"
              onClick={() => setTab('cart')}
              className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                tab === 'cart' ? 'bg-[#8F485E] text-white' : 'text-[#14213D]/65 hover:text-[#14213D]'
              }`}
            >
              <ShoppingCart className="h-4 w-4" />
              <span>السلة ({totalUnits})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                tab === 'orders' ? 'bg-[#8F485E] text-white' : 'text-[#14213D]/65 hover:text-[#14213D]'
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              <span>الطلبات ({orders.length})</span>
            </button>
          </div>
        </div>

        {tab === 'cart' ? (
          <div className="space-y-4">
            {/* Confirmed Order Panel */}
            {lastConfirmedOrder && items.length === 0 && (
              <div className="rounded-3xl border border-[#15803D]/25 bg-[#ECFDF5] p-5 space-y-3.5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-[#15803D]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-base font-extrabold text-[#14532D]">
                      تم تثبيت الطلب {lastConfirmedOrder.orderNumber} بنجاح
                    </p>
                    <p className="mt-0.5 text-xs text-[#166534]">
                      المبلغ النهائي المطلوب: <strong>{formatIqd(lastConfirmedOrder.totalAmount)}</strong> • الموظف: {lastConfirmedOrder.createdByName}
                    </p>
                  </div>
                </div>

                <pre className="rounded-2xl bg-white/85 border border-emerald-200 p-3 text-xs leading-relaxed text-[#14213D] whitespace-pre-wrap font-sans max-h-56 overflow-y-auto">
                  {buildOrderText(lastConfirmedOrder)}
                </pre>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyFinalMessage(lastConfirmedOrder)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#14213D] px-3.5 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
                  >
                    <Copy className="h-4 w-4" />
                    <span>نسخ الرسالة النهائية</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyCustomerOnly(lastConfirmedOrder)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-bold text-[#14213D] hover:bg-stone-50 cursor-pointer"
                  >
                    <Copy className="h-4 w-4" />
                    <span>نسخ معلومات الزبون</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintOrder(lastConfirmedOrder)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 text-xs font-bold text-[#14213D] hover:bg-stone-50 cursor-pointer"
                  >
                    <Printer className="h-4 w-4" />
                    <span>طباعة الوصل</span>
                  </button>
                  <a
                    href={buildDirectWhatsappUrl(
                      lastConfirmedOrder.customerPhone,
                      buildOrderText(lastConfirmedOrder)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-bold text-white hover:bg-[#15803D]"
                  >
                    <Send className="h-4 w-4" />
                    <span>فتح محادثة واتساب</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => openCardForOrder(lastConfirmedOrder)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#B86F82] px-3.5 text-xs font-bold text-white hover:bg-[#A65D71] cursor-pointer"
                  >
                    <ImageIcon className="h-4 w-4" />
                    <span>بطاقة الطلب</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStartNewOrder}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-700 px-3.5 text-xs font-bold text-white hover:bg-amber-800 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>إنشاء طلب جديد</span>
                  </button>
                </div>
              </div>
            )}

            {/* Error Banner (preserves cart items & customer data) */}
            {confirmError && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#B91C1C]/30 bg-[#FEF2F2] p-4 text-xs font-semibold text-[#991B1B]">
                <AlertCircle className="h-5 w-5 shrink-0 text-[#B91C1C]" />
                <div className="space-y-1">
                  <p className="leading-relaxed">{confirmError}</p>
                  <p className="text-[11px] opacity-80">تم الاحتفاظ بجميع منتجات السلة ومعلومات الزبون، عدّل المطلوب وأعد المحاولة.</p>
                </div>
              </div>
            )}

            {/* Section 1: Cart Items */}
            <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-extrabold text-[#14213D]">
                  المنتجات المختارة ({distinctCount} منتج · {totalUnits} قطعة)
                </h2>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setClearModalOpen(true)}
                    className="text-xs font-bold text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    إفراغ السلة
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="rounded-2xl bg-[#FAF8F5] px-5 py-8 text-center space-y-3">
                  <p className="text-sm font-bold text-[#14213D]">السلة فارغة حالياً</p>
                  <p className="text-xs text-[#14213D]/60">
                    ادخل لأي شجرة منتجات واضغط «إضافة» لتجميع القطع في سلة واحدة بسرعة.
                  </p>
                  <button
                    type="button"
                    onClick={onBrowseProducts}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#14213D] px-5 text-xs font-bold text-white hover:bg-[#1E2F54] cursor-pointer"
                  >
                    <span>تصفح المخزن والمنتجات</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {items.map((item) => (
                    <CartItemRow
                      key={item.key}
                      item={item}
                      availableQty={itemAvailabilityMap.get(item.key) ?? null}
                      onUpdateQty={onUpdateQty}
                      onRemoveItem={onRemoveItem}
                    />
                  ))}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={onBrowseProducts}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-4 text-xs font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>إضافة منتجات أخرى من المخزن</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Section 2: Fixed AI Parser Card */}
            <AiMessageParserCard
              userId={userId}
              resetVersion={draftResetVersion}
              onApplyParsedCustomer={handleApplyParsedCustomer}
              onAddMatchedAiItem={handleAddMatchedAiItem}
              onNotify={onNotify}
            />

            {/* Section 3: Customer Info with Returning Customer Lookup */}
            <CustomerInfoForm
              ref={customerFormRef}
              externalCustomer={customer}
              syncVersion={customerSyncVersion}
              onCommitCustomer={handleCommitCustomer}
              onApplyReturningSource={(src, other) => onSetOrderSource(src, other)}
            />

            {/* Section 3b: Order Source & Payment Method */}
            <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-5 space-y-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-extrabold text-[#14213D]">
                    مصدر الطلب
                  </h2>
                  {linkedConversationLabel && (
                    <span className="rounded-lg bg-[#F3EEFF] px-2.5 py-1 text-[11px] font-bold text-[#6D28D9]">
                      مرتبط بمحادثة: {linkedConversationLabel}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {ORDER_SOURCE_OPTIONS.map((opt) => {
                    const selected = orderSource === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onSetOrderSource(opt.value)}
                        className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                          selected
                            ? 'border-[#6D28D9] bg-[#F3EEFF] text-[#6D28D9]'
                            : 'border-[#14213D]/12 bg-[#FAF8F5] text-[#14213D]/80 hover:bg-[#EFEAE2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {orderSource === 'other' && (
                  <input
                    type="text"
                    value={orderSourceOther}
                    onChange={(e) => onSetOrderSourceOther(e.target.value)}
                    maxLength={100}
                    placeholder="اكتب مصدر الطلب يدوياً..."
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm text-[#14213D] focus:border-[#6D28D9] focus:bg-white focus:outline-none"
                  />
                )}
              </div>

              <div className="border-t border-[#14213D]/8 pt-4 space-y-2.5">
                <h2 className="font-display text-sm font-extrabold text-[#14213D]">طريقة الدفع</h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PAYMENT_METHOD_OPTIONS.map((opt) => {
                    const selected = paymentMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onSetPaymentMethod(opt.value)}
                        className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                          selected
                            ? 'border-[#8F485E] bg-[#FCEEF2] text-[#8F485E]'
                            : 'border-[#14213D]/12 bg-[#FAF8F5] text-[#14213D]/80 hover:bg-[#EFEAE2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Section 4: Order Summary & Actions */}
            <div className="rounded-3xl border border-[#B86F82]/30 bg-gradient-to-b from-[#FDF4F6] to-[#FAF2EA] p-4 shadow-sm sm:p-6 space-y-4">
              <h2 className="font-display text-base font-extrabold text-[#6B2F43]">
                ملخص الطلب
              </h2>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2 text-xs text-[#5C3A45]">
                  <span>عدد المنتجات المختلفة</span>
                  <span className="font-mono font-extrabold text-[#3D262E]">{distinctCount}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#5C3A45]">
                  <span>إجمالي عدد القطع</span>
                  <span className="font-mono font-extrabold text-[#3D262E]">{totalUnits}</span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#B86F82]/15 pt-2.5">
                  <span className="font-semibold text-[#5C3A45]">مجموع أسعار المنتجات</span>
                  <span className="font-mono text-base font-extrabold tabular-nums text-[#3D262E]">
                    {formatIqd(subtotal)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#5C3A45]">أجور التوصيل</span>
                  <div className="flex items-center gap-2">
                    <NumericFeeInput
                      ref={deliveryFeeRef}
                      value={deliveryFee}
                      fallback={DEFAULT_DELIVERY_FEE_IQD}
                      label="أجور التوصيل بالدينار"
                      onCommit={onSetDeliveryFee}
                    />
                    <span className="text-xs font-bold text-[#6B2F43]">دينار</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#5C3A45]">الخصم</span>
                  <div className="flex items-center gap-2">
                    <NumericFeeInput
                      ref={discountRef}
                      value={discount}
                      fallback={0}
                      label="الخصم بالدينار"
                      onCommit={onSetDiscount}
                    />
                    <span className="text-xs font-bold text-[#6B2F43]">دينار</span>
                  </div>
                </div>

                {effectiveDiscount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-xs text-emerald-700 font-bold">
                    <span>الخصم المطبق</span>
                    <span className="font-mono">- {formatIqd(effectiveDiscount)}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-[#B86F82]/30 pt-3">
                  <span className="font-display text-base font-extrabold text-[#6B2F43]">
                    المبلغ النهائي المطلوب
                  </span>
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-[#6B2F43]">
                    {formatIqd(totalAmount)}
                  </span>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 pt-1">
                <button
                  type="button"
                  disabled={
                    items.length === 0 ||
                    confirmingOrder ||
                    !canAdjustStock ||
                    shortageCount > 0
                  }
                  onClick={() => {
                    setConfirmError(null);
                    setConfirmModalOpen(true);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-extrabold text-white transition hover:bg-[#166534] disabled:opacity-45 cursor-pointer sm:col-span-2"
                >
                  {confirmingOrder ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5" />
                  )}
                  <span>{confirmingOrder ? 'جاري تثبيت الطلب...' : 'تأكيد الطلب وخصم المخزون'}</span>
                </button>

                <button
                  type="button"
                  disabled={items.length === 0 && !lastConfirmedOrder}
                  onClick={openSendForCurrent}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#16A34A] px-4 text-sm font-bold text-white transition hover:bg-[#15803D] disabled:opacity-45 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  <span>إرسال / نسخ الرسالة</span>
                </button>

                <button
                  type="button"
                  disabled={items.length === 0 && !lastConfirmedOrder}
                  onClick={openCardForCurrent}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#B86F82] px-4 text-sm font-bold text-white transition hover:bg-[#A65D71] disabled:opacity-45 cursor-pointer"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>بطاقة الطلب المصورة</span>
                </button>
              </div>

              {shortageCount > 0 && items.length > 0 && (
                <p className="text-xs font-semibold text-[#B91C1C]">
                  يوجد {shortageCount} صنف كميته المطلوبة أكبر من المتوفر بالمخزن — عدّل الكمية قبل تأكيد الطلب.
                </p>
              )}
            </div>
          </div>
        ) : (
          <OrdersHistoryList
            orders={orders}
            loadingOrders={loadingOrders}
            canCancelOrders={canCancelOrders}
            isAdmin={isAdmin}
            statusFilter={orderStatusFilter}
            onStatusFilterChange={setOrderStatusFilter}
            sourceFilter={orderSourceFilter}
            onSourceFilterChange={setOrderSourceFilter}
            onSendOrder={openSendForOrder}
            onOpenCardForOrder={openCardForOrder}
            onPrintOrder={handlePrintOrder}
            onCancelOrder={onCancelOrder}
            onDeleteOrder={onDeleteOrder}
          />
        )}

        <ConfirmModal
          open={confirmModalOpen}
          title="تأكيد الطلب وخصم المخزون"
          message={`هل أنت متأكد من تأكيد الطلب (${distinctCount} منتج · ${totalUnits} قطعة) بقيمة نهائية ${formatIqd(totalAmount)} وخصم الكميات من المخزون؟`}
          confirmLabel="تأكيد الطلب الآن"
          loading={confirmingOrder}
          onCancel={() => setConfirmModalOpen(false)}
          onConfirm={() => void handleConfirmOrder()}
        />

        <ConfirmModal
          open={clearModalOpen}
          title="إفراغ السلة"
          message="هل أنت متأكد من إفراغ جميع المنتجات داخل السلة الحالية؟ لن يتأثر المخزون."
          confirmLabel="إفراغ السلة"
          danger
          onCancel={() => setClearModalOpen(false)}
          onConfirm={() => {
            setClearModalOpen(false);
            onClearCart();
            setConfirmError(null);
            onNotify('success', 'تم إفراغ السلة.');
          }}
        />

        <OrderSendModal
          open={sendModalOpen}
          messageText={sendSnapshotText}
          orderNumber={
            sendTargetOrder?.orderNumber ??
            (items.length === 0 ? lastConfirmedOrder?.orderNumber ?? null : null)
          }
          onClose={() => setSendModalOpen(false)}
          onOpenCard={() => {
            if (sendTargetOrder) openCardForOrder(sendTargetOrder);
            else openCardForCurrent();
          }}
          onNotify={onNotify}
        />

        <OrderCardModal
          open={cardModalOpen}
          cardData={cardTargetData}
          onClose={() => setCardModalOpen(false)}
          onNotify={onNotify}
        />
      </div>
    </>
  );
});
CartPage.displayName = 'CartPage';
