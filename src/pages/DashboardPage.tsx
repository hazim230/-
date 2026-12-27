import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  GitFork,
  Package,
  PackageX,
  Plus,
  Search,
} from 'lucide-react';
import {
  formatNumber,
  matchesProductSearch,
  mediaUrl,
} from '../shared/treeUtils.ts';
import type {
  AppSettings,
  AppUser,
  DashboardSummary,
  Product,
  ShortcutPrefs,
} from '../shared/types.ts';
import {
  applyShortcutPrefs,
  getAccessibleShortcuts,
  getToneClasses,
  normalizeShortcutPrefs,
  type ShortcutId,
} from '../shared/shortcutsConfig.ts';
import { ProductThumbnail, StockStatusText } from '../components/StockBadge.tsx';
import { ShortcutIcon } from '../components/ShortcutIcon.tsx';

export const DashboardPage: React.FC<{
  user: AppUser;
  shortcutPrefs: ShortcutPrefs;
  products: Product[];
  summary: DashboardSummary | null;
  settings: AppSettings;
  canAddProduct: boolean;
  cartCount?: number;
  unreadMessagesCount?: number;
  adminUnreadCount?: number;
  onAddProduct: () => void;
  onOpenTree: (productId: string) => void;
  onOpenProductsFilter: (status: 'all' | 'out_of_stock' | 'low_stock') => void;
  onRunShortcut: (id: ShortcutId) => void;
  onOpenAllShortcuts: () => void;
}> = ({
  user,
  shortcutPrefs,
  products,
  summary,
  settings,
  canAddProduct,
  cartCount = 0,
  unreadMessagesCount = 0,
  adminUnreadCount = 0,
  onAddProduct,
  onOpenTree,
  onOpenProductsFilter,
  onRunShortcut,
  onOpenAllShortcuts,
}) => {
  const [quickQuery, setQuickQuery] = useState('');

  const quickResults = useMemo(() => {
    if (!quickQuery.trim()) return [];
    return products.filter((p) => matchesProductSearch(p, quickQuery)).slice(0, 6);
  }, [products, quickQuery]);

  const dashboardShortcuts = useMemo(() => {
    const normalizedPrefs = normalizeShortcutPrefs(shortcutPrefs);
    const accessible = getAccessibleShortcuts(user);
    const ordered = applyShortcutPrefs(accessible, normalizedPrefs);
    const pinnedSet = new Set(normalizedPrefs.pinned);
    const prioritized = ordered.filter((s) => pinnedSet.has(s.id) || s.featuredOnDashboard);
    return prioritized.slice(0, 14);
  }, [user, shortcutPrefs]);

  const kpis = [
    {
      label: 'إجمالي المنتجات',
      value: summary?.totalProducts ?? products.length,
      icon: Package,
      tint: 'text-[#14213D]',
      bg: 'bg-[#14213D]/8',
      onClick: () => onOpenProductsFilter('all'),
    },
    {
      label: 'إجمالي المخزون',
      value: summary?.totalStockUnits ?? products.reduce((s, p) => s + p.totalStock, 0),
      icon: Boxes,
      tint: 'text-[#15803D]',
      bg: 'bg-[#ECFDF5]',
      onClick: () => onOpenProductsFilter('all'),
    },
    {
      label: 'المنتجات النافدة',
      value: summary?.outOfStockProducts ?? products.filter((p) => p.stockStatus === 'out_of_stock').length,
      icon: PackageX,
      tint: 'text-[#B91C1C]',
      bg: 'bg-[#FEF2F2]',
      onClick: () => onOpenProductsFilter('out_of_stock'),
    },
    {
      label: 'قليلة المخزون',
      value: summary?.lowStockProducts ?? products.filter((p) => p.stockStatus === 'low_stock').length,
      icon: AlertTriangle,
      tint: 'text-[#B45309]',
      bg: 'bg-[#FFFBEB]',
      onClick: () => onOpenProductsFilter('low_stock'),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Welcome Header & Quick Search */}
      <div className="rounded-3xl bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#14213D]">
              أهلاً بك في {settings.storeName || 'مخزني'}
            </h1>
            <p className="mt-1 text-sm text-[#14213D]/65">
              وصول سريع لجميع أقسام النظام أو ابحث مباشرة داخل المخزن.
            </p>
          </div>
          {canAddProduct && (
            <button
              type="button"
              onClick={onAddProduct}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#14213D] px-5 text-sm font-semibold text-white transition hover:bg-[#1E2F54] shrink-0 cursor-pointer"
            >
              <Plus className="h-5 w-5" />
              <span>إضافة منتج</span>
            </button>
          )}
        </div>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#14213D]/40" />
          <input
            type="search"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="بحث سريع باسم المنتج، رقمه، اسم أي فرع، أو مواصفة..."
            className="min-h-[48px] w-full rounded-2xl border border-[#14213D]/12 bg-[#F6F3EE] pr-12 pl-4 text-sm text-[#14213D] placeholder:text-[#14213D]/45 focus:border-[#6D28D9] focus:bg-white focus:outline-none"
          />

          {quickQuery.trim() && (
            <div className="mt-3 rounded-2xl border border-[#14213D]/10 bg-white shadow-sm overflow-hidden">
              {quickResults.length === 0 ? (
                <div className="px-4 py-5 text-center text-sm text-[#14213D]/60">
                  لا توجد نتائج مطابقة لـ «{quickQuery}»
                </div>
              ) : (
                <div className="divide-y divide-[#14213D]/8">
                  {quickResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenTree(p.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right transition hover:bg-[#FAF8F5] cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductThumbnail
                          src={mediaUrl(p.imageId)}
                          alt={p.name}
                          className="h-11 w-11 rounded-xl"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#14213D]">{p.name}</p>
                          <p className="truncate text-xs text-[#14213D]/55 font-mono">
                            {p.code}
                            {p.category ? ` · ${p.category}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <StockStatusText quantity={p.totalStock} threshold={p.effectiveThreshold} />
                        <GitFork className="h-4 w-4 text-[#6D28D9]" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Shortcuts Grid (Directly below Welcome Header — replaces Recent Activity) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="font-display text-lg font-extrabold text-[#14213D]">
            الاختصارات السريعة
          </h2>
          <button
            type="button"
            onClick={onOpenAllShortcuts}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-bold text-[#6D28D9] shadow-sm transition hover:bg-[#F3EEFF] cursor-pointer shrink-0"
          >
            <span>عرض جميع الاختصارات</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 sm:gap-3">
          {dashboardShortcuts.map((s) => {
            const tone = getToneClasses(s.tone);
            const badge =
              s.id === 'cart' && cartCount > 0
                ? cartCount
                : s.id === 'customers_messages' && unreadMessagesCount > 0
                  ? unreadMessagesCount
                  : s.id === 'notifications' && adminUnreadCount > 0
                    ? adminUnreadCount
                    : 0;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onRunShortcut(s.id)}
                className="group relative flex h-[108px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#14213D]/8 bg-white p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-[#6D28D9]/35 hover:shadow-md cursor-pointer"
              >
                <div className="relative flex h-11 w-11 items-center justify-center rounded-xl transition group-hover:scale-105 shrink-0">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone.iconBg} ${tone.iconText}`}
                  >
                    <ShortcutIcon id={s.id} className="h-5 w-5" />
                  </div>
                  {badge > 0 && (
                    <span
                      className={`absolute -top-1.5 -left-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold text-white shadow-sm ${
                        s.id === 'cart' ? 'bg-[#8F485E]' : 'bg-[#B91C1C]'
                      }`}
                    >
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="font-display text-xs font-bold text-[#14213D] leading-tight line-clamp-2">
                  {s.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="flex flex-col items-start rounded-2xl bg-white p-4 text-right shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-5 cursor-pointer"
            >
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.bg} ${item.tint}`}>
                <Icon className="h-5 w-5" />
              </div>
              <span className="mt-3 text-xs font-medium text-[#14213D]/65 sm:text-sm">
                {item.label}
              </span>
              <span className={`mt-1 font-display text-2xl font-extrabold tabular-nums sm:text-3xl ${item.tint}`}>
                {formatNumber(item.value)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Empty Warehouse Welcome */}
      {products.length === 0 && (
        <div className="rounded-3xl bg-white p-8 text-center shadow-sm sm:p-12">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F3EEFF] text-[#6D28D9]">
            <GitFork className="h-8 w-8" />
          </div>
          <h2 className="mt-5 font-display text-xl font-bold text-[#14213D]">
            مخزنك جاهز لإضافة أول منتج
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#14213D]/65">
            النظام فارغ تماماً من أي أسماء أو مواصفات مسبقة؛ أضف منتجاتك وابنِ لكل منتج شجرة فروع
            ومواصفات خاصة بك بمرونة كاملة.
          </p>
          {canAddProduct && (
            <button
              type="button"
              onClick={onAddProduct}
              className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#14213D] px-6 text-sm font-semibold text-white hover:bg-[#1E2F54] cursor-pointer"
            >
              <Plus className="h-5 w-5" />
              <span>أضف أول منتج</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
