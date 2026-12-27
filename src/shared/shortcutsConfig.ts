export type ShortcutCategoryId =
  | 'sales_orders'
  | 'inventory_products'
  | 'customers_messages'
  | 'accounting_reports'
  | 'admin_settings';

export type ShortcutId =
  | 'warehouse'
  | 'orders'
  | 'cart'
  | 'returns_cancelled'
  | 'customers_messages'
  | 'catalog'
  | 'profit_calculator'
  | 'reports'
  | 'employees'
  | 'settings'
  | 'notifications'
  | 'logs'
  | 'story_designer'
  | 'share_available';

export interface ShortcutDefinition {
  id: ShortcutId;
  label: string;
  description: string;
  category: ShortcutCategoryId;
  tone: 'navy' | 'green' | 'amber' | 'red' | 'purple' | 'rose' | 'teal' | 'slate';
  featuredOnDashboard: boolean;
  defaultRank: number;
}

import { hasEffectivePermission, type AppUser, type ShortcutPrefs } from './types.ts';

export const SHORTCUT_CATEGORIES: Array<{
  id: ShortcutCategoryId;
  title: string;
  description: string;
}> = [
  {
    id: 'sales_orders',
    title: 'المبيعات والطلبات',
    description: 'السلة السريعة والطلبات والمرتجعات والإلغاءات',
  },
  {
    id: 'inventory_products',
    title: 'المخزن والمنتجات',
    description: 'المخزن الكامل والأشجار والكتالوج ومشاركة المتوفر',
  },
  {
    id: 'customers_messages',
    title: 'الزبائن والرسائل',
    description: 'إدارة الزبائن والمحادثات ومصمم الستوري',
  },
  {
    id: 'accounting_reports',
    title: 'الحسابات والتقارير',
    description: 'حاسبة الأرباح والتقارير وسجل النشاطات',
  },
  {
    id: 'admin_settings',
    title: 'الإدارة والإعدادات',
    description: 'إدارة الموظفين والإشعارات وإعدادات النظام والمظهر',
  },
];

// Clean, deduplicated shortcut catalog — zero duplicate shortcuts pointing to the same screen
export const ALL_SHORTCUTS: ShortcutDefinition[] = [
  {
    id: 'warehouse',
    label: 'المخزن',
    description: 'إدارة جميع المنتجات والأشجار والكميات المتوفرة',
    category: 'inventory_products',
    tone: 'navy',
    featuredOnDashboard: true,
    defaultRank: 1,
  },
  {
    id: 'orders',
    label: 'الطلبات',
    description: 'جميع الطلبات الجديدة والمكتملة ومصادرها وتفاصيلها',
    category: 'sales_orders',
    tone: 'teal',
    featuredOnDashboard: true,
    defaultRank: 2,
  },
  {
    id: 'cart',
    label: 'السلة السريعة',
    description: 'تجهيز طلب جديد بسرعة وتثبيته وخصم المخزون',
    category: 'sales_orders',
    tone: 'rose',
    featuredOnDashboard: true,
    defaultRank: 3,
  },
  {
    id: 'customers_messages',
    label: 'الزبائن والرسائل',
    description: 'متابعة الزبائن ومحادثات إنستغرام وواتساب',
    category: 'customers_messages',
    tone: 'purple',
    featuredOnDashboard: true,
    defaultRank: 4,
  },
  {
    id: 'returns_cancelled',
    label: 'المرتجعات والإلغاءات',
    description: 'الطلبات الملغاة والمسترجعة مع إعادة الكميات للمخزن',
    category: 'sales_orders',
    tone: 'amber',
    featuredOnDashboard: true,
    defaultRank: 5,
  },
  {
    id: 'catalog',
    label: 'الكتالوج',
    description: 'إدارة الكتالوج الإلكتروني أو مشاركة المتوفر للزبائن',
    category: 'inventory_products',
    tone: 'rose',
    featuredOnDashboard: true,
    defaultRank: 6,
  },
  {
    id: 'profit_calculator',
    label: 'حاسبة الأرباح',
    description: 'احسب صافي الربح وهامش الربح لكل قطعة أو طلب',
    category: 'accounting_reports',
    tone: 'green',
    featuredOnDashboard: true,
    defaultRank: 7,
  },
  {
    id: 'reports',
    label: 'التقارير',
    description: 'تقارير المبيعات والمخزون والتصدير إلى Excel',
    category: 'accounting_reports',
    tone: 'navy',
    featuredOnDashboard: true,
    defaultRank: 8,
  },
  {
    id: 'employees',
    label: 'إدارة الموظفين',
    description: 'إضافة الموظفين وتعديل الصلاحيات وحالة الحسابات',
    category: 'admin_settings',
    tone: 'slate',
    featuredOnDashboard: true,
    defaultRank: 9,
  },
  {
    id: 'settings',
    label: 'الإعدادات',
    description: 'إعدادات المتجر والوضع الليلي وحسابك الشخصي',
    category: 'admin_settings',
    tone: 'slate',
    featuredOnDashboard: true,
    defaultRank: 10,
  },
  {
    id: 'notifications',
    label: 'الإشعارات',
    description: 'إشعارات المدير الفورية وإجراءات الموظفين',
    category: 'admin_settings',
    tone: 'red',
    featuredOnDashboard: true,
    defaultRank: 11,
  },
  {
    id: 'logs',
    label: 'سجل النشاطات',
    description: 'متابعة جميع عمليات الإضافة والتعديل وحركة المخزون',
    category: 'accounting_reports',
    tone: 'amber',
    featuredOnDashboard: true,
    defaultRank: 12,
  },
  {
    id: 'story_designer',
    label: 'مصمم الستوري',
    description: 'تصميم صور ستوري جاهزة للنشر على إنستغرام',
    category: 'customers_messages',
    tone: 'rose',
    featuredOnDashboard: false,
    defaultRank: 13,
  },
  {
    id: 'share_available',
    label: 'مشاركة المتوفر',
    description: 'توليد بطاقة أو نص بالقطع المتوفرة حالياً',
    category: 'inventory_products',
    tone: 'teal',
    featuredOnDashboard: false,
    defaultRank: 14,
  },
];

