import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { getNodePathLabel, wouldCreateCycle } from '../shared/treeUtils.ts';
import type { CustomSpec, ProductNode } from '../shared/types.ts';
import { ImagePicker } from './ImagePicker.tsx';
import { SpecsEditor } from './SpecsEditor.tsx';

export const NodeFormModal: React.FC<{
  open: boolean;
  productId: string;
  allNodes: ProductNode[];
  editingNode: ProductNode | null;
  defaultParentId: string | null;
  initialFocusSpecs?: boolean;
  onClose: () => void;
  onSaved: () => void;
}> = ({
  open,
  productId,
  allNodes,
  editingNode,
  defaultParentId,
  initialFocusSpecs = false,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [imageId, setImageId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('0');
  const [specs, setSpecs] = useState<CustomSpec[]>([]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingNode) {
      setName(editingNode.name);
      setParentId(editingNode.parentId ?? '');
      setImageId(editingNode.imageId);
      setQuantity(String(editingNode.quantity));
      const baseSpecs = editingNode.specs.map((s) => ({ ...s }));
      if (initialFocusSpecs) {
        baseSpecs.push({
          id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
          key: '',
          value: '',
        });
      }
      setSpecs(baseSpecs);
      setNotes(editingNode.notes);
    } else {
      setName('');
      setParentId(defaultParentId ?? '');
      setImageId(null);
      setQuantity('0');
      setSpecs(
        initialFocusSpecs
          ? [
              {
                id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                key: '',
                value: '',
              },
            ]
          : []
      );
      setNotes('');
    }
  }, [open, editingNode, defaultParentId, initialFocusSpecs]);

  const validParentOptions = useMemo(() => {
    return allNodes
      .filter((n) => {
        if (!editingNode) return true;
        return !wouldCreateCycle(allNodes, editingNode.id, n.id);
      })
      .map((n) => ({
        id: n.id,
        label: getNodePathLabel(allNodes, n.id),
      }));
  }, [allNodes, editingNode]);

  if (!open) return null;

  const isParentAlready = editingNode ? allNodes.some((n) => n.parentId === editingNode.id) : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('يرجى إدخال اسم الفرع.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const cleanedSpecs = specs.filter((s) => s.key.trim() || s.value.trim());
      if (editingNode) {
        const res = await authFetch(`/api/nodes/${editingNode.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            parentId: parentId || null,
            imageId,
            specs: cleanedSpecs,
            notes: notes.trim(),
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'تعذر تعديل الفرع.');
      } else {
        const res = await authFetch(`/api/products/${productId}/nodes`, {
          method: 'POST',
          body: JSON.stringify({
            parentId: parentId || null,
            name: name.trim(),
            imageId,
            quantity: Math.max(0, Math.floor(Number(quantity) || 0)),
            specs: cleanedSpecs,
            notes: notes.trim(),
          }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error || 'تعذر إضافة الفرع.');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4 no-print">
      <div className="flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:max-w-xl sm:rounded-3xl">
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#14213D]/15 sm:hidden" />

        <div className="flex items-center justify-between gap-4 border-b border-[#14213D]/8 px-6 py-4">
          <h2 className="font-display text-xl font-bold text-[#14213D]">
            {editingNode
              ? 'تعديل الفرع أو نقله'
              : defaultParentId
                ? 'إضافة فرع فرعي'
                : 'إضافة فرع رئيسي جديد'}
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

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">
                اسم الفرع <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus={!initialFocusSpecs}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="اكتب أي اسم تريده لهذا الفرع"
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">موقع الفرع في الشجرة</label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
              >
                <option value="">فرع رئيسي (مرتبط بالمنتج مباشرة)</option>
                {validParentOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    داخل: {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {!editingNode && (
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#14213D]">
                  الكمية المبدئية (تُحسب إذا بقي فرعاً نهائياً)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-4 font-mono tabular-nums text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
                />
                <p className="text-xs text-[#14213D]/55">
                  عند إضافة فروع فرعية داخل هذا الفرع لاحقاً، سيُحسب مخزونه تلقائياً من مجموع
                  الفروع التابعة له لمنع التكرار.
                </p>
              </div>
            )}

            {editingNode && isParentAlready && (
              <div className="rounded-xl bg-[#F3EEFF] px-4 py-3 text-xs font-medium text-[#6D28D9]">
                هذا الفرع يحتوي على فروع فرعية، لذا تُحسب كميته الإجمالية تلقائياً من مجموع فروعه
                النهائية.
              </div>
            )}

            <ImagePicker imageId={imageId} onChange={setImageId} label="صورة الفرع (اختياري)" />

            <SpecsEditor specs={specs} onChange={setSpecs} title="مواصفات الفرع المخصصة" />

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">ملاحظات الفرع</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات اختيارية..."
                className="w-full rounded-xl border border-[#14213D]/15 bg-white p-3 text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#14213D]/8 px-6 py-4 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] rounded-xl bg-[#EFEAE2] px-5 text-sm font-semibold text-[#14213D] hover:bg-[#E5DEC9] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-6 text-sm font-semibold text-white transition hover:bg-[#5B21B6] disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingNode ? 'حفظ التغييرات' : 'إضافة الفرع'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
