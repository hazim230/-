import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  MessageCircle,
  Search,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatPrice, mediaUrl } from '../shared/treeUtils.ts';
import type { PublicCatalogProduct, PublicCatalogView } from '../shared/featuresTypes.ts';

function normalizePhoneForWa(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('07') && digits.length === 11) return `964${digits.slice(1)}`;
  return digits;
}

export const PublicCatalogPage: React.FC<{ slug: string }> = ({ slug }) => {
  const [catalog, setCatalog] = useState<PublicCatalogView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [attrFilter, setAttrFilter] = useState('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Product Detail & Zoom Lightbox
  const [selectedProduct, setSelectedProduct] = useState<PublicCatalogProduct | null>(null);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);

  const fetchCatalog = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/public/catalog/${encodeURIComponent(slug)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as { catalog?: PublicCatalogView; error?: string };
      if (!res.ok || !data.catalog) {
        throw new Error(data.error || 'الكتالوج غير متوفر حالياً.');
      }
      setCatalog(data.catalog);
      setError(null);
      // Keep open modal synced with live stock changes
      setSelectedProduct((prev) => {
        if (!prev) return null;
        return data.catalog!.products.find((p) => p.id === prev.id) ?? null;
      });
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'تعذر تحميل الكتالوج.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void fetchCatalog(false);
  }, [fetchCatalog]);

  // Live auto-refresh via isolated public SSE stream (zero polling!)
  useEffect(() => {
    const es = new EventSource(`/api/public/catalog/${encodeURIComponent(slug)}/events`);
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as { type?: string };
        if (msg.type === 'catalog:updated') {
          void fetchCatalog(true);
        }
      } catch {
        // ignore
      }
    };
    return () => es.close();
  }, [slug, fetchCatalog]);

  const allAttributes = useMemo(() => {
    if (!catalog) return [];
    const set = new Set<string>();
    for (const p of catalog.products) {
      for (const a of p.availableAttributes) set.add(a);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar')).slice(0, 40);
  }, [catalog]);

  const filteredProducts = useMemo(() => {
    if (!catalog) return [];
    const q = search.trim().toLowerCase();
    const maxP = maxPrice.trim() ? Number(maxPrice) : null;
    return catalog.products.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (attrFilter !== 'all' && !p.availableAttributes.includes(attrFilter)) return false;
      if (maxP !== null && Number.isFinite(maxP) && maxP > 0 && p.salePrice > maxP) return false;
      if (q) {
        const hay = `${p.name} ${p.code} ${p.category} ${p.availableAttributes.join(' ')} ${p.specs.map((s) => `${s.key} ${s.value}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, search, category, attrFilter, maxPrice]);

  const openProduct = (prod: PublicCatalogProduct) => {
    setSelectedProduct(prod);
    setActiveImageId(prod.imageId ?? prod.galleryImageIds[0] ?? null);
    setSelectedVariantId(prod.availableVariants[0]?.id ?? null);
    setZoomScale(1);
    setLightboxOpen(false);
  };

  const buildWhatsappInquiryUrl = (prod: PublicCatalogProduct) => {
    const waPhone = normalizePhoneForWa(catalog?.whatsappPhone || '');
    const selectedVar = prod.availableVariants.find((v) => v.id === selectedVariantId);
    const currency = catalog?.currencyLabel || 'د.ع';
    const lines = [
      `السلام عليكم، أريد الاستفسار عن هذا المنتج من ${catalog?.storeName || ''}:`,
      `المنتج: ${prod.name}`,
      selectedVar ? `الموديل/القياس: ${selectedVar.pathLabel}` : '',
      `السعر: ${formatPrice(prod.salePrice, currency)}`,
    ].filter(Boolean);
    const query = `text=${encodeURIComponent(lines.join('\n'))}`;
    return waPhone ? `https://wa.me/${waPhone}?${query}` : `https://wa.me/?${query}`;
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F5] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#8F485E]" />
        <p className="text-sm font-semibold text-[#14213D]/70">جاري تحميل الكتالوج...</p>
      </div>
    );
  }

  if (error || !catalog) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F5] p-6 text-center">
        <div className="max-w-md rounded-3xl bg-white p-8 shadow-sm space-y-3">
          <h1 className="font-display text-xl font-extrabold text-[#14213D]">
            الكتالوج غير متوفر
          </h1>
          <p className="text-sm text-[#14213D]/65">
            {error || 'هذا الرابط غير صالح أو تم تعطيله مؤقتاً.'}
          </p>
        </div>
      </div>
    );
  }

  const primary = catalog.primaryColor || '#8F485E';
  const accent = catalog.accentColor || '#F6DDE3';
  const currency = catalog.currencyLabel || 'د.ع';

  return (
    <div dir="rtl" className="min-h-screen bg-[#FAF8F5] text-[#14213D] pb-12">
      {/* Boutique Header */}
      <header
        className="sticky top-0 z-30 border-b border-black/5 backdrop-blur-md"
        style={{ backgroundColor: `${accent}EE` }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            {catalog.logoImageId ? (
              <img
                src={mediaUrl(catalog.logoImageId) || ''}
                alt={catalog.storeName}
                className="h-11 w-11 shrink-0 rounded-2xl object-cover shadow-sm bg-white"
              />
            ) : (
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-extrabold text-white shadow-sm"
                style={{ backgroundColor: primary }}
              >
                {catalog.storeName.slice(0, 1)}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-base font-extrabold leading-tight truncate sm:text-lg" style={{ color: primary }}>
                {catalog.storeName}
              </h1>
              <p className="text-[11px] font-semibold text-[#14213D]/65 truncate">
                {catalog.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold shadow-sm cursor-pointer shrink-0"
            style={{ color: primary }}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>تصفية</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 space-y-4">
        {catalog.description && (
          <p className="rounded-2xl bg-white px-4 py-3 text-center text-xs font-semibold text-[#14213D]/75 shadow-sm">
            {catalog.description}
          </p>
        )}

        {/* Search */}
        <div className="relative">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#14213D]/40" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن منتج، لون، أو قياس..."
            className="min-h-[46px] w-full rounded-2xl border border-[#14213D]/10 bg-white pr-11 pl-4 text-sm shadow-sm focus:outline-none"
          />
        </div>

        {/* Category Pills */}
        {catalog.categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className="shrink-0 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer"
              style={
                category === 'all'
                  ? { backgroundColor: primary, color: '#FFFFFF' }
                  : { backgroundColor: '#FFFFFF', color: '#14213D' }
              }
            >
              الكل ({catalog.products.length})
            </button>
            {catalog.categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className="shrink-0 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer"
                style={
                  category === cat
                    ? { backgroundColor: primary, color: '#FFFFFF' }
                    : { backgroundColor: '#FFFFFF', color: '#14213D' }
                }
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Filter Drawer */}
        {showFilters && (
          <div className="grid gap-3 rounded-2xl bg-white p-4 shadow-sm sm:grid-cols-3">
            <label className="space-y-1">
              <span className="text-xs font-bold text-[#14213D]/70">اللون أو القياس</span>
              <select
                value={attrFilter}
                onChange={(e) => setAttrFilter(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-sm"
              >
                <option value="all">الكل</option>
                {allAttributes.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-bold text-[#14213D]/70">أعلى سعر</span>
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="مثال: 50000"
                className="min-h-[42px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-sm font-mono"
              />
            </label>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setAttrFilter('all');
                  setMaxPrice('');
                  setCategory('all');
                  setSearch('');
                }}
                className="min-h-[42px] w-full rounded-xl bg-[#FAF8F5] text-xs font-bold text-[#14213D]/75 cursor-pointer"
              >
                إعادة ضبط الفلاتر
              </button>
            </div>
          </div>
        )}

        {/* Products Grid */}
        {filteredProducts.length === 0 ? (
          <div className="rounded-3xl bg-white p-12 text-center shadow-sm">
            <p className="font-display text-base font-bold text-[#14213D]">
              لا توجد منتجات مطابقة حالياً
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
            {filteredProducts.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onClick={() => openProduct(prod)}
                className="group flex flex-col overflow-hidden rounded-3xl bg-white text-right shadow-sm transition hover:shadow-md cursor-pointer"
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#F3EFEA]">
                  {prod.imageId ? (
                    <img
                      src={mediaUrl(prod.imageId) || ''}
                      alt={prod.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#14213D]/35">
                      بدون صورة
                    </div>
                  )}

                  {prod.stockBadge === 'sold_out' && (
                    <span className="absolute right-2.5 top-2.5 rounded-full bg-[#B91C1C] px-2.5 py-1 text-[10px] font-extrabold text-white shadow">
                      نفد
                    </span>
                  )}
                  {prod.stockBadge === 'last_pieces' && (
                    <span className="absolute right-2.5 top-2.5 rounded-full bg-[#D97706] px-2.5 py-1 text-[10px] font-extrabold text-white shadow">
                      آخر القطع
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-1.5 p-3">
                  <p className="font-display text-sm font-extrabold text-[#14213D] line-clamp-2 leading-snug">
                    {prod.name}
                  </p>
                  <p className="font-mono text-sm font-extrabold" style={{ color: primary }}>
                    {formatPrice(prod.salePrice, currency)}
                  </p>
                  {prod.availableAttributes.length > 0 && (
                    <p className="mt-auto text-[10px] font-semibold text-[#14213D]/55 line-clamp-1">
                      المتوفر: {prod.availableAttributes.slice(0, 4).join(' · ')}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-xl sm:rounded-3xl">
            <div className="relative aspect-[4/3] w-full bg-[#F3EFEA] shrink-0">
              {activeImageId ? (
                <img
                  src={mediaUrl(activeImageId) || ''}
                  alt={selectedProduct.name}
                  onClick={() => {
                    setZoomScale(1);
                    setLightboxOpen(true);
                  }}
                  className="h-full w-full object-contain cursor-zoom-in"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-[#14213D]/35">
                  بدون صورة
                </div>
              )}

              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                aria-label="إغلاق"
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#14213D] shadow cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
              {activeImageId && (
                <button
                  type="button"
                  onClick={() => {
                    setZoomScale(1);
                    setLightboxOpen(true);
                  }}
                  aria-label="تكبير الصورة"
                  className="absolute left-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#14213D] shadow cursor-pointer"
                >
                  <ZoomIn className="h-5 w-5" />
                </button>
              )}
            </div>

            {selectedProduct.galleryImageIds.length > 1 && (
              <div className="flex gap-2 overflow-x-auto px-4 pt-3">
                {selectedProduct.galleryImageIds.map((imgId) => (
                  <button
                    key={imgId}
                    type="button"
                    onClick={() => setActiveImageId(imgId)}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 cursor-pointer ${
                      activeImageId === imgId ? 'border-[#8F485E]' : 'border-transparent'
                    }`}
                  >
                    <img src={mediaUrl(imgId) || ''} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[#14213D]">
                    {selectedProduct.name}
                  </h2>
                  {selectedProduct.category && (
                    <p className="text-xs font-semibold text-[#14213D]/55">{selectedProduct.category}</p>
                  )}
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
                    selectedProduct.stockBadge === 'sold_out'
                      ? 'bg-[#FEF2F2] text-[#B91C1C]'
                      : selectedProduct.stockBadge === 'last_pieces'
                        ? 'bg-[#FFFBEB] text-[#B45309]'
                        : 'bg-[#ECFDF5] text-[#15803D]'
                  }`}
                >
                  {selectedProduct.stockBadge === 'sold_out'
                    ? 'نفد'
                    : selectedProduct.stockBadge === 'last_pieces'
                      ? 'آخر القطع'
                      : 'متوفر'}
                </span>
              </div>

              <p className="font-mono text-2xl font-extrabold" style={{ color: primary }}>
                {formatPrice(selectedProduct.salePrice, currency)}
              </p>

              {/* Available Variants ONLY */}
              {selectedProduct.availableVariants.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#14213D]">
                    الألوان والقياسات المتوفرة حالياً:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProduct.availableVariants.map((v) => {
                      const active = selectedVariantId === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setSelectedVariantId(v.id);
                            if (v.imageId) setActiveImageId(v.imageId);
                          }}
                          className="rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                          style={
                            active
                              ? { backgroundColor: primary, color: '#FFFFFF' }
                              : { backgroundColor: '#FAF8F5', color: '#14213D' }
                          }
                        >
                          {v.pathLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Public Specs */}
              {selectedProduct.specs.length > 0 && (
                <div className="space-y-1.5 rounded-2xl bg-[#FAF8F5] p-3.5 text-xs">
                  {selectedProduct.specs.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2">
                      <span className="text-[#14213D]/60">{s.key}</span>
                      <span className="font-bold text-[#14213D]">{s.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[#14213D]/8 p-4 pb-safe">
              <a
                href={buildWhatsappInquiryUrl(selectedProduct)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#16A34A] text-sm font-extrabold text-white shadow hover:bg-[#15803D]"
              >
                <MessageCircle className="h-5 w-5" />
                <span>استفسار عبر الواتساب</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Zoom Lightbox */}
      {lightboxOpen && activeImageId && (
        <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/95 p-4">
          <div className="absolute top-4 inset-x-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomScale((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white cursor-pointer"
              >
                <ZoomIn className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomScale((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white cursor-pointer"
              >
                <ZoomOut className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="overflow-auto max-h-[85vh] max-w-full flex items-center justify-center">
            <img
              src={mediaUrl(activeImageId) || ''}
              alt={selectedProduct?.name || ''}
              style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center' }}
              className="max-h-[80vh] w-auto object-contain transition-transform duration-150"
            />
          </div>
        </div>
      )}
    </div>
  );
};
