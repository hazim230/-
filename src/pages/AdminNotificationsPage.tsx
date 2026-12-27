import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Boxes,
  Calendar,
  CheckCheck,
  CheckCircle2,
  Package,
  RefreshCw,
  Search,
  Settings2,
  ShoppingBag,
  Tag,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type { AdminNotificationRecord, NotificationCategory } from '../shared/types.ts';

interface AdminNotificationsPageProps {
  notifications: AdminNotificationRecord[];
  unreadCount: number;
  loading: boolean;
  onRefresh: () => void;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenEntity: (notification: AdminNotificationRecord) => void;
  onOpenSoundSettings: () => void;
}

const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  orders: {
    label: 'الطلبات',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    Icon: ShoppingBag,
  },
  products: {
    label: 'المنتجات',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: Package,
  },
  stock: {
    label: 'الكميات والمخزن',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: Boxes,
  },
  prices: {
    label: 'الأسعار',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    Icon: Tag,
  },
  customers: {
    label: 'الزبائن',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Icon: UserCheck,
  },
  expenses: {
    label: 'المصاريف',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    Icon: Wallet,
  },
  other: {
    label: 'إدارة وإعدادات',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Settings2,
  },
};

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('ar-IQ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AdminNotificationsPage: React.FC<AdminNotificationsPageProps> = ({
  notifications,
  unreadCount,
  loading,
  onRefresh,
  onMarkRead,
  onMarkAllRead,
  onOpenEntity,
  onOpenSoundSettings,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');
  const [actorFilter, setActorFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [busyAll, setBusyAll] = useState(false);

  const actorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const n of notifications) {
      if (n.actorName.trim()) set.add(n.actorName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [notifications]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (unreadOnly && n.isRead) return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      if (actorFilter && n.actorName !== actorFilter) return false;
      if (dateFilter) {
        const dayKey = n.createdAt.slice(0, 10);
        if (dayKey !== dateFilter) return false;
      }
      if (q) {
        const hay = `${n.title} ${n.details} ${n.actorName} ${n.entityLabel} ${n.oldValue ?? ''} ${n.newValue ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, unreadOnly, categoryFilter, actorFilter, dateFilter, search]);

  const handleMarkOne = async (id: number) => {
    setBusyId(id);
    try {
      await onMarkRead(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
    setBusyAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setBusyAll(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center relative">
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-stone-900">إشعارات المدير وسجل النشاطات</h1>
            <p className="text-xs text-stone-500">
              متابعة فورية لكل التغييرات داخل النظام — خاصة بالمدير فقط وتبقى محفوظة حتى بعد القراءة.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSoundSettings}
            className="h-9 px-3 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-bold flex items-center gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5" />
            إعدادات الصوت
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="h-9 px-3 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              disabled={busyAll}
              className="h-9 px-3.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              تحديد الكل كمقروء
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-stone-200 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الموظف، رقم الطلب، المنتج..."
            className="w-full h-10 pr-9 pl-3 rounded-xl border border-stone-200 text-sm focus:outline-none focus:border-amber-700"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | NotificationCategory)}
          className="h-10 px-3 rounded-xl border border-stone-200 text-xs font-semibold bg-white"
        >
          <option value="all">كل أنواع النشاط</option>
          <option value="orders">الطلبات</option>
          <option value="stock">الكميات والمخزن</option>
          <option value="products">المنتجات</option>
          <option value="prices">الأسعار</option>
          <option value="customers">الزبائن</option>
          <option value="expenses">المصاريف</option>
          <option value="other">إدارة وإعدادات</option>
        </select>
        <select
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          className="h-10 px-3 rounded-xl border border-stone-200 text-xs font-semibold bg-white"
        >
          <option value="">كل الموظفين</option>
          {actorOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Calendar className="w-3.5 h-3.5 text-stone-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full h-10 pr-8 pl-2 rounded-xl border border-stone-200 text-xs bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setUnreadOnly((v) => !v)}
            className={`h-10 px-3 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors ${
              unreadOnly
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
            }`}
          >
            غير مقروء
          </button>
        </div>
      </div>

      {/* Notifications Feed */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-2">
            <Bell className="w-8 h-8 text-stone-300 mx-auto" />
            <p className="text-sm font-bold text-stone-700">لا توجد إشعارات مطابقة حالياً</p>
            <p className="text-xs text-stone-500">
              ستظهر هنا جميع عمليات الموظفين فور حدوثها داخل المتجر.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const meta = CATEGORY_META[item.category] ?? CATEGORY_META.other;
            const Icon = meta.Icon;
            const canOpen =
              (item.entityType === 'product' && Boolean(item.entityId)) ||
              (item.entityType === 'order' && Boolean(item.entityId));

            return (
              <div
                key={item.id}
                className={`bg-white border rounded-2xl p-4 transition-colors ${
                  item.isRead
                    ? 'border-stone-200'
                    : 'border-amber-300 bg-amber-50/40 ring-1 ring-amber-200/70'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                    >
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.isRead && (
                          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                        )}
                        <h3 className="text-sm font-extrabold text-stone-900">{item.title}</h3>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      {item.details && <p className="text-xs text-stone-600">{item.details}</p>}
                      {(item.oldValue || item.newValue) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold pt-0.5">
                          {item.oldValue && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 line-through decoration-rose-400">
                              {item.oldValue}
                            </span>
                          )}
                          {item.oldValue && item.newValue && (
                            <span className="text-stone-400">←</span>
                          )}
                          {item.newValue && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {item.newValue}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500 pt-1">
                        <span className="font-bold text-stone-700">
                          المنفذ: {item.actorName} ({item.actorRole === 'admin' ? 'مدير' : 'موظف'})
                        </span>
                        <span>{formatDateTime(item.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                    {canOpen && (
                      <button
                        type="button"
                        onClick={() => onOpenEntity(item)}
                        className="h-8 px-2.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-[11px] font-bold flex items-center gap-1"
                      >
                        فتح
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                    )}
                    {!item.isRead && (
                      <button
                        type="button"
                        onClick={() => handleMarkOne(item.id)}
                        disabled={busyId === item.id}
                        className="h-8 px-2.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold flex items-center gap-1 disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        مقروء
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
