import React, { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CustomSpec, Product } from '../shared/types.ts';
import { ImagePicker } from './ImagePicker.tsx';
import { SpecsEditor } from './SpecsEditor.tsx';

export const ProductFormModal: React.FC<{
  open: boolean;
  editingProduct: Product | null;
  categories: string[];
  currencyLabel: string;
  onClose: () => void;
  onSaved: (product: Product) => void;
}> = ({ open, editingProduct, categories, currencyLabel, onClose, onSaved }) => {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('');
  const [imageId, setImageId] = useState<string | null>(null);
  const [salePrice, setSalePrice] = useState('0');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState('');
  const [baseStock, setBaseStock] = useState('0');
  const [specs, setSpecs] = useState<CustomSpec[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingProduct) {
      setName(editingProduct.name);
      setCode(editingProduct.code);
      setCategory(editingProduct.category);
      setImageId(editingProduct.imageId);
      setSalePrice(String(editingProduct.salePrice));
      setPurchasePrice(String(editingProduct.purchasePrice));
      setLowStockThreshold(
        editingProduct.lowStockThreshold === null ? '' : String(editingProduct.lowStockThreshold)
      );
      setBaseStock(String(editingProduct.baseStock));
      setSpecs(editingProduct.specs.map((s) => ({ ...s })));
      setNotes(editingProduct.notes);
    } else {
      setName('');
      setCode('');
      setCategory('');
      setImageId(null);
      setSalePrice('0');
      setPurchasePrice('0');
      setLowStockThreshold('');
      setBaseStock('0');
      setSpecs([]);
      setNotes('');
    }
  }, [open, editingProduct]);

  if (!open) return null;

  const hasTreeNodes = Boolean(editingProduct && editingProduct.nodes.length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('يرجى إدخال اسم المنتج.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        ...(code.trim() ? { code: code.trim() } : {}),
        category: category.trim(),
        imageId,
        salePrice: Math.max(0, Number(salePrice) || 0),
        purchasePrice: Math.max(0, Number(purchasePrice) || 0),
        lowStockThreshold:
          lowStockThreshold.trim() === '' ? null : Math.max(0, Math.floor(Number(lowStockThreshold) || 0)),
        ...(!hasTreeNodes ? { baseStock: Math.max(0, Math.floor(Number(baseStock) || 0)) } : {}),
        specs: specs.filter((s) => s.key.trim() || s.value.trim()),
        notes: notes.trim(),
      };

      const res = await authFetch(
        editingProduct ? `/api/products/${editingProduct.id}` : '/api/products',
        {
          method: editingProduct ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !data.product) {
        throw new Error(data.error || 'تعذر حفظ بيانات المنتج.');
      }
      onSaved(data.product);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ بيانات المنتج.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4 no-print">
      <div className="flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:max-w-2xl sm:rounded-3xl">
        {/* Handle bar on mobile */}
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#14213D]/15 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-[#14213D]/8 px-6 py-4">
          <h2 className="font-display text-xl font-bold text-[#14213D]">
            {editingProduct ? 'تعديل بيانات المنتج' : 'إضافة منتج جديد'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#14213D]/60 hover:bg-[#F6F3EE] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {error && (
              <div className="rounded-xl bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#B91C1C]">
                {error}
              </div>
            )}

            <ImagePicker
              imageId={imageId}
              onChange={setImageId}
              label="صورة المنتج (اختياري)"
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-sm font-semibold text-[#14213D]">
                  اسم المنتج <span className="text-[#B91C1C]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="أدخل اسم المنتج"
                  className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#14213D]">
                  رقم المنتج (تلقائي عند تركه فارغاً)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="PRD-0001"
                  className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 font-mono text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none text-right"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#14213D]">التصنيف</label>
                <input
                  type="text"
                  list="product-categories-list"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="أدخل أو اختر تصنيفاً"
                  className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
                />
                <datalist id="product-categories-list">
                  {categories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#14213D]">
                  سعر البيع {currencyLabel ? `(${currencyLabel})` : ''}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 font-mono tabular-nums text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#14213D]">
                  سعر الشراء {currencyLabel ? `(${currencyLabel})` : ''}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 font-mono tabular-nums text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#14213D]">
                  حد تنبيه المخزون المنخفض (اختياري)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  placeholder="الافتراضي من الإعدادات"
                  className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 font-mono tabular-nums text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#14213D]">
                  {hasTreeNodes ? 'إجمالي المخزون (محسوب من الشجرة)' : 'الكمية المبدئية (قبل إضافة فروع)'}
                </label>
                {hasTreeNodes ? (
                  <div className="flex min-h-[46px] items-center rounded-xl bg-[#F3EEFF] px-4 font-mono tabular-nums text-sm font-bold text-[#6D28D9]">
                    {editingProduct?.totalStock ?? 0}
                  </div>
                ) : (
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={baseStock}
                    onChange={(e) => setBaseStock(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 font-mono tabular-nums text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
                  />
                )}
              </div>
            </div>

            <SpecsEditor specs={specs} onChange={setSpecs} title="مواصفات المنتج المخصصة" />

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">ملاحظات إضافية</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أي ملاحظات تخص التخزين أو المورد أو تفاصيل إضافية..."
                className="w-full rounded-xl border border-[#14213D]/15 bg-white p-3.5 text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#14213D]/8 px-6 py-4 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] rounded-xl bg-[#EFEAE2] px-5 text-sm font-semibold text-[#14213D] transition hover:bg-[#E5DEC9] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#14213D] px-6 text-sm font-semibold text-white transition hover:bg-[#1E2F54] disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingProduct ? 'حفظ التعديلات' : 'إضافة المنتج'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
