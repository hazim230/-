import crypto from 'node:crypto';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminNotifications,
  appSettings,
  inventoryLogs,
  mediaAssets,
  orders,
  productNodes,
  products,
  storyDesigns,
  storyTemplates,
  users,
} from './schema.ts';
import {
  ADMIN_PERMISSIONS,
  DEFAULT_ADMIN_NOTIFICATION_PREFS,
  DEFAULT_EMPLOYEE_PERMISSIONS,
  type AdminNotificationPrefs,
  type AdminNotificationRecord,
  type AppSettings,
  type AppUser,
  type CustomSpec,
  type DashboardSummary,
  type InventoryLog,
  type NotificationCategory,
  type NotificationSoundTone,
  type OperationType,
  type Product,
  type ProductNode,
  type ShortcutPrefs,
  type StockResetSnapshot,
  type ThemeMode,
  type UserPermissions,
  type UserRole,
} from '../shared/types.ts';
import type {
  StoryDesignDoc,
  StoryDesignRecord,
  StoryTemplateCategory,
  StoryTemplateRecord,
} from '../shared/storyTypes.ts';
import {
  normalizeOrderSource,
  type CustomerLookupResult,
  type OrderItemSnapshot,
  type OrderRecord,
  type OrderSource,
  type PaymentMethod,
} from '../shared/orderTypes.ts';
import { computeProductMetrics, getNodePathLabel, wouldCreateCycle } from '../shared/treeUtils.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error [${context}]:`, error);
  throw new Error('حدث خطأ في قاعدة البيانات، يرجى المحاولة لاحقاً.', { cause: error });
}

export class AppHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function toIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : value;
}

function normalizeNotificationPrefs(raw: unknown): AdminNotificationPrefs {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const toneRaw = String(obj.soundTone ?? '');
  const soundTone: NotificationSoundTone =
    toneRaw === 'bell' || toneRaw === 'ping' || toneRaw === 'soft' ? toneRaw : 'chime';
  const rawCats =
    obj.categories && typeof obj.categories === 'object'
      ? (obj.categories as Record<string, unknown>)
      : {};
  const volNum = Number(obj.soundVolume);
  return {
    soundEnabled: obj.soundEnabled !== false,
    soundTone,
    soundVolume: Number.isFinite(volNum) ? Math.max(0, Math.min(1, volNum)) : 0.75,
    browserPushEnabled: obj.browserPushEnabled === true,
    categories: {
      products: rawCats.products !== false,
      stock: rawCats.stock !== false,
      prices: rawCats.prices !== false,
      orders: rawCats.orders !== false,
      customers: rawCats.customers !== false,
      expenses: rawCats.expenses !== false,
      other: rawCats.other !== false,
    },
  };
}

function normalizePaymentMethod(value: unknown): PaymentMethod {
  if (value === 'zaincash' || value === 'card' || value === 'transfer') return value;
  return 'cod';
}

function mapUserRow(row: typeof users.$inferSelect): AppUser {
  const rawPrefs = row.shortcutPrefs;
  const shortcutPrefs: ShortcutPrefs = {
    pinned: Array.isArray(rawPrefs?.pinned)
      ? rawPrefs.pinned.filter((x): x is string => typeof x === 'string')
      : [],
    order: Array.isArray(rawPrefs?.order)
      ? rawPrefs.order.filter((x): x is string => typeof x === 'string')
      : [],
  };
  return {
    id: row.id,
    uid: row.uid ?? null,
    email: row.email,
    displayName: row.displayName,
    role: row.role === 'admin' ? 'admin' : 'employee',
    isActive: row.isActive,
    permissions: row.role === 'admin' ? { ...ADMIN_PERMISSIONS } : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...row.permissions },
    avatarUrl: row.avatarUrl ?? null,
    themeMode: row.themeMode === 'dark' ? 'dark' : 'light',
    shortcutPrefs,
    notificationPrefs:
      row.role === 'admin'
        ? normalizeNotificationPrefs(row.notificationPrefs ?? DEFAULT_ADMIN_NOTIFICATION_PREFS)
        : undefined,
    createdAt: toIso(row.createdAt),
    lastSeenAt: row.lastSeenAt ? toIso(row.lastSeenAt) : null,
  };
}

function mapNodeRow(row: typeof productNodes.$inferSelect): ProductNode {
  return {
    id: row.id,
    productId: row.productId,
    parentId: row.parentId ?? null,
    name: row.name,
    imageId: row.imageId ?? null,
    quantity: row.quantity,
    specs: Array.isArray(row.specs) ? row.specs : [],
    sortOrder: row.sortOrder,
    notes: row.notes,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function mapLogRow(row: typeof inventoryLogs.$inferSelect): InventoryLog {
  return {
    id: row.id,
    productId: row.productId ?? null,
    productName: row.productName,
    productCode: row.productCode,
    nodeId: row.nodeId ?? null,
    branchPath: row.branchPath,
    operationType: row.operationType as OperationType,
    quantityBefore: row.quantityBefore ?? null,
    quantityAfter: row.quantityAfter ?? null,
    delta: row.delta ?? null,
    note: row.note,
    userId: row.userId ?? null,
    employeeName: row.employeeName,
    employeeEmail: row.employeeEmail,
    createdAt: toIso(row.createdAt),
    canRestore:
      row.operationType === 'stock_reset' &&
      Boolean(row.restoreSnapshot) &&
      !row.restoredAt,
    restoredAt: row.restoredAt ? toIso(row.restoredAt) : null,
  };
}

export function sanitizeSpecs(input: unknown): CustomSpec[] {
  if (!Array.isArray(input)) return [];
  const result: CustomSpec[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const key = typeof raw.key === 'string' ? raw.key.trim().slice(0, 120) : '';
    const value = typeof raw.value === 'string' ? raw.value.trim().slice(0, 300) : '';
    if (!key && !value) continue;
    const id =
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim().slice(0, 64)
        : crypto.randomUUID();
    result.push({ id, key, value });
  }
  return result.slice(0, 100);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getSettings(): Promise<AppSettings> {
  try {
    await db
      .insert(appSettings)
      .values({ id: 1 })
      .onConflictDoNothing({ target: appSettings.id });
    const rows = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    const row = rows[0];
    if (!row) {
      return {
        id: 1,
        storeName: 'مخزني',
        currencyLabel: '',
        defaultLowStockThreshold: 5,
        staleDaysThreshold: 30,
        storeWhatsappPhone: '',
        deliveryPolicyText: 'توصيل متوفر لجميع محافظات العراق مع إمكانية الفحص قبل الاستلام.',
        autoApproveNewUsers: true,
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      id: row.id,
      storeName: row.storeName,
      currencyLabel: row.currencyLabel,
      defaultLowStockThreshold: row.defaultLowStockThreshold,
      staleDaysThreshold: row.staleDaysThreshold ?? 30,
      storeWhatsappPhone: row.storeWhatsappPhone ?? '',
      deliveryPolicyText:
        row.deliveryPolicyText ?? 'توصيل متوفر لجميع محافظات العراق مع إمكانية الفحص قبل الاستلام.',
      autoApproveNewUsers: row.autoApproveNewUsers,
      updatedAt: toIso(row.updatedAt),
    };
  } catch (error) {
    wrapDbError('getSettings', error);
  }
}

export async function updateSettings(patch: {
  storeName?: string;
  currencyLabel?: string;
  defaultLowStockThreshold?: number;
  staleDaysThreshold?: number;
  storeWhatsappPhone?: string;
  deliveryPolicyText?: string;
  autoApproveNewUsers?: boolean;
}): Promise<AppSettings> {
  try {
    await db.insert(appSettings).values({ id: 1 }).onConflictDoNothing({ target: appSettings.id });
    const [updated] = await db
      .update(appSettings)
      .set({
        ...(patch.storeName !== undefined ? { storeName: patch.storeName } : {}),
        ...(patch.currencyLabel !== undefined ? { currencyLabel: patch.currencyLabel } : {}),
        ...(patch.defaultLowStockThreshold !== undefined
          ? { defaultLowStockThreshold: Math.max(0, Math.floor(patch.defaultLowStockThreshold)) }
          : {}),
        ...(patch.staleDaysThreshold !== undefined
          ? { staleDaysThreshold: Math.max(1, Math.min(365, Math.floor(patch.staleDaysThreshold))) }
          : {}),
        ...(patch.storeWhatsappPhone !== undefined
          ? { storeWhatsappPhone: patch.storeWhatsappPhone.trim().slice(0, 40) }
          : {}),
        ...(patch.deliveryPolicyText !== undefined
          ? { deliveryPolicyText: patch.deliveryPolicyText.trim().slice(0, 600) }
          : {}),
        ...(patch.autoApproveNewUsers !== undefined
          ? { autoApproveNewUsers: patch.autoApproveNewUsers }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1))
      .returning();
    return {
      id: updated.id,
      storeName: updated.storeName,
      currencyLabel: updated.currencyLabel,
      defaultLowStockThreshold: updated.defaultLowStockThreshold,
      staleDaysThreshold: updated.staleDaysThreshold ?? 30,
      storeWhatsappPhone: updated.storeWhatsappPhone ?? '',
      deliveryPolicyText:
        updated.deliveryPolicyText ?? 'توصيل متوفر لجميع محافظات العراق مع إمكانية الفحص قبل الاستلام.',
      autoApproveNewUsers: updated.autoApproveNewUsers,
      updatedAt: toIso(updated.updatedAt),
    };
  } catch (error) {
    wrapDbError('updateSettings', error);
  }
}

// ---------------------------------------------------------------------------
// Users & Atomic Firebase Auth Sync
// ---------------------------------------------------------------------------

export async function syncFirebaseUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}): Promise<AppUser> {
  const email = params.email.trim().toLowerCase();
  const fallbackName = email.split('@')[0] || 'مستخدم';
  const incomingName = params.displayName?.trim() || fallbackName;
  const ownerAdminEmail = (process.env['INITIAL_ADMIN_EMAIL'] || 'hazim2003h@gmail.com')
    .trim()
    .toLowerCase();
  const isOwnerAdmin = Boolean(ownerAdminEmail && email === ownerAdminEmail);

  try {
    return await db.transaction(async (tx) => {
      // Ensure settings row exists
      await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing({ target: appSettings.id });

      // 1. Check by UID
      const byUid = await tx.select().from(users).where(eq(users.uid, params.uid)).limit(1);
      if (byUid[0]) {
        const shouldUpgrade = isOwnerAdmin && (byUid[0].role !== 'admin' || !byUid[0].isActive);
        const [updated] = await tx
          .update(users)
          .set({
            email,
            avatarUrl: params.avatarUrl ?? byUid[0].avatarUrl,
            lastSeenAt: new Date(),
            ...(shouldUpgrade
              ? { role: 'admin', isActive: true, permissions: ADMIN_PERMISSIONS }
              : {}),
          })
          .where(eq(users.id, byUid[0].id))
          .returning();
        return mapUserRow(updated);
      }

      // 2. Check pre-invited account by email
      const byEmail = await tx.select().from(users).where(eq(users.email, email)).limit(1);
      if (byEmail[0]) {
        const shouldUpgrade = isOwnerAdmin && (byEmail[0].role !== 'admin' || !byEmail[0].isActive);
        const [updated] = await tx
          .update(users)
          .set({
            uid: params.uid,
            avatarUrl: params.avatarUrl ?? byEmail[0].avatarUrl,
            lastSeenAt: new Date(),
            ...(shouldUpgrade
              ? { role: 'admin', isActive: true, permissions: ADMIN_PERMISSIONS }
              : {}),
          })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        return mapUserRow(updated);
      }

      // 3. New user — ONLY the owner email receives admin; all others join as employees
      const settingsRows = await tx
        .select()
        .from(appSettings)
        .where(eq(appSettings.id, 1))
        .limit(1);
      const autoApprove = settingsRows[0]?.autoApproveNewUsers ?? true;

      const [created] = await tx
        .insert(users)
        .values({
          uid: params.uid,
          email,
          displayName: incomingName,
          role: isOwnerAdmin ? 'admin' : 'employee',
          isActive: isOwnerAdmin ? true : autoApprove,
          permissions: isOwnerAdmin ? ADMIN_PERMISSIONS : DEFAULT_EMPLOYEE_PERMISSIONS,
          avatarUrl: params.avatarUrl ?? null,
          lastSeenAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.email,
          set: {
            uid: params.uid,
            lastSeenAt: new Date(),
            ...(isOwnerAdmin
              ? { role: 'admin', isActive: true, permissions: ADMIN_PERMISSIONS }
              : {}),
          },
        })
        .returning();

      return mapUserRow(created);
    });
  } catch (error) {
    wrapDbError('syncFirebaseUser', error);
  }
}

export async function listUsers(): Promise<AppUser[]> {
  try {
    const rows = await db.select().from(users).orderBy(asc(users.createdAt));
    return rows.map(mapUserRow);
  } catch (error) {
    wrapDbError('listUsers', error);
  }
}

export async function createOrInviteUser(input: {
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  permissions: UserPermissions;
}): Promise<AppUser> {
  const email = input.email.trim().toLowerCase();
  try {
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing[0]) {
      throw new AppHttpError(409, 'يوجد مستخدم مسجل بهذا البريد الإلكتروني بالفعل.');
    }
    const [created] = await db
      .insert(users)
      .values({
        email,
        displayName: input.displayName.trim(),
        role: input.role,
        isActive: input.isActive,
        permissions: input.role === 'admin' ? ADMIN_PERMISSIONS : input.permissions,
      })
      .returning();
    return mapUserRow(created);
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('createOrInviteUser', error);
  }
}

export async function updateUserRecord(
  id: number,
  patch: {
    displayName?: string;
    role?: UserRole;
    isActive?: boolean;
    permissions?: UserPermissions;
  },
  actorId: number
): Promise<AppUser> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    const target = rows[0];
    if (!target) {
      throw new AppHttpError(404, 'المستخدم غير موجود.');
    }
    const ownerAdminEmail = (process.env['INITIAL_ADMIN_EMAIL'] || 'hazim2003h@gmail.com')
      .trim()
      .toLowerCase();
    const targetIsOwner = target.email.toLowerCase() === ownerAdminEmail;
    if (target.id === actorId || targetIsOwner) {
      if (patch.role === 'employee') {
        throw new AppHttpError(400, 'لا يمكنك إزالة صلاحية المدير عن حساب المالك أو حسابك الحالي.');
      }
      if (patch.isActive === false) {
        throw new AppHttpError(400, 'لا يمكنك تعطيل حساب المالك أو حسابك الحالي.');
      }
    }
    const nextRole: UserRole = patch.role ?? (target.role === 'admin' ? 'admin' : 'employee');
    const nextPermissions =
      nextRole === 'admin'
        ? ADMIN_PERMISSIONS
        : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...(patch.permissions ?? target.permissions) };

    const [updated] = await db
      .update(users)
      .set({
        ...(patch.displayName !== undefined ? { displayName: patch.displayName.trim() } : {}),
        role: nextRole,
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        permissions: nextPermissions,
      })
      .where(eq(users.id, id))
      .returning();
    return mapUserRow(updated);
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('updateUserRecord', error);
  }
}

