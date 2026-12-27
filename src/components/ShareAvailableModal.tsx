import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Download,
  Eye,
  Filter,
  Image as ImageIcon,
  Loader2,
  Send,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  collectAvailableProducts,
  generateAvailableCatalogImages,
  loadSavedCatalogPreset,
  saveCatalogPreset,
  type AvailableCatalogConfig,
  type CatalogAspectId,
  type CatalogCardStyle,
  type CatalogFontId,
  type CatalogLogoPosition,
  type CatalogTemplateId,
  type RenderedCatalogImage,
} from '../lib/availableCatalogRenderer.ts';
import { formatPrice, mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import { ProductThumbnail } from './StockBadge.tsx';

function revokeImages(list: RenderedCatalogImage[]) {
  for (const item of list) {
    try {
      URL.revokeObjectURL(item.url);
    } catch {
      // ignore
    }
  }
}

export const ShareAvailableModal: React.FC<{
  open: boolean;
  products: Product[];
  settings: AppSettings;
  onClose: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, products, settings, onClose, onNotify }) => {
  const [step, setStep] = useState<'select' | 'design' | 'preview'>('select');
  const [config, setConfig] = useState<AvailableCatalogConfig>(() => loadSavedCatalogPreset());

  // Filters
  const [genderFilter, setGenderFilter] = useState<'all' | 'boys' | 'girls'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [colorFilter, setColorFilter] = useState('all');
  const [sizeFilter, setSizeFilter] = useState('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [search, setSearch] = useState('');
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());

  // Render state
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, label: '' });
  const [renderedImages, setRenderedImages] = useState<RenderedCatalogImage[]>([]);
  const [zoomImage, setZoomImage] = useState<RenderedCatalogImage | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Collect live available products only (no depleted products, no duplicates)
  const availableList = useMemo(() => {
    if (!open) return [];
    return collectAvailableProducts(products);
  }, [open, products]);

  // Extract unique filter values from available items
  const filterOptions = useMemo(() => {
    const categories = new Set<string>();
    const colors = new Set<string>();
    const sizes = new Set<string>();
    for (const item of availableList) {
      if (item.product.category.trim()) categories.add(item.product.category.trim());
      item.availableColors.forEach((c) => colors.add(c));
      item.availableSizes.forEach((s) => sizes.add(s));
    }
    return {
      categories: Array.from(categories).sort((a, b) => a.localeCompare(b, 'ar')),
      colors: Array.from(colors).sort((a, b) => a.localeCompare(b, 'ar')),
      sizes: Array.from(sizes).sort((a, b) => a.localeCompare(b, 'ar')),
    };
  }, [availableList]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minP = minPrice.trim() ? Number(minPrice) : null;
    const maxP = maxPrice.trim() ? Number(maxPrice) : null;
    return availableList.filter((item) => {
      if (genderFilter !== 'all' && item.gender !== genderFilter && item.gender !== 'unisex') {
        return false;
      }
      if (categoryFilter !== 'all' && item.product.category.trim() !== categoryFilter) {
        return false;
      }
      if (colorFilter !== 'all' && !item.availableColors.includes(colorFilter)) {
        return false;
      }
      if (sizeFilter !== 'all' && !item.availableSizes.includes(sizeFilter)) {
        return false;
      }
      if (minP !== null && Number.isFinite(minP) && item.product.salePrice < minP) return false;
      if (maxP !== null && Number.isFinite(maxP) && item.product.salePrice > maxP) return false;
      if (q) {
        const hay = `${item.product.name} ${item.product.code} ${item.product.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [availableList, genderFilter, categoryFilter, colorFilter, sizeFilter, minPrice, maxPrice, search]);

  const selectedItems = useMemo(
    () => filteredList.filter((item) => !excludedIds.has(item.product.id)),
    [filteredList, excludedIds]
  );

  // Cleanup object URLs on close/unmount
  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setRenderedImages((prev) => {
        revokeImages(prev);
        return [];
      });
      setZoomImage(null);
      setStep('select');
      setGenerating(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      setRenderedImages((prev) => {
        revokeImages(prev);
        return [];
      });
    };
  }, []);

  if (!open) return null;

  const toggleProduct = (productId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const selectAllVisible = () => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      filteredList.forEach((it) => next.delete(it.product.id));
      return next;
    });
  };

  const deselectAllVisible = () => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      filteredList.forEach((it) => next.add(it.product.id));
      return next;
    });
  };

  const handleSavePreset = () => {
    saveCatalogPreset(config);
    onNotify('success', 'تم حفظ تصميم الكتالوج المفضل لاستخدامه مستقبلاً.');
  };

  const handleGenerateImages = async () => {
    if (selectedItems.length === 0) {
      onNotify('error', 'اختر منتجاً متوفراً واحداً على الأقل.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRenderedImages((prev) => {
      revokeImages(prev);
      return [];
    });
    setGenerating(true);
    setProgress({ current: 0, total: Math.ceil(selectedItems.length / config.itemsPerPage) + (config.includeCover ? 1 : 0), label: 'جاري تجهيز الصور...' });

    try {
      const imgs = await generateAvailableCatalogImages({
        items: selectedItems,
        config,
        settings,
        signal: controller.signal,
        onProgress: (current, total, label) => setProgress({ current, total, label }),
      });
      setRenderedImages(imgs);
      setStep('preview');
      onNotify('success', `تم إنشاء ${imgs.length} صورة عالية الجودة جاهزة للإرسال (بدون خصم أي كمية).`);
    } catch (err) {
      if (!controller.signal.aborted) {
        onNotify('error', err instanceof Error ? err.message : 'تعذر إنشاء الصور.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const downloadOne = (img: RenderedCatalogImage) => {
    const a = document.createElement('a');
    a.href = img.url;
    a.download = img.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadAll = async () => {
    if (renderedImages.length === 0) return;
    for (let i = 0; i < renderedImages.length; i++) {
      downloadOne(renderedImages[i]);
      if (i < renderedImages.length - 1) {
        await new Promise((r) => window.setTimeout(r, 240));
      }
    }
    onNotify('success', `تم حفظ ${renderedImages.length} صور على جهازك.`);
  };

  const handleShareAllImages = async () => {
    if (renderedImages.length === 0) return;
    const files = renderedImages.map(
      (img) => new File([img.blob], img.fileName, { type: 'image/png' })
    );
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare({ files }))
    ) {
      try {
        // Share actual image files only — strictly NO links or URLs!
        await navigator.share({ files });
        onNotify('success', 'تم تجهيز الصور للمشاركة مباشرة.');
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleDownloadAll();
    onNotify('success', 'تم تنزيل الصور على جهازك — يمكنك إرسالها مباشرة للزبون من المعرض.');
  };

  const estimatedPages = Math.ceil(selectedItems.length / config.itemsPerPage);
  const progressPct = progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14213D]/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF8F5] shadow-2xl sm:h-[90dvh] sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#14213D]/10 bg-white px-5 py-3.5 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold text-[#14213D] truncate">
              مشاركة المتوفر (صور بدون روابط)
            </h2>
            <p className="text-xs text-[#14213D]/60 truncate">
              يجمع المنتجات المتوفرة من جميع الأشجار وينشئ صوراً فعلية جاهزة للإرسال بدون خصم المخزون
            </p>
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

        {/* Step Tabs */}
        <div className="flex items-center gap-1.5 border-b border-[#14213D]/8 bg-white px-5 py-2.5 shrink-0 overflow-x-auto">
          {(
            [
              { id: 'select', label: `1. اختيار المنتجات (${selectedItems.length})` },
              { id: 'design', label: '2. تصميم الصور' },
              { id: 'preview', label: `3. معاينة وإرسال (${renderedImages.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStep(t.id)}
              className={`min-h-[38px] rounded-xl px-3.5 text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                step === t.id
                  ? 'bg-[#8F485E] text-white'
                  : 'bg-[#F6F3EE] text-[#14213D]/70 hover:bg-[#EFEAE2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Progress Banner when generating */}
        {generating && (
          <div className="border-b border-[#8F485E]/20 bg-[#FCEEF2] px-5 py-3 shrink-0 space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs font-bold text-[#8F485E]">
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {progress.label}
              </span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white">
              <div
                className="h-full rounded-full bg-[#8F485E] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {step === 'select' && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#14213D]">
                  <Filter className="h-4 w-4 text-[#8F485E]" />
                  <span>تصفية المنتجات المتوفرة</span>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ابحث بالاسم..."
                    className="min-h-[42px] rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] px-3 text-xs text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
                  />

                  <select
                    value={genderFilter}
                    onChange={(e) => setGenderFilter(e.target.value as 'all' | 'boys' | 'girls')}
                    className="min-h-[42px] rounded-xl border border-[#14213D]/12 bg-white px-3 text-xs text-[#14213D]"
                  >
                    <option value="all">الكل (ولادي وبناتي)</option>
                    <option value="boys">ولادي</option>
                    <option value="girls">بناتي</option>
                  </select>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-[#14213D]/12 bg-white px-3 text-xs text-[#14213D]"
                  >
                    <option value="all">جميع الأقسام</option>
                    {filterOptions.categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>

                  <select
                    value={colorFilter}
                    onChange={(e) => setColorFilter(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-[#14213D]/12 bg-white px-3 text-xs text-[#14213D]"
                  >
                    <option value="all">جميع الألوان المتوفرة</option>
                    {filterOptions.colors.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>

                  <select
                    value={sizeFilter}
                    onChange={(e) => setSizeFilter(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-[#14213D]/12 bg-white px-3 text-xs text-[#14213D]"
                  >
                    <option value="all">جميع القياسات المتوفرة</option>
                    {filterOptions.sizes.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      min="0"
                      value={minPrice}
                      onChange={(e) => setMinPrice(e.target.value)}
                      placeholder="من سعر"
                      className="min-h-[42px] rounded-xl border border-[#14213D]/12 bg-white px-2 text-xs font-mono tabular-nums"
                    />
                    <input
                      type="number"
                      min="0"
                      value={maxPrice}
                      onChange={(e) => setMaxPrice(e.target.value)}
                      placeholder="إلى سعر"
                      className="min-h-[42px] rounded-xl border border-[#14213D]/12 bg-white px-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={selectAllVisible}
                      className="min-h-[36px] rounded-lg bg-[#FCEEF2] px-3 font-bold text-[#8F485E] hover:bg-[#F6DCE4] cursor-pointer"
                    >
                      تحديد الكل ({filteredList.length})
                    </button>
                    <button
                      type="button"
                      onClick={deselectAllVisible}
                      className="min-h-[36px] rounded-lg bg-[#F6F3EE] px-3 font-semibold text-[#14213D]/70 hover:bg-[#EFEAE2] cursor-pointer"
                    >
                      إلغاء التحديد
                    </button>
                  </div>
                  <span className="text-[#14213D]/60 tabular-nums">
                    المحدد: <strong className="text-[#14213D]">{selectedItems.length}</strong> · عدد الصفحات المتوقع: <strong className="text-[#8F485E]">{estimatedPages + (config.includeCover && selectedItems.length > 0 ? 1 : 0)}</strong>
                  </span>
                </div>
              </div>

              {/* Product Selection Grid */}
              {filteredList.length === 0 ? (
                <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
                  <p className="font-display text-base font-bold text-[#14213D]">لا توجد منتجات متوفرة مطابقة</p>
                  <p className="mt-1 text-xs text-[#14213D]/60">المنتجات النافدة مستبعدة تلقائياً من الكتالوج.</p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredList.map((item) => {
                    const checked = !excludedIds.has(item.product.id);
                    return (
                      <button
                        key={item.product.id}
                        type="button"
                        onClick={() => toggleProduct(item.product.id)}
                        className={`flex items-start gap-3 rounded-2xl border p-3.5 text-right transition cursor-pointer ${
                          checked
                            ? 'border-[#8F485E] bg-white shadow-sm'
                            : 'border-[#14213D]/10 bg-white/60 opacity-60 hover:opacity-90'
                        }`}
                      >
                        <ProductThumbnail
                          src={mediaUrl(item.product.imageId)}
                          alt={item.product.name}
                          className="h-16 w-16 rounded-xl shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate font-display text-sm font-bold text-[#14213D]">
                              {item.product.name}
                            </p>
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                checked ? 'border-[#8F485E] bg-[#8F485E] text-white' : 'border-[#14213D]/25 bg-white'
                              }`}
                            >
                              {checked && <Check className="h-3.5 w-3.5" />}
                            </span>
                          </div>
                          <p className="font-mono text-xs font-bold text-[#8F485E] tabular-nums">
                            {formatPrice(item.product.salePrice, settings.currencyLabel || 'دينار')}
                          </p>
                          {item.availableColors.length > 0 && (
                            <p className="truncate text-[11px] text-[#14213D]/65">
                              الألوان: {item.availableColors.slice(0, 4).join('، ')}
                            </p>
                          )}
                          {item.availableSizes.length > 0 && (
                            <p className="truncate text-[11px] text-[#14213D]/65">
                              القياسات: {item.availableSizes.slice(0, 5).join('، ')}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {step === 'design' && (
            <div className="mx-auto max-w-3xl space-y-4">
              <div className="rounded-2xl bg-white p-5 shadow-sm space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-display text-base font-bold text-[#14213D]">تخصيص تصميم صور الكتالوج</h3>
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3.5 text-xs font-bold text-[#8F485E] hover:bg-[#F6DCE4] cursor-pointer"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>حفظ التصميم المفضل</span>
                  </button>
                </div>

                {/* Templates */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#14213D]/70">القالب الجاهز</label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { id: 'simple', label: 'بسيط' },
                        { id: 'commercial', label: 'تجاري' },
                        { id: 'kids', label: 'أطفال' },
                        { id: 'luxury', label: 'فاخر' },
                      ] as Array<{ id: CatalogTemplateId; label: string }>
                    ).map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setConfig((c) => ({ ...c, template: tpl.id, bgColor: '' }))}
                        className={`min-h-[44px] rounded-xl border text-sm font-bold transition cursor-pointer ${
                          config.template === tpl.id
                            ? 'border-[#8F485E] bg-[#8F485E] text-white'
                            : 'border-[#14213D]/12 bg-[#FAF8F5] text-[#14213D]'
                        }`}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Items per page & Aspect */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#14213D]/70">عدد المنتجات في كل صورة</label>
                    <div className="grid grid-cols-3 gap-2">
                      {([2, 4, 6] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setConfig((c) => ({ ...c, itemsPerPage: cnt }))}
                          className={`min-h-[42px] rounded-xl border text-xs font-bold cursor-pointer ${
                            config.itemsPerPage === cnt
                              ? 'border-[#14213D] bg-[#14213D] text-white'
                              : 'border-[#14213D]/12 bg-white text-[#14213D]'
                          }`}
                        >
                          {cnt} منتجات
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#14213D]/70">مقاس الصورة</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'square', label: 'مربع' },
                          { id: 'portrait', label: 'طولي' },
                          { id: 'story', label: 'ستوري' },
                        ] as Array<{ id: CatalogAspectId; label: string }>
                      ).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setConfig((c) => ({ ...c, aspect: a.id }))}
                          className={`min-h-[42px] rounded-xl border text-xs font-bold cursor-pointer ${
                            config.aspect === a.id
                              ? 'border-[#14213D] bg-[#14213D] text-white'
                              : 'border-[#14213D]/12 bg-white text-[#14213D]'
                          }`}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Font, Logo Position, Image Size, Card Style */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">الخط</label>
                    <select
                      value={config.font}
                      onChange={(e) => setConfig((c) => ({ ...c, font: e.target.value as CatalogFontId }))}
                      className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 bg-white px-3 text-xs"
                    >
                      <option value="Cairo">Cairo (واضح)</option>
                      <option value="Tajawal">Tajawal (ناعم)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">مكان الشعار</label>
                    <select
                      value={config.logoPosition}
                      onChange={(e) => setConfig((c) => ({ ...c, logoPosition: e.target.value as CatalogLogoPosition }))}
                      className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 bg-white px-3 text-xs"
                    >
                      <option value="center">أعلى الوسط</option>
                      <option value="right">أعلى اليمين</option>
                      <option value="left">أعلى اليسار</option>
                      <option value="hidden">مخفي</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">حجم صور المنتجات</label>
                    <select
                      value={config.imageSize}
                      onChange={(e) => setConfig((c) => ({ ...c, imageSize: e.target.value as 'medium' | 'large' }))}
                      className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 bg-white px-3 text-xs"
                    >
                      <option value="large">كبير (تركيز على الصورة)</option>
                      <option value="medium">متوسط (مساحة أكبر للتفاصيل)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">شكل البطاقات</label>
                    <select
                      value={config.cardStyle}
                      onChange={(e) => setConfig((c) => ({ ...c, cardStyle: e.target.value as CatalogCardStyle }))}
                      className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 bg-white px-3 text-xs"
                    >
                      <option value="soft">ناعم ومدوّر</option>
                      <option value="framed">إطار أنيق</option>
                      <option value="sharp">زوايا مستقيمة</option>
                    </select>
                  </div>
                </div>

                {/* Custom Texts & Color */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">اسم الصفحة / المتجر</label>
                    <input
                      type="text"
                      value={config.storeTitle}
                      onChange={(e) => setConfig((c) => ({ ...c, storeTitle: e.target.value }))}
                      className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 px-3 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">عبارة اختيارية أسفل الصور</label>
                    <input
                      type="text"
                      value={config.tagline}
                      onChange={(e) => setConfig((c) => ({ ...c, tagline: e.target.value }))}
                      placeholder="التوصيل لجميع المحافظات"
                      className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 px-3 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">عنوان صورة الغلاف</label>
                    <input
                      type="text"
                      value={config.coverTitle}
                      onChange={(e) => setConfig((c) => ({ ...c, coverTitle: e.target.value }))}
                      className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 px-3 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-[#14213D]/70">لون خلفية مخصص (اختياري)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={config.bgColor || '#FDF4F6'}
                        onChange={(e) => setConfig((c) => ({ ...c, bgColor: e.target.value }))}
                        className="h-[42px] w-14 rounded-xl border border-[#14213D]/15 p-1 cursor-pointer"
                      />
                      {config.bgColor && (
                        <button
                          type="button"
                          onClick={() => setConfig((c) => ({ ...c, bgColor: '' }))}
                          className="min-h-[38px] rounded-xl bg-[#F6F3EE] px-3 text-xs font-semibold text-[#14213D] cursor-pointer"
                        >
                          العودة للون القالب
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Toggles */}
                <div className="flex flex-wrap gap-4 pt-1 text-xs font-bold text-[#14213D]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.showPrices}
                      onChange={(e) => setConfig((c) => ({ ...c, showPrices: e.target.checked }))}
                      className="h-4 w-4 accent-[#8F485E]"
                    />
                    <span>إظهار الأسعار على الصور</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.includeCover}
                      onChange={(e) => setConfig((c) => ({ ...c, includeCover: e.target.checked }))}
                      className="h-4 w-4 accent-[#8F485E]"
                    />
                    <span>إضافة صورة غلاف اختيارية</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.showDecorations}
                      onChange={(e) => setConfig((c) => ({ ...c, showDecorations: e.target.checked }))}
                      className="h-4 w-4 accent-[#8F485E]"
                    />
                    <span>زخارف خفيفة تناسب ملابس الأطفال</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              {renderedImages.length === 0 ? (
                <div className="rounded-2xl bg-white p-10 text-center shadow-sm">
                  <ImageIcon className="mx-auto h-10 w-10 text-[#14213D]/30" />
                  <p className="mt-3 font-display text-base font-bold text-[#14213D]">لم يتم إنشاء الصور بعد</p>
                  <p className="mt-1 text-xs text-[#14213D]/60">اضغط على «معاينة الصور» في الأسفل لإنشاء صور الكتالوج.</p>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {renderedImages.map((img) => (
                    <div key={img.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                      <button
                        type="button"
                        onClick={() => setZoomImage(img)}
                        className="group relative block w-full bg-[#F6F3EE] cursor-pointer"
                      >
                        <img
                          src={img.url}
                          alt={img.title}
                          className="max-h-[420px] w-full object-contain"
                        />
                        <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl bg-[#14213D]/75 px-2.5 py-1.5 text-[11px] font-bold text-white opacity-90 group-hover:opacity-100">
                          <ZoomIn className="h-3.5 w-3.5" />
                          تكبير
                        </span>
                      </button>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                        <span className="text-xs font-bold text-[#14213D]">{img.title}</span>
                        <button
                          type="button"
                          onClick={() => downloadOne(img)}
                          className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[#F6F3EE] px-3 text-xs font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          حفظ
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#14213D]/10 bg-white px-5 py-3 shrink-0">
          <div className="text-xs text-[#14213D]/60">
            يتم إنشاء صور فعلية فقط · لا تُنشأ ولا تُرسل أي روابط خارجية
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {step === 'preview' && renderedImages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void handleDownloadAll()}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#F6F3EE] px-4 text-xs font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>حفظ الصور ({renderedImages.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareAllImages()}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-[#15803D] cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  <span>إرسال الصور للزبون</span>
                </button>
              </>
            )}

            <button
              type="button"
              disabled={generating || selectedItems.length === 0}
              onClick={() => void handleGenerateImages()}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#8F485E] px-5 text-xs font-bold text-white transition hover:bg-[#7A3B4F] disabled:opacity-50 cursor-pointer"
            >
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
              <span>{generating ? 'جاري الإنشاء...' : 'معاينة الصور'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Zoom Lightbox */}
      {zoomImage && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setZoomImage(null);
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setZoomImage(null);
            }}
            aria-label="إغلاق المعاينة"
            className="absolute top-4 left-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={zoomImage.url}
            alt={zoomImage.title}
            className="max-h-[90dvh] max-w-full rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
