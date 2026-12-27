import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Copy,
  FileText,
  MessageCircle,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  buildPriceSpecsCaption,
  extractProductSpecValues,
  getLiveColorsAndSizes,
  loadPriceSpecsTemplate,
  savePriceSpecsTemplate,
  type PriceSpecsTemplate,
} from '../lib/priceSpecsHelper.ts';
import { copyTextToClipboard } from '../lib/shareUtils.ts';
import { formatPrice, mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import { ProductThumbnail } from './StockBadge.tsx';

function openExternalLink(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const PriceSpecsCardModal: React.FC<{
  open: boolean;
  products: Product[];
  initialProductId?: string | null;
  settings: AppSettings;
  onClose: () => void;
  onSendToMessages?: (text: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, products, initialProductId, settings, onClose, onSendToMessages, onNotify }) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialProductId ?? null);
  const [template, setTemplate] = useState<PriceSpecsTemplate>(() => loadPriceSpecsTemplate());

  // Editable fields pulled live from selected product
  const [salePrice, setSalePrice] = useState('');
  const [colorsText, setColorsText] = useState('');
  const [sizesText, setSizesText] = useState('');
  const [fabric, setFabric] = useState('');
  const [components, setComponents] = useState('');
  const [extraSpecs, setExtraSpecs] = useState('');
  const [caption, setCaption] = useState('');
  const [copied, setCopied] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedId) ?? null,
    [products, selectedId]
  );

  const liveInfo = useMemo(
    () => (selectedProduct ? getLiveColorsAndSizes(selectedProduct) : null),
    [selectedProduct]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 60);
    return products
      .filter((p) => `${p.name} ${p.code} ${p.category}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [products, search]);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      return;
    }
    const nextId = initialProductId || selectedId || products[0]?.id || null;
    setSelectedId(nextId);
  }, [open, initialProductId]);

  // Refresh live product fields whenever selected product changes or live inventory updates
  useEffect(() => {
    if (!selectedProduct) return;
    const live = getLiveColorsAndSizes(selectedProduct);
    const specs = extractProductSpecValues(selectedProduct);
    setSalePrice(String(selectedProduct.salePrice || ''));
    setColorsText(live.colorsText);
    setSizesText(live.sizesText);
    setFabric(specs.fabric);
    setComponents(specs.components);
    setExtraSpecs(specs.extra);

    const built = buildPriceSpecsCaption({
      product: selectedProduct,
      settings,
      template,
      salePrice: selectedProduct.salePrice || 0,
      colorsText: live.colorsText,
      sizesText: live.sizesText,
      fabric: specs.fabric,
      components: specs.components,
      extraSpecs: specs.extra,
    });
    setCaption(built);
  }, [selectedProduct?.id, selectedProduct?.updatedAt, selectedProduct?.totalStock]);

  if (!open) return null;

  const handleGenerate = () => {
    if (!selectedProduct) return;
    const built = buildPriceSpecsCaption({
      product: selectedProduct,
      settings,
      template,
      salePrice: Number(salePrice) || 0,
      colorsText,
      sizesText,
      fabric,
      components,
      extraSpecs,
    });
    setCaption(built);
    onNotify('success', 'تم تحديث الكليشة حسب البيانات والمخزون الحالي.');
  };

  const handleCopy = async () => {
    if (!caption.trim()) return;
    const ok = await copyTextToClipboard(caption);
    if (ok) {
      setCopied(true);
      onNotify('success', 'تم نسخ الكليشة بنجاح.');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify('error', 'تعذر النسخ إلى الحافظة.');
    }
  };

  const handleSendWhatsApp = () => {
    if (!caption.trim()) return;
    openExternalLink(`https://api.whatsapp.com/send?text=${encodeURIComponent(caption)}`);
    onNotify('success', 'تم تجهيز الكليشة وفتح واتساب (لا يتم الإرسال تلقائياً).');
  };

  const handleSaveTemplate = () => {
    savePriceSpecsTemplate(template);
    onNotify('success', 'تم حفظ قالب الكليشة المفضل.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14213D]/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF8F5] shadow-2xl sm:h-[88dvh] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#14213D]/10 bg-white px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="h-5 w-5 text-[#8F485E] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-extrabold text-[#14213D] truncate">
                كليشة السعر والمواصفات
              </h2>
              <p className="text-xs text-[#14213D]/60 truncate">
                تسحب السعر والألوان والقياسات المتوفرة فقط بدون خصم المخزون
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="grid flex-1 gap-4 overflow-y-auto p-4 sm:p-5 lg:grid-cols-12">
          {/* Product Picker (Right column in RTL) */}
          <div className="rounded-2xl bg-white p-4 shadow-sm lg:col-span-4 space-y-3 flex flex-col max-h-[320px] lg:max-h-none">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#14213D]/40" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="اختر منتجاً من المخزن..."
                className="min-h-[42px] w-full rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] pr-9 pl-3 text-xs focus:border-[#8F485E] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto">
              {filteredProducts.map((p) => {
                const active = p.id === selectedId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-right transition cursor-pointer ${
                      active ? 'border-[#8F485E] bg-[#FCEEF2]/60' : 'border-transparent hover:bg-[#F6F3EE]'
                    }`}
                  >
                    <ProductThumbnail
                      src={mediaUrl(p.imageId)}
                      alt={p.name}
                      className="h-10 w-10 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#14213D]">{p.name}</p>
                      <p className="truncate text-[11px] text-[#14213D]/55 font-mono tabular-nums">
                        {formatPrice(p.salePrice, settings.currencyLabel || 'دينار')} · {p.totalStock <= 0 ? 'نافد' : `متوفر ${p.totalStock}`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fields & Preview */}
          <div className="space-y-4 lg:col-span-8">
            {!selectedProduct ? (
              <div className="rounded-2xl bg-white p-8 text-center text-sm text-[#14213D]/60 shadow-sm">
                اختر منتجاً لإنشاء الكليشة الخاصة به.
              </div>
            ) : (
              <>
                {liveInfo?.isSoldOut && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[#B91C1C]/25 bg-[#FEF2F2] p-3.5 text-xs font-bold text-[#B91C1C]">
                    <AlertTriangle className="h-5 w-5 shrink-0" />
                    <span>تنبيه: هذا المنتج نافد بالكامل حالياً من المخزون.</span>
                  </div>
                )}

                <div className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#14213D]">
                      بيانات المنتج: {selectedProduct.name}
                    </h3>
                    <button
                      type="button"
                      onClick={handleSaveTemplate}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#F6F3EE] px-3 text-[11px] font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      حفظ القالب المفضل
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#14213D]/65">السعر (دينار)</label>
                      <input
                        type="number"
                        min="0"
                        value={salePrice}
                        onChange={(e) => setSalePrice(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-[#14213D]/15 px-3 font-mono tabular-nums text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#14213D]/65">أجور التوصيل (دينار)</label>
                      <input
                        type="number"
                        min="0"
                        value={template.deliveryFee}
                        onChange={(e) => setTemplate((t) => ({ ...t, deliveryFee: Math.max(0, Number(e.target.value) || 0) }))}
                        className="min-h-[40px] w-full rounded-xl border border-[#14213D]/15 px-3 font-mono tabular-nums text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#14213D]/65">الألوان المتوفرة</label>
                      <input
                        type="text"
                        value={colorsText}
                        onChange={(e) => setColorsText(e.target.value)}
                        placeholder="مثال: نيلي، وردي، زيتوني"
                        className="min-h-[40px] w-full rounded-xl border border-[#14213D]/15 px-3 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#14213D]/65">القياسات المتوفرة</label>
                      <input
                        type="text"
                        value={sizesText}
                        onChange={(e) => setSizesText(e.target.value)}
                        placeholder="مثال: من عمر 6 إلى 14 سنة"
                        className="min-h-[40px] w-full rounded-xl border border-[#14213D]/15 px-3 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#14213D]/65">نوع القماش (لا يُخترع تلقائياً)</label>
                      <input
                        type="text"
                        value={fabric}
                        onChange={(e) => setFabric(e.target.value)}
                        placeholder="مثال: شامو تركي"
                        className="min-h-[40px] w-full rounded-xl border border-[#14213D]/15 px-3 text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#14213D]/65">مكونات المنتج</label>
                      <input
                        type="text"
                        value={components}
                        onChange={(e) => setComponents(e.target.value)}
                        placeholder="مثال: جاكيت وبنطلون"
                        className="min-h-[40px] w-full rounded-xl border border-[#14213D]/15 px-3 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#14213D]/65">مواصفات إضافية</label>
                      <input
                        type="text"
                        value={extraSpecs}
                        onChange={(e) => setExtraSpecs(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-[#14213D]/15 px-3 text-xs"
                      />
                    </div>

                    <div className="flex items-end gap-3">
                      <label className="flex min-h-[40px] items-center gap-2 text-xs font-bold text-[#14213D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={template.useEmoji}
                          onChange={(e) => setTemplate((t) => ({ ...t, useEmoji: e.target.checked }))}
                          className="h-4 w-4 accent-[#8F485E]"
                        />
                        <span>رموز تعبيرية خفيفة</span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-[#14213D]/65">سياسة فحص الطلب أمام المندوب</label>
                    <textarea
                      rows={2}
                      value={template.inspectionPolicy}
                      onChange={(e) => setTemplate((t) => ({ ...t, inspectionPolicy: e.target.value }))}
                      className="w-full rounded-xl border border-[#14213D]/15 p-2.5 text-xs leading-relaxed"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerate}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#14213D] px-4 text-xs font-bold text-white hover:bg-[#1E2F54] cursor-pointer"
                  >
                    <FileText className="h-4 w-4" />
                    <span>إنشاء الكليشة</span>
                  </button>
                </div>

                {/* Editable Generated Output */}
                <div className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
                  <label className="block font-display text-sm font-bold text-[#14213D]">
                    الكليشة النهائية (قابلة للتعديل قبل الإرسال)
                  </label>
                  <textarea
                    rows={8}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    className="w-full rounded-2xl border border-[#14213D]/15 bg-[#FAF8F5] p-3.5 text-sm leading-relaxed text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#F6F3EE] px-4 text-xs font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                    >
                      {copied ? <Check className="h-4 w-4 text-[#15803D]" /> : <Copy className="h-4 w-4" />}
                      <span>{copied ? 'تم النسخ!' : 'نسخ الكليشة'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSendWhatsApp}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-[#15803D] cursor-pointer"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>إرسال للزبون (واتساب)</span>
                    </button>

                    {onSendToMessages && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendToMessages(caption);
                          onClose();
                        }}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#8F485E] px-4 text-xs font-bold text-white hover:bg-[#7A3B4F] cursor-pointer"
                      >
                        <Send className="h-4 w-4" />
                        <span>إرسال إلى قسم الرسائل</span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
