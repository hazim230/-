import React, { useMemo, useState } from 'react';
import {
  Copy,
  CopyPlus,
  FileText,
  GitFork,
  Image as ImageIcon,
  LayoutGrid,
  Minus,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  buildProductTree,
  flattenTreeWithMeta,
  formatNumber,
  formatPrice,
  matchesProductSearch,
  mediaUrl,
} from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import { ProductThumbnail, StockStatusText } from '../components/StockBadge.tsx';

export const ProductsPage: React.FC<{
  products: Product[];
  categories: string[];
  settings: AppSettings;
  statusFilter: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
  onStatusFilterChange: (next: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock') => void;
  canAddProduct: boolean;
  canEditProduct: boolean;
  canDeleteProduct: boolean;
  canAdjustStock: boolean;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (product: Product) => void;
  onOpenTree: (productId: string) => void;
  onAdjustBaseStock: (product: Product, mode: 'delta' | 'set', value: number) => void;
  onCopyAvailable: (product: Product) => void;
  onCopyDetails: (product: Product) => void;
  onOpenStory: (product: Product) => void;
  onCloneProduct: (product: Product) => void;
  onAddProductToCart: (product: Product) => void;
  onOpenShareAvailable?: () => void;
  onOpenPriceSpecs?: () => void;
}> = ({
  products,
  categories,
  settings,
  statusFilter,
  onStatusFilterChange,
  canAddProduct,
  canEditProduct,
  canDeleteProduct,
  canAdjustStock,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onOpenTree,
  onAdjustBaseStock,
  onCopyAvailable,
  onCopyDetails,
  onOpenStory,
  onCloneProduct,
  onAddProductToCart,
  onOpenShareAvailable,
  onOpenPriceSpecs,
}) => {
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && p.stockStatus !== statusFilter) return false;
      if (!matchesProductSearch(p, search)) return false;
      return true;
    });
  }, [products, categoryFilter, statusFilter, search]);

  const statusTabs: Array<{ id: 'all' | 'in_stock' | 'low_stock' | 'out_of_stock'; label: string }> = [
    { id: 'all', label: 'الكل' },
    { id: 'in_stock', label: 'متوفر' },
    { id: 'low_stock', label: 'منخفض' },
    { id: 'out_of_stock', label: 'نفد' },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Toolbar: Search, Filters & View Toggle */}
      <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#14213D]/40" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم، الرقم، الفرع، أو المواصفة..."
              className="min-h-[46px] w-full rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] pr-11 pl-4 text-sm text-[#14213D] placeholder:text-[#14213D]/45 focus:border-[#6D28D9] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="تصفية حسب التصنيف"
            className="min-h-[46px] rounded-xl border border-[#14213D]/12 bg-white px-4 text-sm text-[#14213D] focus:border-[#6D28D9] focus:outline-none sm:w-48"
          >
            <option value="all">جميع التصنيفات</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-xl bg-[#F6F3EE] p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-label="عرض البطاقات"
              className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                viewMode === 'cards' ? 'bg-white text-[#14213D] shadow-sm' : 'text-[#14213D]/60 hover:text-[#14213D]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
              <span>بطاقات</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="عرض الجدول"
              className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                viewMode === 'table' ? 'bg-white text-[#14213D] shadow-sm' : 'text-[#14213D]/60 hover:text-[#14213D]'
              }`}
            >
              <Table2 className="h-4 w-4" />
              <span>جدول</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F6F3EE] p-1">
            {statusTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onStatusFilterChange(tab.id)}
                className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-[#14213D] text-white'
                    : 'text-[#14213D]/65 hover:text-[#14213D]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenShareAvailable && (
              <button
                type="button"
                onClick={onOpenShareAvailable}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#8F485E] px-3.5 text-xs font-bold text-white hover:bg-[#7A3B4F] whitespace-nowrap cursor-pointer"
              >
                <ImageIcon className="h-4 w-4" />
                <span>مشاركة المتوفر</span>
              </button>
            )}
            {onOpenPriceSpecs && (
              <button
                type="button"
                onClick={onOpenPriceSpecs}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3.5 text-xs font-bold text-[#8F485E] hover:bg-[#F6DCE4] whitespace-nowrap cursor-pointer"
              >
                <FileText className="h-4 w-4" />
                <span>كليشة السعر والمواصفات</span>
              </button>
            )}
            <span className="text-xs text-[#14213D]/55 tabular-nums">
              عدد النتائج: <strong className="text-[#14213D]">{filtered.length}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center shadow-sm">
          <p className="font-display text-lg font-bold text-[#14213D]">
            {products.length === 0 ? 'لا توجد منتجات بعد' : 'لا توجد منتجات مطابقة للبحث'}
          </p>
          <p className="mt-1.5 text-sm text-[#14213D]/60">
            {products.length === 0
              ? 'ابدأ بإضافة أول منتج لبناء شجرة الفروع والمخزون.'
              : 'جرّب تغيير كلمات البحث أو الفلاتر المحددة.'}
          </p>
          {products.length === 0 && canAddProduct && (
            <button
              type="button"
              onClick={onAddProduct}
              className="mt-5 inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#14213D] px-6 text-sm font-semibold text-white hover:bg-[#1E2F54] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة منتج</span>
            </button>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        /* Cards View */
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((product) => {
            const tree = buildProductTree(product.nodes);
            const leaves = flattenTreeWithMeta(tree).filter((n) => n.isLeaf);
            const previewLeaves = leaves.slice(0, 3);

            return (
              <article
                key={product.id}
                className="flex flex-col rounded-2xl bg-white p-5 shadow-sm transition hover:shadow-md"
              >
                <div className="flex items-start gap-3.5">
                  <ProductThumbnail
                    src={mediaUrl(product.imageId)}
                    alt={product.name}
                    className="h-20 w-20 rounded-2xl"
                    iconClassName="h-8 w-8"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="font-display text-lg font-bold text-[#14213D] leading-snug truncate">
                      {product.name}
                    </h3>
                    <p className="text-xs text-[#14213D]/55 truncate">
                      <span className="font-mono">{product.code}</span>
                      {product.category && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{product.category}</span>
                        </>
                      )}
                    </p>
                    <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-sm font-bold text-[#14213D] tabular-nums">
                        {formatPrice(product.salePrice, settings.currencyLabel)}
                      </span>
                      <StockStatusText
                        quantity={product.totalStock}
                        threshold={product.effectiveThreshold}
                      />
                    </div>
                  </div>
                </div>

                {/* Branch Summary or Direct Stock Controls */}
                <div className="mt-4 flex-1 border-t border-[#14213D]/8 pt-3.5">
                  {leaves.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#14213D]/55">
                        الفروع النهائية ({leaves.length})
                      </p>
                      <div className="space-y-1.5">
                        {previewLeaves.map((leaf) => {
                          const out = leaf.quantity <= 0;
                          const low = !out && leaf.quantity <= product.effectiveThreshold;
                          return (
                            <div
                              key={leaf.id}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="truncate text-[#14213D]/80">{leaf.pathLabel}</span>
                              <span
                                className={`font-mono tabular-nums font-bold shrink-0 ${
                                  out
                                    ? 'text-[#B91C1C]'
                                    : low
                                      ? 'text-[#B45309]'
                                      : 'text-[#15803D]'
                                }`}
                              >
                                {out ? 'نفد' : formatNumber(leaf.quantity)}
                              </span>
                            </div>
                          );
                        })}
                        {leaves.length > 3 && (
                          <p className="text-xs text-[#6D28D9] font-medium">
                            + {leaves.length - 3} فروع أخرى داخل الشجرة
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#14213D]/55">مخزون مباشر (بدون فروع)</span>
                        {canAdjustStock && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={product.totalStock <= 0}
                              onClick={() => onAdjustBaseStock(product, 'delta', -1)}
                              aria-label="تقليل الكمية"
                              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C] transition hover:bg-[#FEE2E2] disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="min-w-[2.5rem] text-center font-mono text-sm font-bold tabular-nums text-[#14213D]">
                              {formatNumber(product.totalStock)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAdjustBaseStock(product, 'delta', 1)}
                              aria-label="زيادة الكمية"
                              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#15803D] transition hover:bg-[#D1FAE5] cursor-pointer"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={product.totalStock <= 0}
                        onClick={() => onAddProductToCart(product)}
                        className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3 text-xs font-bold text-[#8F485E] hover:bg-[#F6DCE4] disabled:opacity-40 cursor-pointer"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" />
                        <span>إضافة إلى السلة</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenTree(product.id)}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#6D28D9] px-4 text-sm font-semibold text-white transition hover:bg-[#5B21B6] cursor-pointer whitespace-nowrap"
                  >
                    <GitFork className="h-4 w-4" />
                    <span>فتح الشجرة</span>
                  </button>
                  {canEditProduct && (
                    <button
                      type="button"
                      onClick={() => onEditProduct(product)}
                      aria-label="تعديل المنتج"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] transition hover:bg-[#EFEAE2] cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  {canDeleteProduct && (
                    <button
                      type="button"
                      onClick={() => onDeleteProduct(product)}
                      aria-label="حذف المنتج"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C] transition hover:bg-[#FEE2E2] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Quick Share & Clone Strip */}
                <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-[#14213D]/8 pt-2.5 sm:flex sm:flex-wrap">
                  <button
                    type="button"
                    onClick={() => onCopyAvailable(product)}
                    className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F6F3EE] px-2.5 text-xs font-semibold text-[#14213D] transition hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                    <span>نسخ المتوفر</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopyDetails(product)}
                    className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F6F3EE] px-2.5 text-xs font-semibold text-[#14213D] transition hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[#14213D]/75" />
                    <span>التفاصيل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStory(product)}
                    className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F6F3EE] px-2.5 text-xs font-semibold text-[#14213D] transition hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#B86F82]" />
                    <span>إنشاء ستوري</span>
                  </button>
                  {canAddProduct && (
                    <button
                      type="button"
                      onClick={() => onCloneProduct(product)}
                      className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F6F3EE] px-2.5 text-xs font-semibold text-[#14213D] transition hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
                    >
                      <CopyPlus className="h-3.5 w-3.5 shrink-0 text-[#6D28D9]" />
                      <span>نسخ الشجرة</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="overflow-hidden rounded-3xl bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-right text-sm">
              <thead className="border-b border-[#14213D]/10 bg-[#FAF8F5] text-xs font-bold text-[#14213D]/70">
                <tr>
                  <th className="px-4 py-3.5">المنتج</th>
                  <th className="px-4 py-3.5">الرقم</th>
                  <th className="px-4 py-3.5">التصنيف</th>
                  <th className="px-4 py-3.5">سعر البيع</th>
                  <th className="px-4 py-3.5">الفروع</th>
                  <th className="px-4 py-3.5">إجمالي المخزون</th>
                  <th className="px-4 py-3.5">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14213D]/8">
                {filtered.map((product) => (
                  <tr key={product.id} className="transition hover:bg-[#FAF8F5]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <ProductThumbnail
                          src={mediaUrl(product.imageId)}
                          alt={product.name}
                          className="h-11 w-11 rounded-xl"
                        />
                        <span className="font-semibold text-[#14213D]">{product.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#14213D]/70">{product.code}</td>
                    <td className="px-4 py-3 text-[#14213D]/75">{product.category || '—'}</td>
                    <td className="px-4 py-3 font-mono tabular-nums font-semibold text-[#14213D]">
                      {formatPrice(product.salePrice, settings.currencyLabel)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#6D28D9] font-semibold">
                      {product.leafCount}
                    </td>
                    <td className="px-4 py-3">
                      <StockStatusText
                        quantity={product.totalStock}
                        threshold={product.effectiveThreshold}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenTree(product.id)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#F3EEFF] px-3 text-xs font-semibold text-[#6D28D9] hover:bg-[#E7DCFF] cursor-pointer whitespace-nowrap"
                        >
                          <GitFork className="h-3.5 w-3.5" />
                          <span>الشجرة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onCopyAvailable(product)}
                          title="نسخ المتوفر"
                          aria-label="نسخ المتوفر"
                          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#ECFDF5] text-[#15803D] cursor-pointer"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onCopyDetails(product)}
                          title="نسخ التفاصيل"
                          aria-label="نسخ التفاصيل"
                          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#EFEAE2] text-[#14213D]/80 cursor-pointer"
                        >
                          <FileText className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenStory(product)}
                          title="إنشاء ستوري"
                          aria-label="إنشاء ستوري"
                          className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#FCEEF2] text-[#B86F82] cursor-pointer"
                        >
                          <ImageIcon className="h-4 w-4" />
                        </button>
                        {canAddProduct && (
                          <button
                            type="button"
                            onClick={() => onCloneProduct(product)}
                            title="نسخ الشجرة لمنتج جديد"
                            aria-label="نسخ الشجرة لمنتج جديد"
                            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#F3EEFF] text-[#6D28D9] cursor-pointer"
                          >
                            <CopyPlus className="h-4 w-4" />
                          </button>
                        )}
                        {canEditProduct && (
                          <button
                            type="button"
                            onClick={() => onEditProduct(product)}
                            aria-label="تعديل"
                            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#EFEAE2] text-[#14213D] cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {canDeleteProduct && (
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(product)}
                            aria-label="حذف"
                            className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#FEF2F2] text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
