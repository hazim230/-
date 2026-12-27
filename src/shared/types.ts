export interface CustomSpec {
  id: string;
  key: string;
  value: string;
}

export interface UserPermissions {
  canViewProducts: boolean;
  canAdjustStock: boolean;
  canAddProducts: boolean;
  canEditProducts: boolean;
  canDeleteProducts: boolean;
  canManageTree: boolean;
  canResetStock: boolean;
  canCancelOrders: boolean;
  canViewLogs: boolean;
  canExportReports: boolean;
  canViewMessages?: boolean;
  canReplyMessages?: boolean;
  canArchiveMessages?: boolean;
  canDeleteMessages?: boolean;
}

export type UserRole = 'admin' | 'employee';

export const ADMIN_PERMISSIONS: UserPermissions = {
  canViewProducts: true,
  canAdjustStock: true,
  canAddProducts: true,
  canEditProducts: true,
  canDeleteProducts: true,
  canManageTree: true,
  canResetStock: true,
  canCancelOrders: true,
  canViewLogs: true,
  canExportReports: true,
  canViewMessages: true,
  canReplyMessages: true,
  canArchiveMessages: true,
  canDeleteMessages: true,
};

export const DEFAULT_EMPLOYEE_PERMISSIONS: UserPermissions = {
  canViewProducts: true,
  canAdjustStock: true,
  canAddProducts: false,
  canEditProducts: false,
  canDeleteProducts: false,
  canManageTree: false,
  canResetStock: false,
  canCancelOrders: false,
  canViewLogs: false,
  canExportReports: false,
  canViewMessages: true,
  canReplyMessages: true,
  canArchiveMessages: false,
  canDeleteMessages: false,
};

export type ThemeMode = 'light' | 'dark';

export interface ShortcutPrefs {
  pinned: string[];
  order: string[];
}

export type NotificationCategory =
  | 'products'
  | 'stock'
  | 'prices'
  | 'orders'
  | 'customers'
  | 'expenses'
  | 'other';

export type NotificationSoundTone = 'chime' | 'bell' | 'ping' | 'soft';

export interface AdminNotificationPrefs {
  soundEnabled: boolean;
  soundTone: NotificationSoundTone;
  soundVolume: number; // 0.0 to 1.0
  browserPushEnabled: boolean;
  categories: Record<NotificationCategory, boolean>;
}

export const DEFAULT_ADMIN_NOTIFICATION_PREFS: AdminNotificationPrefs = {
  soundEnabled: true,
  soundTone: 'chime',
  soundVolume: 0.75,
  browserPushEnabled: false,
  categories: {
    products: true,
    stock: true,
    prices: true,
    orders: true,
    customers: true,
    expenses: true,
    other: true,
  },
};