export async function deleteUserRecord(id: number, actorId: number): Promise<void> {
  try {
    if (id === actorId) {
      throw new AppHttpError(400, 'لا يمكنك حذف حسابك الحالي.');
    }
    const ownerAdminEmail = (process.env['INITIAL_ADMIN_EMAIL'] || 'hazim2003h@gmail.com')
      .trim()
      .toLowerCase();
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!rows[0]) {
      throw new AppHttpError(404, 'المستخدم غير موجود.');
    }
    if (rows[0].email.toLowerCase() === ownerAdminEmail) {
      throw new AppHttpError(400, 'لا يمكن حذف حساب مالك النظام.');
    }
    await db.delete(users).where(eq(users.id, id));
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('deleteUserRecord', error);
  }
}

export async function updateUserPreferences(
  userId: number,
  patch: {
    themeMode?: ThemeMode;
    shortcutPrefs?: ShortcutPrefs;
    notificationPrefs?: Partial<Omit<AdminNotificationPrefs, 'categories'>> & {
      categories?: Partial<AdminNotificationPrefs['categories']>;
    };
  }
): Promise<AppUser> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const target = rows[0];
    if (!target) {
      throw new AppHttpError(404, 'المستخدم غير موجود.');
    }
    const nextThemeMode: ThemeMode =
      patch.themeMode !== undefined
        ? patch.themeMode === 'dark'
          ? 'dark'
          : 'light'
        : target.themeMode === 'dark'
          ? 'dark'
          : 'light';

    const currentPrefs = target.shortcutPrefs ?? { pinned: [], order: [] };
    const nextShortcutPrefs: ShortcutPrefs =
      patch.shortcutPrefs !== undefined
        ? {
            pinned: Array.from(
              new Set(
                patch.shortcutPrefs.pinned
                  .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 40)
                  .slice(0, 50)
              )
            ),
            order: Array.from(
              new Set(
                patch.shortcutPrefs.order
                  .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 40)
                  .slice(0, 50)
              )
            ),
          }
        : currentPrefs;

    const currentNotifPrefs = normalizeNotificationPrefs(
      target.notificationPrefs ?? DEFAULT_ADMIN_NOTIFICATION_PREFS
    );
    const nextNotificationPrefs: AdminNotificationPrefs =
      target.role === 'admin' && patch.notificationPrefs !== undefined
        ? normalizeNotificationPrefs({
            ...currentNotifPrefs,
            ...patch.notificationPrefs,
            categories: {
              ...currentNotifPrefs.categories,
              ...(patch.notificationPrefs.categories ?? {}),
            },
          })
        : currentNotifPrefs;

    const [updated] = await db
      .update(users)
      .set({
        themeMode: nextThemeMode,
        shortcutPrefs: nextShortcutPrefs,
        ...(target.role === 'admin' && patch.notificationPrefs !== undefined
          ? { notificationPrefs: nextNotificationPrefs }
          : {}),
      })
      .where(eq(users.id, userId))
      .returning();
    return mapUserRow(updated);
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('updateUserPreferences', error);
  }
}

// ---------------------------------------------------------------------------
// Media Assets
// ---------------------------------------------------------------------------

export async function saveMediaAsset(input: {
  mimeType: string;
  dataBase64: string;
  uploadedByUserId: number;
}): Promise<{ id: string }> {
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  if (!allowed.has(input.mimeType)) {
    throw new AppHttpError(400, 'صيغة الصورة غير مدعومة. الصيغ المسموحة: JPG, PNG, WebP, GIF.');
  }
  const buffer = Buffer.from(input.dataBase64, 'base64');
  if (buffer.length === 0) {
    throw new AppHttpError(400, 'بيانات الصورة غير صالحة.');
  }
  const maxBytes = 4 * 1024 * 1024;
  if (buffer.length > maxBytes) {
    throw new AppHttpError(400, 'حجم الصورة يتجاوز الحد المسموح (4 ميجابايت).');
  }
  try {
    const id = crypto.randomUUID();
    await db.insert(mediaAssets).values({
      id,
      mimeType: input.mimeType,
      dataBase64: input.dataBase64,
      sizeBytes: buffer.length,
      uploadedByUserId: input.uploadedByUserId,
    });
    return { id };
  } catch (error) {
    wrapDbError('saveMediaAsset', error);
  }
}

export async function getMediaAsset(id: string): Promise<{ mimeType: string; buffer: Buffer } | null> {
  try {
    const rows = await db
      .select({
        mimeType: mediaAssets.mimeType,
        dataBase64: mediaAssets.dataBase64,
      })
      .from(mediaAssets)
      .where(eq(mediaAssets.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      mimeType: row.mimeType,
      buffer: Buffer.from(row.dataBase64, 'base64'),
    };
  } catch (error) {
    wrapDbError('getMediaAsset', error);
  }
}

async function validateImageIdExists(imageId: string | null | undefined): Promise<string | null> {
  if (!imageId) return null;
  const rows = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, imageId))
    .limit(1);
  return rows[0]?.id ?? null;
}

// ---------------------------------------------------------------------------
// Products & Computed Aggregates
// ---------------------------------------------------------------------------

function assembleProduct(
  row: typeof products.$inferSelect,
  nodes: ProductNode[],
  defaultThreshold: number
): Product {
  const effectiveThreshold =
    row.lowStockThreshold !== null && row.lowStockThreshold !== undefined
      ? row.lowStockThreshold
      : defaultThreshold;
  const metrics = computeProductMetrics(row.baseStock, nodes, effectiveThreshold);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    imageId: row.imageId ?? null,
    salePrice: row.salePrice,
    purchasePrice: row.purchasePrice,
    specs: Array.isArray(row.specs) ? row.specs : [],
    notes: row.notes,
    lowStockThreshold: row.lowStockThreshold ?? null,
    baseStock: row.baseStock,
    version: row.version,
    createdByName: row.createdByName,
    updatedByName: row.updatedByName,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    nodes,
    totalStock: metrics.totalStock,
    effectiveThreshold,
    stockStatus: metrics.stockStatus,
    leafCount: metrics.leafCount,
    outOfStockLeafCount: metrics.outOfStockLeafCount,
    lowStockLeafCount: metrics.lowStockLeafCount,
  };
}

export async function listProducts(): Promise<Product[]> {
  try {
    const [settings, productRows, nodeRows] = await Promise.all([
      getSettings(),
      db.select().from(products).orderBy(desc(products.updatedAt)),
      db.select().from(productNodes).orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt)),
    ]);
    const nodesByProduct = new Map<string, ProductNode[]>();
    for (const n of nodeRows) {
      const mapped = mapNodeRow(n);
      const list = nodesByProduct.get(mapped.productId) ?? [];
      list.push(mapped);
      nodesByProduct.set(mapped.productId, list);
    }
    return productRows.map((row) =>
      assembleProduct(row, nodesByProduct.get(row.id) ?? [], settings.defaultLowStockThreshold)
    );
  } catch (error) {
    wrapDbError('listProducts', error);
  }
}

export async function getProductById(productId: string): Promise<Product | null> {
  try {
    const [settings, productRows, nodeRows] = await Promise.all([
      getSettings(),
      db.select().from(products).where(eq(products.id, productId)).limit(1),
      db
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, productId))
        .orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt)),
    ]);
    if (!productRows[0]) return null;
    return assembleProduct(productRows[0], nodeRows.map(mapNodeRow), settings.defaultLowStockThreshold);
  } catch (error) {
    wrapDbError('getProductById', error);
  }
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  try {
    const [allProducts, logRows] = await Promise.all([
      listProducts(),
      db.select().from(inventoryLogs).orderBy(desc(inventoryLogs.createdAt)).limit(25),
    ]);
    let totalStockUnits = 0;
    let outOfStockProducts = 0;
    let lowStockProducts = 0;
    let outOfStockBranches = 0;
    let lowStockBranches = 0;
    const categorySet = new Set<string>();

    for (const p of allProducts) {
      totalStockUnits += p.totalStock;
      if (p.stockStatus === 'out_of_stock') outOfStockProducts += 1;
      if (p.stockStatus === 'low_stock') lowStockProducts += 1;
      outOfStockBranches += p.outOfStockLeafCount;
      lowStockBranches += p.lowStockLeafCount;
      if (p.category.trim()) categorySet.add(p.category.trim());
    }

    return {
      totalProducts: allProducts.length,
      totalStockUnits,
      outOfStockProducts,
      lowStockProducts,
      outOfStockBranches,
      lowStockBranches,
      categories: Array.from(categorySet).sort((a, b) => a.localeCompare(b, 'ar')),
      recentLogs: logRows.map(mapLogRow),
    };
  } catch (error) {
    wrapDbError('getDashboardSummary', error);
  }
}

