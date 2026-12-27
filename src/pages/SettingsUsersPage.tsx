import React, { useEffect, useState } from 'react';
import { Bell, Loader2, LogOut, Moon, Pencil, Plus, Store, Sun, Trash2, UserPlus, Volume2, VolumeX, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_ADMIN_NOTIFICATION_PREFS,
  DEFAULT_EMPLOYEE_PERMISSIONS,
  type AdminNotificationPrefs,
  type AppSettings,
  type AppUser,
  type NotificationCategory,
  type NotificationSoundTone,
  type ThemeMode,
  type UserPermissions,
  type UserRole,
} from '../shared/types.ts';
import {
  NOTIFICATION_TONE_OPTIONS,
  getBrowserNotificationPermission,
  playAdminNotificationSound,
  requestBrowserNotificationPermission,
} from '../lib/adminNotificationSound.ts';
import { ConfirmModal } from '../components/ConfirmModal.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';

const PERM_LABELS: Array<{ key: keyof UserPermissions; label: string }> = [
  { key: 'canViewProducts', label: 'مشاهدة المنتجات والبحث' },
  { key: 'canAdjustStock', label: 'زيادة وتقليل الكميات' },
  { key: 'canAddProducts', label: 'إضافة منتجات جديدة' },
  { key: 'canEditProducts', label: 'تعديل بيانات المنتجات' },
  { key: 'canDeleteProducts', label: 'حذف المنتجات' },
  { key: 'canManageTree', label: 'إضافة وتعديل وحذف فروع الشجرة' },
  { key: 'canResetStock', label: 'تصفير مخزون المنتج أو الفروع واستعادة الكميات' },
  { key: 'canCancelOrders', label: 'إلغاء الطلبات وإرجاع كمياتها للمخزون' },
  { key: 'canViewLogs', label: 'مشاهدة سجل الحركة' },
  { key: 'canExportReports', label: 'التقارير وتصدير Excel' },
  { key: 'canViewMessages', label: 'عرض الرسائل والمحادثات' },
  { key: 'canReplyMessages', label: 'الرد اليدوي على الزبائن وإرسال الصور' },
  { key: 'canArchiveMessages', label: 'أرشفة المحادثات' },
  { key: 'canDeleteMessages', label: 'حذف المحادثات' },
];