export interface AdminNotificationRecord {
  id: number;
  category: NotificationCategory;
  actionType: string;
  actorUserId: number | null;
  actorName: string;
  actorRole: UserRole;
  title: string;
  details: string;
  entityType: 'product' | 'order' | 'settings' | 'user' | 'catalog' | 'customer' | 'system' | null;
  entityId: string | null;
  entityLabel: string;
  oldValue: string | null;
  newValue: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface AppUser {
  id: number;
  uid: string | null;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  permissions: UserPermissions;
  avatarUrl: string | null;
  themeMode: ThemeMode;
  shortcutPrefs: ShortcutPrefs;
  notificationPrefs?: AdminNotificationPrefs;
  createdAt: string;
  lastSeenAt: string | null;
}

export interface AppSettings {
  id: number;
  storeName: string;
  currencyLabel: string;
  defaultLowStockThreshold: number;
  staleDaysThreshold: number;
  storeWhatsappPhone: string;
  deliveryPolicyText: string;
  autoApproveNewUsers: boolean;
  updatedAt: string;
}

export interface ProductNode {
  id: string;
  productId: string;
  parentId: string | null;
  name: string;
  imageId: string | null;
  quantity: number;
  specs: CustomSpec[];
  sortOrder: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductNodeWithMeta extends ProductNode {
  isLeaf: boolean;
  totalQuantity: number;
  pathLabel: string;
  children: ProductNodeWithMeta[];
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  imageId: string | null;
  salePrice: number;
  purchasePrice: number;
  specs: CustomSpec[];
  notes: string;
  lowStockThreshold: number | null;
  baseStock: number;
  version: number;
  createdByName: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
  // Computed fields returned by API
  nodes: ProductNode[];
  totalStock: number;
  effectiveThreshold: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  leafCount: number;
  outOfStockLeafCount: number;
  lowStockLeafCount: number;
}

export type OperationType =
  | 'stock_in'
  | 'stock_out'
  | 'stock_set'
  | 'stock_reset'
  | 'stock_restore'
  | 'order_confirm'
  | 'order_cancel'
  | 'product_create'
  | 'product_update'
  | 'product_delete'
  | 'node_create'
  | 'node_update'
  | 'node_move'
  | 'node_delete'
  | 'import'
  | 'restore';

export interface StockResetSnapshot {
  scope: 'product' | 'branch';
  productId: string;
  nodeId?: string | null;
  baseStock: number;
  nodes: Array<{ id: string; quantity: number }>;
}

export interface InventoryLog {
  id: number;
  productId: string | null;
  productName: string;
  productCode: string;
  nodeId: string | null;
  branchPath: string;
  operationType: OperationType;
  quantityBefore: number | null;
  quantityAfter: number | null;
  delta: number | null;
  note: string;
  userId: number | null;
  employeeName: string;
  employeeEmail: string;
  createdAt: string;
  canRestore?: boolean;
  restoredAt?: string | null;
}

export interface DashboardSummary {
  totalProducts: number;
  totalStockUnits: number;
  outOfStockProducts: number;
  lowStockProducts: number;
  outOfStockBranches: number;
  lowStockBranches: number;
  categories: string[];
  recentLogs: InventoryLog[];
}

export interface ActivePresenceUser {
  id: number;
  displayName: string;
  role: UserRole;
  avatarUrl: string | null;
}

export interface RealtimeEvent {
  type:
    | 'product:created'
    | 'product:updated'
    | 'product:deleted'
    | 'node:changed'
    | 'stock:updated'
    | 'log:created'
    | 'user:changed'
    | 'settings:changed'
    | 'bulk:changed'
    | 'story:changed'
    | 'order:changed'
    | 'catalog:changed'
    | 'marketing:changed'
    | 'messages:changed'
    | 'admin_notification:created'
    | 'admin_notification:read'
    | 'presence:update';
  productId?: string;
  nodeId?: string;
  conversationId?: string;
  quantity?: number;
  log?: InventoryLog;
  notification?: AdminNotificationRecord;
  activeUsers?: ActivePresenceUser[];
  timestamp: string;
}

export const OPERATION_LABELS: Record<OperationType, string> = {
  stock_in: 'إضافة مخزون',
  stock_out: 'سحب مخزون',
  stock_set: 'تعديل يدوي للكمية',
  stock_reset: 'تصفير مخزون',
  stock_restore: 'استعادة بعد تصفير',
  order_confirm: 'تأكيد طلب وخصم مخزون',
  order_cancel: 'إلغاء طلب وإرجاع مخزون',
  product_create: 'إضافة منتج',
  product_update: 'تعديل منتج',
  product_delete: 'حذف منتج',
  node_create: 'إضافة فرع',
  node_update: 'تعديل فرع',
  node_move: 'نقل أو ترتيب فرع',
  node_delete: 'حذف فرع',
  import: 'استيراد بيانات',
  restore: 'استعادة نسخة احتياطية',
};

export function hasEffectivePermission(
  user: AppUser | null | undefined,
  perm: keyof UserPermissions
): boolean {
  if (!user || !user.isActive) return false;
  if (user.role === 'admin') return true;
  return Boolean(user.permissions?.[perm]);
}