export async function createProduct(
  input: {
    name: string;
    code?: string;
    category?: string;
    imageId?: string | null;
    salePrice?: number;
    purchasePrice?: number;
    specs?: CustomSpec[];
    notes?: string;
    lowStockThreshold?: number | null;
    baseStock?: number;
  },
  actor: AppUser
): Promise<{ product: Product; log: InventoryLog }> {
  const validImageId = await validateImageIdExists(input.imageId);
  try {
    return await db.transaction(async (tx) => {
      await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing({ target: appSettings.id });

      let finalCode = input.code?.trim() || '';
      if (!finalCode) {
        const [seqRow] = await tx
          .update(appSettings)
          .set({ nextProductSeq: sql`${appSettings.nextProductSeq} + 1` })
          .where(eq(appSettings.id, 1))
          .returning({ nextProductSeq: appSettings.nextProductSeq });
        const num = Math.max(1, (seqRow?.nextProductSeq ?? 2) - 1);
        finalCode = `PRD-${String(num).padStart(4, '0')}`;
        // Ensure uniqueness if user previously manually took this code
        const exists = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.code, finalCode))
          .limit(1);
        if (exists[0]) {
          finalCode = `PRD-${String(num).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        }
      } else {
        const exists = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.code, finalCode))
          .limit(1);
        if (exists[0]) {
          throw new AppHttpError(409, 'رقم المنتج مستخدم بالفعل، اختر رقماً آخر.');
        }
      }

      const id = crypto.randomUUID();
      const baseStock = Math.max(0, Math.floor(input.baseStock ?? 0));
      const [created] = await tx
        .insert(products)
        .values({
          id,
          code: finalCode,
          name: input.name.trim(),
          category: (input.category ?? '').trim(),
          imageId: validImageId,
          salePrice: Math.max(0, Number(input.salePrice ?? 0) || 0),
          purchasePrice: Math.max(0, Number(input.purchasePrice ?? 0) || 0),
          specs: sanitizeSpecs(input.specs),
          notes: (input.notes ?? '').trim(),
          lowStockThreshold:
            input.lowStockThreshold === null || input.lowStockThreshold === undefined
              ? null
              : Math.max(0, Math.floor(input.lowStockThreshold)),
          baseStock,
          createdByName: actor.displayName,
          updatedByName: actor.displayName,
        })
        .returning();

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: created.id,
          productName: created.name,
          productCode: created.code,
          nodeId: null,
          branchPath: 'المنتج الرئيسي',
          operationType: 'product_create',
          quantityBefore: 0,
          quantityAfter: baseStock,
          delta: baseStock,
          note: 'إنشاء منتج جديد',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      const settingsRows = await tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
      const threshold = settingsRows[0]?.defaultLowStockThreshold ?? 5;
      return {
        product: assembleProduct(created, [], threshold),
        log: mapLogRow(logRow),
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('createProduct', error);
  }
}

export async function updateProduct(
  productId: string,
  input: {
    name?: string;
    code?: string;
    category?: string;
    imageId?: string | null;
    salePrice?: number;
    purchasePrice?: number;
    specs?: CustomSpec[];
    notes?: string;
    lowStockThreshold?: number | null;
    baseStock?: number;
  },
  actor: AppUser
): Promise<{ product: Product; log: InventoryLog }> {
  const validImageId =
    input.imageId === undefined ? undefined : await validateImageIdExists(input.imageId);
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .for('update')
        .limit(1);
      const existing = existingRows[0];
      if (!existing) {
        throw new AppHttpError(404, 'المنتج غير موجود.');
      }

      if (input.code !== undefined && input.code.trim() !== existing.code) {
        const dup = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.code, input.code.trim()))
          .limit(1);
        if (dup[0] && dup[0].id !== productId) {
          throw new AppHttpError(409, 'رقم المنتج مستخدم لمنتج آخر.');
        }
      }

      const [updated] = await tx
        .update(products)
        .set({
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.code !== undefined ? { code: input.code.trim() } : {}),
          ...(input.category !== undefined ? { category: input.category.trim() } : {}),
          ...(validImageId !== undefined ? { imageId: validImageId } : {}),
          ...(input.salePrice !== undefined ? { salePrice: Math.max(0, Number(input.salePrice) || 0) } : {}),
          ...(input.purchasePrice !== undefined
            ? { purchasePrice: Math.max(0, Number(input.purchasePrice) || 0) }
            : {}),
          ...(input.specs !== undefined ? { specs: sanitizeSpecs(input.specs) } : {}),
          ...(input.notes !== undefined ? { notes: input.notes.trim() } : {}),
          ...(input.lowStockThreshold !== undefined
            ? {
                lowStockThreshold:
                  input.lowStockThreshold === null
                    ? null
                    : Math.max(0, Math.floor(input.lowStockThreshold)),
              }
            : {}),
          ...(input.baseStock !== undefined ? { baseStock: Math.max(0, Math.floor(input.baseStock)) } : {}),
          version: sql`${products.version} + 1`,
          updatedByName: actor.displayName,
          updatedAt: new Date(),
        })
        .where(eq(products.id, productId))
        .returning();

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: updated.id,
          productName: updated.name,
          productCode: updated.code,
          branchPath: 'بيانات المنتج',
          operationType: 'product_update',
          quantityBefore: existing.baseStock,
          quantityAfter: updated.baseStock,
          delta: updated.baseStock - existing.baseStock,
          note: 'تحديث بيانات المنتج',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      const [settingsRows, nodeRows] = await Promise.all([
        tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1),
        tx
          .select()
          .from(productNodes)
          .where(eq(productNodes.productId, productId))
          .orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt)),
      ]);
      const threshold = settingsRows[0]?.defaultLowStockThreshold ?? 5;
      return {
        product: assembleProduct(updated, nodeRows.map(mapNodeRow), threshold),
        log: mapLogRow(logRow),
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('updateProduct', error);
  }
}

export async function deleteProduct(productId: string, actor: AppUser): Promise<InventoryLog> {
  try {
    return await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(products)
        .where(eq(products.id, productId))
        .returning();
      if (!deleted) {
        throw new AppHttpError(404, 'المنتج غير موجود.');
      }
      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: deleted.id,
          productName: deleted.name,
          productCode: deleted.code,
          branchPath: 'المنتج بالكامل',
          operationType: 'product_delete',
          quantityBefore: deleted.baseStock,
          quantityAfter: 0,
          delta: -deleted.baseStock,
          note: 'حذف المنتج وجميع فروعه',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();
      return mapLogRow(logRow);
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('deleteProduct', error);
  }
}

export async function cloneProductWithTree(
  sourceProductId: string,
  input: {
    name: string;
    code?: string;
    category?: string;
    imageId?: string | null;
    salePrice?: number;
    purchasePrice?: number;
    notes?: string;
    resetQuantities?: boolean;
    copyBranchImages?: boolean;
  },
  actor: AppUser
): Promise<{ product: Product; log: InventoryLog }> {
  const validImageId =
    input.imageId === undefined ? undefined : await validateImageIdExists(input.imageId);
  try {
    return await db.transaction(async (tx) => {
      const sourceRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, sourceProductId))
        .limit(1);
      const source = sourceRows[0];
      if (!source) {
        throw new AppHttpError(404, 'المنتج الأصلي غير موجود.');
      }

      await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing({ target: appSettings.id });

      let finalCode = input.code?.trim() || '';
      if (!finalCode) {
        const [seqRow] = await tx
          .update(appSettings)
          .set({ nextProductSeq: sql`${appSettings.nextProductSeq} + 1` })
          .where(eq(appSettings.id, 1))
          .returning({ nextProductSeq: appSettings.nextProductSeq });
        const num = Math.max(1, (seqRow?.nextProductSeq ?? 2) - 1);
        finalCode = `PRD-${String(num).padStart(4, '0')}`;
        const exists = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.code, finalCode))
          .limit(1);
        if (exists[0]) {
          finalCode = `PRD-${String(num).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        }
      } else {
        const exists = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.code, finalCode))
          .limit(1);
        if (exists[0]) {
          throw new AppHttpError(409, 'رقم المنتج مستخدم بالفعل، اختر رقماً آخر.');
        }
      }

      const newProductId = crypto.randomUUID();
      const resetQty = input.resetQuantities !== false;
      const copyBranchImgs = input.copyBranchImages !== false;
      const nextImageId = validImageId === undefined ? source.imageId : validImageId;
      const nextBaseStock = resetQty ? 0 : Math.max(0, source.baseStock);

      const clonedSpecs = sanitizeSpecs(source.specs).map((s) => ({
        ...s,
        id: crypto.randomUUID(),
      }));

      const [created] = await tx
        .insert(products)
        .values({
          id: newProductId,
          code: finalCode,
          name: input.name.trim(),
          category: input.category !== undefined ? input.category.trim() : source.category,
          imageId: nextImageId,
          salePrice:
            input.salePrice !== undefined ? Math.max(0, Number(input.salePrice) || 0) : source.salePrice,
          purchasePrice:
            input.purchasePrice !== undefined
              ? Math.max(0, Number(input.purchasePrice) || 0)
              : source.purchasePrice,
          specs: clonedSpecs,
          notes: input.notes !== undefined ? input.notes.trim() : source.notes,
          lowStockThreshold: source.lowStockThreshold,
          baseStock: nextBaseStock,
          createdByName: actor.displayName,
          updatedByName: actor.displayName,
        })
        .returning();

      const sourceNodes = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, sourceProductId))
        .orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt));

      const idMap = new Map<string, string>();
      for (const n of sourceNodes) {
        idMap.set(n.id, crypto.randomUUID());
      }

      const clonedNodes: ProductNode[] = [];
      for (const n of sourceNodes) {
        const newId = idMap.get(n.id)!;
        const newParentId = n.parentId ? (idMap.get(n.parentId) ?? null) : null;
        const [inserted] = await tx
          .insert(productNodes)
          .values({
            id: newId,
            productId: newProductId,
            parentId: newParentId,
            name: n.name,
            imageId: copyBranchImgs ? n.imageId : null,
            quantity: resetQty ? 0 : Math.max(0, n.quantity),
            specs: sanitizeSpecs(n.specs).map((s) => ({ ...s, id: crypto.randomUUID() })),
            sortOrder: n.sortOrder,
            notes: n.notes,
          })
          .returning();
        clonedNodes.push(mapNodeRow(inserted));
      }

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: created.id,
          productName: created.name,
          productCode: created.code,
          nodeId: null,
          branchPath: `نسخة من: ${source.name}`,
          operationType: 'product_create',
          quantityBefore: 0,
          quantityAfter: clonedNodes.length === 0 ? nextBaseStock : null,
          delta: null,
          note:
            clonedNodes.length > 0
              ? `نسخ شجرة المنتج (${clonedNodes.length} فرع)${resetQty ? ' بكميات صفرية' : ' مع الكميات'}`
              : 'نسخ بيانات المنتج',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      const settingsRows = await tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
      const threshold = settingsRows[0]?.defaultLowStockThreshold ?? 5;
      return {
        product: assembleProduct(created, clonedNodes, threshold),
        log: mapLogRow(logRow),
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('cloneProductWithTree', error);
  }
}

export async function adjustProductBaseStock(
  productId: string,
  input: { mode: 'delta' | 'set'; value: number; note?: string },
  actor: AppUser
): Promise<{ product: Product; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .for('update')
        .limit(1);
      const existing = rows[0];
      if (!existing) {
        throw new AppHttpError(404, 'المنتج غير موجود.');
      }

      const nodeRows = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, productId))
        .orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt));
      if (nodeRows.length > 0) {
        throw new AppHttpError(
          400,
          'هذا المنتج يحتوي على فروع في الشجرة؛ عدّل كمية الفروع النهائية حتى لا يحدث تكرار في الإجمالي.'
        );
      }

      const before = existing.baseStock;
      const rawNext =
        input.mode === 'delta'
          ? before + Math.trunc(input.value)
          : Math.trunc(input.value);
      if (rawNext < 0) {
        throw new AppHttpError(400, 'لا يمكن أن تكون الكمية أقل من صفر.');
      }
      const delta = rawNext - before;
      const opType: OperationType =
        input.mode === 'set' ? 'stock_set' : delta >= 0 ? 'stock_in' : 'stock_out';

      const [updated] = await tx
        .update(products)
        .set({
          baseStock: rawNext,
          version: sql`${products.version} + 1`,
          updatedByName: actor.displayName,
          updatedAt: new Date(),
        })
        .where(eq(products.id, productId))
        .returning();

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: updated.id,
          productName: updated.name,
          productCode: updated.code,
          nodeId: null,
          branchPath: 'المخزون المباشر',
          operationType: opType,
          quantityBefore: before,
          quantityAfter: rawNext,
          delta,
          note: (input.note ?? '').trim(),
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      const settingsRows = await tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
      const threshold = settingsRows[0]?.defaultLowStockThreshold ?? 5;
      return {
        product: assembleProduct(updated, [], threshold),
        log: mapLogRow(logRow),
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('adjustProductBaseStock', error);
  }
}

export async function resetProductStock(
  productId: string,
  actor: AppUser
): Promise<{ product: Product; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .for('update')
        .limit(1);
      const prod = rows[0];
      if (!prod) {
        throw new AppHttpError(404, 'المنتج غير موجود.');
      }

      const nodeRows = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, productId))
        .orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt));

      const settingsRows = await tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
      const defaultThreshold = settingsRows[0]?.defaultLowStockThreshold ?? 5;
      const beforeMetrics = computeProductMetrics(
        prod.baseStock,
        nodeRows.map(mapNodeRow),
        prod.lowStockThreshold ?? defaultThreshold
      );

      const snapshot: StockResetSnapshot = {
        scope: 'product',
        productId: prod.id,
        nodeId: null,
        baseStock: prod.baseStock,
        nodes: nodeRows.map((n) => ({ id: n.id, quantity: n.quantity })),
      };

      const now = new Date();
      const [updatedProd] = await tx
        .update(products)
        .set({
          baseStock: 0,
          version: sql`${products.version} + 1`,
          updatedByName: actor.displayName,
          updatedAt: now,
        })
        .where(eq(products.id, productId))
        .returning();

      let updatedNodes: Array<typeof productNodes.$inferSelect> = [];
      if (nodeRows.length > 0) {
        updatedNodes = await tx
          .update(productNodes)
          .set({ quantity: 0, updatedAt: now })
          .where(eq(productNodes.productId, productId))
          .returning();
      }

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: prod.id,
          productName: prod.name,
          productCode: prod.code,
          nodeId: null,
          branchPath: 'تصفير المنتج بالكامل وجميع فروعه',
          operationType: 'stock_reset',
          quantityBefore: beforeMetrics.totalStock,
          quantityAfter: 0,
          delta: -beforeMetrics.totalStock,
          note:
            nodeRows.length > 0
              ? `تصفير شامل للمنتج (${nodeRows.length} فرع) مع الاحتفاظ بالهيكل والصور والمواصفات`
              : 'تصفير المخزون المباشر للمنتج',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
          restoreSnapshot: snapshot,
        })
        .returning();

      return {
        product: assembleProduct(updatedProd, updatedNodes.map(mapNodeRow), defaultThreshold),
        log: mapLogRow(logRow),
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('resetProductStock', error);
  }
}

