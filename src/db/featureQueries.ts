import crypto from 'node:crypto';
import { desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { catalogs, inventoryLogs, marketingPosts, orders, productNodes, products } from './schema.ts';
import { AppHttpError, getSettings, listProducts } from './queries.ts';
import { buildProductTree, flattenTreeWithMeta } from '../shared/treeUtils.ts';
import type { AppUser, Product } from '../shared/types.ts';
import type {
  CatalogConfig,
  CatalogOutOfStockMode,
  MarketingDialect,
  MarketingLength,
  MarketingPostRecord,
  MarketingPostType,
  PublicCatalogProduct,
  PublicCatalogVariant,
  PublicCatalogView,
} from '../shared/featuresTypes.ts';

function toIso(value: Date | string | null | undefined): string {
  if (!value) return new Date().toISOString();
  return value instanceof Date ? value.toISOString() : value;
}

function makeSlug(): string {
  return crypto.randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) ||
    crypto.randomUUID().slice(0, 8);
}

function sanitizeHexColor(value: string | undefined, fallback: string): string {
  const v = (value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
}

function mapCatalogRow(row: typeof catalogs.$inferSelect): CatalogConfig {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    storeName: row.storeName,
    logoImageId: row.logoImageId ?? null,
    primaryColor: row.primaryColor,
    accentColor: row.accentColor,
    whatsappPhone: row.whatsappPhone,
    isActive: row.isActive,
    outOfStockMode: row.outOfStockMode === 'hide' ? 'hide' : 'show_sold_out',
    lastPiecesThreshold: row.lastPiecesThreshold,
    includeAllProducts: row.includeAllProducts,
    autoIncludeNewProducts: row.autoIncludeNewProducts,
    selectedProductIds: Array.isArray(row.selectedProductIds) ? row.selectedProductIds : [],
    hiddenProductIds: Array.isArray(row.hiddenProductIds) ? row.hiddenProductIds : [],
    createdByUserId: row.createdByUserId ?? null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function mapMarketingRow(row: typeof marketingPosts.$inferSelect): MarketingPostRecord {
  return {
    id: row.id,
    productId: row.productId,
    productIds: Array.isArray(row.productIds) ? row.productIds : [],
    postType: row.postType as MarketingPostType,
    dialect: row.dialect === 'fusha' ? 'fusha' : 'iraqi',
    length:
      row.length === 'short' || row.length === 'detailed' ? row.length : 'medium',
    useEmoji: Boolean(row.useEmoji),
    content: row.content,
    createdByUserId: row.createdByUserId ?? null,
    createdByName: row.createdByName,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// Catalogs CRUD (Admin)
// ---------------------------------------------------------------------------

export async function listCatalogs(): Promise<CatalogConfig[]> {
  const rows = await db.select().from(catalogs).orderBy(desc(catalogs.createdAt));
  return rows.map(mapCatalogRow);
}

export async function createCatalog(
  input: {
    name: string;
    description?: string;
    storeName?: string;
    logoImageId?: string | null;
    primaryColor?: string;
    accentColor?: string;
    whatsappPhone?: string;
    isActive?: boolean;
    outOfStockMode?: CatalogOutOfStockMode;
    lastPiecesThreshold?: number;
    includeAllProducts?: boolean;
    autoIncludeNewProducts?: boolean;
    selectedProductIds?: string[];
    hiddenProductIds?: string[];
  },
  actor: AppUser
): Promise<CatalogConfig> {
  const settings = await getSettings();
  let slug = makeSlug();
  for (let i = 0; i < 4; i += 1) {
    const existing = await db.select({ id: catalogs.id }).from(catalogs).where(eq(catalogs.slug, slug)).limit(1);
    if (existing.length === 0) break;
    slug = makeSlug();
  }

  const [created] = await db
    .insert(catalogs)
    .values({
      id: crypto.randomUUID(),
      slug,
      name: input.name.trim().slice(0, 120),
      description: (input.description ?? '').trim().slice(0, 400),
      storeName: (input.storeName ?? settings.storeName ?? 'ايليا للالبسة التركية').trim().slice(0, 120),
      logoImageId: input.logoImageId ?? null,
      primaryColor: sanitizeHexColor(input.primaryColor, '#8F485E'),
      accentColor: sanitizeHexColor(input.accentColor, '#F6DDE3'),
      whatsappPhone: (input.whatsappPhone ?? settings.storeWhatsappPhone ?? '').trim().slice(0, 40),
      isActive: input.isActive ?? true,
      outOfStockMode: input.outOfStockMode === 'hide' ? 'hide' : 'show_sold_out',
      lastPiecesThreshold: Math.max(0, Math.min(999, Math.floor(input.lastPiecesThreshold ?? 3))),
      includeAllProducts: input.includeAllProducts ?? true,
      autoIncludeNewProducts: input.autoIncludeNewProducts ?? true,
      selectedProductIds: Array.isArray(input.selectedProductIds)
        ? Array.from(new Set(input.selectedProductIds.filter((s) => typeof s === 'string' && s.length > 0)))
        : [],
      hiddenProductIds: Array.isArray(input.hiddenProductIds)
        ? Array.from(new Set(input.hiddenProductIds.filter((s) => typeof s === 'string' && s.length > 0)))
        : [],
      createdByUserId: actor.id,
    })
    .returning();

  await db.insert(inventoryLogs).values({
    productId: null,
    productName: created.name,
    productCode: created.slug,
    branchPath: 'الكتالوج الإلكتروني',
    operationType: 'product_create',
    note: `إنشاء كتالوج إلكتروني جديد «${created.name}»`,
    userId: actor.id,
    employeeName: actor.displayName,
    employeeEmail: actor.email,
  });

  return mapCatalogRow(created);
}

export async function updateCatalog(
  id: string,
  patch: {
    name?: string;
    description?: string;
    storeName?: string;
    logoImageId?: string | null;
    primaryColor?: string;
    accentColor?: string;
    whatsappPhone?: string;
    isActive?: boolean;
    outOfStockMode?: CatalogOutOfStockMode;
    lastPiecesThreshold?: number;
    includeAllProducts?: boolean;
    autoIncludeNewProducts?: boolean;
    selectedProductIds?: string[];
    hiddenProductIds?: string[];
    regenerateSlug?: boolean;
  },
  actor: AppUser
): Promise<CatalogConfig> {
  const existingRows = await db.select().from(catalogs).where(eq(catalogs.id, id)).limit(1);
  const existing = existingRows[0];
  if (!existing) throw new AppHttpError(404, 'الكتالوج غير موجود.');

  let nextSlug = existing.slug;
  if (patch.regenerateSlug) {
    nextSlug = makeSlug();
    for (let i = 0; i < 4; i += 1) {
      const clash = await db.select({ id: catalogs.id }).from(catalogs).where(eq(catalogs.slug, nextSlug)).limit(1);
      if (clash.length === 0) break;
      nextSlug = makeSlug();
    }
  }

  const [updated] = await db
    .update(catalogs)
    .set({
      slug: nextSlug,
      ...(patch.name !== undefined ? { name: patch.name.trim().slice(0, 120) } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim().slice(0, 400) } : {}),
      ...(patch.storeName !== undefined ? { storeName: patch.storeName.trim().slice(0, 120) } : {}),
      ...(patch.logoImageId !== undefined ? { logoImageId: patch.logoImageId } : {}),
      ...(patch.primaryColor !== undefined
        ? { primaryColor: sanitizeHexColor(patch.primaryColor, existing.primaryColor) }
        : {}),
      ...(patch.accentColor !== undefined
        ? { accentColor: sanitizeHexColor(patch.accentColor, existing.accentColor) }
        : {}),
      ...(patch.whatsappPhone !== undefined
        ? { whatsappPhone: patch.whatsappPhone.trim().slice(0, 40) }
        : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.outOfStockMode !== undefined
        ? { outOfStockMode: patch.outOfStockMode === 'hide' ? 'hide' : 'show_sold_out' }
        : {}),
      ...(patch.lastPiecesThreshold !== undefined
        ? { lastPiecesThreshold: Math.max(0, Math.min(999, Math.floor(patch.lastPiecesThreshold))) }
        : {}),
      ...(patch.includeAllProducts !== undefined ? { includeAllProducts: patch.includeAllProducts } : {}),
      ...(patch.autoIncludeNewProducts !== undefined
        ? { autoIncludeNewProducts: patch.autoIncludeNewProducts }
        : {}),
      ...(patch.selectedProductIds !== undefined
        ? {
            selectedProductIds: Array.from(
              new Set(patch.selectedProductIds.filter((s) => typeof s === 'string' && s.length > 0))
            ),
          }
        : {}),
      ...(patch.hiddenProductIds !== undefined
        ? {
            hiddenProductIds: Array.from(
              new Set(patch.hiddenProductIds.filter((s) => typeof s === 'string' && s.length > 0))
            ),
          }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(catalogs.id, id))
    .returning();

  await db.insert(inventoryLogs).values({
    productId: null,
    productName: updated.name,
    productCode: updated.slug,
    branchPath: 'الكتالوج الإلكتروني',
    operationType: 'product_update',
    note: patch.regenerateSlug
      ? `تغيير رابط الكتالوج «${updated.name}»`
      : `تحديث إعدادات الكتالوج «${updated.name}»`,
    userId: actor.id,
    employeeName: actor.displayName,
    employeeEmail: actor.email,
  });

  return mapCatalogRow(updated);
}

export async function deleteCatalog(id: string, actor: AppUser): Promise<void> {
  const rows = await db.select().from(catalogs).where(eq(catalogs.id, id)).limit(1);
  if (!rows[0]) throw new AppHttpError(404, 'الكتالوج غير موجود.');
  await db.delete(catalogs).where(eq(catalogs.id, id));
  await db.insert(inventoryLogs).values({
    productId: null,
    productName: rows[0].name,
    productCode: rows[0].slug,
    branchPath: 'الكتالوج الإلكتروني',
    operationType: 'product_delete',
    note: `حذف الكتالوج الإلكتروني «${rows[0].name}»`,
    userId: actor.id,
    employeeName: actor.displayName,
    employeeEmail: actor.email,
  });
}

export async function autoAttachNewProductToCatalogs(productId: string): Promise<void> {
  // For catalogs that manually pick products (includeAllProducts=false) AND enable autoIncludeNewProducts=true
  const rows = await db.select().from(catalogs);
  for (const row of rows) {
    if (!row.includeAllProducts && row.autoIncludeNewProducts) {
      const current = Array.isArray(row.selectedProductIds) ? row.selectedProductIds : [];
      if (!current.includes(productId)) {
        await db
          .update(catalogs)
          .set({ selectedProductIds: [...current, productId], updatedAt: new Date() })
          .where(eq(catalogs.id, row.id));
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Strictly Sanitized Public Catalog Projection (NO cost/profit/employees/notes)
// ---------------------------------------------------------------------------

export function projectProductForPublicCatalog(
  product: Product,
  catalog: CatalogConfig
): PublicCatalogProduct | null {
  const hiddenSet = new Set(catalog.hiddenProductIds);
  if (hiddenSet.has(product.id)) return null;
  if (!catalog.includeAllProducts && !catalog.selectedProductIds.includes(product.id)) {
    return null;
  }

  const tree = buildProductTree(product.nodes);
  const availableVariants: PublicCatalogVariant[] = [];
  const attrSet = new Set<string>();
  const gallerySet = new Set<string>();
  if (product.imageId) gallerySet.add(product.imageId);

  if (tree.length > 0) {
    const flat = flattenTreeWithMeta(tree);
    for (const node of flat) {
      // Only expose in-stock leaf variants — depleted sizes & colors disappear automatically!
      if (node.isLeaf && node.quantity > 0) {
        if (node.imageId) gallerySet.add(node.imageId);
        const segments = node.pathLabel
          .split(' / ')
          .map((s) => s.trim())
          .filter(Boolean);
        segments.forEach((seg) => attrSet.add(seg));
        availableVariants.push({
          id: node.id,
          name: node.name,
          pathLabel: node.pathLabel,
          segments,
          imageId: node.imageId,
          quantity: node.quantity,
        });
      }
    }
  }

  const totalAvailable = tree.length > 0
    ? availableVariants.reduce((s, v) => s + v.quantity, 0)
    : Math.max(0, product.totalStock);

  if (totalAvailable <= 0 && catalog.outOfStockMode === 'hide') {
    return null;
  }

  let stockBadge: 'in_stock' | 'last_pieces' | 'sold_out' = 'in_stock';
  if (totalAvailable <= 0) stockBadge = 'sold_out';
  else if (totalAvailable <= catalog.lastPiecesThreshold) stockBadge = 'last_pieces';

  // Intentionally omit: purchasePrice, createdByName, updatedByName, notes (internal), lowStockThreshold
  return {
    id: product.id,
    code: product.code,
    name: product.name,
    category: product.category,
    imageId: product.imageId,
    galleryImageIds: Array.from(gallerySet),
    salePrice: product.salePrice,
    specs: Array.isArray(product.specs) ? product.specs : [],
    totalAvailable,
    stockBadge,
    availableVariants,
    availableAttributes: Array.from(attrSet),
  };
}

export async function getPublicCatalogBySlug(slug: string): Promise<PublicCatalogView | null> {
  const safeSlug = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{4,40}$/.test(safeSlug)) return null;

  const rows = await db.select().from(catalogs).where(eq(catalogs.slug, safeSlug)).limit(1);
  const row = rows[0];
  if (!row || !row.isActive) return null;

  const config = mapCatalogRow(row);
  const [settings, allProducts] = await Promise.all([getSettings(), listProducts()]);

  const visibleProducts: PublicCatalogProduct[] = [];
  const catSet = new Set<string>();
  for (const prod of allProducts) {
    const projected = projectProductForPublicCatalog(prod, config);
    if (!projected) continue;
    visibleProducts.push(projected);
    if (projected.category.trim()) catSet.add(projected.category.trim());
  }

  return {
    slug: config.slug,
    name: config.name,
    description: config.description,
    storeName: config.storeName || settings.storeName,
    logoImageId: config.logoImageId,
    primaryColor: config.primaryColor,
    accentColor: config.accentColor,
    whatsappPhone: config.whatsappPhone || settings.storeWhatsappPhone,
    currencyLabel: settings.currencyLabel,
    outOfStockMode: config.outOfStockMode,
    lastPiecesThreshold: config.lastPiecesThreshold,
    updatedAt: new Date().toISOString(),
    categories: Array.from(catSet).sort((a, b) => a.localeCompare(b, 'ar')),
    products: visibleProducts,
  };
}

// ---------------------------------------------------------------------------
// Marketing Posts CRUD
// ---------------------------------------------------------------------------

export async function listMarketingPosts(productId?: string): Promise<MarketingPostRecord[]> {
  const rows = productId
    ? await db
        .select()
        .from(marketingPosts)
        .where(eq(marketingPosts.productId, productId))
        .orderBy(desc(marketingPosts.createdAt))
        .limit(80)
    : await db.select().from(marketingPosts).orderBy(desc(marketingPosts.createdAt)).limit(80);
  return rows.map(mapMarketingRow);
}

export async function saveMarketingPost(
  input: {
    productId: string;
    productIds: string[];
    postType: MarketingPostType;
    dialect: MarketingDialect;
    length: MarketingLength;
    useEmoji: boolean;
    content: string;
  },
  actor: AppUser
): Promise<MarketingPostRecord> {
  const [exists] = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!exists) throw new AppHttpError(404, 'المنتج غير موجود.');

  const [created] = await db
    .insert(marketingPosts)
    .values({
      id: crypto.randomUUID(),
      productId: input.productId,
      productIds: Array.from(new Set([input.productId, ...input.productIds])),
      postType: input.postType,
      dialect: input.dialect,
      length: input.length,
      useEmoji: input.useEmoji,
      content: input.content.trim().slice(0, 6000),
      createdByUserId: actor.id,
      createdByName: actor.displayName,
    })
    .returning();

  await db.insert(inventoryLogs).values({
    productId: exists.id,
    productName: exists.name,
    productCode: '',
    branchPath: 'المحتوى التسويقي',
    operationType: 'product_update',
    note: `حفظ نص تسويقي (${input.postType}) للمنتج «${exists.name}»`,
    userId: actor.id,
    employeeName: actor.displayName,
    employeeEmail: actor.email,
  });

  return mapMarketingRow(created);
}

export async function deleteMarketingPost(id: string): Promise<void> {
  await db.delete(marketingPosts).where(eq(marketingPosts.id, id));
}

// ---------------------------------------------------------------------------
// Warehouse Sales & Staleness Analytics for AI Assistant (Read-Only)
// ---------------------------------------------------------------------------

export interface ProductSalesStats {
  soldCount: number;
  lastSoldAt: Date | null;
}

export async function getProductSalesStatsMap(): Promise<Map<string, ProductSalesStats>> {
  const map = new Map<string, ProductSalesStats>();
  const add = (productId: string, qty: number, at: Date) => {
    if (!productId || qty <= 0) return;
    const prev = map.get(productId);
    if (!prev) {
      map.set(productId, { soldCount: qty, lastSoldAt: at });
    } else {
      prev.soldCount += qty;
      if (!prev.lastSoldAt || at > prev.lastSoldAt) prev.lastSoldAt = at;
    }
  };

  // Count from confirmed orders (primary accurate sales record)
  const confirmedOrders = await db
    .select({ items: orders.items, createdAt: orders.createdAt })
    .from(orders)
    .where(eq(orders.status, 'confirmed'));

  for (const ord of confirmedOrders) {
    const items = Array.isArray(ord.items) ? ord.items : [];
    for (const it of items) {
      add(it.productId, Math.max(0, Number(it.quantity) || 0), ord.createdAt);
    }
  }

  // Also check manual stock_out logs so stores recording sales via (-) buttons get accurate staleness tracking
  const outLogs = await db
    .select({
      productId: inventoryLogs.productId,
      delta: inventoryLogs.delta,
      createdAt: inventoryLogs.createdAt,
    })
    .from(inventoryLogs)
    .where(inArray(inventoryLogs.operationType, ['stock_out']));

  for (const log of outLogs) {
    if (log.productId && log.delta && log.delta < 0) {
      add(log.productId, Math.abs(log.delta), log.createdAt);
    }
  }

  return map;
}

export async function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return [];
  const all = await listProducts();
  const idSet = new Set(ids);
  return all.filter((p) => idSet.has(p.id));
}

export { productNodes };
