import React, { useMemo, useState } from 'react';
import { Calculator, RotateCcw, X } from 'lucide-react';
import { formatIqd } from '../shared/orderTypes.ts';
import type { Product } from '../shared/types.ts';

export const ProfitCalculatorModal: React.FC<{
  open: boolean;
  products: Product[];
  onClose: () => void;
}> = ({ open, products, onClose }) => {
  const [selectedProductId, setSelectedProductId] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [extraCost, setExtraCost] = useState('');
  const [quantity, setQuantity] = useState('1');

  const handlePickProduct = (productId: string) => {
    setSelectedProductId(productId);
    const prod = products.find((p) => p.id === productId);
    if (prod) {
      setSalePrice(prod.salePrice ? String(prod.salePrice) : '');
      setCostPrice(prod.purchasePrice ? String(prod.purchasePrice) : '');
    }
  };

  const handleReset = () => {
    setSelectedProductId('');
    setSalePrice('');
    setCostPrice('');
    setExtraCost('');
    setQuantity('1');
  };

  const metrics = useMemo(() => {
    const sale = Math.max(0, Number(salePrice) || 0);
    const cost = Math.max(0, Number(costPrice) || 0);
    const extra = Math.max(0, Number(extraCost) || 0);
    const qty = Math.max(1, Math.floor(Number(quantity) || 1));

    const totalRevenue = sale * qty;
    const totalCost = cost * qty + extra;
    const netProfit = totalRevenue - totalCost;
    const profitPerUnit = netProfit / qty;
    const marginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    return {
      qty,
      totalRevenue,
      totalCost,
      netProfit,
      profitPerUnit,
      marginPct,
    };
  }, [salePrice, costPrice, extraCost, quantity]);

  if (!open) return null;

  const isLoss = metrics.netProfit < 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:max-w-lg sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#14213D]/8 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#15803D]">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14213D]">
                حاسبة الأرباح
              </h2>
              <p className="text-xs text-[#14213D]/60">
                احسب صافي الربح وهامش الربح بسرعة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#F6F3EE] cursor-pointer"
          >
            <X className="h-5 w-5 text-[#14213D]/70" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {products.length > 0 && (
            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-[#14213D]/75">
                اختيار منتج لتعبئة السعر والتكلفة تلقائياً (اختياري)
              </span>
              <select
                value={selectedProductId}
                onChange={(e) => handlePickProduct(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
              >
                <option value="">— إدخال يدوي —</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5">
              <span className="text-xs font-bold text-[#14213D]/75">سعر البيع للقطعة</span>
              <input
                type="number"
                min="0"
                step="250"
                inputMode="numeric"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder="0"
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 font-mono text-sm font-bold text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-bold text-[#14213D]/75">تكلفة الشراء للقطعة</span>
              <input
                type="number"
                min="0"
                step="250"
                inputMode="numeric"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0"
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 font-mono text-sm font-bold text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-bold text-[#14213D]/75">
                مصاريف إضافية (توصيل/إعلان)
              </span>
              <input
                type="number"
                min="0"
                step="250"
                inputMode="numeric"
                value={extraCost}
                onChange={(e) => setExtraCost(e.target.value)}
                placeholder="0"
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 font-mono text-sm font-bold text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-bold text-[#14213D]/75">العدد</span>
              <input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="1"
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 font-mono text-sm font-bold text-[#14213D] focus:border-[#6D28D9] focus:outline-none"
              />
            </label>
          </div>

          {/* Results Summary */}
          <div
            className={`rounded-2xl border p-4 space-y-2.5 ${
              isLoss
                ? 'border-[#B91C1C]/30 bg-[#FEF2F2]'
                : 'border-[#15803D]/25 bg-[#ECFDF5]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#14213D]/75">إجمالي المبيعات</span>
              <span className="font-mono text-sm font-bold tabular-nums text-[#14213D]">
                {formatIqd(metrics.totalRevenue)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#14213D]/75">إجمالي التكلفة</span>
              <span className="font-mono text-sm font-bold tabular-nums text-[#14213D]">
                {formatIqd(metrics.totalCost)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[#14213D]/10 pt-2.5">
              <span
                className={`font-display text-sm font-extrabold ${
                  isLoss ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {isLoss ? 'صافي الخسارة' : 'صافي الربح'}
              </span>
              <span
                className={`font-mono text-xl font-extrabold tabular-nums ${
                  isLoss ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {formatIqd(metrics.netProfit)}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#14213D]/70 tabular-nums">
                ربح القطعة الواحدة: <strong>{formatIqd(metrics.profitPerUnit)}</strong>
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  isLoss ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                نسبة الربح: {metrics.marginPct.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#14213D]/8 px-5 py-4 pb-safe">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-4 text-xs font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>تصفير</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-[#14213D] px-6 text-xs font-bold text-white hover:bg-[#1E2F54] cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