export async function resetNodeBranchStock(
  nodeId: string,
  actor: AppUser
): Promise<{ product: Product; affectedCount: number; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      const targetRows = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.id, nodeId))
        .for('update')
        .limit(1);
      const target = targetRows[0];
      if (!target) {
        throw new AppHttpError(404, 'الفرع غير موجود.');
      }

      const prodRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, target.productId))
        .for('update')
        .limit(1);
      const prod = prodRows[0];
      if (!prod) {
        throw new AppHttpError(404, 'المنتج غير موجود.');
      }

      const allNodes = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, prod.id))
        .orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt));

      // BFS to collect target node + all descendant branches at any depth
      const childrenByParent = new Map<string, typeof allNodes>();
      for (const n of allNodes) {
        if (n.parentId) {
          const list = childrenByParent.get(n.parentId) ?? [];
          list.push(n);
          childrenByParent.set(n.parentId, list);
        }
      }

      const queue: string[] = [target.id];
      const subtreeIdSet = new Set<string>([target.id]);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        const kids = childrenByParent.get(cur) ?? [];
        for (const k of kids) {
          if (!subtreeIdSet.has(k.id)) {
            subtreeIdSet.add(k.id);
            queue.push(k.id);
          }
        }
      }

      const subtreeIds = Array.from(subtreeIdSet);
      const subtreeNodes = allNodes.filter((n) => subtreeIdSet.has(n.id));
      const leafIds = new Set(
        subtreeNodes.filter((n) => (childrenByParent.get(n.id)?.length ?? 0) === 0).map((n) => n.id)
      );
      const beforeQty = subtreeNodes
        .filter((n) => leafIds.has(n.id))
        .reduce((sum, n) => sum + n.quantity, 0);

      const snapshot: StockResetSnapshot = {
        scope: 'branch',
        productId: prod.id,
        nodeId: target.id,
        baseStock: prod.baseStock,
        nodes: subtreeNodes.map((n) => ({ id: n.id, quantity: n.quantity })),
      };

      const now = new Date();
      await tx
        .update(productNodes)
        .set({ quantity: 0, updatedAt: now })
        .where(inArray(productNodes.id, subtreeIds));

      const [updatedProd] = await tx
        .update(products)
        .set({
          version: sql`${products.version} + 1`,
          updatedByName: actor.displayName,
          updatedAt: now,
        })
        .where(eq(products.id, prod.id))
        .returning();

      const refreshedNodes = allNodes.map((n) =>
        subtreeIdSet.has(n.id) ? { ...n, quantity: 0, updatedAt: now } : n
      );

      const branchPath = getNodePathLabel(allNodes, target.id);
      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: prod.id,
          productName: prod.name,
          productCode: prod.code,
          nodeId: target.id,
          branchPath: `${branchPath} (وفروعه)`,
          operationType: 'stock_reset',
          quantityBefore: beforeQty,
          quantityAfter: 0,
          delta: -beforeQty,
          note: `تصفير الفرع وجميع فروعه الفرعية (${subtreeIds.length} عقدة)`,
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
          restoreSnapshot: snapshot,
        })
        .returning();

      const settingsRows = await tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
      const defaultThreshold = settingsRows[0]?.defaultLowStockThreshold ?? 5;

      return {
        product: assembleProduct(updatedProd, refreshedNodes.map(mapNodeRow), defaultThreshold),
        affectedCount: subtreeIds.length,
        log: mapLogRow(logRow),
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('resetNodeBranchStock', error);
  }
}

export async function restoreStockResetLog(
  logId: number,
  actor: AppUser
): Promise<{ product: Product; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      const logRows = await tx
        .select()
        .from(inventoryLogs)
        .where(eq(inventoryLogs.id, logId))
        .for('update')
        .limit(1);
      const targetLog = logRows[0];
      if (!targetLog) {
        throw new AppHttpError(404, 'السجل غير موجود.');
      }
      if (targetLog.operationType !== 'stock_reset' || !targetLog.restoreSnapshot) {
        throw new AppHttpError(400, 'لا توجد كميات سابقة محفوظة للاستعادة من هذا السجل.');
      }
      if (targetLog.restoredAt) {
        throw new AppHttpError(400, 'تمت استعادة الكميات من هذه العملية مسبقاً.');
      }

      const snap = targetLog.restoreSnapshot;
      const prodRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, snap.productId))
        .for('update')
        .limit(1);
      const prod = prodRows[0];
      if (!prod) {
        throw new AppHttpError(404, 'المنتج غير موجود أو تم حذفه.');
      }

      const now = new Date();
      let nextBaseStock = prod.baseStock;
      if (snap.scope === 'product') {
        nextBaseStock = Math.max(0, Math.floor(snap.baseStock));
      }

      const existingNodes = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, prod.id));
      const existingSet = new Set(existingNodes.map((n) => n.id));
      const qtyById = new Map<string, number>();

      for (const entry of snap.nodes) {
        if (existingSet.has(entry.id)) {
          const safeQty = Math.max(0, Math.floor(entry.quantity));
          qtyById.set(entry.id, safeQty);
          await tx
            .update(productNodes)
            .set({ quantity: safeQty, updatedAt: now })
            .where(eq(productNodes.id, entry.id));
        }
      }

      const [updatedProd] = await tx
        .update(products)
        .set({
          baseStock: nextBaseStock,
          version: sql`${products.version} + 1`,
          updatedByName: actor.displayName,
          updatedAt: now,
        })
        .where(eq(products.id, prod.id))
        .returning();

      await tx
        .update(inventoryLogs)
        .set({ restoredAt: now })
        .where(eq(inventoryLogs.id, logId));

      const refreshedNodes = existingNodes.map((n) =>
        qtyById.has(n.id) ? { ...n, quantity: qtyById.get(n.id)!, updatedAt: now } : n
      );

      const settingsRows = await tx.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
      const defaultThreshold = settingsRows[0]?.defaultLowStockThreshold ?? 5;
      const afterMetrics = computeProductMetrics(
        nextBaseStock,
        refreshedNodes.map(mapNodeRow),
        prod.lowStockThreshold ?? defaultThreshold
      );

      const [restoreLogRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: prod.id,
          productName: prod.name,
          productCode: prod.code,
          nodeId: snap.nodeId ?? null,
          branchPath:
            snap.scope === 'product'
              ? 'استعادة مخزون المنتج بالكامل'
              : `استعادة فرع: ${targetLog.branchPath}`,
          operationType: 'stock_restore',
          quantityBefore: 0,
          quantityAfter: afterMetrics.totalStock,
          delta: afterMetrics.totalStock,
          note: `استعادة الكميات السابقة من عملية التصفير رقم #${logId}`,
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return {
        product: assembleProduct(updatedProd, refreshedNodes.map(mapNodeRow), defaultThreshold),
        log: mapLogRow(restoreLogRow),
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('restoreStockResetLog', error);
  }
}

// ---------------------------------------------------------------------------
// Dynamic Tree Nodes
// ---------------------------------------------------------------------------

export async function createProductNode(
  productId: string,
  input: {
    parentId?: string | null;
    name: string;
    imageId?: string | null;
    quantity?: number;
    specs?: CustomSpec[];
    notes?: string;
    sortOrder?: number;
  },
  actor: AppUser
): Promise<{ node: ProductNode; log: InventoryLog }> {
  const validImageId = await validateImageIdExists(input.imageId);
  try {
    return await db.transaction(async (tx) => {
      const prodRows = await tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .for('update')
        .limit(1);
      const prod = prodRows[0];
      if (!prod) {
        throw new AppHttpError(404, 'المنتج غير موجود.');
      }

      const parentId = input.parentId ?? null;
      if (parentId) {
        const parentRows = await tx
          .select()
          .from(productNodes)
          .where(eq(productNodes.id, parentId))
          .for('update')
          .limit(1);
        const parent = parentRows[0];
        if (!parent || parent.productId !== productId) {
          throw new AppHttpError(404, 'الفرع الأب غير موجود داخل هذا المنتج.');
        }
        // Zero parent quantity when converting a leaf into a parent branch to avoid hidden double counts
        if (parent.quantity > 0) {
          await tx
            .update(productNodes)
            .set({ quantity: 0, updatedAt: new Date() })
            .where(eq(productNodes.id, parent.id));
        }
      }

      // Compute default sort order
      const allNodes = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, productId));
      const siblings = allNodes.filter((n) => (n.parentId ?? null) === parentId);
      const sortOrder =
        input.sortOrder !== undefined
          ? input.sortOrder
          : siblings.reduce((max, s) => Math.max(max, s.sortOrder), -1) + 1;

      const qty = Math.max(0, Math.floor(input.quantity ?? 0));
      const nodeId = crypto.randomUUID();
      const [created] = await tx
        .insert(productNodes)
        .values({
          id: nodeId,
          productId,
          parentId,
          name: input.name.trim(),
          imageId: validImageId,
          quantity: qty,
          specs: sanitizeSpecs(input.specs),
          sortOrder,
          notes: (input.notes ?? '').trim(),
        })
        .returning();

      await tx
        .update(products)
        .set({ updatedAt: new Date(), updatedByName: actor.displayName, version: sql`${products.version} + 1` })
        .where(eq(products.id, productId));

      const pathLabel = getNodePathLabel([...allNodes, created], created.id);
      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId,
          productName: prod.name,
          productCode: prod.code,
          nodeId: created.id,
          branchPath: pathLabel,
          operationType: 'node_create',
          quantityBefore: 0,
          quantityAfter: qty,
          delta: qty,
          note: 'إضافة فرع جديد للشجرة',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return { node: mapNodeRow(created), log: mapLogRow(logRow) };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('createProductNode', error);
  }
}

export async function updateProductNode(
  nodeId: string,
  input: {
    name?: string;
    imageId?: string | null;
    specs?: CustomSpec[];
    notes?: string;
    parentId?: string | null;
    sortOrder?: number;
  },
  actor: AppUser
): Promise<{ node: ProductNode; log: InventoryLog }> {
  const validImageId =
    input.imageId === undefined ? undefined : await validateImageIdExists(input.imageId);
  try {
    return await db.transaction(async (tx) => {
      const nodeRows = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.id, nodeId))
        .for('update')
        .limit(1);
      const existing = nodeRows[0];
      if (!existing) {
        throw new AppHttpError(404, 'الفرع غير موجود.');
      }

      const [prod] = await tx
        .select()
        .from(products)
        .where(eq(products.id, existing.productId))
        .limit(1);
      if (!prod) {
        throw new AppHttpError(404, 'المنتج غير موجود.');
      }

      const allNodes = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, existing.productId));

      let nextParentId = existing.parentId ?? null;
      let isMove = false;
      if (input.parentId !== undefined && (input.parentId ?? null) !== (existing.parentId ?? null)) {
        nextParentId = input.parentId ?? null;
        if (nextParentId) {
          const newParent = allNodes.find((n) => n.id === nextParentId);
          if (!newParent) {
            throw new AppHttpError(404, 'الفرع الأب الجديد غير موجود.');
          }
          if (wouldCreateCycle(allNodes, nodeId, nextParentId)) {
            throw new AppHttpError(400, 'لا يمكن نقل الفرع داخل نفسه أو داخل أحد فروعه.');
          }
          if (newParent.quantity > 0) {
            await tx
              .update(productNodes)
              .set({ quantity: 0, updatedAt: new Date() })
              .where(eq(productNodes.id, newParent.id));
          }
        }
        isMove = true;
      }

      const [updated] = await tx
        .update(productNodes)
        .set({
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(validImageId !== undefined ? { imageId: validImageId } : {}),
          ...(input.specs !== undefined ? { specs: sanitizeSpecs(input.specs) } : {}),
          ...(input.notes !== undefined ? { notes: input.notes.trim() } : {}),
          parentId: nextParentId,
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          updatedAt: new Date(),
        })
        .where(eq(productNodes.id, nodeId))
        .returning();

      await tx
        .update(products)
        .set({ updatedAt: new Date(), updatedByName: actor.displayName, version: sql`${products.version} + 1` })
        .where(eq(products.id, existing.productId));

      const refreshed = allNodes.map((n) => (n.id === updated.id ? updated : n));
      const pathLabel = getNodePathLabel(refreshed, updated.id);
      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: existing.productId,
          productName: prod.name,
          productCode: prod.code,
          nodeId: updated.id,
          branchPath: pathLabel,
          operationType: isMove || input.sortOrder !== undefined ? 'node_move' : 'node_update',
          quantityBefore: existing.quantity,
          quantityAfter: updated.quantity,
          delta: 0,
          note: isMove ? 'نقل الفرع داخل الشجرة' : 'تعديل بيانات أو مواصفات الفرع',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return { node: mapNodeRow(updated), log: mapLogRow(logRow) };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('updateProductNode', error);
  }
}