export const ALL_SHORTCUT_IDS: ShortcutId[] = ALL_SHORTCUTS.map((s) => s.id);

// Gracefully map legacy shortcut IDs saved before deduplication
const LEGACY_SHORTCUT_MAP: Record<string, ShortcutId> = {
  products: 'warehouse',
  orders_new: 'orders',
  orders_completed: 'orders',
  orders_cancelled: 'returns_cancelled',
  returns: 'returns_cancelled',
  customers: 'customers_messages',
  messages: 'customers_messages',
};

export function normalizeShortcutId(raw: string): ShortcutId | null {
  if ((ALL_SHORTCUT_IDS as string[]).includes(raw)) return raw as ShortcutId;
  return LEGACY_SHORTCUT_MAP[raw] ?? null;
}

export function normalizeShortcutPrefs(prefs: ShortcutPrefs | null | undefined): ShortcutPrefs {
  const pinned: string[] = [];
  const order: string[] = [];
  if (Array.isArray(prefs?.pinned)) {
    for (const raw of prefs.pinned) {
      const mapped = normalizeShortcutId(raw);
      if (mapped && !pinned.includes(mapped)) pinned.push(mapped);
    }
  }
  if (Array.isArray(prefs?.order)) {
    for (const raw of prefs.order) {
      const mapped = normalizeShortcutId(raw);
      if (mapped && !order.includes(mapped)) order.push(mapped);
    }
  }
  return { pinned, order };
}

export function canAccessShortcut(user: AppUser | null | undefined, id: ShortcutId): boolean {
  if (!user || !user.isActive) return false;
  const isAdmin = user.role === 'admin';
  switch (id) {
    case 'warehouse':
      return hasEffectivePermission(user, 'canViewProducts');
    case 'orders':
    case 'cart':
    case 'returns_cancelled':
    case 'catalog':
    case 'profit_calculator':
    case 'settings':
    case 'story_designer':
    case 'share_available':
      return true;
    case 'customers_messages':
      return isAdmin || Boolean(user.permissions.canViewMessages) || true;
    case 'reports':
      return hasEffectivePermission(user, 'canExportReports');
    case 'employees':
    case 'notifications':
      return isAdmin;
    case 'logs':
      return isAdmin || hasEffectivePermission(user, 'canViewLogs');
    default:
      return false;
  }
}

export function getAccessibleShortcuts(user: AppUser | null | undefined): ShortcutDefinition[] {
  return ALL_SHORTCUTS.filter((s) => canAccessShortcut(user, s.id));
}

export function applyShortcutPrefs(
  shortcuts: ShortcutDefinition[],
  prefs: ShortcutPrefs | null | undefined
): ShortcutDefinition[] {
  const normalized = normalizeShortcutPrefs(prefs);
  const pinnedSet = new Set(normalized.pinned);
  const orderMap = new Map<string, number>();
  normalized.order.forEach((id, idx) => {
    if (!orderMap.has(id)) orderMap.set(id, idx);
  });
  return [...shortcuts].sort((a, b) => {
    const aPinned = pinnedSet.has(a.id) ? 0 : 1;
    const bPinned = pinnedSet.has(b.id) ? 0 : 1;
    if (aPinned !== bPinned) return aPinned - bPinned;
    const aOrd = orderMap.has(a.id) ? orderMap.get(a.id)! : 1000 + a.defaultRank;
    const bOrd = orderMap.has(b.id) ? orderMap.get(b.id)! : 1000 + b.defaultRank;
    return aOrd - bOrd;
  });
}

export function getToneClasses(tone: ShortcutDefinition['tone']): {
  iconBg: string;
  iconText: string;
} {
  switch (tone) {
    case 'green':
      return { iconBg: 'bg-[#ECFDF5]', iconText: 'text-[#15803D]' };
    case 'red':
      return { iconBg: 'bg-[#FEF2F2]', iconText: 'text-[#B91C1C]' };
    case 'amber':
      return { iconBg: 'bg-[#FFFBEB]', iconText: 'text-[#B45309]' };
    case 'purple':
      return { iconBg: 'bg-[#F3EEFF]', iconText: 'text-[#6D28D9]' };
    case 'rose':
      return { iconBg: 'bg-[#FCEEF2]', iconText: 'text-[#8F485E]' };
    case 'teal':
      return { iconBg: 'bg-[#F0FDFA]', iconText: 'text-[#0F766E]' };
    case 'slate':
      return { iconBg: 'bg-[#F1F5F9]', iconText: 'text-[#334155]' };
    case 'navy':
    default:
      return { iconBg: 'bg-[#EEF2F7]', iconText: 'text-[#14213D]' };
  }
}