export const SettingsUsersPage: React.FC<{
  currentUser: AppUser;
  settings: AppSettings;
  users: AppUser[];
  onRefreshUsers: () => void;
  onSettingsUpdated: (next: AppSettings) => void;
  onOpenCatalogs?: () => void;
  themeMode: ThemeMode;
  savingTheme?: boolean;
  onChangeTheme: (mode: ThemeMode) => void;
  onUserPrefsUpdated?: (next: AppUser) => void;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({
  currentUser,
  settings,
  users,
  onRefreshUsers,
  onSettingsUpdated,
  onOpenCatalogs,
  themeMode,
  savingTheme = false,
  onChangeTheme,
  onUserPrefsUpdated,
  onSignOut,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';

  // Store settings form
  const [storeName, setStoreName] = useState(settings.storeName);
  const [currencyLabel, setCurrencyLabel] = useState(settings.currencyLabel);
  const [threshold, setThreshold] = useState(String(settings.defaultLowStockThreshold));
  const [staleDays, setStaleDays] = useState(String(settings.staleDaysThreshold ?? 30));
  const [waPhone, setWaPhone] = useState(settings.storeWhatsappPhone ?? '');
  const [deliveryPolicy, setDeliveryPolicy] = useState(settings.deliveryPolicyText ?? '');
  const [autoApprove, setAutoApprove] = useState(settings.autoApproveNewUsers);
  const [savingSettings, setSavingSettings] = useState(false);

  // User modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [uEmail, setUEmail] = useState('');
  const [uName, setUName] = useState('');
  const [uRole, setURole] = useState<UserRole>('employee');
  const [uActive, setUActive] = useState(true);
  const [uPerms, setUPerms] = useState<UserPermissions>({ ...DEFAULT_EMPLOYEE_PERMISSIONS });
  const [savingUser, setSavingUser] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);

  // Admin-only notification & sound preferences
  const [notifPrefs, setNotifPrefs] = useState<AdminNotificationPrefs>(
    currentUser.notificationPrefs ?? DEFAULT_ADMIN_NOTIFICATION_PREFS
  );
  const [savingNotifPrefs, setSavingNotifPrefs] = useState(false);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission()
  );

  useEffect(() => {
    if (currentUser.notificationPrefs) {
      setNotifPrefs(currentUser.notificationPrefs);
    }
  }, [currentUser.notificationPrefs]);

  useEffect(() => {
    setStoreName(settings.storeName);
    setCurrencyLabel(settings.currencyLabel);
    setThreshold(String(settings.defaultLowStockThreshold));
    setStaleDays(String(settings.staleDaysThreshold ?? 30));
    setWaPhone(settings.storeWhatsappPhone ?? '');
    setDeliveryPolicy(settings.deliveryPolicyText ?? '');
    setAutoApprove(settings.autoApproveNewUsers);
  }, [settings]);

  const handleSaveNotifPrefs = async (nextPrefs: AdminNotificationPrefs) => {
    setNotifPrefs(nextPrefs);
    setSavingNotifPrefs(true);
    try {
      const res = await authFetch('/api/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ notificationPrefs: nextPrefs }),
      });
      const data = (await res.json()) as { user?: AppUser; error?: string };
      if (!res.ok || !data.user) throw new Error(data.error || 'تعذر حفظ إعدادات الإشعارات.');
      onUserPrefsUpdated?.(data.user);
      onNotify('success', 'تم حفظ إعدادات إشعارات المدير.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSavingNotifPrefs(false);
    }
  };

  const handleRequestBrowserPush = async () => {
    const result = await requestBrowserNotificationPermission();
    setBrowserPerm(result);
    if (result === 'granted') {
      await handleSaveNotifPrefs({ ...notifPrefs, browserPushEnabled: true });
    } else {
      await handleSaveNotifPrefs({ ...notifPrefs, browserPushEnabled: false });
      onNotify('error', 'لم يتم منح إذن إشعارات المتصفح.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          storeName: storeName.trim() || 'مخزني',
          currencyLabel: currencyLabel.trim(),
          defaultLowStockThreshold: Math.max(0, Math.floor(Number(threshold) || 0)),
          staleDaysThreshold: Math.max(1, Math.min(365, Math.floor(Number(staleDays) || 30))),
          storeWhatsappPhone: waPhone.trim(),
          deliveryPolicyText: deliveryPolicy.trim(),
          autoApproveNewUsers: autoApprove,
        }),
      });
      const data = (await res.json()) as { settings?: AppSettings; error?: string };
      if (!res.ok || !data.settings) throw new Error(data.error || 'تعذر حفظ الإعدادات.');
      onSettingsUpdated(data.settings);
      onNotify('success', 'تم حفظ إعدادات النظام بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ.');
    } finally {
      setSavingSettings(false);
    }
  };

  const openAddUser = () => {
    setEditingUser(null);
    setUEmail('');
    setUName('');
    setURole('employee');
    setUActive(true);
    setUPerms({ ...DEFAULT_EMPLOYEE_PERMISSIONS });
    setModalOpen(true);
  };

  const openEditUser = (u: AppUser) => {
    setEditingUser(u);
    setUEmail(u.email);
    setUName(u.displayName);
    setURole(u.role);
    setUActive(u.isActive);
    setUPerms(u.role === 'admin' ? { ...ADMIN_PERMISSIONS } : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...u.permissions });
    setModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      const payload = {
        ...(!editingUser ? { email: uEmail.trim() } : {}),
        displayName: uName.trim(),
        role: uRole,
        isActive: uActive,
        permissions: uRole === 'admin' ? ADMIN_PERMISSIONS : uPerms,
      };
      const res = await authFetch(editingUser ? `/api/users/${editingUser.id}` : '/api/users', {
        method: editingUser ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ المستخدم.');
      setModalOpen(false);
      onRefreshUsers();
      onNotify('success', editingUser ? 'تم تحديث صلاحيات المستخدم.' : 'تمت إضافة الموظف بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ.');
    } finally {
      setSavingUser(false);
    }
  };

  const confirmDeleteUser = async () => {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر حذف المستخدم.');
      setDeleteTarget(null);
      onRefreshUsers();
      onNotify('success', 'تم حذف حساب المستخدم.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Account Summary Card */}
      <div className="flex flex-col gap-4 rounded-3xl bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-[#6D28D9]">
            {isAdmin ? 'مدير النظام' : 'حساب موظف'}
          </p>
          <h1 className="mt-1 font-display text-xl font-bold text-[#14213D]">
            {currentUser.displayName}
          </h1>
          <p className="font-mono text-xs text-[#14213D]/60" dir="ltr">
            {currentUser.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FEF2F2] px-4 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </div>

      {/* Appearance / Dark Mode (independent per user) */}
      <div className="rounded-3xl bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14213D]">مظهر النظام</h2>
            <p className="mt-1 text-xs text-[#14213D]/60">
              اختر الوضع النهاري أو الليلي — يُحفظ اختيارك تلقائياً لحسابك بشكل مستقل عن باقي الموظفين.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl bg-[#F6F3EE] p-1.5 shrink-0">
            <button
              type="button"
              disabled={savingTheme}
              onClick={() => onChangeTheme('light')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-bold transition cursor-pointer ${
                themeMode === 'light'
                  ? 'bg-white text-[#14213D] shadow-sm'
                  : 'text-[#14213D]/65 hover:text-[#14213D]'
              }`}
            >
              <Sun className="h-4 w-4 text-[#B45309]" />
              <span>نهاري</span>
            </button>
            <button
              type="button"
              disabled={savingTheme}
              onClick={() => onChangeTheme('dark')}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-bold transition cursor-pointer ${
                themeMode === 'dark'
                  ? 'bg-[#14213D] text-white shadow-sm'
                  : 'text-[#14213D]/65 hover:text-[#14213D]'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>ليلي</span>
            </button>
          </div>
        </div>
      </div>

      {/* Admin-only Notification Sound & Alert Settings */}
      {isAdmin && (
        <div className="rounded-3xl bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#14213D]">إشعارات وصوت المدير</h2>
                <p className="text-xs text-[#14213D]/60">
                  تصل هذه الإشعارات والصوت الخاص بها لحساب المدير فقط ولا تظهر للموظفين أبداً.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={savingNotifPrefs}
              onClick={() => handleSaveNotifPrefs({ ...notifPrefs, soundEnabled: !notifPrefs.soundEnabled })}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-bold border transition cursor-pointer ${
                notifPrefs.soundEnabled
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-stone-100 text-stone-700 border-stone-200'
              }`}
            >
              {notifPrefs.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>{notifPrefs.soundEnabled ? 'الصوت مفعّل' : 'الصوت متوقف'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[#F6F3EE] p-4 space-y-2.5">
              <label className="text-xs font-bold text-[#14213D] block">نغمة التنبيه</label>
              <div className="flex items-center gap-2">
                <select
                  value={notifPrefs.soundTone}
                  onChange={(e) => {
                    const nextTone = e.target.value as NotificationSoundTone;
                    playAdminNotificationSound(nextTone, notifPrefs.soundVolume);
                    void handleSaveNotifPrefs({ ...notifPrefs, soundTone: nextTone });
                  }}
                  className="flex-1 h-10 rounded-xl border border-stone-200 bg-white px-3 text-xs font-bold"
                >
                  {NOTIFICATION_TONE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => playAdminNotificationSound(notifPrefs.soundTone, notifPrefs.soundVolume)}
                  className="h-10 px-3.5 rounded-xl bg-[#14213D] text-white text-xs font-bold hover:opacity-90 cursor-pointer whitespace-nowrap"
                >
                  تجربة الصوت
                </button>
              </div>
              <div className="pt-2 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#14213D]/70">
                  <span>مستوى الصوت</span>
                  <span>{Math.round(notifPrefs.soundVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={notifPrefs.soundVolume}
                  onChange={(e) => setNotifPrefs({ ...notifPrefs, soundVolume: Number(e.target.value) })}
                  onMouseUp={() => void handleSaveNotifPrefs(notifPrefs)}
                  onTouchEnd={() => void handleSaveNotifPrefs(notifPrefs)}
                  className="w-full accent-[#14213D]"
                />
              </div>
            </div>

            <div className="rounded-2xl bg-[#F6F3EE] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#14213D]">إشعارات المتصفح / الموبايل</p>
                  <p className="text-[11px] text-[#14213D]/60">
                    {browserPerm === 'unsupported'
                      ? 'المتصفح الحالي لا يدعم إشعارات الخلفية.'
                      : browserPerm === 'granted'
                        ? 'الإذن مفعّل — ستصلك تنبيهات حتى عند تصغير الصفحة.'
                        : browserPerm === 'denied'
                          ? 'تم رفض الإذن من إعدادات المتصفح.'
                          : 'اسمح للمتصفح بإرسال تنبيهات فورية للمدير.'}
                  </p>
                </div>
                {browserPerm !== 'unsupported' && (
                  <button
                    type="button"
                    disabled={savingNotifPrefs}
                    onClick={() => {
                      if (notifPrefs.browserPushEnabled) {
                        void handleSaveNotifPrefs({ ...notifPrefs, browserPushEnabled: false });
                      } else {
                        void handleRequestBrowserPush();
                      }
                    }}
                    className={`h-9 px-3 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer ${
                      notifPrefs.browserPushEnabled && browserPerm === 'granted'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-[#14213D] border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    {notifPrefs.browserPushEnabled && browserPerm === 'granted' ? 'مفعّل' : 'تفعيل'}
                  </button>
                )}
              </div>

              <div className="border-t border-stone-200 pt-2.5">
                <p className="text-[11px] font-bold text-[#14213D]/80 mb-2">أنواع التنبيهات المطلوبة:</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {(
                    [
                      ['orders', 'الطلبات'],
                      ['stock', 'الكميات والمخزن'],
                      ['products', 'المنتجات'],
                      ['prices', 'تعديل الأسعار'],
                      ['customers', 'الزبائن'],
                      ['other', 'الإعدادات والموظفين'],
                    ] as Array<[NotificationCategory, string]>
                  ).map(([key, label]) => {
                    const checked = notifPrefs.categories[key] !== false;
                    return (
                      <label
                        key={key}
                        className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-bold cursor-pointer border transition ${
                          checked
                            ? 'bg-white border-amber-300 text-amber-900'
                            : 'bg-stone-100 border-stone-200 text-stone-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = {
                              ...notifPrefs,
                              categories: {
                                ...notifPrefs.categories,
                                [key]: !checked,
                              },
                            };
                            void handleSaveNotifPrefs(next);
                          }}
                          className="accent-amber-700"
                        />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin: Store Settings */}
      {isAdmin && (
        <form onSubmit={handleSaveSettings} className="rounded-3xl bg-white p-6 shadow-sm space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14213D]">إعدادات المتجر والمخزون</h2>
            <p className="mt-1 text-xs text-[#14213D]/60">
              عدّل اسم التطبيق، العملة، وحد التنبيه الافتراضي لانخفاض الكمية.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">اسم المتجر أو المخزن</label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 text-sm focus:border-[#6D28D9] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">رمز العملة (اختياري)</label>
              <input
                type="text"
                value={currencyLabel}
                onChange={(e) => setCurrencyLabel(e.target.value)}
                placeholder="مثال: ر.س أو د.إ أو $"
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 text-sm focus:border-[#6D28D9] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">حد تنبيه انخفاض الكمية</label>
              <input
                type="number"
                min="0"
                step="1"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 font-mono tabular-nums text-sm focus:border-[#6D28D9] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-[#14213D]">عدد أيام ركود البضاعة</label>
              <input
                type="number"
                min="1"
                max="365"
                step="1"
                value={staleDays}
                onChange={(e) => setStaleDays(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 font-mono tabular-nums text-sm focus:border-[#6D28D9] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-sm font-semibold text-[#14213D]">
                رقم واتساب المتجر (للكتالوج الإلكتروني)
              </label>
              <input
                type="tel"
                dir="ltr"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="964770..."
                className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 font-mono text-sm text-right focus:border-[#6D28D9] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-[#14213D]">
              معلومات التوصيل والفحص والإرجاع (تُستخدم في المحتوى التسويقي)
            </label>
            <textarea
              rows={2}
              value={deliveryPolicy}
              onChange={(e) => setDeliveryPolicy(e.target.value)}
              placeholder="توصيل متوفر لجميع محافظات العراق مع إمكانية الفحص قبل الاستلام."
              className="w-full rounded-xl border border-[#14213D]/15 px-4 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
            />
          </div>

          {onOpenCatalogs && (
            <button
              type="button"
              onClick={onOpenCatalogs}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#8F485E]/25 bg-[#FCEEF2] px-4 text-sm font-bold text-[#8F485E] hover:bg-[#F6DCE4] cursor-pointer"
            >
              <Store className="h-4 w-4" />
              <span>فتح إدارة الكتالوج الإلكتروني للزبائن</span>
            </button>
          )}

          <label className="flex items-center gap-3 rounded-xl bg-[#F6F3EE] p-3.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={autoApprove}
              onChange={(e) => setAutoApprove(e.target.checked)}
              className="h-5 w-5 accent-[#14213D]"
            />
            <span className="font-medium text-[#14213D]">
              تفعيل الحسابات الجديدة تلقائياً بصلاحيات موظف أساسية (مشاهدة وتعديل الكميات)
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="flex min-h-[46px] items-center gap-2 rounded-xl bg-[#14213D] px-6 text-sm font-semibold text-white hover:bg-[#1E2F54] disabled:opacity-60 cursor-pointer"
            >
              {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>حفظ الإعدادات</span>
            </button>
          </div>
        </form>
      )}

      {/* Admin: Users Management */}
      {isAdmin && (
        <div className="rounded-3xl bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#14213D]">
                إدارة المستخدمين والصلاحيات ({users.length})
              </h2>
              <p className="mt-1 text-xs text-[#14213D]/60">
                أضف موظفين عبر بريد Google وحدد صلاحية كل موظف بدقة.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddUser}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#14213D] px-4 text-sm font-semibold text-white hover:bg-[#1E2F54] cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>إضافة موظف</span>
            </button>
          </div>

          <div className="divide-y divide-[#14213D]/8">
            {users.map((u) => (
              <div
                key={u.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-display font-bold text-[#14213D]">{u.displayName}</span>
                    <span className="text-[#14213D]/35">·</span>
                    <span
                      className={`text-xs font-semibold ${
                        u.role === 'admin' ? 'text-[#6D28D9]' : 'text-[#14213D]/65'
                      }`}
                    >
                      {u.role === 'admin' ? 'مدير' : 'موظف'}
                    </span>
                    <span className="text-[#14213D]/35">·</span>
                    <span
                      className={`text-xs font-semibold ${
                        u.isActive ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {u.isActive ? 'نشط' : 'موقوف / بانتظار التفعيل'}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[#14213D]/55" dir="ltr">
                    {u.email}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditUser(u)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3.5 text-xs font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>تعديل الصلاحيات</span>
                  </button>
                  {u.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(u)}
                      aria-label="حذف المستخدم"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-xl sm:max-w-lg sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-[#14213D]/8 px-6 py-4">
              <h3 className="font-display text-lg font-bold text-[#14213D]">
                {editingUser ? 'تعديل حساب المستخدم' : 'إضافة موظف جديد'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[#F6F3EE] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                {!editingUser && (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-semibold text-[#14213D]">
                      البريد الإلكتروني (Google)
                    </label>
                    <input
                      type="email"
                      required
                      dir="ltr"
                      value={uEmail}
                      onChange={(e) => setUEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 font-mono text-sm focus:border-[#6D28D9] focus:outline-none text-right"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#14213D]">اسم الموظف</label>
                  <input
                    type="text"
                    required
                    value={uName}
                    onChange={(e) => setUName(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 px-4 text-sm focus:border-[#6D28D9] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-sm font-semibold text-[#14213D]">الدور</label>
                    <select
                      value={uRole}
                      onChange={(e) => setURole(e.target.value as UserRole)}
                      className="min-h-[46px] w-full rounded-xl border border-[#14213D]/15 bg-white px-3 text-sm focus:border-[#6D28D9] focus:outline-none"
                    >
                      <option value="employee">موظف</option>
                      <option value="admin">مدير</option>
                    </select>
                  </div>

                  <label className="flex items-end pb-2.5 gap-2 text-sm font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uActive}
                      onChange={(e) => setUActive(e.target.checked)}
                      className="h-5 w-5 accent-[#15803D]"
                    />
                    <span>الحساب نشط</span>
                  </label>
                </div>

                {uRole === 'employee' && (
                  <div className="space-y-2 border-t border-[#14213D]/8 pt-4">
                    <p className="text-sm font-bold text-[#14213D]">صلاحيات الموظف</p>
                    <div className="grid gap-2">
                      {PERM_LABELS.map((item) => (
                        <label
                          key={item.key}
                          className="flex min-h-[42px] items-center gap-3 rounded-xl bg-[#F6F3EE] px-3.5 text-sm cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={uPerms[item.key]}
                            onChange={(e) =>
                              setUPerms((prev) => ({ ...prev, [item.key]: e.target.checked }))
                            }
                            className="h-4 w-4 accent-[#6D28D9]"
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#14213D]/8 px-6 py-4 pb-safe">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl bg-[#EFEAE2] px-5 text-sm font-semibold text-[#14213D] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#14213D] px-6 text-sm font-semibold text-white hover:bg-[#1E2F54] cursor-pointer"
                >
                  {savingUser ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  <span>{editingUser ? 'حفظ التغييرات' : 'إضافة'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف حساب المستخدم"
        message={`هل أنت متأكد من حذف حساب «${deleteTarget?.displayName}»؟ لن يتم حذف سجل العمليات السابقة الخاصة به.`}
        confirmLabel="حذف"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteUser}
      />
    </div>
  );
};