export async function reorderProductNode(
  nodeId: string,
  direction: 'up' | 'down',
  actor: AppUser
): Promise<{ productId: string; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      const nodeRows = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.id, nodeId))
        .limit(1);
      const target = nodeRows[0];
      if (!target) throw new AppHttpError(404, 'الفرع غير موجود.');

      const allNodes = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, target.productId))
        .orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt));

      const siblings = allNodes.filter((n) => (n.parentId ?? null) === (target.parentId ?? null));
      const idx = siblings.findIndex((n) => n.id === nodeId);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;

      if (idx >= 0 && swapIdx >= 0 && swapIdx < siblings.length) {
        const reordered = [...siblings];
        const [moved] = reordered.splice(idx, 1);
        reordered.splice(swapIdx, 0, moved);
        for (let i = 0; i < reordered.length; i += 1) {
          await tx
            .update(productNodes)
            .set({ sortOrder: i, updatedAt: new Date() })
            .where(eq(productNodes.id, reordered[i].id));
        }
      }

      const [prod] = await tx
        .select()
        .from(products)
        .where(eq(products.id, target.productId))
        .limit(1);

      const pathLabel = getNodePathLabel(allNodes, target.id);
      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: target.productId,
          productName: prod?.name ?? '',
          productCode: prod?.code ?? '',
          nodeId: target.id,
          branchPath: pathLabel,
          operationType: 'node_move',
          note: direction === 'up' ? 'تقديم ترتيب الفرع' : 'تأخير ترتيب الفرع',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return { productId: target.productId, log: mapLogRow(logRow) };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('reorderProductNode', error);
  }
}

export async function adjustNodeStock(
  nodeId: string,
  input: { mode: 'delta' | 'set'; value: number; note?: string },
  actor: AppUser
): Promise<{ node: ProductNode; productId: string; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      // Row-level lock prevents lost updates when multiple employees adjust stock concurrently
      const nodeRows = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.id, nodeId))
        .for('update')
        .limit(1);
      const target = nodeRows[0];
      if (!target) {
        throw new AppHttpError(404, 'الفرع غير موجود.');
      }

      const childCheck = await tx
        .select({ id: productNodes.id })
        .from(productNodes)
        .where(eq(productNodes.parentId, nodeId))
        .limit(1);
      if (childCheck[0]) {
        throw new AppHttpError(
          400,
          'هذا الفرع يحتوي على فروع فرعية؛ عدّل كمية الفروع النهائية ليتم حساب الإجمالي تلقائياً بدون تكرار.'
        );
      }

      const before = target.quantity;
      const next =
        input.mode === 'delta'
          ? before + Math.trunc(input.value)
          : Math.trunc(input.value);

      if (next < 0) {
        throw new AppHttpError(400, 'لا يمكن أن تكون الكمية أقل من صفر.');
      }

      const delta = next - before;
      const opType: OperationType =
        input.mode === 'set' ? 'stock_set' : delta >= 0 ? 'stock_in' : 'stock_out';

      const [updated] = await tx
        .update(productNodes)
        .set({
          quantity: next,
          updatedAt: new Date(),
        })
        .where(eq(productNodes.id, nodeId))
        .returning();

      const [prod] = await tx
        .select()
        .from(products)
        .where(eq(products.id, target.productId))
        .limit(1);

      await tx
        .update(products)
        .set({ updatedAt: new Date(), updatedByName: actor.displayName, version: sql`${products.version} + 1` })
        .where(eq(products.id, target.productId));

      const allNodes = await tx
        .select({ id: productNodes.id, parentId: productNodes.parentId, name: productNodes.name })
        .from(productNodes)
        .where(eq(productNodes.productId, target.productId));

      const pathLabel = getNodePathLabel(allNodes, target.id);
      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: target.productId,
          productName: prod?.name ?? '',
          productCode: prod?.code ?? '',
          nodeId: target.id,
          branchPath: pathLabel,
          operationType: opType,
          quantityBefore: before,
          quantityAfter: next,
          delta,
          note: (input.note ?? '').trim(),
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return { node: mapNodeRow(updated), productId: target.productId, log: mapLogRow(logRow) };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('adjustNodeStock', error);
  }
}

export async function deleteProductNode(
  nodeId: string,
  actor: AppUser
): Promise<{ productId: string; deletedIds: string[]; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      const nodeRows = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.id, nodeId))
        .limit(1);
      const target = nodeRows[0];
      if (!target) {
        throw new AppHttpError(404, 'الفرع غير موجود.');
      }

      const allNodes = await tx
        .select()
        .from(productNodes)
        .where(eq(productNodes.productId, target.productId));

      // Collect node + all descendants recursively
      const toDelete = new Set<string>([nodeId]);
      let added = true;
      while (added) {
        added = false;
        for (const n of allNodes) {
          if (n.parentId && toDelete.has(n.parentId) && !toDelete.has(n.id)) {
            toDelete.add(n.id);
            added = true;
          }
        }
      }

      const deletedIds = Array.from(toDelete);
      const removedQty = allNodes
        .filter((n) => toDelete.has(n.id) && !allNodes.some((c) => c.parentId === n.id))
        .reduce((sum, n) => sum + n.quantity, 0);
      const pathLabel = getNodePathLabel(allNodes, nodeId);

      await tx.delete(productNodes).where(inArray(productNodes.id, deletedIds));

      const [prod] = await tx
        .select()
        .from(products)
        .where(eq(products.id, target.productId))
        .limit(1);

      await tx
        .update(products)
        .set({ updatedAt: new Date(), updatedByName: actor.displayName, version: sql`${products.version} + 1` })
        .where(eq(products.id, target.productId));

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: target.productId,
          productName: prod?.name ?? '',
          productCode: prod?.code ?? '',
          nodeId,
          branchPath: pathLabel,
          operationType: 'node_delete',
          quantityBefore: removedQty,
          quantityAfter: 0,
          delta: -removedQty,
          note:
            deletedIds.length > 1
              ? `حذف الفرع مع ${deletedIds.length - 1} فرع تابع`
              : 'حذف الفرع من الشجرة',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return { productId: target.productId, deletedIds, log: mapLogRow(logRow) };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('deleteProductNode', error);
  }
}

// ---------------------------------------------------------------------------
// Logs
// ---------------------------------------------------------------------------

