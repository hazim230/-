import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { CustomSpec } from '../shared/types.ts';

function makeId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export const SpecsEditor: React.FC<{
  specs: CustomSpec[];
  onChange: (next: CustomSpec[]) => void;
  title?: string;
}> = ({ specs, onChange, title = 'المواصفات المخصصة' }) => {
  const addRow = () => {
    onChange([...specs, { id: makeId(), key: '', value: '' }]);
  };

  const updateRow = (id: string, field: 'key' | 'value', val: string) => {
    onChange(specs.map((item) => (item.id === id ? { ...item, [field]: val } : item)));
  };

  const removeRow = (id: string) => {
    onChange(specs.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <label className="text-sm font-semibold text-[#14213D]">{title}</label>
        <button
          type="button"
          onClick={addRow}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F3EEFF] px-3 py-1.5 text-xs font-semibold text-[#6D28D9] transition hover:bg-[#E7DCFF] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة مواصفة</span>
        </button>
      </div>

      {specs.length === 0 ? (
        <p className="rounded-xl bg-[#F6F3EE] px-4 py-3 text-xs text-[#14213D]/60">
          لا توجد مواصفات مضافة بعد. اضغط «إضافة مواصفة» لإدخال أي اسم وقيمة تريدها بحرية.
        </p>
      ) : (
        <div className="space-y-2">
          {specs.map((spec) => (
            <div key={spec.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
              <input
                type="text"
                value={spec.key}
                onChange={(e) => updateRow(spec.id, 'key', e.target.value)}
                placeholder="اسم المواصفة"
                className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-white px-3 text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
              />
              <input
                type="text"
                value={spec.value}
                onChange={(e) => updateRow(spec.id, 'value', e.target.value)}
                placeholder="القيمة"
                className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-white px-3 text-sm text-[#14213D] placeholder:text-[#14213D]/35 focus:border-[#6D28D9] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => removeRow(spec.id)}
                aria-label="حذف المواصفة"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-[#B91C1C]/80 transition hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
