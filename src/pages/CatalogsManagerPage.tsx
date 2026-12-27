import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { uploadImageFile } from '../lib/imageUpload.ts';
import { copyTextToClipboard } from '../lib/shareUtils.ts';
import { mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import type { CatalogConfig, CatalogOutOfStockMode } from '../shared/featuresTypes.ts';
import { ConfirmModal } from '../components/ConfirmModal.tsx';

function getPublicCatalogUrl(slug: string): string {
  return `${window.location.origin}/catalog/${slug}`;
}

export const CatalogsManagerPage: React.FC<{
  products: Product[];
  settings: AppSettings;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ products, settings, onNotify }) => {
  const [catalogs, setCatalogs] = useState<CatalogConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogConfig | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CatalogConfig | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [storeName, setStoreName] = useState('');
  const [logoImageId, setLogoImageId] = useState<string | null>(null);
  const [primaryColor, setPrimaryColor] = useState('#8F485E');
  const [accentColor, setAccentColor] = useState('#F6DDE3');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [outOfStockMode, setOutOfStockMode] = useState<CatalogOutOfStockMode>('show_sold_out');
  const [lastPiecesThreshold, setLastPiecesThreshold] = useState('3');
  const [includeAllProducts, setIncludeAllProducts] = useState(true);
  const [autoIncludeNewProducts, setAutoIncludeNewProducts] = useState(true);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [hiddenProductIds, setHiddenProductIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const loadCatalogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/catalogs');
      if (res.ok) {
        const data = (await res.json()) as { catalogs: CatalogConfig[] };
        setCatalogs(data.catalogs || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalogs();
  }, [loadCatalogs]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setStoreName(settings.storeName || 'ايليا للالبسة التركية');
    setLogoImageId(null);
    setPrimaryColor('#8F485E');
    setAccentColor('#F6DDE3');
    setWhatsappPhone(settings.storeWhatsappPhone || '');
    setIsActive(true);
    setOutOfStockMode('show_sold_out');
    setLastPiecesThreshold('3');
    setIncludeAllProducts(true);
    setAutoIncludeNewProducts(true);
    setSelectedProductIds([]);
    setHiddenProductIds([]);
    setModalOpen(true);
  };

  const openEdit = (cat: CatalogConfig) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description);
    setStoreName(cat.storeName);
    setLogoImageId(cat.logoImageId);
    setPrimaryColor(cat.primaryColor);
    setAccentColor(cat.accentColor);
    setWhatsappPhone(cat.whatsappPhone);
    setIsActive(cat.isActive);
    setOutOfStockMode(cat.outOfStockMode);
    setLastPiecesThreshold(String(cat.lastPiecesThreshold));
    setIncludeAllProducts(cat.includeAllProducts);
    setAutoIncludeNewProducts(cat.autoIncludeNewProducts);
    setSelectedProductIds(cat.selectedProductIds || []);
    setHiddenProductIds(cat.hiddenProductIds || []);
    setModalOpen(true);
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const id = await uploadImageFile(file);
      setLogoImageId(id);
      onNotify('success', 'تم رفع شعار الكتالوج.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر رفع الشعار.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        storeName: storeName.trim() || settings.storeName || 'ايليا للالبسة التركية',
        logoImageId,
        primaryColor,
        accentColor,
        whatsappPhone: whatsappPhone.trim(),
        isActive,
        outOfStockMode,
        lastPiecesThreshold: Math.max(0, Math.floor(Number(lastPiecesThreshold) || 0)),
        includeAllProducts,
        autoIncludeNewProducts,
        selectedProductIds,
        hiddenProductIds,
      };
      const res = await authFetch(editing ? `/api/catalogs/${editing.id}` : '/api/catalogs', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { catalog?: CatalogConfig; error?: string };
      if (!res.ok || !data.catalog) throw new Error(data.error || 'تعذر حفظ الكتالوج.');
      setModalOpen(false);
      await loadCatalogs();
      onNotify('success', editing ? 'تم تحديث الكتالوج بنجاح.' : 'تم إنشاء الكتالوج الإلكتروني بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateSlug = async (cat: CatalogConfig) => {
    try {
      const res = await authFetch(`/api/catalogs/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ regenerateSlug: true }),
      });
      if (!res.ok) throw new Error('تعذر إنشاء رابط جديد.');
      await loadCatalogs();
      onNotify('success', 'تم إنشاء رابط جديد وتعطيل الرابط السابق.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تحديث الرابط.');
    }
  };

  const handleToggleActive = async (cat: CatalogConfig) => {
    try {
      const res = await authFetch(`/api/catalogs/${cat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      if (!res.ok) throw new Error('تعذر تحديث حالة الرابط.');
      await loadCatalogs();
      onNotify('success', !cat.isActive ? 'تم تفعيل رابط الكتالوج.' : 'تم تعطيل رابط الكتالوج.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/catalogs/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('تعذر حذف الكتالوج.');
      setDeleteTarget(null);
      await loadCatalogs();
      onNotify('success', 'تم حذف الكتالوج.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ.');
    }
  };

  const handleCopyLink = async (slug: string) => {
    const url = getPublicCatalogUrl(slug);
    const ok = await copyTextToClipboard(url);
    onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ رابط الكتالوج للزبائن.' : 'تعذر النسخ.');
  };

  const handleShareWhatsapp = (cat: CatalogConfig) => {
    const url = getPublicCatalogUrl(cat.slug);
    const text = `تصفح تشكيلة ${cat.storeName} — ${cat.name} (تحديث فوري للمتوفر):\n${url}`;
    const anchor = document.createElement('a');
    anchor.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FCEEF2] text-[#8F485E]">
            <Store className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold text-[#14213D]">
              الكتالوج الإلكتروني للزبائن
            </h1>
            <p className="text-xs text-[#14213D]/60">
              أنشئ روابط عامة متجددة تلقائياً من المخزون — آمنة تماماً بدون عرض التكلفة أو الأرباح أو بيانات الموظفين.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#8F485E] px-5 text-sm font-bold text-white hover:bg-[#7A3B4E] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>كتالوج جديد</span>
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center rounded-3xl bg-white py-16 shadow-sm">
          <Loader2 className="h-7 w-7 animate-spin text-[#8F485E]" />
        </div>
      ) : catalogs.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center shadow-sm space-y-3">
          <p className="font-display text-base font-bold text-[#14213D]">
            لا يوجد كتالوج إلكتروني بعد
          </p>
          <p className="text-xs text-[#14213D]/60">
            أنشئ أول رابط عام وشاركه في بايو الإنستغرام وواتساب الزبائن.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#14213D] px-5 text-sm font-bold text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>إنشاء أول كتالوج</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {catalogs.map((cat) => {
            const url = getPublicCatalogUrl(cat.slug);
            return (
              <div
                key={cat.id}
                className={`rounded-3xl bg-white p-5 shadow-sm border space-y-3.5 ${
                  cat.isActive ? 'border-[#14213D]/8' : 'border-[#B91C1C]/25 opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {cat.logoImageId ? (
                      <img
                        src={mediaUrl(cat.logoImageId) || ''}
                        alt={cat.storeName}
                        className="h-12 w-12 shrink-0 rounded-2xl object-cover border border-[#14213D]/10"
                      />
                    ) : (
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white font-display font-extrabold text-lg"
                        style={{ backgroundColor: cat.primaryColor }}
                      >
                        {(cat.storeName || 'م').slice(0, 1)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-extrabold text-[#14213D] truncate">
                        {cat.name}
                      </h3>
                      <p className="text-xs text-[#14213D]/60 truncate">{cat.storeName}</p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold ${
                      cat.isActive ? 'bg-[#ECFDF5] text-[#15803D]' : 'bg-[#FEF2F2] text-[#B91C1C]'
                    }`}
                  >
                    {cat.isActive ? 'مفعّل' : 'معطّل'}
                  </span>
                </div>

                <div className="rounded-xl bg-[#FAF8F5] px-3 py-2 text-xs font-mono text-[#14213D]/75 break-all" dir="ltr">
                  {url}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-[#14213D]/65">
                  <span className="rounded-lg bg-[#F6F3EE] px-2.5 py-1">
                    {cat.outOfStockMode === 'hide' ? 'إخفاء النافد' : 'إظهار «نفد»'}
                  </span>
                  <span className="rounded-lg bg-[#F6F3EE] px-2.5 py-1">
                    آخر القطع ≤ {cat.lastPiecesThreshold}
                  </span>
                  <span className="rounded-lg bg-[#F6F3EE] px-2.5 py-1">
                    {cat.includeAllProducts
                      ? `كل المنتجات (مخفي: ${cat.hiddenProductIds.length})`
                      : `محدد: ${cat.selectedProductIds.length} منتج`}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink(cat.slug)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#14213D] px-3.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>نسخ الرابط</span>
                  </button>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3.5 text-xs font-bold text-[#8F485E]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>معاينة</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleShareWhatsapp(cat)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>واتساب</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#14213D]/8 pt-3">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#F6F3EE] px-3 text-xs font-bold text-[#14213D] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(cat)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#F6F3EE] px-3 text-xs font-bold text-[#14213D] cursor-pointer"
                  >
                    {cat.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{cat.isActive ? 'تعطيل الرابط' : 'تفعيل'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRegenerateSlug(cat)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#F3EEFF] px-3 text-xs font-bold text-[#6D28D9] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>رابط جديد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(cat)}
                    aria-label="حذف الكتالوج"
                    className="mr-auto flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSave}
            className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[#14213D]/8 px-5 py-4">
              <h2 className="font-display text-lg font-extrabold text-[#14213D]">
                {editing ? 'تعديل الكتالوج الإلكتروني' : 'إنشاء كتالوج إلكتروني جديد'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#F6F3EE] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">اسم الكتالوج *</span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="مثال: تشكيلة الصيف / الكتالوج الرئيسي"
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-3.5 text-sm focus:border-[#8F485E] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">اسم المتجر الظاهر للزبائن</span>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-3.5 text-sm focus:border-[#8F485E] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#14213D]">وصف ترحيبي قصير (اختياري)</span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="أحدث موديلات الألبسة التركية — تحديث مباشر للمتوفر"
                  className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-3.5 text-sm focus:border-[#8F485E] focus:outline-none"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">رقم الواتساب للاستفسار</span>
                  <input
                    type="tel"
                    dir="ltr"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="964770..."
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-3.5 font-mono text-sm text-right focus:border-[#8F485E] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">اللون الأساسي</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-11 w-14 rounded-lg border border-[#14213D]/15 cursor-pointer"
                    />
                    <span className="font-mono text-xs">{primaryColor}</span>
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">اللون الثانوي</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="h-11 w-14 rounded-lg border border-[#14213D]/15 cursor-pointer"
                    />
                    <span className="font-mono text-xs">{accentColor}</span>
                  </div>
                </label>
              </div>

              {/* Logo upload */}
              <div className="flex items-center gap-3 rounded-2xl bg-[#FAF8F5] p-3">
                {logoImageId && (
                  <img
                    src={mediaUrl(logoImageId) || ''}
                    alt="Logo"
                    className="h-12 w-12 rounded-xl object-cover"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-[#14213D]">شعار المتجر (اختياري)</p>
                  <p className="text-[11px] text-[#14213D]/60">يظهر أعلى صفحة الكتالوج للزبائن</p>
                </div>
                <label className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-[#14213D] shadow-sm cursor-pointer">
                  {uploadingLogo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  <span>رفع شعار</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleUploadLogo(e)} />
                </label>
              </div>

              {/* Out of stock rules */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">عند نفاد المنتج بالكامل</span>
                  <select
                    value={outOfStockMode}
                    onChange={(e) => setOutOfStockMode(e.target.value as CatalogOutOfStockMode)}
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3 text-sm font-semibold"
                  >
                    <option value="show_sold_out">إبقاء المنتج مع عبارة «نفد»</option>
                    <option value="hide">إخفاء المنتج تلقائياً</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-bold text-[#14213D]">حد إظهار عبارة «آخر القطع»</span>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={lastPiecesThreshold}
                    onChange={(e) => setLastPiecesThreshold(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-3.5 font-mono text-sm"
                  />
                </label>
              </div>

              {/* Product visibility mode */}
              <div className="space-y-2.5 rounded-2xl bg-[#FAF8F5] p-3.5">
                <label className="flex items-center gap-2.5 text-sm font-bold text-[#14213D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAllProducts}
                    onChange={(e) => setIncludeAllProducts(e.target.checked)}
                    className="h-4.5 w-4.5 accent-[#8F485E]"
                  />
                  <span>عرض جميع منتجات المخزن تلقائياً</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs font-semibold text-[#14213D]/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoIncludeNewProducts}
                    onChange={(e) => setAutoIncludeNewProducts(e.target.checked)}
                    className="h-4 w-4 accent-[#8F485E]"
                  />
                  <span>إضافة أي منتج جديد للكتالوج تلقائياً</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs font-semibold text-[#14213D]/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 accent-[#15803D]"
                  />
                  <span>الرابط مفعّل للزبائن</span>
                </label>

                <div className="pt-2 border-t border-[#14213D]/10 space-y-1.5">
                  <p className="text-xs font-bold text-[#14213D]">
                    {includeAllProducts
                      ? 'اضغط على أي منتج لإخفائه مؤقتاً من الكتالوج (دون حذفه من المخزن):'
                      : 'اختر المنتجات التي تريد عرضها في هذا الكتالوج:'}
                  </p>
                  <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto pt-1">
                    {products.map((p) => {
                      const isHidden = hiddenProductIds.includes(p.id);
                      const isSelected = selectedProductIds.includes(p.id);
                      const active = includeAllProducts ? !isHidden : isSelected;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            if (includeAllProducts) {
                              setHiddenProductIds((prev) =>
                                prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                              );
                            } else {
                              setSelectedProductIds((prev) =>
                                prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                              );
                            }
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                            active
                              ? 'bg-[#8F485E] text-white'
                              : 'bg-white text-[#14213D]/45 line-through border border-[#14213D]/10'
                          }`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#14213D]/8 px-5 py-4 pb-safe">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] rounded-xl bg-[#EFEAE2] px-5 text-sm font-bold text-[#14213D] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#8F485E] px-6 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{editing ? 'حفظ التعديلات' : 'إنشاء الكتالوج'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف الكتالوج الإلكتروني"
        message={`هل أنت متأكد من حذف الكتالوج «${deleteTarget?.name}»؟ لن تتأثر منتجات المخزن إطلاقاً.`}
        confirmLabel="حذف"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
};