export async function listLogs(filters: {
  limit?: number;
  productId?: string;
  operationType?: string;
  employee?: string;
  search?: string;
}): Promise<InventoryLog[]> {
  try {
    const limit = Math.min(Math.max(filters.limit ?? 200, 1), 1000);
    const rows = await db
      .select()
      .from(inventoryLogs)
      .orderBy(desc(inventoryLogs.createdAt))
      .limit(limit);

    const q = (filters.search ?? '').trim().toLowerCase();
    const emp = (filters.employee ?? '').trim().toLowerCase();

    return rows
      .filter((row) => {
        if (filters.productId && row.productId !== filters.productId) return false;
        if (filters.operationType && row.operationType !== filters.operationType) return false;
        if (emp && !row.employeeName.toLowerCase().includes(emp) && !row.employeeEmail.toLowerCase().includes(emp)) {
          return false;
        }
        if (q) {
          const hay = `${row.productName} ${row.productCode} ${row.branchPath} ${row.employeeName} ${row.note}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map(mapLogRow);
  } catch (error) {
    wrapDbError('listLogs', error);
  }
}

// ---------------------------------------------------------------------------
// Backup & Import
// ---------------------------------------------------------------------------

export async function exportFullBackup() {
  try {
    const [settings, allProducts, allNodes, allLogs, allUsers] = await Promise.all([
      getSettings(),
      db.select().from(products).orderBy(asc(products.createdAt)),
      db.select().from(productNodes).orderBy(asc(productNodes.sortOrder), asc(productNodes.createdAt)),
      db.select().from(inventoryLogs).orderBy(desc(inventoryLogs.createdAt)).limit(2000),
      listUsers(),
    ]);
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      products: allProducts,
      nodes: allNodes,
      logs: allLogs.map(mapLogRow),
      users: allUsers.map((u) => ({
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        isActive: u.isActive,
        permissions: u.permissions,
      })),
    };
  } catch (error) {
    wrapDbError('exportFullBackup', error);
  }
}

export async function importProductsBatch(
  rows: Array<{
    code?: string;
    name: string;
    category?: string;
    salePrice?: number;
    purchasePrice?: number;
    baseStock?: number;
    notes?: string;
    specs?: CustomSpec[];
    branchPath?: string;
    branchQuantity?: number;
  }>,
  actor: AppUser
): Promise<{ importedProducts: number; importedBranches: number; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing({ target: appSettings.id });
      let importedProducts = 0;
      let importedBranches = 0;
      const productIdByKey = new Map<string, string>();

      const existingProducts = await tx.select().from(products);
      for (const p of existingProducts) {
        productIdByKey.set(`code:${p.code.toLowerCase()}`, p.id);
        productIdByKey.set(`name:${p.name.toLowerCase()}`, p.id);
      }

      for (const raw of rows) {
        const name = raw.name.trim();
        if (!name) continue;
        const codeKey = raw.code?.trim() ? `code:${raw.code.trim().toLowerCase()}` : '';
        const nameKey = `name:${name.toLowerCase()}`;
        let productId = (codeKey && productIdByKey.get(codeKey)) || productIdByKey.get(nameKey);

        if (!productId) {
          let finalCode = raw.code?.trim() || '';
          if (!finalCode) {
            const [seqRow] = await tx
              .update(appSettings)
              .set({ nextProductSeq: sql`${appSettings.nextProductSeq} + 1` })
              .where(eq(appSettings.id, 1))
              .returning({ nextProductSeq: appSettings.nextProductSeq });
            const num = Math.max(1, (seqRow?.nextProductSeq ?? 2) - 1);
            finalCode = `PRD-${String(num).padStart(4, '0')}`;
          }
          productId = crypto.randomUUID();
          await tx.insert(products).values({
            id: productId,
            code: finalCode,
            name,
            category: (raw.category ?? '').trim(),
            salePrice: Math.max(0, Number(raw.salePrice ?? 0) || 0),
            purchasePrice: Math.max(0, Number(raw.purchasePrice ?? 0) || 0),
            baseStock: raw.branchPath ? 0 : Math.max(0, Math.floor(Number(raw.baseStock ?? 0) || 0)),
            notes: (raw.notes ?? '').trim(),
            specs: sanitizeSpecs(raw.specs),
            createdByName: actor.displayName,
            updatedByName: actor.displayName,
          });
          productIdByKey.set(`code:${finalCode.toLowerCase()}`, productId);
          productIdByKey.set(nameKey, productId);
          importedProducts += 1;
        }

        if (raw.branchPath && raw.branchPath.trim()) {
          const segments = raw.branchPath
            .split(/←|>|\//)
            .map((s) => s.trim())
            .filter(Boolean);
          if (segments.length > 0) {
            const existingNodes = await tx
              .select()
              .from(productNodes)
              .where(eq(productNodes.productId, productId));
            let parentId: string | null = null;
            for (let i = 0; i < segments.length; i += 1) {
              const seg = segments[i];
              const isLast = i === segments.length - 1;
              let found = existingNodes.find(
                (n) => (n.parentId ?? null) === parentId && n.name.toLowerCase() === seg.toLowerCase()
              );
              if (!found) {
                const newId = crypto.randomUUID();
                const siblings = existingNodes.filter((n) => (n.parentId ?? null) === parentId);
                const insertedRows: Array<typeof productNodes.$inferSelect> = await tx
                  .insert(productNodes)
                  .values({
                    id: newId,
                    productId,
                    parentId,
                    name: seg,
                    quantity: isLast
                      ? Math.max(0, Math.floor(Number(raw.branchQuantity ?? raw.baseStock ?? 0) || 0))
                      : 0,
                    sortOrder: siblings.length,
                    specs: [],
                    notes: '',
                  })
                  .returning();
                const inserted = insertedRows[0];
                if (inserted) {
                  existingNodes.push(inserted);
                  found = inserted;
                  importedBranches += 1;
                }
              } else if (isLast && raw.branchQuantity !== undefined) {
                await tx
                  .update(productNodes)
                  .set({
                    quantity: Math.max(0, Math.floor(Number(raw.branchQuantity) || 0)),
                    updatedAt: new Date(),
                  })
                  .where(eq(productNodes.id, found.id));
              }
              if (found) {
                parentId = found.id;
              }
            }
          }
        }
      }

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: null,
          productName: 'عملية استيراد',
          branchPath: `${importedProducts} منتج · ${importedBranches} فرع`,
          operationType: 'import',
          note: 'استيراد بيانات من ملف Excel',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return { importedProducts, importedBranches, log: mapLogRow(logRow) };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('importProductsBatch', error);
  }
}

export async function restoreBackupData(
  payload: {
    settings?: Partial<AppSettings>;
    products?: Array<Record<string, unknown>>;
    nodes?: Array<Record<string, unknown>>;
  },
  actor: AppUser
): Promise<{ restoredProducts: number; restoredNodes: number; log: InventoryLog }> {
  try {
    return await db.transaction(async (tx) => {
      await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing({ target: appSettings.id });
      if (payload.settings) {
        await tx
          .update(appSettings)
          .set({
            ...(typeof payload.settings.storeName === 'string' ? { storeName: payload.settings.storeName } : {}),
            ...(typeof payload.settings.currencyLabel === 'string'
              ? { currencyLabel: payload.settings.currencyLabel }
              : {}),
            ...(typeof payload.settings.defaultLowStockThreshold === 'number'
              ? { defaultLowStockThreshold: Math.max(0, Math.floor(payload.settings.defaultLowStockThreshold)) }
              : {}),
            ...(typeof payload.settings.autoApproveNewUsers === 'boolean'
              ? { autoApproveNewUsers: payload.settings.autoApproveNewUsers }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(appSettings.id, 1));
      }

      let restoredProducts = 0;
      const validProductIds = new Set<string>();
      for (const raw of payload.products ?? []) {
        const id = typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID();
        const code = typeof raw.code === 'string' && raw.code ? raw.code : `PRD-${id.slice(0, 6)}`;
        const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '';
        if (!name) continue;
        await tx
          .insert(products)
          .values({
            id,
            code,
            name,
            category: typeof raw.category === 'string' ? raw.category : '',
            imageId: null, // Media IDs are preserved if already in DB via separate lookup
            salePrice: Math.max(0, Number(raw.salePrice ?? raw.sale_price ?? 0) || 0),
            purchasePrice: Math.max(0, Number(raw.purchasePrice ?? raw.purchase_price ?? 0) || 0),
            specs: sanitizeSpecs(raw.specs),
            notes: typeof raw.notes === 'string' ? raw.notes : '',
            lowStockThreshold:
              typeof raw.lowStockThreshold === 'number'
                ? Math.max(0, Math.floor(raw.lowStockThreshold))
                : null,
            baseStock: Math.max(0, Math.floor(Number(raw.baseStock ?? raw.base_stock ?? 0) || 0)),
            createdByName: typeof raw.createdByName === 'string' ? raw.createdByName : actor.displayName,
            updatedByName: actor.displayName,
          })
          .onConflictDoUpdate({
            target: products.id,
            set: {
              name,
              category: typeof raw.category === 'string' ? raw.category : '',
              salePrice: Math.max(0, Number(raw.salePrice ?? raw.sale_price ?? 0) || 0),
              purchasePrice: Math.max(0, Number(raw.purchasePrice ?? raw.purchase_price ?? 0) || 0),
              specs: sanitizeSpecs(raw.specs),
              notes: typeof raw.notes === 'string' ? raw.notes : '',
              baseStock: Math.max(0, Math.floor(Number(raw.baseStock ?? raw.base_stock ?? 0) || 0)),
              updatedByName: actor.displayName,
              updatedAt: new Date(),
            },
          });
        validProductIds.add(id);
        restoredProducts += 1;
      }

      let restoredNodes = 0;
      for (const raw of payload.nodes ?? []) {
        const productId = String(raw.productId ?? raw.product_id ?? '');
        const name = typeof raw.name === 'string' ? raw.name.trim() : '';
        if (!productId || !name || !validProductIds.has(productId)) continue;
        const id = typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID();
        const parentId =
          typeof raw.parentId === 'string' && raw.parentId
            ? raw.parentId
            : typeof raw.parent_id === 'string' && raw.parent_id
              ? raw.parent_id
              : null;
        await tx
          .insert(productNodes)
          .values({
            id,
            productId,
            parentId,
            name,
            quantity: Math.max(0, Math.floor(Number(raw.quantity ?? 0) || 0)),
            specs: sanitizeSpecs(raw.specs),
            sortOrder: Math.max(0, Math.floor(Number(raw.sortOrder ?? raw.sort_order ?? 0) || 0)),
            notes: typeof raw.notes === 'string' ? raw.notes : '',
          })
          .onConflictDoUpdate({
            target: productNodes.id,
            set: {
              parentId,
              name,
              quantity: Math.max(0, Math.floor(Number(raw.quantity ?? 0) || 0)),
              specs: sanitizeSpecs(raw.specs),
              sortOrder: Math.max(0, Math.floor(Number(raw.sortOrder ?? raw.sort_order ?? 0) || 0)),
              notes: typeof raw.notes === 'string' ? raw.notes : '',
              updatedAt: new Date(),
            },
          });
        restoredNodes += 1;
      }

      const [logRow] = await tx
        .insert(inventoryLogs)
        .values({
          productId: null,
          productName: 'استعادة نسخة احتياطية',
          branchPath: `${restoredProducts} منتج · ${restoredNodes} فرع`,
          operationType: 'restore',
          note: 'استعادة/دمج بيانات من نسخة احتياطية JSON',
          userId: actor.id,
          employeeName: actor.displayName,
          employeeEmail: actor.email,
        })
        .returning();

      return { restoredProducts, restoredNodes, log: mapLogRow(logRow) };
    });
  } catch (error) {
    wrapDbError('restoreBackupData', error);
  }
}

// ---------------------------------------------------------------------------
// Story Designer: Templates & Saved Designs
// ---------------------------------------------------------------------------

function mapStoryTemplateRow(row: typeof storyTemplates.$inferSelect): StoryTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    category: (row.category as StoryTemplateCategory) || 'custom',
    isBuiltin: false,
    previewImageId: row.previewImageId ?? null,
    doc: row.docJson,
    createdByName: row.createdByName,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function mapStoryDesignRow(row: typeof storyDesigns.$inferSelect): StoryDesignRecord {
  return {
    id: row.id,
    name: row.name,
    productId: row.productId ?? null,
    templateKey: row.templateKey,
    previewImageId: row.previewImageId ?? null,
    doc: row.docJson,
    createdByName: row.createdByName,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

export async function listStoryTemplates(): Promise<StoryTemplateRecord[]> {
  try {
    const rows = await db
      .select()
      .from(storyTemplates)
      .orderBy(desc(storyTemplates.updatedAt));
    return rows.map(mapStoryTemplateRow);
  } catch (error) {
    wrapDbError('listStoryTemplates', error);
  }
}

export async function createStoryTemplate(
  input: {
    name: string;
    category: StoryTemplateCategory;
    previewImageId?: string | null;
    doc: StoryDesignDoc;
  },
  actor: AppUser
): Promise<StoryTemplateRecord> {
  const validPreviewId = await validateImageIdExists(input.previewImageId);
  try {
    const id = crypto.randomUUID();
    const [created] = await db
      .insert(storyTemplates)
      .values({
        id,
        name: input.name.trim(),
        category: input.category || 'custom',
        previewImageId: validPreviewId,
        docJson: input.doc,
        createdByUserId: actor.id,
        createdByName: actor.displayName,
      })
      .returning();
    return mapStoryTemplateRow(created);
  } catch (error) {
    wrapDbError('createStoryTemplate', error);
  }
}

export async function deleteStoryTemplate(id: string, actor: AppUser): Promise<void> {
  try {
    const existingRows = await db
      .select()
      .from(storyTemplates)
      .where(eq(storyTemplates.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new AppHttpError(404, 'القالب غير موجود.');
    if (actor.role !== 'admin' && existing.createdByUserId && existing.createdByUserId !== actor.id) {
      throw new AppHttpError(403, 'لا تملك صلاحية حذف هذا القالب.');
    }
    await db.delete(storyTemplates).where(eq(storyTemplates.id, id));
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('deleteStoryTemplate', error);
  }
}

export async function listStoryDesigns(productId?: string): Promise<StoryDesignRecord[]> {
  try {
    const rows = productId
      ? await db
          .select()
          .from(storyDesigns)
          .where(eq(storyDesigns.productId, productId))
          .orderBy(desc(storyDesigns.updatedAt))
          .limit(100)
      : await db
          .select()
          .from(storyDesigns)
          .orderBy(desc(storyDesigns.updatedAt))
          .limit(100);
    return rows.map(mapStoryDesignRow);
  } catch (error) {
    wrapDbError('listStoryDesigns', error);
  }
}

export async function createStoryDesign(
  input: {
    name: string;
    productId?: string | null;
    templateKey?: string;
    previewImageId?: string | null;
    doc: StoryDesignDoc;
  },
  actor: AppUser
): Promise<StoryDesignRecord> {
  const validPreviewId = await validateImageIdExists(input.previewImageId);
  let validProductId: string | null = null;
  if (input.productId) {
    const pRows = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, input.productId))
      .limit(1);
    validProductId = pRows[0]?.id ?? null;
  }
  try {
    const id = crypto.randomUUID();
    const [created] = await db
      .insert(storyDesigns)
      .values({
        id,
        name: input.name.trim(),
        productId: validProductId,
        templateKey: (input.templateKey ?? '').trim().slice(0, 64),
        previewImageId: validPreviewId,
        docJson: input.doc,
        createdByUserId: actor.id,
        createdByName: actor.displayName,
      })
      .returning();
    return mapStoryDesignRow(created);
  } catch (error) {
    wrapDbError('createStoryDesign', error);
  }
}

export async function updateStoryDesign(
  id: string,
  input: {
    name?: string;
    previewImageId?: string | null;
    doc?: StoryDesignDoc;
  },
  actor: AppUser
): Promise<StoryDesignRecord> {
  const validPreviewId =
    input.previewImageId === undefined ? undefined : await validateImageIdExists(input.previewImageId);
  try {
    const existingRows = await db
      .select()
      .from(storyDesigns)
      .where(eq(storyDesigns.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new AppHttpError(404, 'التصميم غير موجود.');
    const [updated] = await db
      .update(storyDesigns)
      .set({
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(validPreviewId !== undefined ? { previewImageId: validPreviewId } : {}),
        ...(input.doc !== undefined ? { docJson: input.doc } : {}),
        createdByName: existing.createdByName || actor.displayName,
        updatedAt: new Date(),
      })
      .where(eq(storyDesigns.id, id))
      .returning();
    return mapStoryDesignRow(updated);
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('updateStoryDesign', error);
  }
}

export async function deleteStoryDesign(id: string, actor: AppUser): Promise<void> {
  try {
    const existingRows = await db
      .select()
      .from(storyDesigns)
      .where(eq(storyDesigns.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new AppHttpError(404, 'التصميم غير موجود.');
    if (actor.role !== 'admin' && existing.createdByUserId && existing.createdByUserId !== actor.id) {
      throw new AppHttpError(403, 'لا تملك صلاحية حذف هذا التصميم.');
    }
    await db.delete(storyDesigns).where(eq(storyDesigns.id, id));
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('deleteStoryDesign', error);
  }
}

// ---------------------------------------------------------------------------
// Independent Smart Cart Orders (Atomic Check + Deduct / Cancel + Restore)
// ---------------------------------------------------------------------------

function mapOrderRow(row: typeof orders.$inferSelect): OrderRecord {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    status: row.status === 'cancelled' ? 'cancelled' : 'confirmed',
    orderSource: normalizeOrderSource(row.orderSource),
    orderSourceOther: row.orderSourceOther ?? '',
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    customerPhone2: row.customerPhone2 ?? '',
    governorate: row.governorate,
    area: row.area ?? '',
    address: row.address,
    notes: row.notes,
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal) || 0,
    deliveryFee: Number(row.deliveryFee) || 0,
    discount: Number(row.discount) || 0,
    paymentMethod: normalizePaymentMethod(row.paymentMethod),
    totalAmount: Number(row.totalAmount) || 0,
    stockDeducted: Boolean(row.stockDeducted),
    stockRestoredAt: row.stockRestoredAt ? toIso(row.stockRestoredAt) : null,
    createdByUserId: row.createdByUserId ?? null,
    createdByName: row.createdByName,
    createdByEmail: row.createdByEmail,
    cancelledByName: row.cancelledByName ?? null,
    cancelledAt: row.cancelledAt ? toIso(row.cancelledAt) : null,
    conversationId: row.conversationId ?? null,
    createdAt: toIso(row.createdAt),
  };
}

function normalizePhoneDigits(phone: string): string {
  return phone
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\d]/g, '');
}

export async function lookupCustomerByPhone(rawPhone: string): Promise<CustomerLookupResult | null> {
  const digits = normalizePhoneDigits(rawPhone || '');
  if (digits.length < 7) return null;
  const suffix = digits.length > 10 ? digits.slice(-10) : digits;
  try {
    const rows = await db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .limit(300);

    let latestMatch: typeof orders.$inferSelect | null = null;
    let totalOrders = 0;
    let totalSpent = 0;

    for (const row of rows) {
      const p1 = normalizePhoneDigits(row.customerPhone || '');
      const p2 = normalizePhoneDigits(row.customerPhone2 || '');
      const matched =
        (p1 && (p1 === digits || p1.endsWith(suffix) || digits.endsWith(p1.slice(-10)))) ||
        (p2 && (p2 === digits || p2.endsWith(suffix) || digits.endsWith(p2.slice(-10))));
      if (matched) {
        if (!latestMatch) latestMatch = row;
        totalOrders += 1;
        if (row.status === 'confirmed') {
          totalSpent += Number(row.totalAmount) || 0;
        }
      }
    }

    if (!latestMatch) return null;
    return {
      customerName: latestMatch.customerName,
      customerPhone: latestMatch.customerPhone,
      customerPhone2: latestMatch.customerPhone2 ?? '',
      governorate: latestMatch.governorate,
      area: latestMatch.area ?? '',
      address: latestMatch.address,
      orderSource: normalizeOrderSource(latestMatch.orderSource),
      orderSourceOther: latestMatch.orderSourceOther ?? '',
      orderCount: totalOrders,
      lastOrderNumber: latestMatch.orderNumber,
      lastOrderAt: toIso(latestMatch.createdAt),
    };
  } catch (error) {
    wrapDbError('lookupCustomerByPhone', error);
  }
}

export async function listOrders(limit = 150): Promise<OrderRecord[]> {
  try {
    const safeLimit = Math.min(Math.max(Math.floor(limit) || 150, 1), 500);
    const rows = await db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .limit(safeLimit);
    return rows.map(mapOrderRow);
  } catch (error) {
    wrapDbError('listOrders', error);
  }
}

export async function confirmOrderAndDeductStock(
  input: {
    clientRequestId: string;
    customerName: string;
    customerPhone: string;
    customerPhone2?: string;
    governorate: string;
    area?: string;
    address: string;
    notes: string;
    deliveryFee: number;
    discount?: number;
    paymentMethod?: PaymentMethod;
    orderSource?: OrderSource;
    orderSourceOther?: string;
    conversationId?: string | null;
    items: Array<{
      productId: string;
      nodeId: string | null;
      quantity: number;
    }>;
  },
  actor: AppUser
): Promise<{
  order: OrderRecord;
  duplicate: boolean;
  affectedProductIds: string[];
  logs: InventoryLog[];
}> {
  if (!input.items.length) {
    throw new AppHttpError(400, 'السلة فارغة، أضف منتجاً واحداً على الأقل قبل تأكيد الطلب.');
  }

  // Merge duplicate productId::nodeId entries by summing quantities
  const mergedMap = new Map<string, { productId: string; nodeId: string | null; quantity: number }>();
  for (const item of input.items) {
    const qty = Math.floor(Number(item.quantity));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new AppHttpError(400, 'الكمية المطلوبة لكل منتج يجب أن تكون 1 على الأقل.');
    }
    const key = `${item.productId}::${item.nodeId ?? 'BASE'}`;
    const existing = mergedMap.get(key);
    if (existing) {
      existing.quantity += qty;
    } else {
      mergedMap.set(key, {
        productId: item.productId,
        nodeId: item.nodeId ?? null,
        quantity: qty,
      });
    }
  }
  const mergedItems = Array.from(mergedMap.values());

  try {
    return await db.transaction(async (tx) => {
      // 1. Idempotency check to prevent duplicate deduction for the same order request
      const existingOrderRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.clientRequestId, input.clientRequestId))
        .limit(1);
      if (existingOrderRows[0]) {
        return {
          order: mapOrderRow(existingOrderRows[0]),
          duplicate: true,
          affectedProductIds: [],
          logs: [],
        };
      }

      // 2. Load all referenced products & their nodes inside the transaction
      const productIds = Array.from(new Set(mergedItems.map((i) => i.productId)));
      const productRows = await tx
        .select()
        .from(products)
        .where(inArray(products.id, productIds));
      const productById = new Map(productRows.map((p) => [p.id, p]));

      const allNodeRows = await tx
        .select()
        .from(productNodes)
        .where(inArray(productNodes.productId, productIds));
      const nodesByProduct = new Map<string, Array<typeof productNodes.$inferSelect>>();
      const nodeById = new Map<string, typeof productNodes.$inferSelect>();
      for (const n of allNodeRows) {
        nodeById.set(n.id, n);
        const arr = nodesByProduct.get(n.productId) ?? [];
        arr.push(n);
        nodesByProduct.set(n.productId, arr);
      }

      // 3. Validate ALL items BEFORE deducting a single unit (no partial deduction!)
      const shortages: string[] = [];
      const resolvedItems: Array<{
        snapshot: OrderItemSnapshot;
        product: typeof products.$inferSelect;
        node: typeof productNodes.$inferSelect | null;
        beforeQty: number;
      }> = [];

      for (const reqItem of mergedItems) {
        const product = productById.get(reqItem.productId);
        if (!product) {
          shortages.push('أحد المنتجات المحددة غير موجود أو تم حذفه');
          continue;
        }
        const prodNodes = nodesByProduct.get(product.id) ?? [];

        if (reqItem.nodeId) {
          const node = nodeById.get(reqItem.nodeId);
          if (!node || node.productId !== product.id) {
            shortages.push(`فرع غير موجود في «${product.name}»`);
            continue;
          }
          const branchPath = getNodePathLabel(prodNodes.map(mapNodeRow), node.id) || node.name;
          // Ensure it's a leaf node
          const hasChildren = prodNodes.some((n) => n.parentId === node.id);
          if (hasChildren) {
            shortages.push(`«${product.name} – ${branchPath}» يحتوي على فروع فرعية، اختر الفرع النهائي`);
            continue;
          }
          if (node.quantity < reqItem.quantity) {
            shortages.push(
              `«${product.name} – ${branchPath}» (المطلوب: ${reqItem.quantity}، المتوفر: ${node.quantity})`
            );
            continue;
          }
          const unitPrice = Number(product.salePrice) || 0;
          resolvedItems.push({
            product,
            node,
            beforeQty: node.quantity,
            snapshot: {
              productId: product.id,
              nodeId: node.id,
              productName: product.name,
              productCode: product.code,
              branchPath,
              unitPrice,
              quantity: reqItem.quantity,
              lineTotal: unitPrice * reqItem.quantity,
              imageId: node.imageId ?? product.imageId ?? null,
            },
          });
        } else {
          if (prodNodes.length > 0) {
            shortages.push(`«${product.name}» يحتوي على فروع، يرجى اختيار الفرع المطلوب`);
            continue;
          }
          if (product.baseStock < reqItem.quantity) {
            shortages.push(
              `«${product.name}» (المطلوب: ${reqItem.quantity}، المتوفر: ${product.baseStock})`
            );
            continue;
          }
          const unitPrice = Number(product.salePrice) || 0;
          resolvedItems.push({
            product,
            node: null,
            beforeQty: product.baseStock,
            snapshot: {
              productId: product.id,
              nodeId: null,
              productName: product.name,
              productCode: product.code,
              branchPath: 'المنتج الرئيسي',
              unitPrice,
              quantity: reqItem.quantity,
              lineTotal: unitPrice * reqItem.quantity,
              imageId: product.imageId ?? null,
            },
          });
        }
      }

      if (shortages.length > 0) {
        throw new AppHttpError(
          409,
          `لا يمكن تأكيد الطلب لأن الكميات غير متوفرة بالكامل (لم يتم خصم أي قطعة): ${shortages.join(' • ')}`
        );
      }

      // 4. Generate atomic sequential order number
      await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing({ target: appSettings.id });
      const [settingsRow] = await tx
        .update(appSettings)
        .set({
          nextOrderSeq: sql`${appSettings.nextOrderSeq} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(appSettings.id, 1))
        .returning({ nextOrderSeq: appSettings.nextOrderSeq });
      const seqNum = (settingsRow?.nextOrderSeq ?? 1002) - 1;
      const orderNumber = `ORD-${seqNum}`;

      const subtotal = resolvedItems.reduce((sum, r) => sum + r.snapshot.lineTotal, 0);
      const deliveryFee = Math.max(0, Math.round(Number(input.deliveryFee) || 0));
      const rawDiscount = Math.max(0, Math.round(Number(input.discount) || 0));
      const discount = Math.min(rawDiscount, subtotal);
      const totalAmount = Math.max(0, subtotal - discount) + deliveryFee;
      const paymentMethod = normalizePaymentMethod(input.paymentMethod);
      const now = new Date();

      // 5. Deduct all quantities atomically and write audit logs
      const createdLogs: InventoryLog[] = [];
      for (const entry of resolvedItems) {
        const afterQty = entry.beforeQty - entry.snapshot.quantity;
        if (entry.node) {
          await tx
            .update(productNodes)
            .set({ quantity: afterQty, updatedAt: now })
            .where(eq(productNodes.id, entry.node.id));
        } else {
          await tx
            .update(products)
            .set({
              baseStock: afterQty,
              updatedByName: actor.displayName,
              updatedAt: now,
              version: sql`${products.version} + 1`,
            })
            .where(eq(products.id, entry.product.id));
        }

        const [logRow] = await tx
          .insert(inventoryLogs)
          .values({
            productId: entry.product.id,
            productName: entry.product.name,
            productCode: entry.product.code,
            nodeId: entry.node?.id ?? null,
            branchPath: entry.snapshot.branchPath,
            operationType: 'order_confirm',
            quantityBefore: entry.beforeQty,
            quantityAfter: afterQty,
            delta: -entry.snapshot.quantity,
            note: `خصم طلب ${orderNumber}${input.customerName.trim() ? ` — الزبون: ${input.customerName.trim()}` : ''}`,
            userId: actor.id,
            employeeName: actor.displayName,
            employeeEmail: actor.email,
          })
          .returning();
        if (logRow) createdLogs.push(mapLogRow(logRow));
      }

      // 6. Save order record
      const safeOrderSource = normalizeOrderSource(input.orderSource);
      const safeOrderSourceOther =
        safeOrderSource === 'other'
          ? (input.orderSourceOther || '').trim().slice(0, 100)
          : '';

      const [createdOrder] = await tx
        .insert(orders)
        .values({
          id: crypto.randomUUID(),
          clientRequestId: input.clientRequestId,
          orderNumber,
          status: 'confirmed',
          orderSource: safeOrderSource,
          orderSourceOther: safeOrderSourceOther,
          conversationId: input.conversationId ?? null,
          customerName: input.customerName.trim().slice(0, 160),
          customerPhone: input.customerPhone.trim().slice(0, 60),
          customerPhone2: (input.customerPhone2 || '').trim().slice(0, 60),
          governorate: input.governorate.trim().slice(0, 80),
          area: (input.area || '').trim().slice(0, 120),
          address: input.address.trim().slice(0, 400),
          notes: input.notes.trim().slice(0, 1000),
          items: resolvedItems.map((r) => r.snapshot),
          subtotal,
          deliveryFee,
          discount,
          paymentMethod,
          totalAmount,
          stockDeducted: true,
          createdByUserId: actor.id,
          createdByName: actor.displayName,
          createdByEmail: actor.email,
        })
        .returning();

      return {
        order: mapOrderRow(createdOrder),
        duplicate: false,
        affectedProductIds: productIds,
        logs: createdLogs,
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('confirmOrderAndDeductStock', error);
  }
}

export async function cancelOrderAndRestoreStock(
  orderId: string,
  actor: AppUser
): Promise<{
  order: OrderRecord;
  affectedProductIds: string[];
  logs: InventoryLog[];
}> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      const orderRow = existingRows[0];
      if (!orderRow) throw new AppHttpError(404, 'الطلب غير موجود.');
      if (orderRow.status === 'cancelled' || orderRow.stockRestoredAt) {
        throw new AppHttpError(409, 'تم إلغاء هذا الطلب وإرجاع كمياته مسبقاً.');
      }

      const now = new Date();
      const items = Array.isArray(orderRow.items) ? orderRow.items : [];
      const affectedIds = new Set<string>();
      const createdLogs: InventoryLog[] = [];

      for (const item of items) {
        if (item.nodeId) {
          const [nodeRow] = await tx
            .select()
            .from(productNodes)
            .where(eq(productNodes.id, item.nodeId))
            .limit(1);
          if (nodeRow) {
            const afterQty = nodeRow.quantity + item.quantity;
            await tx
              .update(productNodes)
              .set({ quantity: afterQty, updatedAt: now })
              .where(eq(productNodes.id, nodeRow.id));
            affectedIds.add(nodeRow.productId);
            const [logRow] = await tx
              .insert(inventoryLogs)
              .values({
                productId: item.productId,
                productName: item.productName,
                productCode: item.productCode,
                nodeId: nodeRow.id,
                branchPath: item.branchPath,
                operationType: 'order_cancel',
                quantityBefore: nodeRow.quantity,
                quantityAfter: afterQty,
                delta: item.quantity,
                note: `إرجاع كمية بعد إلغاء الطلب ${orderRow.orderNumber}`,
                userId: actor.id,
                employeeName: actor.displayName,
                employeeEmail: actor.email,
              })
              .returning();
            if (logRow) createdLogs.push(mapLogRow(logRow));
          }
        } else {
          const [prodRow] = await tx
            .select()
            .from(products)
            .where(eq(products.id, item.productId))
            .limit(1);
          if (prodRow) {
            const afterQty = prodRow.baseStock + item.quantity;
            await tx
              .update(products)
              .set({
                baseStock: afterQty,
                updatedByName: actor.displayName,
                updatedAt: now,
                version: sql`${products.version} + 1`,
              })
              .where(eq(products.id, prodRow.id));
            affectedIds.add(prodRow.id);
            const [logRow] = await tx
              .insert(inventoryLogs)
              .values({
                productId: prodRow.id,
                productName: prodRow.name,
                productCode: prodRow.code,
                nodeId: null,
                branchPath: item.branchPath || 'المنتج الرئيسي',
                operationType: 'order_cancel',
                quantityBefore: prodRow.baseStock,
                quantityAfter: afterQty,
                delta: item.quantity,
                note: `إرجاع كمية بعد إلغاء الطلب ${orderRow.orderNumber}`,
                userId: actor.id,
                employeeName: actor.displayName,
                employeeEmail: actor.email,
              })
              .returning();
            if (logRow) createdLogs.push(mapLogRow(logRow));
          }
        }
      }

      const [updated] = await tx
        .update(orders)
        .set({
          status: 'cancelled',
          stockRestoredAt: now,
          cancelledByUserId: actor.id,
          cancelledByName: actor.displayName,
          cancelledAt: now,
          updatedAt: now,
        })
        .where(eq(orders.id, orderId))
        .returning();

      return {
        order: mapOrderRow(updated),
        affectedProductIds: Array.from(affectedIds),
        logs: createdLogs,
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('cancelOrderAndRestoreStock', error);
  }
}

export async function deleteOrderAndMaybeRestoreStock(
  orderId: string,
  actor: AppUser
): Promise<{
  deletedOrder: OrderRecord;
  affectedProductIds: string[];
  logs: InventoryLog[];
}> {
  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      const orderRow = existingRows[0];
      if (!orderRow) throw new AppHttpError(404, 'الطلب غير موجود.');

      const affectedIds = new Set<string>();
      const createdLogs: InventoryLog[] = [];
      const now = new Date();

      if (orderRow.status === 'confirmed' && orderRow.stockDeducted && !orderRow.stockRestoredAt) {
        const items = Array.isArray(orderRow.items) ? orderRow.items : [];
        for (const item of items) {
          if (item.nodeId) {
            const [nodeRow] = await tx
              .select()
              .from(productNodes)
              .where(eq(productNodes.id, item.nodeId))
              .limit(1);
            if (nodeRow) {
              const afterQty = nodeRow.quantity + item.quantity;
              await tx
                .update(productNodes)
                .set({ quantity: afterQty, updatedAt: now })
                .where(eq(productNodes.id, nodeRow.id));
              affectedIds.add(nodeRow.productId);
              const [logRow] = await tx
                .insert(inventoryLogs)
                .values({
                  productId: item.productId,
                  productName: item.productName,
                  productCode: item.productCode,
                  nodeId: nodeRow.id,
                  branchPath: item.branchPath,
                  operationType: 'order_cancel',
                  quantityBefore: nodeRow.quantity,
                  quantityAfter: afterQty,
                  delta: item.quantity,
                  note: `إرجاع كمية تلقائي بعد حذف الطلب ${orderRow.orderNumber}`,
                  userId: actor.id,
                  employeeName: actor.displayName,
                  employeeEmail: actor.email,
                })
                .returning();
              if (logRow) createdLogs.push(mapLogRow(logRow));
            }
          } else {
            const [prodRow] = await tx
              .select()
              .from(products)
              .where(eq(products.id, item.productId))
              .limit(1);
            if (prodRow) {
              const afterQty = prodRow.baseStock + item.quantity;
              await tx
                .update(products)
                .set({
                  baseStock: afterQty,
                  updatedByName: actor.displayName,
                  updatedAt: now,
                  version: sql`${products.version} + 1`,
                })
                .where(eq(products.id, prodRow.id));
              affectedIds.add(prodRow.id);
              const [logRow] = await tx
                .insert(inventoryLogs)
                .values({
                  productId: prodRow.id,
                  productName: prodRow.name,
                  productCode: prodRow.code,
                  nodeId: null,
                  branchPath: item.branchPath || 'المنتج الرئيسي',
                  operationType: 'order_cancel',
                  quantityBefore: prodRow.baseStock,
                  quantityAfter: afterQty,
                  delta: item.quantity,
                  note: `إرجاع كمية تلقائي بعد حذف الطلب ${orderRow.orderNumber}`,
                  userId: actor.id,
                  employeeName: actor.displayName,
                  employeeEmail: actor.email,
                })
                .returning();
              if (logRow) createdLogs.push(mapLogRow(logRow));
            }
          }
        }
      }

      const deletedSnapshot = mapOrderRow(orderRow);
      await tx.delete(orders).where(eq(orders.id, orderId));

      return {
        deletedOrder: deletedSnapshot,
        affectedProductIds: Array.from(affectedIds),
        logs: createdLogs,
      };
    });
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('deleteOrderAndMaybeRestoreStock', error);
  }
}

