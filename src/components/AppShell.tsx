import React from 'react';
import {
  ArrowLeft,
  Bell,
  FileSpreadsheet,
  History,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  LogOut,
  MessageCircle,
  Package,
  Palette,
  Plus,
  Settings,
  ShoppingCart,
  Store,
  Users,
} from 'lucide-react';
import {
  hasEffectivePermission,
  type ActivePresenceUser,
  type AppSettings,
  type AppUser,
} from '../shared/types.ts';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton.tsx';

export type AppPage =
  | 'dashboard'
  | 'shortcuts'
  | 'products'
  | 'tree'
  | 'cart'
  | 'messages'
  | 'story'
  | 'catalogs'
  | 'notifications'
  | 'logs'
  | 'reports'
  | 'settings';

export const AppShell: React.FC<{
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  user: AppUser;
  settings: AppSettings;
  activeUsers: ActivePresenceUser[];
  cartCount: number;
  unreadMessagesCount?: number;
  adminUnreadCount?: number;
  onOpenShareAvailable?: () => void;
  onSignOut: () => void;
  onQuickAddProduct: () => void;
  children: React.ReactNode;
}> = ({
  activePage,
  onNavigate,
  user,
  settings,
  activeUsers,
  cartCount,
  unreadMessagesCount = 0,
  adminUnreadCount = 0,
  onOpenShareAvailable,
  onSignOut,
  onQuickAddProduct,
  children,
}) => {
  const canViewLogs = hasEffectivePermission(user, 'canViewLogs');
  const canExport = hasEffectivePermission(user, 'canExportReports');
  const canAddProduct = hasEffectivePermission(user, 'canAddProducts');
  const isAdmin = user.role === 'admin';

  const canViewMessages = isAdmin || Boolean(user.permissions.canViewMessages);
  const navItems: Array<{
    id: AppPage;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'الرئيسية', mobileLabel: 'الرئيسية', icon: Home, visible: true },
    { id: 'shortcuts', label: 'الاختصارات', mobileLabel: 'الاختصارات', icon: LayoutGrid, visible: true },
    { id: 'products', label: 'المنتجات', mobileLabel: 'المنتجات', icon: Package, visible: true },
    { id: 'cart', label: 'سلة الطلب', mobileLabel: 'السلة', icon: ShoppingCart, visible: true, badge: cartCount },
    { id: 'messages', label: 'الرسائل', mobileLabel: 'الرسائل', icon: MessageCircle, visible: canViewMessages, badge: unreadMessagesCount },
    { id: 'story', label: 'مصمم الستوري', mobileLabel: 'الستوري', icon: Palette, visible: true },
    { id: 'catalogs', label: 'الكتالوج الإلكتروني', mobileLabel: 'الكتالوج', icon: Store, visible: isAdmin },
    { id: 'notifications', label: 'إشعارات المدير', mobileLabel: 'الإشعارات', icon: Bell, visible: isAdmin, badge: adminUnreadCount },
    { id: 'logs', label: 'سجل الحركة', mobileLabel: 'السجل', icon: History, visible: canViewLogs },
    { id: 'reports', label: 'التقارير و Excel', mobileLabel: 'التقارير', icon: FileSpreadsheet, visible: canExport },
    { id: 'settings', label: isAdmin ? 'المستخدمون والإعدادات' : 'حسابي والتطبيق', mobileLabel: 'المزيد', icon: Settings, visible: true },
  ];

  const visibleNav = navItems.filter((n) => n.visible);
  // Keep mobile bottom bar compact (5-6 items) — Catalogs, Notifications, Logs, Story stay accessible via header/Shortcuts/More
  const mobileNav = visibleNav.filter(
    (n) =>
      n.id !== 'catalogs' &&
      n.id !== 'notifications' &&
      n.id !== 'logs' &&
      n.id !== 'story' &&
      n.id !== 'reports'
  );
  const currentNav = activePage === 'tree' ? 'products' : activePage;

  return (
    <div className="flex min-h-[100dvh] w-full max-w-full overflow-x-clip bg-[#F6F3EE] text-[#14213D]">
      {/* Desktop Sidebar (RTL right side) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 lg:border-l lg:border-[#14213D]/10 lg:bg-white lg:z-30 no-print">
        <div className="flex h-16 items-center gap-3 px-6 border-b border-[#14213D]/8">
          <img src="/icon.svg" alt={settings.storeName} className="h-9 w-9 rounded-xl" />
          <span className="font-display text-xl font-extrabold text-[#14213D] truncate">
            {settings.storeName || 'مخزني'}
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-4 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = currentNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex w-full min-h-[46px] items-center gap-3 rounded-xl px-4 text-sm font-semibold transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#14213D] text-white'
                    : 'text-[#14213D]/75 hover:bg-[#F6F3EE] hover:text-[#14213D]'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="truncate flex-1 text-right">{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`min-w-[22px] rounded-full px-1.5 py-0.5 text-center font-mono text-[11px] font-extrabold tabular-nums ${
                      active ? 'bg-[#FCEEF2] text-[#8F485E]' : 'bg-[#8F485E] text-white'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#14213D]/8 p-4 space-y-3">
          <PWAInstallButton variant="full" />

          {activeUsers.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-[#14213D]/65 px-1">
              <Users className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
              <span className="truncate">
                متصل الآن: <strong className="font-mono tabular-nums text-[#14213D]">{activeUsers.length}</strong>
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#14213D]">{user.displayName}</p>
              <p className="truncate text-xs text-[#14213D]/55">
                {user.role === 'admin' ? 'مدير النظام' : 'موظف'}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#14213D]/60 transition hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col lg:pr-64 min-w-0">
        {/* Mobile Top Bar (compact 52px) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b border-[#14213D]/10 bg-white/95 px-4 backdrop-blur-md lg:hidden no-print">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <img src="/icon.svg" alt={settings.storeName} className="h-8 w-8 rounded-lg shrink-0" />
            <span className="font-display text-lg font-extrabold text-[#14213D] truncate">
              {settings.storeName || 'مخزني'}
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                aria-label="إشعارات المدير"
                className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition cursor-pointer ${
                  activePage === 'notifications'
                    ? 'bg-amber-700 text-white'
                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <Bell className="h-5 w-5" />
                {adminUnreadCount > 0 && (
                  <span className="absolute -top-1 -left-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-extrabold text-white shadow-sm">
                    {adminUnreadCount > 99 ? '99+' : adminUnreadCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              aria-label="فتح سلة الطلب"
              className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition cursor-pointer ${
                activePage === 'cart'
                  ? 'bg-[#8F485E] text-white'
                  : 'bg-[#FCEEF2] text-[#8F485E] hover:bg-[#F6DCE4]'
              }`}
            >
              <ShoppingCart className="h-5 w-5" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -left-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#B91C1C] px-1 font-mono text-[10px] font-extrabold text-white shadow-sm">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </button>
            <PWAInstallButton variant="compact" />
            {canAddProduct && (
              <button
                type="button"
                onClick={onQuickAddProduct}
                className="flex min-h-[38px] items-center gap-1 rounded-xl bg-[#14213D] px-3 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>منتج</span>
              </button>
            )}
          </div>
        </header>

        {/* Desktop Top Header (clean 1-row, 3-zone) */}
        <header className="hidden lg:flex lg:h-16 lg:items-center lg:justify-between lg:gap-8 lg:border-b lg:border-[#14213D]/8 lg:bg-white/90 lg:px-8 lg:sticky lg:top-0 lg:z-20 lg:backdrop-blur-md no-print">
          <div className="font-display text-lg font-bold text-[#14213D] whitespace-nowrap shrink-0">
            {activePage === 'dashboard' && 'لوحة التحكم'}
            {activePage === 'shortcuts' && 'الاختصارات'}
            {activePage === 'products' && 'إدارة المنتجات'}
            {activePage === 'tree' && 'شجرة المنتج الديناميكية'}
            {activePage === 'cart' && 'سلة الطلب الذكية'}
            {activePage === 'messages' && 'الرسائل — إنستغرام و واتساب'}
            {activePage === 'story' && 'مصمم الستوري — ايليا للالبسة التركية'}
            {activePage === 'catalogs' && 'الكتالوج الإلكتروني للزبائن'}
            {activePage === 'notifications' && 'إشعارات المدير وسجل النشاطات'}
            {activePage === 'logs' && 'سجل حركة المخزون'}
            {activePage === 'reports' && 'التقارير والاستيراد والنسخ الاحتياطي'}
            {activePage === 'settings' && (isAdmin ? 'المستخدمون والإعدادات' : 'حسابي والتطبيق')}
          </div>

          <div className="flex items-center gap-3 text-xs text-[#14213D]/60 whitespace-nowrap shrink-0">
            {activeUsers.length > 0 && (
              <span>
                {activeUsers.map((u) => u.displayName).slice(0, 3).join(' · ')}
                {activeUsers.length > 3 ? ` +${activeUsers.length - 3}` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                aria-label="إشعارات المدير"
                className={`relative flex min-h-[42px] items-center gap-2 rounded-xl px-3.5 text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'notifications'
                    ? 'bg-amber-700 text-white'
                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <Bell className="h-4 w-4" />
                <span>الإشعارات</span>
                {adminUnreadCount > 0 && (
                  <span
                    className={`min-w-[20px] rounded-full px-1.5 py-0.5 text-center font-mono text-[11px] font-extrabold tabular-nums ${
                      activePage === 'notifications' ? 'bg-white text-amber-800' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {adminUnreadCount > 99 ? '99+' : adminUnreadCount}
                  </span>
                )}
              </button>
            )}
            {onOpenShareAvailable && (
              <button
                type="button"
                onClick={onOpenShareAvailable}
                className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FCEEF2] px-4 text-sm font-bold text-[#8F485E] transition hover:bg-[#F6DCE4] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImageIcon className="h-4 w-4" />
                <span>مشاركة المتوفر</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className={`relative flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'cart'
                  ? 'bg-[#8F485E] text-white'
                  : 'bg-[#FCEEF2] text-[#8F485E] hover:bg-[#F6DCE4]'
              }`}
            >
              <ShoppingCart className="h-4 w-4" />
              <span>السلة</span>
              {cartCount > 0 && (
                <span
                  className={`min-w-[20px] rounded-full px-1.5 py-0.5 text-center font-mono text-[11px] font-extrabold tabular-nums ${
                    activePage === 'cart' ? 'bg-white text-[#8F485E]' : 'bg-[#8F485E] text-white'
                  }`}
                >
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </button>
            {canAddProduct && (
              <button
                type="button"
                onClick={onQuickAddProduct}
                className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[#14213D] px-4 text-sm font-semibold text-white transition hover:bg-[#1E2F54] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة منتج</span>
              </button>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main className={`flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7 min-w-0 ${cartCount > 0 && (activePage === 'products' || activePage === 'tree') ? 'pb-52 lg:pb-28' : 'pb-24 lg:pb-10'}`}>
          {children}
        </main>
      </div>

      {/* Sticky Floating Quick-Cart Completion Bar (clearly above mobile bottom nav & safe-area inset) */}
      {cartCount > 0 && (activePage === 'products' || activePage === 'tree') && (
        <div className="fixed inset-x-0 bottom-[calc(76px+max(8px,env(safe-area-inset-bottom,0px)))] lg:bottom-6 lg:right-[272px] lg:left-6 z-[45] px-3 sm:px-4 pointer-events-none no-print">
          <div className="mx-auto max-w-3xl pointer-events-auto">
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className="w-full min-h-[64px] sm:min-h-[68px] rounded-2xl bg-[#8F485E] hover:bg-[#7A3B4F] text-white shadow-[0_14px_34px_rgba(143,72,94,0.45)] ring-2 ring-[#FFFDF9]/95 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 transition active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/25">
                  <ShoppingCart className="h-6 w-6" />
                  <span className="absolute -top-2 -left-2 flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#FFFDF9] text-[#8F485E] px-1.5 font-mono text-xs font-black shadow-sm">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                </div>
                <div className="text-right min-w-0">
                  <p className="text-[15px] sm:text-lg font-black leading-tight truncate">
                    إنهاء والانتقال إلى السلة
                  </p>
                  <p className="text-xs font-semibold text-white/95 truncate mt-0.5">
                    {cartCount} قطعة مختارة — اضغط لتثبيت الطلب
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FFFDF9] px-3 sm:px-4 py-2 text-[#8F485E] shadow-sm">
                <span className="text-xs sm:text-sm font-black whitespace-nowrap">السلة</span>
                <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar (58px compact) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-40 border-t border-[#14213D]/10 bg-white/95 backdrop-blur-md pb-safe lg:hidden no-print"
        aria-label="التنقل الرئيسي"
      >
        <div
          className="grid h-[58px] items-center"
          style={{ gridTemplateColumns: `repeat(${mobileNav.length}, minmax(0, 1fr))` }}
        >
          {mobileNav.map((item) => {
            const Icon = item.icon;
            const active = currentNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  active ? 'text-[#14213D] font-bold' : 'text-[#14213D]/55 font-medium'
                }`}
              >
                <div
                  className={`relative flex h-7 w-10 items-center justify-center rounded-xl transition ${
                    active ? 'bg-[#14213D]/10 text-[#14213D]' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B91C1C] px-1 font-mono text-[9px] font-extrabold text-white">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[11px] leading-none whitespace-nowrap">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
};
