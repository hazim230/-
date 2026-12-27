import React, { useEffect, useState } from 'react';
import { CopyPlus, Loader2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { Product } from '../shared/types.ts';
import { ImagePicker } from './ImagePicker.tsx';

export const CloneProductModal: React.FC<{
  open: boolean;
  sourceProduct: Product | null;
  currencyLabel: string;
  onClose: () => void;
  onCloned: (created: Product) => void;
}> = ({ open, sourceProduct, currencyLabel, onClose, onCloned }) => {
  const [name, setName] = useState('');
  const [imageId, setImageId] = useState<string | null>(null);
  const [category, setCategory] = useState('');
  const [salePrice, setSalePrice] = useState('0');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [resetQuantities, setResetQuantities] = useState(true);
  const [copyBranchImages, setCopyBranchImages] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !sourceProduct) return;
    setError(null);
    setName(`${sourceProduct.name} (نسخة)`);
    setImageId(null); // Encourage uploading a new product photo cleanly
    setCategory(sourceProduct.category);
    setSalePrice(String(sourceProduct.salePrice));
    setPurchasePrice(String(sourceProduct.purchasePrice));
    setResetQuantities(true);
    setCopyBranchImages(false);
  }, [open, sourceProduct]);

  if (!open || !sourceProduct) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('يرجى إدخال اسم المنتج الجديد.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/products/${sourceProduct.id}/clone`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          category: category.trim(),
          imageId,
          salePrice: Math.max(0, Number(salePrice) || 0),
          purchasePrice: Math.max(0, Number(purchasePrice) || 0),
          resetQuantities,
          copyBranchImages,
        }),
      });
      const data = (await res.json()) as { product?: Product; error?: string };
      if (!res.ok || !data.product) {
        throw new Error(data.error || 'تعذر نسخ شجرة المنتج.');
      }
      onCloned(data.product);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء النسخ.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4 no-print">
      <div className="flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:max-w-lg sm:rounded-3xl">
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#14213D]/15 sm:hidden" />
        <div className="flex items-center justify-between gap-4 border-b border-[#14213D]/8 px-6 py-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#14213D]">نسخ شجرة المنتج لمنتج جديد</h2>
            <p className="truncate text-xs text-[#14213D]/60">
              من: {sourceProduct.name} ({sourceProduct.nodes.length} فرع)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#14213D]/60 hover:bg-[#F6F3EE] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {error && (
              <div className="rounded-xl bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#B91C1C]">
                {error}
              </div>
            )}

            <ImagePicker
              imageId={imageId}
              onChange={setImageId}
              label="صورة المنتج الجديد (اختياري)"
            />

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">
                اسم المنتج الجديد <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="أدخل اسم المنتج الجديد"
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 text-sm focus:border-[#6D28D9] focus:outline-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-sm font-semibold text-[#14213D]">التصنيف</label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-4 text-sm focus:border-[#6D28D9] focus:outline-none"
                />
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
                  className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-4 font-mono tabular-nums text-sm focus:border-[#6D28D9] focus:outline-none"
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
                  className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 px-4 font-mono tabular-nums text-sm focus:border-[#6D28D9] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex min-h-[44px] items-center gap-3 rounded-xl bg-[#F6F3EE] px-4 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetQuantities}
                  onChange={(e) => setResetQuantities(e.target.checked)}
                  className="h-4 w-4 accent-[#6D28D9]"
                />
                <span className="font-medium text-[#14213D]">
                  تصفير كميات الفروع الجديدة (نسخ الهيكل فقط)
                </span>
              </label>

              <label className="flex min-h-[44px] items-center gap-3 rounded-xl bg-[#F6F3EE] px-4 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={copyBranchImages}
                  onChange={(e) => setCopyBranchImages(e.target.checked)}
                  className="h-4 w-4 accent-[#6D28D9]"
                />
                <span className="font-medium text-[#14213D]">نسخ صور الفروع أيضاً إن وجدت</span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#14213D]/8 px-6 py-4 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] rounded-xl bg-[#EFEAE2] px-5 text-sm font-semibold text-[#14213D] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-6 text-sm font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-60 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CopyPlus className="h-4 w-4" />}
              <span>إنشاء النسخة</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