// ---------------------------------------------------------------------------
// Admin-Only Real-Time Notifications & Activity Audit Log
// ---------------------------------------------------------------------------

function mapAdminNotificationRow(
  row: typeof adminNotifications.$inferSelect
): AdminNotificationRecord {
  const validCategories = new Set<NotificationCategory>([
    'products',
    'stock',
    'prices',
    'orders',
    'customers',
    'expenses',
    'other',
  ]);
  const category: NotificationCategory = validCategories.has(row.category as NotificationCategory)
    ? (row.category as NotificationCategory)
    : 'other';

  const validEntities = new Set(['product', 'order', 'user', 'settings', 'customer', 'system']);
  const entityType = validEntities.has(row.entityType)
    ? (row.entityType as AdminNotificationRecord['entityType'])
    : 'system';

  return {
    id: row.id,
    category,
    actionType: row.actionType,
    actorUserId: row.actorUserId ?? null,
    actorName: row.actorName,
    actorRole: row.actorRole === 'admin' ? 'admin' : 'employee',
    title: row.title,
    details: row.details,
    entityType,
    entityId: row.entityId ?? null,
    entityLabel: row.entityLabel,
    oldValue: row.oldValue ?? null,
    newValue: row.newValue ?? null,
    isRead: Boolean(row.isRead),
    readAt: row.readAt ? toIso(row.readAt) : null,
    createdAt: toIso(row.createdAt),
  };
}

