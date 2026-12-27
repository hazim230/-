import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Image as ImageIcon,
  Loader2,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { copyTextToClipboard } from '../lib/shareUtils.ts';
import {
  MARKETING_POST_TYPE_LABELS,
  type MarketingDialect,
  type MarketingLength,
  type MarketingPostRecord,
  type MarketingPostType,
} from '../shared/featuresTypes.ts';
import type { Product } from '../shared/types.ts';

const POST_TYPES = Object.keys(MARKETING_POST_TYPE_LABELS) as MarketingPostType[];

export const MarketingStudioModal: React.FC<{
  open: boolean;
  primaryProduct: Product;
  allProducts: Product[];
  onClose: () => void;
  onSendToStory: (product: Product, text: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, primaryProduct, allProducts, onClose, onSendToStory, onNotify }) => {
  const [tab, setTab] = useState<'generate' | 'saved'>('generate');
  const [selectedIds, setSelectedIds] = useState<string[]>([primaryProduct.id]);
  const [postType, setPostType] = useState<MarketingPostType>('instagram_caption');
  const [dialect, setDialect] = useState<MarketingDialect>('iraqi');
  const [length, setLength] = useState<MarketingLength>('medium');
  const [useEmoji, setUseEmoji] = useState(true);
  const [variationsCount, setVariationsCount] = useState(2);
  const [customHint, setCustomHint] = useState('');

  const [generating, setGenerating] = useState(false);
  const [variations, setVariations] = useState<string[]>([]);
  const [savingIdx, setSavingIdx] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [savedPosts, setSavedPosts] = useState<MarketingPostRecord[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedIds([primaryProduct.id]);
      setVariations([]);
      setCustomHint('');
      setTab('generate');
    } else {
      abortRef.current?.abort();
    }
  }, [open, primaryProduct.id]);

  const loadSavedPosts = useCallback(async () => {
    setLoadingSaved(true);
    try {
      const res = await authFetch(`/api/marketing-posts?productId=${encodeURIComponent(primaryProduct.id)}`);
      if (res.ok) {
        const data = (await res.json()) as { posts: MarketingPostRecord[] };
        setSavedPosts(data.posts || []);
      }
    } finally {
      setLoadingSaved(false);
    }
  }, [primaryProduct.id]);

  useEffect(() => {
    if (open && tab === 'saved') {
      void loadSavedPosts();
    }
  }, [open, tab, loadSavedPosts]);

  const otherProducts = useMemo(
    () => allProducts.filter((p) => p.id !== primaryProduct.id),
    [allProducts, primaryProduct.id]
  );

  if (!open) return null;

  const toggleProduct = (id: string) => {
    if (id === primaryProduct.id) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 10 ? [...prev, id] : prev
    );
  };

  const handleGenerate = async () => {
    setGenerating(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await authFetch('/api/ai/marketing-generate', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          productIds: selectedIds,
          postType,
          dialect,
          length,
          useEmoji,
          variationsCount,
          customHint: customHint.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { variations?: string[]; error?: string };
      if (!res.ok || !data.variations) throw new Error(data.error || 'تعذر توليد المحتوى.');
      setVariations(data.variations);
      onNotify('success', 'تم توليد الصيغ التسويقية من بيانات المنتج الحقيقية فقط.');
    } catch (err) {
      if (controller.signal.aborted) return;
      onNotify('error', err instanceof Error ? err.message : 'تعذر توليد المحتوى.');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setGenerating(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      onNotify('success', 'تم نسخ النص.');
    } else {
      onNotify('error', 'تعذر النسخ.');
    }
  };

  const handleShare = async (text: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopy(text, 'share');
  };

  const handleSave = async (content: string, idx: number) => {
    if (!content.trim()) return;
    setSavingIdx(idx);
    try {
      const res = await authFetch('/api/marketing-posts', {
        method: 'POST',
        body: JSON.stringify({
          productId: primaryProduct.id,
          productIds: selectedIds,
          postType,
          dialect,
          length,
          useEmoji,
          content,
        }),
      });
      const data = (await res.json()) as { post?: MarketingPostRecord; error?: string };
      if (!res.ok || !data.post) throw new Error(data.error || 'تعذر حفظ النص.');
      onNotify('success', 'تم حفظ النص داخل المنتج لاستخدامه لاحقاً.');
      setSavedPosts((prev) => [data.post!, ...prev]);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر الحفظ.');
    } finally {
      setSavingIdx(null);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    try {
      const res = await authFetch(`/api/marketing-posts/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('تعذر حذف النص.');
      setSavedPosts((prev) => prev.filter((p) => p.id !== id));
      onNotify('success', 'تم حذف النص المحفوظ.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر الحذف.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-3xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#14213D]/8 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold text-[#14213D] truncate">
              إنشاء محتوى تسويقي — {primaryProduct.name}
            </h2>
            <p className="text-xs text-[#14213D]/60">
              يسحب تلقائياً السعر الحالي والمواصفات والألوان والقياسات المتوفرة فقط دون اختلاق أي بيانات.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-[#F6F3EE] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-[#14213D]/8 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab('generate')}
            className={`min-h-[38px] rounded-xl px-4 text-xs font-bold cursor-pointer ${
              tab === 'generate' ? 'bg-[#8F485E] text-white' : 'bg-[#F6F3EE] text-[#14213D]/70'
            }`}
          >
            توليد محتوى جديد
          </button>
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`min-h-[38px] rounded-xl px-4 text-xs font-bold cursor-pointer ${
              tab === 'saved' ? 'bg-[#8F485E] text-white' : 'bg-[#F6F3EE] text-[#14213D]/70'
            }`}
          >
            النصوص المحفوظة ({savedPosts.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {tab === 'generate' ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">نوع المحتوى</span>
                  <select
                    value={postType}
                    onChange={(e) => setPostType(e.target.value as MarketingPostType)}
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-sm font-semibold focus:border-[#8F485E] focus:outline-none"
                  >
                    {POST_TYPES.map((pt) => (
                      <option key={pt} value={pt}>
                        {MARKETING_POST_TYPE_LABELS[pt]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">اللهجة</span>
                  <select
                    value={dialect}
                    onChange={(e) => setDialect(e.target.value as MarketingDialect)}
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-sm font-semibold focus:border-[#8F485E] focus:outline-none"
                  >
                    <option value="iraqi">اللهجة العراقية</option>
                    <option value="fusha">العربية الفصحى</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">طول النص</span>
                  <select
                    value={length}
                    onChange={(e) => setLength(e.target.value as MarketingLength)}
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-sm font-semibold focus:border-[#8F485E] focus:outline-none"
                  >
                    <option value="short">قصير</option>
                    <option value="medium">متوسط</option>
                    <option value="detailed">مفصل</option>
                  </select>
                </label>

                <div className="flex items-end gap-3 pb-1">
                  <label className="flex min-h-[42px] flex-1 items-center gap-2 rounded-xl bg-[#FAF8F5] px-3 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useEmoji}
                      onChange={(e) => setUseEmoji(e.target.checked)}
                      className="h-4 w-4 accent-[#8F485E]"
                    />
                    <span>استخدام الإيموجي</span>
                  </label>
                  <select
                    value={variationsCount}
                    onChange={(e) => setVariationsCount(Number(e.target.value))}
                    aria-label="عدد الصيغ"
                    className="min-h-[42px] rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-xs font-bold"
                  >
                    <option value={1}>صيغة واحدة</option>
                    <option value={2}>صيغتان</option>
                    <option value={3}>3 صيغ</option>
                  </select>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#14213D]">توجيه إضافي (اختياري)</span>
                <input
                  type="text"
                  value={customHint}
                  onChange={(e) => setCustomHint(e.target.value)}
                  placeholder="مثال: ركز على أنه مناسب للعيد أو الدوام..."
                  className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm focus:border-[#8F485E] focus:outline-none"
                />
              </label>

              {/* Multi-product selection across different trees */}
              {otherProducts.length > 0 && (
                <div className="rounded-2xl bg-[#FAF8F5] p-3 space-y-2">
                  <p className="text-xs font-bold text-[#14213D]">
                    دمج منتجات أخرى في نفس الإعلان (اختياري — {selectedIds.length} محدد):
                  </p>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {otherProducts.slice(0, 40).map((p) => {
                      const active = selectedIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleProduct(p.id)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'bg-[#8F485E] text-white'
                              : 'bg-white text-[#14213D]/75 border border-[#14213D]/10'
                          }`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerate()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#8F485E] px-5 text-sm font-extrabold text-white hover:bg-[#7A3B4E] disabled:opacity-60 cursor-pointer"
              >
                {generating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
                <span>{generating ? 'جاري توليد المحتوى التسويقي...' : 'توليد المحتوى بالذكاء الاصطناعي'}</span>
              </button>

              {/* Generated Variations */}
              {variations.length > 0 && (
                <div className="space-y-3 pt-1">
                  {variations.map((text, idx) => (
                    <div key={idx} className="rounded-2xl border border-[#B86F82]/30 bg-[#FDF4F6]/60 p-3.5 space-y-2.5">
                      <p className="text-xs font-extrabold text-[#8F485E]">
                        صيغة {idx + 1} (قابلة للتعديل)
                      </p>
                      <textarea
                        value={text}
                        rows={5}
                        onChange={(e) => {
                          const val = e.target.value;
                          setVariations((prev) => prev.map((v, i) => (i === idx ? val : v)));
                        }}
                        className="w-full rounded-xl border border-[#14213D]/15 bg-white p-3 text-sm leading-relaxed text-[#14213D] focus:border-[#8F485E] focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(text, `v-${idx}`)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-[#14213D] shadow-sm cursor-pointer"
                        >
                          {copiedKey === `v-${idx}` ? <Check className="h-4 w-4 text-[#15803D]" /> : <Copy className="h-4 w-4" />}
                          <span>نسخ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShare(text)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-[#14213D] shadow-sm cursor-pointer"
                        >
                          <Share2 className="h-4 w-4" />
                          <span>مشاركة</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingIdx === idx}
                          onClick={() => void handleSave(text, idx)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#14213D] px-3 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                        >
                          {savingIdx === idx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-4 w-4" />}
                          <span>حفظ بالمنتج</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSendToStory(primaryProduct, text);
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3 text-xs font-bold text-[#8F485E] hover:bg-[#F6DCE4] cursor-pointer"
                        >
                          <ImageIcon className="h-4 w-4" />
                          <span>إرسال إلى مصمم الستوري</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {loadingSaved ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-[#8F485E]" />
                </div>
              ) : savedPosts.length === 0 ? (
                <p className="rounded-2xl bg-[#FAF8F5] py-10 text-center text-sm font-semibold text-[#14213D]/60">
                  لا توجد نصوص تسويقية محفوظة لهذا المنتج بعد.
                </p>
              ) : (
                savedPosts.map((post) => (
                  <div key={post.id} className="rounded-2xl border border-[#14213D]/10 bg-[#FAF8F5] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#14213D]/60">
                      <span className="font-bold text-[#8F485E]">
                        {MARKETING_POST_TYPE_LABELS[post.postType]} · {post.dialect === 'iraqi' ? 'عراقي' : 'فصحى'}
                      </span>
                      <span>
                        {new Date(post.createdAt).toLocaleDateString('ar-IQ')}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#14213D]">
                      {post.content}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(post.content, post.id)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-3 text-xs font-bold text-[#14213D] cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>نسخ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSendToStory(primaryProduct, post.content);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#FCEEF2] px-3 text-xs font-bold text-[#8F485E] cursor-pointer"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        <span>إرسال للستوري</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSaved(post.id)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#FEF2F2] px-3 text-xs font-bold text-[#B91C1C] cursor-pointer mr-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