export async function createAdminNotification(input: {
  category: NotificationCategory;
  actionType: string;
  actor: AppUser;
  title: string;
  details?: string;
  entityType?: AdminNotificationRecord['entityType'];
  entityId?: string | null;
  entityLabel?: string;
  oldValue?: string | null;
  newValue?: string | null;
}): Promise<AdminNotificationRecord> {
  try {
    const [created] = await db
      .insert(adminNotifications)
      .values({
        category: input.category,
        actionType: input.actionType.slice(0, 60),
        actorUserId: input.actor.id,
        actorName: input.actor.displayName.slice(0, 120),
        actorRole: input.actor.role,
        title: input.title.slice(0, 200),
        details: (input.details ?? '').slice(0, 1000),
        entityType: input.entityType ?? 'system',
        entityId: input.entityId ? input.entityId.slice(0, 120) : null,
        entityLabel: (input.entityLabel ?? '').slice(0, 200),
        oldValue: input.oldValue != null ? String(input.oldValue).slice(0, 500) : null,
        newValue: input.newValue != null ? String(input.newValue).slice(0, 500) : null,
        isRead: false,
      })
      .returning();
    return mapAdminNotificationRow(created);
  } catch (error) {
    wrapDbError('createAdminNotification', error);
  }
}

export async function listAdminNotifications(filters: {
  limit?: number;
  unreadOnly?: boolean;
  category?: string;
  actorName?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
}): Promise<{ items: AdminNotificationRecord[]; unreadCount: number }> {
  try {
    const safeLimit = Math.min(Math.max(Math.floor(filters.limit ?? 200) || 200, 1), 500);
    const [rows, unreadRows] = await Promise.all([
      db
        .select()
        .from(adminNotifications)
        .orderBy(desc(adminNotifications.createdAt))
        .limit(safeLimit),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(adminNotifications)
        .where(eq(adminNotifications.isRead, false)),
    ]);

    const q = (filters.search ?? '').trim().toLowerCase();
    const actorFilter = (filters.actorName ?? '').trim().toLowerCase();
    const fromTime = filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00`).getTime() : null;
    const toTime = filters.dateTo ? new Date(`${filters.dateTo}T23:59:59.999`).getTime() : null;

    const filtered = rows.filter((row) => {
      if (filters.unreadOnly && row.isRead) return false;
      if (filters.category && filters.category !== 'all' && row.category !== filters.category) {
        return false;
      }
      if (actorFilter && !row.actorName.toLowerCase().includes(actorFilter)) {
        return false;
      }
      if (fromTime !== null && Number.isFinite(fromTime)) {
        const ts = row.createdAt instanceof Date ? row.createdAt.getTime() : Date.parse(String(row.createdAt));
        if (ts < fromTime) return false;
      }
      if (toTime !== null && Number.isFinite(toTime)) {
        const ts = row.createdAt instanceof Date ? row.createdAt.getTime() : Date.parse(String(row.createdAt));
        if (ts > toTime) return false;
      }
      if (q) {
        const hay = `${row.title} ${row.details} ${row.actorName} ${row.entityLabel} ${row.oldValue ?? ''} ${row.newValue ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return {
      items: filtered.map(mapAdminNotificationRow),
      unreadCount: Number(unreadRows[0]?.count ?? 0),
    };
  } catch (error) {
    wrapDbError('listAdminNotifications', error);
  }
}

export async function getAdminUnreadNotificationsCount(): Promise<number> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(adminNotifications)
      .where(eq(adminNotifications.isRead, false));
    return Number(rows[0]?.count ?? 0);
  } catch (error) {
    wrapDbError('getAdminUnreadNotificationsCount', error);
  }
}

export async function markAdminNotificationRead(id: number): Promise<AdminNotificationRecord> {
  try {
    const [updated] = await db
      .update(adminNotifications)
      .set({ isRead: true, readAt: new Date() })
      .where(eq(adminNotifications.id, id))
      .returning();
    if (!updated) throw new AppHttpError(404, 'الإشعار غير موجود.');
    return mapAdminNotificationRow(updated);
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    wrapDbError('markAdminNotificationRead', error);
  }
}

export async function markAllAdminNotificationsRead(): Promise<number> {
  try {
    const updated = await db
      .update(adminNotifications)
      .set({ isRead: true, readAt: new Date() })
      .where(eq(adminNotifications.isRead, false))
      .returning({ id: adminNotifications.id });
    return updated.length;
  } catch (error) {
    wrapDbError('markAllAdminNotificationsRead', error);
  }
}


