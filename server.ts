import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { z } from 'zod';
import {
  AppHttpError,
  adjustNodeStock,
  adjustProductBaseStock,
  cloneProductWithTree,
  createOrInviteUser,
  createProduct,
  createProductNode,
  deleteProduct,
  deleteProductNode,
  deleteUserRecord,
  exportFullBackup,
  getDashboardSummary,
  getMediaAsset,
  getProductById,
  getSettings,
  importProductsBatch,
  listLogs,
  listProducts,
  listUsers,
  reorderProductNode,
  restoreBackupData,
  saveMediaAsset,
  updateProduct,
  updateProductNode,
  updateSettings,
  updateUserPreferences,
  updateUserRecord,
  listStoryTemplates,
  createStoryTemplate,
  deleteStoryTemplate,
  listStoryDesigns,
  createStoryDesign,
  updateStoryDesign,
  deleteStoryDesign,
  resetProductStock,
  resetNodeBranchStock,
  restoreStockResetLog,
  listOrders,
  confirmOrderAndDeductStock,
  cancelOrderAndRestoreStock,
  deleteOrderAndMaybeRestoreStock,
  lookupCustomerByPhone,
  createAdminNotification,
  listAdminNotifications,
  getAdminUnreadNotificationsCount,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
} from './src/db/queries.ts';
import type { AdminNotificationRecord, AppUser, NotificationCategory } from './src/shared/types.ts';
import {
  autoAttachNewProductToCatalogs,
  createCatalog,
  deleteCatalog,
  deleteMarketingPost,
  getProductSalesStatsMap,
  getProductsByIds,
  getPublicCatalogBySlug,
  listCatalogs,
  listMarketingPosts,
  saveMarketingPost,
  updateCatalog,
} from './src/db/featureQueries.ts';
import { parseCustomerOrderMessage } from './src/server/aiOrderParser.ts';
import { runWarehouseAssistant } from './src/server/warehouseAssistant.ts';
import { generateMarketingPosts } from './src/server/aiMarketing.ts';
import { publicCatalogEvents } from './src/server/publicCatalogEvents.ts';
import {
  addConversationNote,
  createOutboundMessagePending,
  createQuickReply,
  deleteConversationById,
  deleteQuickReply,
  finalizeOutboundMessage,
  getConversationById,
  getMessageById,
  getTotalUnreadMessagesCount,
  linkOrderToConversation,
  listConversationMessages,
  listConversationNotes,
  listConversations,
  listMetaErrorLogs,
  listQuickReplies,
  markConversationRead,
  syncConversationOrderStatusByOrderId,
  updateConversationMeta,
  updateMetaSettingsRow,
  updateQuickReply,
} from './src/db/messagingQueries.ts';
import {
  buildMetaConnectionStatus,
  processMetaWebhookPayload,
  sendManualMetaMessage,
  testMetaConnection,
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
} from './src/server/metaMessaging.ts';
import {
  OAUTH_STATE_COOKIE_NAME,
  buildInstagramAuthorizeUrl,
  consumeInstagramOAuthState,
  createInstagramOAuthState,
  disconnectInstagramOAuth,
  exchangeInstagramOAuthCode,
  getAppUrl,
  getMetaAppId,
  getMetaAppSecret,
  parseCookieHeader,
  renderOAuthCallbackHtml,
  selectPendingInstagramAccount,
} from './src/server/metaOAuth.ts';
import {
  requireActiveUser,
  requireAdmin,
  requireAuth,
  requirePermission,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { realtimeHub } from './src/server/realtime.ts';

dotenv.config();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      if (req.url && req.url.startsWith('/api/webhooks/meta')) {
        (req as RawBodyRequest).rawBody = Buffer.from(buf);
      }
    },
  })
);

// Basic security headers (no X-Frame-Options to remain iframe-compatible)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const specSchema = z.object({
  id: z.string().max(64).optional(),
  key: z.string().max(120),
  value: z.string().max(300),
});

const permissionsSchema = z.object({
  canViewProducts: z.boolean(),
  canAdjustStock: z.boolean(),
  canAddProducts: z.boolean(),
  canEditProducts: z.boolean(),
  canDeleteProducts: z.boolean(),
  canManageTree: z.boolean(),
  canResetStock: z.boolean().default(false),
  canCancelOrders: z.boolean().default(false),
  canViewLogs: z.boolean(),
  canExportReports: z.boolean(),
  canViewMessages: z.boolean().optional(),
  canReplyMessages: z.boolean().optional(),
  canArchiveMessages: z.boolean().optional(),
  canDeleteMessages: z.boolean().optional(),
});

function handleError(res: Response, error: unknown, fallback = 'حدث خطأ غير متوقع.'): void {
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message || 'بيانات غير صالحة.' });
    return;
  }
  if (error instanceof AppHttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error('API Error:', error);
  const msg = error instanceof Error ? error.message : fallback;
  res.status(500).json({ error: msg });
}

async function emitAdminNotification(params: {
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
}): Promise<void> {
  try {
    const notification = await createAdminNotification(params);
    realtimeHub.broadcastToAdmins({
      type: 'admin_notification:created',
      notification,
      timestamp: notification.createdAt,
    });
  } catch (err) {
    console.warn('Failed to emit admin notification:', err instanceof Error ? err.message : err);
  }
}

// ---------------------------------------------------------------------------
// Health & Media
// ---------------------------------------------------------------------------

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/media/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  if (!/^[a-fA-F0-9-]{8,64}$/.test(id)) {
    res.status(400).json({ error: 'معرّف الصورة غير صالح.' });
    return;
  }
  try {
    const asset = await getMediaAsset(id);
    if (!asset) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(asset.buffer);
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/media', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
        dataBase64: z.string().min(16).max(6_000_000),
      })
      .parse(req.body);
    const saved = await saveMediaAsset({
      mimeType: parsed.mimeType,
      dataBase64: parsed.dataBase64,
      uploadedByUserId: req.appUser!.id,
    });
    res.status(201).json(saved);
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Auth / Me
// ---------------------------------------------------------------------------

app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const settings = await getSettings();
    res.json({
      user: req.appUser,
      settings,
      activeUsers: req.appUser?.isActive ? realtimeHub.getActiveUsers() : [],
    });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

app.get('/api/dashboard', requireAuth, requireActiveUser, async (_req: AuthRequest, res: Response) => {
  try {
    const [summary, settings] = await Promise.all([getDashboardSummary(), getSettings()]);
    res.json({ summary, settings, activeUsers: realtimeHub.getActiveUsers() });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

app.get(
  '/api/products',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewProducts'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const items = await listProducts();
      res.json({ products: items });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.get(
  '/api/products/:id',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const product = await getProductById(String(req.params.id));
      if (!product) {
        res.status(404).json({ error: 'المنتج غير موجود.' });
        return;
      }
      res.json({ product });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/products',
  requireAuth,
  requireActiveUser,
  requirePermission('canAddProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          name: z.string().trim().min(1, 'اسم المنتج مطلوب').max(200),
          code: z.string().trim().max(64).optional(),
          category: z.string().trim().max(120).optional(),
          imageId: z.string().max(64).nullable().optional(),
          salePrice: z.number().min(0).max(999_999_999).optional(),
          purchasePrice: z.number().min(0).max(999_999_999).optional(),
          specs: z.array(specSchema).max(100).optional(),
          notes: z.string().max(2000).optional(),
          lowStockThreshold: z.number().int().min(0).max(1_000_000).nullable().optional(),
          baseStock: z.number().int().min(0).max(1_000_000_000).optional(),
        })
        .parse(req.body);

      const result = await createProduct(
        {
          ...parsed,
          specs: parsed.specs?.map((s) => ({ id: s.id ?? '', key: s.key, value: s.value })),
        },
        req.appUser!
      );

      realtimeHub.broadcast({
        type: 'product:created',
        productId: result.product.id,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      void autoAttachNewProductToCatalogs(result.product.id).then(() =>
        publicCatalogEvents.notifyChange()
      );
      void emitAdminNotification({
        category: 'products',
        actionType: 'product_create',
        actor: req.appUser!,
        title: `إضافة منتج جديد: ${result.product.name}`,
        details: `بواسطة ${req.appUser!.displayName} • الكود: ${result.product.code}`,
        entityType: 'product',
        entityId: result.product.id,
        entityLabel: result.product.name,
        newValue: result.product.salePrice > 0 ? `السعر: ${result.product.salePrice.toLocaleString('en-US')}` : null,
      });

      res.status(201).json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.patch(
  '/api/products/:id',
  requireAuth,
  requireActiveUser,
  requirePermission('canEditProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          name: z.string().trim().min(1, 'اسم المنتج مطلوب').max(200).optional(),
          code: z.string().trim().min(1).max(64).optional(),
          category: z.string().trim().max(120).optional(),
          imageId: z.string().max(64).nullable().optional(),
          salePrice: z.number().min(0).max(999_999_999).optional(),
          purchasePrice: z.number().min(0).max(999_999_999).optional(),
          specs: z.array(specSchema).max(100).optional(),
          notes: z.string().max(2000).optional(),
          lowStockThreshold: z.number().int().min(0).max(1_000_000).nullable().optional(),
          baseStock: z.number().int().min(0).max(1_000_000_000).optional(),
        })
        .parse(req.body);

      const beforeProduct = await getProductById(String(req.params.id));
      const result = await updateProduct(
        String(req.params.id),
        {
          ...parsed,
          specs: parsed.specs?.map((s) => ({ id: s.id ?? '', key: s.key, value: s.value })),
        },
        req.appUser!
      );

      realtimeHub.broadcast({
        type: 'product:updated',
        productId: result.product.id,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();

      const salePriceChanged =
        beforeProduct && parsed.salePrice !== undefined && beforeProduct.salePrice !== result.product.salePrice;
      const purchasePriceChanged =
        beforeProduct &&
        parsed.purchasePrice !== undefined &&
        beforeProduct.purchasePrice !== result.product.purchasePrice;

      if (salePriceChanged || purchasePriceChanged) {
        const oldParts: string[] = [];
        const newParts: string[] = [];
        if (salePriceChanged && beforeProduct) {
          oldParts.push(`البيع: ${beforeProduct.salePrice.toLocaleString('en-US')}`);
          newParts.push(`البيع: ${result.product.salePrice.toLocaleString('en-US')}`);
        }
        if (purchasePriceChanged && beforeProduct) {
          oldParts.push(`الشراء: ${beforeProduct.purchasePrice.toLocaleString('en-US')}`);
          newParts.push(`الشراء: ${result.product.purchasePrice.toLocaleString('en-US')}`);
        }
        void emitAdminNotification({
          category: 'prices',
          actionType: 'price_update',
          actor: req.appUser!,
          title: `تعديل سعر المنتج: ${result.product.name}`,
          details: `بواسطة ${req.appUser!.displayName}`,
          entityType: 'product',
          entityId: result.product.id,
          entityLabel: result.product.name,
          oldValue: oldParts.join(' | '),
          newValue: newParts.join(' | '),
        });
      } else {
        void emitAdminNotification({
          category: 'products',
          actionType: 'product_update',
          actor: req.appUser!,
          title: `تعديل منتج: ${result.product.name}`,
          details: `بواسطة ${req.appUser!.displayName}`,
          entityType: 'product',
          entityId: result.product.id,
          entityLabel: result.product.name,
        });
      }

      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.delete(
  '/api/products/:id',
  requireAuth,
  requireActiveUser,
  requirePermission('canDeleteProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const log = await deleteProduct(id, req.appUser!);
      realtimeHub.broadcast({
        type: 'product:deleted',
        productId: id,
        log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();
      void emitAdminNotification({
        category: 'products',
        actionType: 'product_delete',
        actor: req.appUser!,
        title: `حذف منتج: ${log.productName}`,
        details: `بواسطة ${req.appUser!.displayName} • الكود: ${log.productCode}`,
        entityType: 'product',
        entityId: null,
        entityLabel: log.productName,
      });
      res.json({ ok: true, log });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/products/:id/clone',
  requireAuth,
  requireActiveUser,
  requirePermission('canAddProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          name: z.string().trim().min(1, 'اسم المنتج الجديد مطلوب').max(200),
          code: z.string().trim().max(64).optional(),
          category: z.string().trim().max(120).optional(),
          imageId: z.string().max(64).nullable().optional(),
          salePrice: z.number().min(0).max(999_999_999).optional(),
          purchasePrice: z.number().min(0).max(999_999_999).optional(),
          notes: z.string().max(2000).optional(),
          resetQuantities: z.boolean().optional(),
          copyBranchImages: z.boolean().optional(),
        })
        .parse(req.body);

      const result = await cloneProductWithTree(String(req.params.id), parsed, req.appUser!);
      realtimeHub.broadcast({
        type: 'product:created',
        productId: result.product.id,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      void autoAttachNewProductToCatalogs(result.product.id).then(() =>
        publicCatalogEvents.notifyChange()
      );
      void emitAdminNotification({
        category: 'products',
        actionType: 'product_clone',
        actor: req.appUser!,
        title: `نسخ منتج: ${result.product.name}`,
        details: `بواسطة ${req.appUser!.displayName} • ${result.log.branchPath}`,
        entityType: 'product',
        entityId: result.product.id,
        entityLabel: result.product.name,
      });
      res.status(201).json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/products/:id/stock',
  requireAuth,
  requireActiveUser,
  requirePermission('canAdjustStock'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          mode: z.enum(['delta', 'set']),
          value: z.number().int().min(-1_000_000).max(1_000_000_000),
          note: z.string().max(400).optional(),
        })
        .parse(req.body);
      const result = await adjustProductBaseStock(String(req.params.id), parsed, req.appUser!);
      realtimeHub.broadcast({
        type: 'stock:updated',
        productId: result.product.id,
        quantity: result.product.totalStock,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();
      void emitAdminNotification({
        category: 'stock',
        actionType: result.log.operationType,
        actor: req.appUser!,
        title: `تعديل كمية: ${result.product.name}`,
        details: `بواسطة ${req.appUser!.displayName}${result.log.note ? ` • ${result.log.note}` : ''}`,
        entityType: 'product',
        entityId: result.product.id,
        entityLabel: result.product.name,
        oldValue: result.log.quantityBefore != null ? `${result.log.quantityBefore} قطعة` : null,
        newValue: result.log.quantityAfter != null ? `${result.log.quantityAfter} قطعة` : null,
      });
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/products/:id/reset-stock',
  requireAuth,
  requireActiveUser,
  requirePermission('canResetStock'),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await resetProductStock(String(req.params.id), req.appUser!);
      realtimeHub.broadcast({
        type: 'stock:updated',
        productId: result.product.id,
        quantity: 0,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();
      void emitAdminNotification({
        category: 'stock',
        actionType: 'stock_reset',
        actor: req.appUser!,
        title: `تصفير مخزون: ${result.product.name}`,
        details: `بواسطة ${req.appUser!.displayName}`,
        entityType: 'product',
        entityId: result.product.id,
        entityLabel: result.product.name,
        oldValue: result.log.quantityBefore != null ? `${result.log.quantityBefore} قطعة` : null,
        newValue: '0 قطعة',
      });
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

// ---------------------------------------------------------------------------
// Dynamic Tree Nodes
// ---------------------------------------------------------------------------

app.post(
  '/api/products/:id/nodes',
  requireAuth,
  requireActiveUser,
  requirePermission('canManageTree'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          parentId: z.string().max(64).nullable().optional(),
          name: z.string().trim().min(1, 'اسم الفرع مطلوب').max(200),
          imageId: z.string().max(64).nullable().optional(),
          quantity: z.number().int().min(0).max(1_000_000_000).optional(),
          specs: z.array(specSchema).max(100).optional(),
          notes: z.string().max(1000).optional(),
          sortOrder: z.number().int().min(0).max(100_000).optional(),
        })
        .parse(req.body);

      const productId = String(req.params.id);
      const result = await createProductNode(
        productId,
        {
          ...parsed,
          specs: parsed.specs?.map((s) => ({ id: s.id ?? '', key: s.key, value: s.value })),
        },
        req.appUser!
      );

      realtimeHub.broadcast({
        type: 'node:changed',
        productId,
        nodeId: result.node.id,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();

      res.status(201).json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.patch(
  '/api/nodes/:nodeId',
  requireAuth,
  requireActiveUser,
  requirePermission('canManageTree'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          name: z.string().trim().min(1, 'اسم الفرع مطلوب').max(200).optional(),
          imageId: z.string().max(64).nullable().optional(),
          specs: z.array(specSchema).max(100).optional(),
          notes: z.string().max(1000).optional(),
          parentId: z.string().max(64).nullable().optional(),
          sortOrder: z.number().int().min(0).max(100_000).optional(),
        })
        .parse(req.body);

      const result = await updateProductNode(
        String(req.params.nodeId),
        {
          ...parsed,
          specs: parsed.specs?.map((s) => ({ id: s.id ?? '', key: s.key, value: s.value })),
        },
        req.appUser!
      );

      realtimeHub.broadcast({
        type: 'node:changed',
        productId: result.node.productId,
        nodeId: result.node.id,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();

      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/nodes/:nodeId/reorder',
  requireAuth,
  requireActiveUser,
  requirePermission('canManageTree'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z.object({ direction: z.enum(['up', 'down']) }).parse(req.body);
      const result = await reorderProductNode(
        String(req.params.nodeId),
        parsed.direction,
        req.appUser!
      );
      realtimeHub.broadcast({
        type: 'node:changed',
        productId: result.productId,
        nodeId: String(req.params.nodeId),
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/nodes/:nodeId/stock',
  requireAuth,
  requireActiveUser,
  requirePermission('canAdjustStock'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          mode: z.enum(['delta', 'set']),
          value: z.number().int().min(-1_000_000).max(1_000_000_000),
          note: z.string().max(400).optional(),
        })
        .parse(req.body);

      const result = await adjustNodeStock(String(req.params.nodeId), parsed, req.appUser!);

      realtimeHub.broadcast({
        type: 'stock:updated',
        productId: result.productId,
        nodeId: result.node.id,
        quantity: result.node.quantity,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();
      void emitAdminNotification({
        category: 'stock',
        actionType: result.log.operationType,
        actor: req.appUser!,
        title: `تعديل كمية فرع: ${result.log.productName}`,
        details: `الفرع: ${result.log.branchPath}${result.log.note ? ` • ${result.log.note}` : ''}`,
        entityType: 'product',
        entityId: result.productId,
        entityLabel: `${result.log.productName} (${result.log.branchPath})`,
        oldValue: result.log.quantityBefore != null ? `${result.log.quantityBefore} قطعة` : null,
        newValue: result.log.quantityAfter != null ? `${result.log.quantityAfter} قطعة` : null,
      });

      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.delete(
  '/api/nodes/:nodeId',
  requireAuth,
  requireActiveUser,
  requirePermission('canManageTree'),
  async (req: AuthRequest, res: Response) => {
    try {
      const nodeId = String(req.params.nodeId);
      const result = await deleteProductNode(nodeId, req.appUser!);
      realtimeHub.broadcast({
        type: 'node:changed',
        productId: result.productId,
        nodeId,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/nodes/:nodeId/reset-stock',
  requireAuth,
  requireActiveUser,
  requirePermission('canResetStock'),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await resetNodeBranchStock(String(req.params.nodeId), req.appUser!);
      realtimeHub.broadcast({
        type: 'stock:updated',
        productId: result.product.id,
        nodeId: String(req.params.nodeId),
        quantity: 0,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();
      void emitAdminNotification({
        category: 'stock',
        actionType: 'stock_reset',
        actor: req.appUser!,
        title: `تصفير فرع: ${result.product.name}`,
        details: `الفرع: ${result.log.branchPath}`,
        entityType: 'product',
        entityId: result.product.id,
        entityLabel: result.product.name,
        oldValue: result.log.quantityBefore != null ? `${result.log.quantityBefore} قطعة` : null,
        newValue: '0 قطعة',
      });
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/logs/:logId/restore-reset',
  requireAuth,
  requireActiveUser,
  requirePermission('canResetStock'),
  async (req: AuthRequest, res: Response) => {
    try {
      const logId = Number(req.params.logId);
      if (!Number.isInteger(logId) || logId <= 0) {
        res.status(400).json({ error: 'معرّف السجل غير صالح.' });
        return;
      }
      const result = await restoreStockResetLog(logId, req.appUser!);
      realtimeHub.broadcast({
        type: 'stock:updated',
        productId: result.product.id,
        quantity: result.product.totalStock,
        log: result.log,
        timestamp: new Date().toISOString(),
      });
      publicCatalogEvents.notifyChange();
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  }
);

// ---------------------------------------------------------------------------
// Activity Logs
// ---------------------------------------------------------------------------

app.get(
  '/api/logs',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewLogs'),
  async (req: AuthRequest, res: Response) => {
    try {
      const logs = await listLogs({
        limit: Number(req.query.limit) || 250,
        productId: typeof req.query.productId === 'string' ? req.query.productId : undefined,
        operationType:
          typeof req.query.operationType === 'string' ? req.query.operationType : undefined,
        employee: typeof req.query.employee === 'string' ? req.query.employee : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json({ logs });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// ---------------------------------------------------------------------------
// Current User Personal Preferences (themeMode & shortcutPrefs — all users)
// ---------------------------------------------------------------------------

app.patch('/api/users/me/preferences', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        themeMode: z.enum(['light', 'dark']).optional(),
        shortcutPrefs: z
          .object({
            pinned: z.array(z.string().trim().min(1).max(40)).max(50),
            order: z.array(z.string().trim().min(1).max(40)).max(50),
          })
          .optional(),
        notificationPrefs: z
          .object({
            soundEnabled: z.boolean().optional(),
            soundTone: z.enum(['chime', 'bell', 'ping', 'soft']).optional(),
            soundVolume: z.number().min(0).max(1).optional(),
            browserPushEnabled: z.boolean().optional(),
            categories: z
              .object({
                products: z.boolean().optional(),
                stock: z.boolean().optional(),
                prices: z.boolean().optional(),
                orders: z.boolean().optional(),
                customers: z.boolean().optional(),
                expenses: z.boolean().optional(),
                other: z.boolean().optional(),
              })
              .optional(),
          })
          .optional(),
      })
      .parse(req.body);
    const updatedUser = await updateUserPreferences(req.appUser!.id, parsed);
    res.json({ user: updatedUser });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Admin-Only Notifications & Activity Log (Strictly requireAdmin)
// ---------------------------------------------------------------------------

app.get('/api/admin/notifications', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const data = await listAdminNotifications({
      limit: Number(req.query.limit) || 200,
      unreadOnly: req.query.unreadOnly === 'true',
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      actorName: typeof req.query.actorName === 'string' ? req.query.actorName : undefined,
      dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
    });
    res.json(data);
  } catch (error) {
    handleError(res, error);
  }
});

app.get(
  '/api/admin/notifications/unread-count',
  requireAuth,
  requireActiveUser,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const unreadCount = await getAdminUnreadNotificationsCount();
      res.json({ unreadCount });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/admin/notifications/:id/read',
  requireAuth,
  requireActiveUser,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'معرّف الإشعار غير صالح.' });
        return;
      }
      const notification = await markAdminNotificationRead(id);
      const unreadCount = await getAdminUnreadNotificationsCount();
      realtimeHub.broadcastToAdmins({
        type: 'admin_notification:read',
        timestamp: new Date().toISOString(),
      });
      res.json({ notification, unreadCount });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/admin/notifications/read-all',
  requireAuth,
  requireActiveUser,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const marked = await markAllAdminNotificationsRead();
      realtimeHub.broadcastToAdmins({
        type: 'admin_notification:read',
        timestamp: new Date().toISOString(),
      });
      res.json({ ok: true, marked, unreadCount: 0 });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// ---------------------------------------------------------------------------
// Users & Permissions (Admin only)
// ---------------------------------------------------------------------------

app.get('/api/users', requireAuth, requireActiveUser, requireAdmin, async (_req, res) => {
  try {
    const items = await listUsers();
    res.json({ users: items });
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/users', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        email: z.string().trim().email('البريد الإلكتروني غير صالح'),
        displayName: z.string().trim().min(1, 'الاسم مطلوب').max(120),
        role: z.enum(['admin', 'employee']),
        isActive: z.boolean().default(true),
        permissions: permissionsSchema,
      })
      .parse(req.body);
    const user = await createOrInviteUser(parsed);
    realtimeHub.broadcast({ type: 'user:changed', timestamp: new Date().toISOString() });
    void emitAdminNotification({
      category: 'other',
      actionType: 'user_create',
      actor: req.appUser!,
      title: `إضافة موظف: ${user.displayName}`,
      details: `${user.email} • الدور: ${user.role === 'admin' ? 'مدير' : 'موظف'}`,
      entityType: 'user',
      entityId: String(user.id),
      entityLabel: user.displayName,
    });
    res.status(201).json({ user });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch('/api/users/:id', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرّف المستخدم غير صالح.' });
      return;
    }
    const parsed = z
      .object({
        displayName: z.string().trim().min(1).max(120).optional(),
        role: z.enum(['admin', 'employee']).optional(),
        isActive: z.boolean().optional(),
        permissions: permissionsSchema.optional(),
      })
      .parse(req.body);
    const user = await updateUserRecord(id, parsed, req.appUser!.id);
    realtimeHub.broadcast({ type: 'user:changed', timestamp: new Date().toISOString() });
    void emitAdminNotification({
      category: 'other',
      actionType: 'user_update',
      actor: req.appUser!,
      title: `تحديث صلاحيات موظف: ${user.displayName}`,
      details: `الدور: ${user.role === 'admin' ? 'مدير' : 'موظف'} • الحالة: ${user.isActive ? 'نشط' : 'موقوف'}`,
      entityType: 'user',
      entityId: String(user.id),
      entityLabel: user.displayName,
    });
    res.json({ user });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete('/api/users/:id', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'معرّف المستخدم غير صالح.' });
      return;
    }
    await deleteUserRecord(id, req.appUser!.id);
    realtimeHub.broadcast({ type: 'user:changed', timestamp: new Date().toISOString() });
    void emitAdminNotification({
      category: 'other',
      actionType: 'user_delete',
      actor: req.appUser!,
      title: `حذف حساب موظف (#${id})`,
      details: `بواسطة ${req.appUser!.displayName}`,
      entityType: 'user',
      entityId: null,
      entityLabel: `موظف #${id}`,
    });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Smart Cart Orders & AI Iraqi Customer Message Parser
// ---------------------------------------------------------------------------

app.get(
  '/api/orders',
  requireAuth,
  requireActiveUser,
  async (req: AuthRequest, res: Response) => {
    try {
      const ordersList = await listOrders(Number(req.query.limit) || 150);
      res.json({ orders: ordersList });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.get(
  '/api/orders/customer-lookup',
  requireAuth,
  requireActiveUser,
  async (req: AuthRequest, res: Response) => {
    try {
      const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
      if (!phone) {
        res.json({ customer: null });
        return;
      }
      const customer = await lookupCustomerByPhone(phone);
      res.json({ customer });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/orders',
  requireAuth,
  requireActiveUser,
  requirePermission('canAdjustStock'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          clientRequestId: z.string().trim().min(8, 'معرّف الطلب مطلوب').max(120),
          customerName: z.string().max(160).default(''),
          customerPhone: z.string().max(60).default(''),
          customerPhone2: z.string().max(60).default(''),
          governorate: z.string().max(80).default(''),
          area: z.string().max(120).default(''),
          address: z.string().max(400).default(''),
          notes: z.string().max(1000).default(''),
          deliveryFee: z.number().finite().min(0).max(50_000_000).default(5000),
          discount: z.number().finite().min(0).max(50_000_000).default(0),
          paymentMethod: z.enum(['cod', 'zaincash', 'card', 'transfer']).default('cod'),
          orderSource: z
            .enum(['instagram', 'whatsapp', 'facebook', 'website', 'tiktok', 'direct', 'other'])
            .optional(),
          orderSourceOther: z.string().max(100).default(''),
          conversationId: z.string().trim().max(80).nullable().optional(),
          items: z
            .array(
              z.object({
                productId: z.string().trim().min(1).max(64),
                nodeId: z.string().trim().max(64).nullable().optional(),
                quantity: z.number().int().min(1).max(100_000),
              })
            )
            .min(1, 'السلة فارغة')
            .max(150),
        })
        .parse(req.body);

      const linkedConv = parsed.conversationId
        ? await getConversationById(parsed.conversationId)
        : null;
      const resolvedOrderSource =
        parsed.orderSource ??
        (linkedConv?.channel === 'instagram'
          ? 'instagram'
          : linkedConv?.channel === 'whatsapp'
            ? 'whatsapp'
            : 'direct');

      const result = await confirmOrderAndDeductStock(
        {
          clientRequestId: parsed.clientRequestId,
          customerName: parsed.customerName,
          customerPhone: parsed.customerPhone,
          customerPhone2: parsed.customerPhone2,
          governorate: parsed.governorate,
          area: parsed.area,
          address: parsed.address,
          notes: parsed.notes,
          deliveryFee: parsed.deliveryFee,
          discount: parsed.discount,
          paymentMethod: parsed.paymentMethod,
          orderSource: resolvedOrderSource,
          orderSourceOther: resolvedOrderSource === 'other' ? parsed.orderSourceOther : '',
          conversationId: linkedConv?.id ?? null,
          items: parsed.items.map((it) => ({
            productId: it.productId,
            nodeId: it.nodeId ?? null,
            quantity: it.quantity,
          })),
        },
        req.appUser!
      );

      if (!result.duplicate) {
        if (linkedConv) {
          await linkOrderToConversation(linkedConv.id, result.order.id, result.order.orderNumber, result.order.status);
          realtimeHub.broadcast({ type: 'messages:changed', conversationId: linkedConv.id, timestamp: new Date().toISOString() });
        }
        const ts = new Date().toISOString();
        realtimeHub.broadcast({ type: 'order:changed', timestamp: ts });
        realtimeHub.broadcast({ type: 'stock:updated', timestamp: ts });
        publicCatalogEvents.notifyChange();
        void emitAdminNotification({
          category: 'orders',
          actionType: 'order_create',
          actor: req.appUser!,
          title: `تثبيت طلب جديد ${result.order.orderNumber}`,
          details: `الزبون: ${result.order.customerName || 'غير محدد'} • الإجمالي: ${result.order.totalAmount.toLocaleString('en-US')}`,
          entityType: 'order',
          entityId: result.order.id,
          entityLabel: result.order.orderNumber,
          newValue: `${result.order.items.reduce((s, it) => s + it.quantity, 0)} قطعة — ${result.order.totalAmount.toLocaleString('en-US')}`,
        });
      }

      res.status(result.duplicate ? 200 : 201).json({
        order: result.order,
        duplicate: result.duplicate,
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/orders/:id/cancel',
  requireAuth,
  requireActiveUser,
  requirePermission('canCancelOrders'),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await cancelOrderAndRestoreStock(String(req.params.id), req.appUser!);
      await syncConversationOrderStatusByOrderId(result.order.id, 'cancelled');
      const ts = new Date().toISOString();
      realtimeHub.broadcast({ type: 'order:changed', timestamp: ts });
      realtimeHub.broadcast({ type: 'stock:updated', timestamp: ts });
      realtimeHub.broadcast({ type: 'messages:changed', timestamp: ts });
      publicCatalogEvents.notifyChange();
      void emitAdminNotification({
        category: 'orders',
        actionType: 'order_cancel',
        actor: req.appUser!,
        title: `إلغاء الطلب ${result.order.orderNumber}`,
        details: `تم إرجاع الكميات إلى المخزن • الزبون: ${result.order.customerName || 'غير محدد'}`,
        entityType: 'order',
        entityId: result.order.id,
        entityLabel: result.order.orderNumber,
        oldValue: 'مكتمل',
        newValue: 'ملغي / مرتجع',
      });
      res.json({ order: result.order });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.delete(
  '/api/orders/:id',
  requireAuth,
  requireActiveUser,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await deleteOrderAndMaybeRestoreStock(String(req.params.id), req.appUser!);
      const ts = new Date().toISOString();
      realtimeHub.broadcast({ type: 'order:changed', timestamp: ts });
      realtimeHub.broadcast({ type: 'stock:updated', timestamp: ts });
      publicCatalogEvents.notifyChange();
      void emitAdminNotification({
        category: 'orders',
        actionType: 'order_delete',
        actor: req.appUser!,
        title: `حذف الطلب ${result.deletedOrder.orderNumber}`,
        details: `بواسطة ${req.appUser!.displayName} • الزبون: ${result.deletedOrder.customerName || 'غير محدد'}`,
        entityType: 'order',
        entityId: null,
        entityLabel: result.deletedOrder.orderNumber,
      });
      res.json({ ok: true, deletedOrder: result.deletedOrder });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/ai/parse-customer-message',
  requireAuth,
  requireActiveUser,
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          message: z.string().trim().min(2, 'الصق رسالة الزبون أولاً').max(4000),
        })
        .parse(req.body);
      const catalogProducts = await listProducts();
      const extracted = await parseCustomerOrderMessage(parsed.message, catalogProducts);
      res.json({ parsed: extracted });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذر تحليل الرسالة بالذكاء الاصطناعي.';
      if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(503).json({
          error: 'يرجى التحقق من مفتاح الذكاء الاصطناعي في Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'تم الوصول لحد الاستخدام المؤقت للذكاء الاصطناعي، حاول بعد لحظات.',
        });
        return;
      }
      handleError(res, error, 'تعذر تحليل الرسالة بالذكاء الاصطناعي.');
    }
  }
);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

app.get('/api/settings', requireAuth, requireActiveUser, async (_req, res) => {
  try {
    const settings = await getSettings();
    res.json({ settings });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch('/api/settings', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        storeName: z.string().trim().min(1).max(120).optional(),
        currencyLabel: z.string().trim().max(20).optional(),
        defaultLowStockThreshold: z.number().int().min(0).max(1_000_000).optional(),
        staleDaysThreshold: z.number().int().min(1).max(365).optional(),
        storeWhatsappPhone: z.string().trim().max(40).optional(),
        deliveryPolicyText: z.string().trim().max(600).optional(),
        autoApproveNewUsers: z.boolean().optional(),
      })
      .parse(req.body);
    const settings = await updateSettings(parsed);
    realtimeHub.broadcast({ type: 'settings:changed', timestamp: new Date().toISOString() });
    publicCatalogEvents.notifyChange();
    void emitAdminNotification({
      category: 'other',
      actionType: 'settings_update',
      actor: req.appUser!,
      title: 'تحديث إعدادات النظام',
      details: `بواسطة ${req.appUser!.displayName}`,
      entityType: 'settings',
      entityId: '1',
      entityLabel: settings.storeName,
    });
    res.json({ settings });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Public Electronic Customer Catalog (NO auth, strictly sanitized DTO + SSE)
// ---------------------------------------------------------------------------

app.get('/api/public/catalog/:slug', async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug || '');
    const view = await getPublicCatalogBySlug(slug);
    if (!view) {
      res.status(404).json({ error: 'هذا الكتالوج غير متوفر أو تم تعطيل الرابط مؤقتاً.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ catalog: view });
  } catch (error) {
    handleError(res, error, 'تعذر تحميل الكتالوج.');
  }
});

app.get('/api/public/catalog/:slug/events', async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{4,40}$/.test(slug)) {
    res.status(400).end();
    return;
  }
  publicCatalogEvents.subscribe(slug, res);
});

// ---------------------------------------------------------------------------
// Admin Catalogs Management
// ---------------------------------------------------------------------------

const catalogPayloadSchema = z.object({
  name: z.string().trim().min(1, 'اسم الكتالوج مطلوب').max(120),
  description: z.string().max(400).optional(),
  storeName: z.string().max(120).optional(),
  logoImageId: z.string().regex(/^[a-fA-F0-9-]{8,64}$/).nullable().optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  whatsappPhone: z.string().max(40).optional(),
  isActive: z.boolean().optional(),
  outOfStockMode: z.enum(['hide', 'show_sold_out']).optional(),
  lastPiecesThreshold: z.number().int().min(0).max(999).optional(),
  includeAllProducts: z.boolean().optional(),
  autoIncludeNewProducts: z.boolean().optional(),
  selectedProductIds: z.array(z.string().max(64)).max(5000).optional(),
  hiddenProductIds: z.array(z.string().max(64)).max(5000).optional(),
});

app.get('/api/catalogs', requireAuth, requireActiveUser, requireAdmin, async (_req, res) => {
  try {
    const items = await listCatalogs();
    res.json({ catalogs: items });
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/catalogs', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = catalogPayloadSchema.parse(req.body);
    const created = await createCatalog(parsed, req.appUser!);
    realtimeHub.broadcast({ type: 'catalog:changed', timestamp: new Date().toISOString() });
    res.status(201).json({ catalog: created });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch('/api/catalogs/:id', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = catalogPayloadSchema
      .partial()
      .extend({ regenerateSlug: z.boolean().optional() })
      .parse(req.body);
    const updated = await updateCatalog(String(req.params.id), parsed, req.appUser!);
    realtimeHub.broadcast({ type: 'catalog:changed', timestamp: new Date().toISOString() });
    publicCatalogEvents.notifyChange(updated.slug);
    res.json({ catalog: updated });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete('/api/catalogs/:id', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteCatalog(String(req.params.id), req.appUser!);
    realtimeHub.broadcast({ type: 'catalog:changed', timestamp: new Date().toISOString() });
    publicCatalogEvents.notifyChange();
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Official Meta Messaging Webhooks (Instagram + WhatsApp Cloud API)
// Strictly HMAC-SHA256 verified, idempotent, ZERO AI auto-reply
// ---------------------------------------------------------------------------

app.get('/api/webhooks/meta', (req: Request, res: Response) => {
  const challenge = verifyMetaWebhookChallenge(
    req.query['hub.mode'],
    req.query['hub.verify_token'],
    req.query['hub.challenge']
  );
  if (challenge !== null) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.status(403).json({ error: 'تعذر التحقق من رمز Meta Webhook.' });
});

app.post('/api/webhooks/meta', async (req: RawBodyRequest, res: Response) => {
  const sig = req.get('x-hub-signature-256');
  if (!verifyMetaWebhookSignature(req.rawBody, sig)) {
    res.status(401).json({ error: 'توقيع Webhook غير صالح.' });
    return;
  }
  try {
    const result = await processMetaWebhookPayload((req.body ?? {}) as Record<string, unknown>);
    if (result.touchedConversationIds.length > 0) {
      const ts = new Date().toISOString();
      for (const convId of result.touchedConversationIds) {
        realtimeHub.broadcast({ type: 'messages:changed', conversationId: convId, timestamp: ts });
      }
    }
    res.status(200).json({ ok: true, ingested: result.ingestedCount });
  } catch (error) {
    console.error('Meta webhook error:', error);
    res.status(500).json({ error: 'خطأ أثناء معالجة الحدث.' });
  }
});

// ---------------------------------------------------------------------------
// Messaging System API (Manual replies only — ZERO AI auto-reply)
// ---------------------------------------------------------------------------

app.get('/api/messaging/unread-count', requireAuth, requireActiveUser, async (_req: AuthRequest, res: Response) => {
  try {
    const totalUnread = await getTotalUnreadMessagesCount();
    res.json({ totalUnread });
  } catch (error) {
    handleError(res, error);
  }
});

app.get(
  '/api/messaging/conversations',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const tabRaw = String(req.query.tab || 'all');
      const allowedTabs = ['all', 'instagram', 'whatsapp', 'unread', 'pending_order', 'completed', 'archived'] as const;
      const tab = (allowedTabs as readonly string[]).includes(tabRaw)
        ? (tabRaw as (typeof allowedTabs)[number])
        : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const limit = Number(req.query.limit || 50);
      const offset = Number(req.query.offset || 0);
      const data = await listConversations({ tab, search, limit, offset });
      res.json(data);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.get(
  '/api/messaging/conversations/:id/messages',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const conv = await getConversationById(id);
      if (!conv) throw new AppHttpError(404, 'المحادثة غير موجودة.');
      const limit = Number(req.query.limit || 80);
      const before = typeof req.query.before === 'string' ? req.query.before : undefined;
      const [msgs, notes] = await Promise.all([
        listConversationMessages(id, limit, before),
        listConversationNotes(id),
      ]);
      res.json({ conversation: conv, messages: msgs, notes });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/messaging/conversations/:id/read',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      await markConversationRead(String(req.params.id));
      realtimeHub.broadcast({ type: 'messages:changed', conversationId: String(req.params.id), timestamp: new Date().toISOString() });
      res.json({ ok: true });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.patch(
  '/api/messaging/conversations/:id',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          status: z.enum(['open', 'pending_order', 'completed', 'archived']).optional(),
          assignedUserId: z.number().int().nullable().optional(),
          assignedUserName: z.string().max(120).optional(),
          isPinned: z.boolean().optional(),
          isMuted: z.boolean().optional(),
          customerName: z.string().max(160).optional(),
          customerPhone: z.string().max(60).optional(),
        })
        .parse(req.body);

      if (parsed.status === 'archived' && req.appUser!.role !== 'admin' && !req.appUser!.permissions.canArchiveMessages) {
        throw new AppHttpError(403, 'ليست لديك صلاحية أرشفة المحادثات.');
      }

      const updated = await updateConversationMeta(String(req.params.id), parsed);
      if (!updated) throw new AppHttpError(404, 'المحادثة غير موجودة.');
      realtimeHub.broadcast({ type: 'messages:changed', conversationId: updated.id, timestamp: new Date().toISOString() });
      res.json({ conversation: updated });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.delete(
  '/api/messaging/conversations/:id',
  requireAuth,
  requireActiveUser,
  requirePermission('canDeleteMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const ok = await deleteConversationById(String(req.params.id));
      if (!ok) throw new AppHttpError(404, 'المحادثة غير موجودة.');
      realtimeHub.broadcast({ type: 'messages:changed', timestamp: new Date().toISOString() });
      res.json({ ok: true });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/messaging/conversations/:id/send',
  requireAuth,
  requireActiveUser,
  requirePermission('canReplyMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const convId = String(req.params.id);
      const parsed = z
        .object({
          clientSendId: z.string().trim().min(6).max(120),
          body: z.string().max(4000).default(''),
          imageAssetId: z.string().trim().max(80).nullable().optional(),
        })
        .parse(req.body);

      if (!parsed.body.trim() && !parsed.imageAssetId) {
        throw new AppHttpError(400, 'اكتب رسالة أو اختر صورة قبل الإرسال.');
      }

      const conv = await getConversationById(convId);
      if (!conv) throw new AppHttpError(404, 'المحادثة غير موجودة.');

      const attachments = parsed.imageAssetId
        ? [
            {
              id: `att_${parsed.clientSendId}`,
              mediaAssetId: parsed.imageAssetId,
              remoteUrl: null,
              mimeType: 'image/jpeg',
              fileName: 'image.jpg',
              type: 'image' as const,
            },
          ]
        : [];

      const pending = await createOutboundMessagePending({
        conversationId: convId,
        clientSendId: parsed.clientSendId,
        channel: conv.channel,
        messageType: parsed.imageAssetId ? 'image' : 'text',
        body: parsed.body.trim(),
        attachments,
        user: req.appUser!,
      });

      if (pending.duplicate) {
        res.status(200).json({ message: pending.message, duplicate: true });
        return;
      }

      const appBase = (process.env.APP_URL || '').replace(/\/+$/, '');
      const imagePublicUrl =
        parsed.imageAssetId && appBase
          ? `${appBase}/api/media/${encodeURIComponent(parsed.imageAssetId)}`
          : null;

      const sendResult = await sendManualMetaMessage({
        conversation: conv,
        text: parsed.body.trim(),
        imagePublicUrl,
      });

      const finalMsg = await finalizeOutboundMessage(pending.message.id, sendResult);
      realtimeHub.broadcast({ type: 'messages:changed', conversationId: convId, timestamp: new Date().toISOString() });
      res.status(sendResult.ok ? 201 : 502).json({
        message: finalMsg,
        error: sendResult.ok ? undefined : sendResult.error,
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/messaging/messages/:id/retry',
  requireAuth,
  requireActiveUser,
  requirePermission('canReplyMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const msg = await getMessageById(String(req.params.id));
      if (!msg || msg.direction !== 'outbound' || msg.status !== 'failed') {
        throw new AppHttpError(400, 'لا يمكن إعادة إرسال هذه الرسالة.');
      }
      const conv = await getConversationById(msg.conversationId);
      if (!conv) throw new AppHttpError(404, 'المحادثة غير موجودة.');

      const appBase = (process.env.APP_URL || '').replace(/\/+$/, '');
      const imgId = msg.attachments[0]?.mediaAssetId || null;
      const imagePublicUrl = imgId && appBase ? `${appBase}/api/media/${encodeURIComponent(imgId)}` : null;

      const sendResult = await sendManualMetaMessage({
        conversation: conv,
        text: msg.body,
        imagePublicUrl,
      });
      const finalMsg = await finalizeOutboundMessage(msg.id, sendResult);
      realtimeHub.broadcast({ type: 'messages:changed', conversationId: conv.id, timestamp: new Date().toISOString() });
      res.status(sendResult.ok ? 200 : 502).json({
        message: finalMsg,
        error: sendResult.ok ? undefined : sendResult.error,
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/messaging/conversations/:id/notes',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z.object({ content: z.string().trim().min(1, 'اكتب نص الملاحظة').max(1500) }).parse(req.body);
      const conv = await getConversationById(String(req.params.id));
      if (!conv) throw new AppHttpError(404, 'المحادثة غير موجودة.');
      const note = await addConversationNote(conv.id, parsed.content, req.appUser!);
      realtimeHub.broadcast({ type: 'messages:changed', conversationId: conv.id, timestamp: new Date().toISOString() });
      res.status(201).json({ note });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// Quick Replies (manual templates only — insert into input box, never auto-send)
app.get('/api/messaging/quick-replies', requireAuth, requireActiveUser, async (_req: AuthRequest, res: Response) => {
  try {
    const items = await listQuickReplies();
    res.json({ quickReplies: items });
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/messaging/quick-replies', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        title: z.string().trim().min(1).max(80),
        category: z.string().trim().max(40).default('عام'),
        body: z.string().trim().min(1).max(2000),
      })
      .parse(req.body);
    const created = await createQuickReply(parsed, req.appUser!);
    res.status(201).json({ quickReply: created });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch('/api/messaging/quick-replies/:id', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        title: z.string().trim().min(1).max(80).optional(),
        category: z.string().trim().max(40).optional(),
        body: z.string().trim().min(1).max(2000).optional(),
      })
      .parse(req.body);
    const updated = await updateQuickReply(String(req.params.id), parsed);
    if (!updated) throw new AppHttpError(404, 'الرد الجاهز غير موجود.');
    res.json({ quickReply: updated });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete('/api/messaging/quick-replies/:id', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    await deleteQuickReply(String(req.params.id));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Official Meta Instagram OAuth 2.0 Login Flow (Popup-based, iframe-safe)
// ---------------------------------------------------------------------------

const OAUTH_STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

app.get(
  '/api/messaging/instagram/oauth/url',
  requireAuth,
  requireActiveUser,
  requireAdmin,
  (req: AuthRequest, res: Response) => {
    const appId = getMetaAppId();
    const appSecret = getMetaAppSecret();
    const appUrl = getAppUrl();
    if (!appId || !appSecret) {
      res.status(400).json({
        error:
          'لم يتم ضبط META_APP_ID و META_APP_SECRET في إعدادات الخادم (Settings > Secrets) بعد. أضفهما ثم أعد المحاولة.',
      });
      return;
    }
    if (!appUrl) {
      res.status(400).json({
        error: 'رابط التطبيق العام (APP_URL) غير متوفر حالياً. أعد نشر التطبيق ثم حاول مرة أخرى.',
      });
      return;
    }

    const { state, nonce } = createInstagramOAuthState(
      req.appUser!.id,
      req.appUser!.displayName
    );
    res.cookie(OAUTH_STATE_COOKIE_NAME, nonce, {
      ...OAUTH_STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });
    res.json({ url: buildInstagramAuthorizeUrl(state) });
  }
);

// Register BOTH with and without trailing slash per OAuth proxy safety rules
app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
  const errorParam =
    typeof req.query['error_description'] === 'string'
      ? req.query['error_description']
      : typeof req.query['error'] === 'string'
      ? req.query['error']
      : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const cookies = parseCookieHeader(req.headers.cookie);
  const stateNonce = cookies[OAUTH_STATE_COOKIE_NAME];

  res.clearCookie(OAUTH_STATE_COOKIE_NAME, OAUTH_STATE_COOKIE_OPTIONS);

  if (errorParam) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml('error', `تم رفض أو إلغاء تسجيل الدخول من Meta: ${errorParam}`));
    return;
  }

  const consumed = consumeInstagramOAuthState(state, stateNonce);
  if (!code || !consumed.valid) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          'error',
          'تعذر التحقق من أمان جلسة الربط (State غير صالح أو منتهي الصلاحية). يرجى المحاولة مرة أخرى.'
        )
      );
    return;
  }

  try {
    const result = await exchangeInstagramOAuthCode({
      code,
      adminUserId: consumed.adminUserId,
      adminUserName: consumed.adminUserName,
    });

    if (result.status === 'connected') {
      realtimeHub.broadcast({ type: 'messages:changed', timestamp: new Date().toISOString() });
      res.status(200).type('html').send(renderOAuthCallbackHtml('success'));
      return;
    }

    if (result.status === 'select_account') {
      res.status(200).type('html').send(renderOAuthCallbackHtml('select_account'));
      return;
    }

    res.status(400).type('html').send(renderOAuthCallbackHtml('error', result.error));
  } catch (err) {
    console.error('Instagram OAuth callback error:', err);
    // Avoid 502/503/504 (intercepted by AI Studio Nginx warmup page)
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml('error', 'حدث خطأ غير متوقع أثناء استكمال الربط مع إنستغرام.'));
  }
});

app.post(
  '/api/messaging/instagram/oauth/select-account',
  requireAuth,
  requireActiveUser,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z.object({ igAccountId: z.string().trim().min(1).max(80) }).parse(req.body);
      const selected = await selectPendingInstagramAccount(req.appUser!.id, parsed.igAccountId);
      const baseUrl =
        getAppUrl() ||
        `${req.get('x-forwarded-proto') || req.protocol || 'https'}://${req.get('x-forwarded-host') || req.get('host') || ''}`;
      const [status, errors] = await Promise.all([
        buildMetaConnectionStatus(baseUrl, req.appUser!.id),
        listMetaErrorLogs(25),
      ]);
      if (!selected.ok) {
        res.status(400).json({ ok: false, error: selected.error, status, errors });
        return;
      }
      realtimeHub.broadcast({ type: 'messages:changed', timestamp: new Date().toISOString() });
      res.json({ ...selected, status, errors });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// Meta Integration Settings & Diagnostics (Admin only — ZERO secrets returned)
app.get('/api/messaging/meta-status', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const host = req.get('x-forwarded-host') || req.get('host') || '';
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const baseUrl = (getAppUrl() || (host ? `${proto}://${host}` : '')).trim();
    const [status, errors] = await Promise.all([
      buildMetaConnectionStatus(baseUrl, req.appUser!.id),
      listMetaErrorLogs(25),
    ]);
    res.json({ status, errors });
  } catch (error) {
    handleError(res, error);
  }
});

// Lightweight connection summary visible to all staff who can view Messages (ZERO secrets)
app.get(
  '/api/messaging/connection-summary',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewMessages'),
  async (req: AuthRequest, res: Response) => {
    try {
      const status = await buildMetaConnectionStatus(getAppUrl());
      res.json({
        instagramConnected: status.instagramConnected,
        instagramHandle: status.instagramHandle,
        instagramAvatarUrl: status.instagramAvatarUrl,
        instagramWebhookSubscribed: status.instagramWebhookSubscribed,
        oauthConfigured: status.oauthConfigured,
        lastWebhookAt: status.lastWebhookAt,
        missingCount: status.missingRequirements.filter((r) => r.required && !r.configured).length,
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post('/api/messaging/meta-test', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const result = await testMetaConnection();
    const host = req.get('x-forwarded-host') || req.get('host') || '';
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const baseUrl = (getAppUrl() || (host ? `${proto}://${host}` : '')).trim();
    const [status, errors] = await Promise.all([
      buildMetaConnectionStatus(baseUrl, req.appUser!.id),
      listMetaErrorLogs(25),
    ]);
    realtimeHub.broadcast({ type: 'messages:changed', timestamp: new Date().toISOString() });
    res.json({ ...result, status, errors });
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/messaging/meta-disconnect', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z.object({ channel: z.enum(['instagram', 'whatsapp', 'all']) }).parse(req.body);
    if (parsed.channel === 'instagram' || parsed.channel === 'all') {
      await disconnectInstagramOAuth();
    }
    if (parsed.channel === 'whatsapp' || parsed.channel === 'all') {
      await updateMetaSettingsRow({ whatsappEnabled: false, whatsappDisplayPhone: '' });
    }
    realtimeHub.broadcast({ type: 'messages:changed', timestamp: new Date().toISOString() });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// AI Warehouse Assistant (Read-Only, RBAC-aware, Iraqi Arabic + Fusha)
// ---------------------------------------------------------------------------

app.post(
  '/api/ai/assistant',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          question: z.string().trim().min(1, 'اكتب سؤالك أولاً').max(1500),
          history: z
            .array(
              z.object({
                role: z.enum(['user', 'assistant']),
                text: z.string().max(1200),
              })
            )
            .max(10)
            .default([]),
        })
        .parse(req.body);

      const [allProducts, salesStats, settings] = await Promise.all([
        listProducts(),
        getProductSalesStatsMap(),
        getSettings(),
      ]);

      const result = await runWarehouseAssistant({
        question: parsed.question,
        history: parsed.history,
        products: allProducts,
        salesStats,
        settings,
        user: req.appUser!,
      });
      res.json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذر الاتصال بمساعد المخزن.';
      if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(503).json({
          error: 'يرجى التحقق من مفتاح الذكاء الاصطناعي في Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'تم الوصول لحد الاستخدام المؤقت للذكاء الاصطناعي، حاول بعد لحظات.',
        });
        return;
      }
      handleError(res, error, 'تعذر الاتصال بمساعد المخزن.');
    }
  }
);

// ---------------------------------------------------------------------------
// AI Marketing Content Studio & Saved Product Posts
// ---------------------------------------------------------------------------

app.post(
  '/api/ai/marketing-generate',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          productIds: z.array(z.string().trim().min(1).max(64)).min(1, 'اختر منتجاً واحداً على الأقل').max(12),
          postType: z.enum([
            'instagram_caption',
            'story_text',
            'product_specs',
            'available_ad',
            'last_pieces_ad',
            'new_arrival_ad',
            'whatsapp_message',
            'sponsored_ad',
          ]),
          dialect: z.enum(['iraqi', 'fusha']).default('iraqi'),
          length: z.enum(['short', 'medium', 'detailed']).default('medium'),
          useEmoji: z.boolean().default(true),
          variationsCount: z.number().int().min(1).max(3).default(2),
          customHint: z.string().max(300).optional(),
        })
        .parse(req.body);

      const [selectedProducts, settings] = await Promise.all([
        getProductsByIds(parsed.productIds),
        getSettings(),
      ]);
      if (selectedProducts.length === 0) {
        res.status(404).json({ error: 'المنتجات المحددة غير موجودة.' });
        return;
      }

      const variations = await generateMarketingPosts({
        products: selectedProducts,
        settings,
        postType: parsed.postType,
        dialect: parsed.dialect,
        length: parsed.length,
        useEmoji: parsed.useEmoji,
        variationsCount: parsed.variationsCount,
        customHint: parsed.customHint,
      });
      res.json({ variations });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذر توليد المحتوى التسويقي.';
      if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(503).json({
          error: 'يرجى التحقق من مفتاح الذكاء الاصطناعي في Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'تم الوصول لحد الاستخدام المؤقت للذكاء الاصطناعي، حاول بعد لحظات.',
        });
        return;
      }
      handleError(res, error, 'تعذر توليد المحتوى التسويقي.');
    }
  }
);

app.get(
  '/api/marketing-posts',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const productId = typeof req.query.productId === 'string' && req.query.productId ? req.query.productId : undefined;
      const posts = await listMarketingPosts(productId);
      res.json({ posts });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post(
  '/api/marketing-posts',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          productId: z.string().trim().min(1).max(64),
          productIds: z.array(z.string().max(64)).max(12).default([]),
          postType: z.enum([
            'instagram_caption',
            'story_text',
            'product_specs',
            'available_ad',
            'last_pieces_ad',
            'new_arrival_ad',
            'whatsapp_message',
            'sponsored_ad',
          ]),
          dialect: z.enum(['iraqi', 'fusha']).default('iraqi'),
          length: z.enum(['short', 'medium', 'detailed']).default('medium'),
          useEmoji: z.boolean().default(true),
          content: z.string().trim().min(1, 'النص فارغ').max(6000),
        })
        .parse(req.body);
      const saved = await saveMarketingPost(parsed, req.appUser!);
      realtimeHub.broadcast({ type: 'marketing:changed', productId: parsed.productId, timestamp: new Date().toISOString() });
      res.status(201).json({ post: saved });
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.delete(
  '/api/marketing-posts/:id',
  requireAuth,
  requireActiveUser,
  requirePermission('canViewProducts'),
  async (req: AuthRequest, res: Response) => {
    try {
      await deleteMarketingPost(String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// ---------------------------------------------------------------------------
// Backup, Restore & Excel Import
// ---------------------------------------------------------------------------

app.get(
  '/api/backup/export',
  requireAuth,
  requireActiveUser,
  requirePermission('canExportReports'),
  async (_req, res) => {
    try {
      const backup = await exportFullBackup();
      res.setHeader('Content-Disposition', 'attachment; filename="makhzani-backup.json"');
      res.json(backup);
    } catch (error) {
      handleError(res, error);
    }
  }
);

app.post('/api/backup/restore', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        settings: z
          .object({
            storeName: z.string().max(120).optional(),
            currencyLabel: z.string().max(20).optional(),
            defaultLowStockThreshold: z.number().int().min(0).optional(),
            autoApproveNewUsers: z.boolean().optional(),
          })
          .optional(),
        products: z.array(z.record(z.string(), z.unknown())).max(5000).optional(),
        nodes: z.array(z.record(z.string(), z.unknown())).max(25000).optional(),
      })
      .parse(req.body);

    const result = await restoreBackupData(parsed, req.appUser!);
    realtimeHub.broadcast({
      type: 'bulk:changed',
      log: result.log,
      timestamp: new Date().toISOString(),
    });
    publicCatalogEvents.notifyChange();
    res.json(result);
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/import/excel', requireAuth, requireActiveUser, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        rows: z
          .array(
            z.object({
              code: z.string().max(64).optional(),
              name: z.string().trim().min(1).max(200),
              category: z.string().max(120).optional(),
              salePrice: z.number().min(0).optional(),
              purchasePrice: z.number().min(0).optional(),
              baseStock: z.number().int().min(0).optional(),
              notes: z.string().max(2000).optional(),
              specs: z.array(specSchema).max(50).optional(),
              branchPath: z.string().max(500).optional(),
              branchQuantity: z.number().int().min(0).optional(),
            })
          )
          .min(1)
          .max(5000),
      })
      .parse(req.body);

    const result = await importProductsBatch(
      parsed.rows.map((r) => ({
        ...r,
        specs: r.specs?.map((s) => ({ id: s.id ?? '', key: s.key, value: s.value })),
      })),
      req.appUser!
    );
    realtimeHub.broadcast({
      type: 'bulk:changed',
      log: result.log,
      timestamp: new Date().toISOString(),
    });
    publicCatalogEvents.notifyChange();
    res.json(result);
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Story Designer: Templates & Saved Designs
// ---------------------------------------------------------------------------

const storyColorSchema = z.string().trim().min(1).max(40);
const storyFontSchema = z.enum([
  'Cairo',
  'Tajawal',
  'Aref Ruqaa',
  'Amiri',
  'Almarai',
  'Changa',
  'Reem Kufi',
]);
const storyStickerKindSchema = z.enum([
  'hanger',
  'dress',
  'shirt',
  'onesie',
  'bow',
  'heart',
  'hearts_cluster',
  'star',
  'sparkle_star',
  'cloud',
  'crown',
  'flower',
  'ribbon',
  'frame_arch',
  'dots_pattern',
]);
const storyRoleSchema = z
  .enum([
    'brand_title',
    'product_name',
    'product_price',
    'product_image',
    'stock_list',
    'badge',
    'subtitle',
    'footer',
    'review_text',
    'logo',
    'custom',
  ])
  .optional();

const storyBaseSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().max(120),
  x: z.number().finite().min(-2000).max(3080),
  y: z.number().finite().min(-2000).max(3920),
  width: z.number().finite().min(20).max(3000),
  height: z.number().finite().min(20).max(3000),
  rotation: z.number().finite().min(-360).max(360),
  opacity: z.number().finite().min(0).max(1),
  visible: z.boolean(),
  locked: z.boolean(),
  zIndex: z.number().int().min(-1000).max(10000),
  role: storyRoleSchema,
});

const storyUuidOrNull = z
  .string()
  .regex(/^[a-fA-F0-9-]{8,64}$/)
  .nullable();

const storyElementSchema = z.discriminatedUnion('type', [
  storyBaseSchema.extend({
    type: z.literal('text'),
    text: z.string().max(1000),
    fontFamily: storyFontSchema,
    fontSize: z.number().finite().min(12).max(260),
    fontWeight: z.enum(['400', '600', '700', '800']),
    color: storyColorSchema,
    align: z.enum(['center', 'right', 'left']),
    lineHeight: z.number().finite().min(0.8).max(2.6),
    bgColor: storyColorSchema.nullable(),
    bgPadding: z.number().finite().min(0).max(120),
    bgRadius: z.number().finite().min(0).max(200),
    borderColor: storyColorSchema.nullable(),
    borderWidth: z.number().finite().min(0).max(24),
    shadow: z.boolean(),
  }),
  storyBaseSchema.extend({
    type: z.literal('stock_list'),
    title: z.string().max(120),
    items: z
      .array(
        z.object({
          label: z.string().max(200),
          quantity: z.number().int().min(0).max(1_000_000),
        })
      )
      .max(60),
    showQuantities: z.boolean(),
    fontFamily: storyFontSchema,
    fontSize: z.number().finite().min(16).max(80),
    textColor: storyColorSchema,
    qtyColor: storyColorSchema,
    bgColor: storyColorSchema,
    borderColor: storyColorSchema,
    borderRadius: z.number().finite().min(0).max(100),
    maxItems: z.number().int().min(1).max(30),
  }),
  storyBaseSchema.extend({
    type: z.enum(['image', 'logo']),
    imageId: storyUuidOrNull,
    shape: z.enum(['rect', 'rounded', 'arch', 'circle', 'polaroid']),
    borderRadius: z.number().finite().min(0).max(400),
    borderColor: storyColorSchema,
    borderWidth: z.number().finite().min(0).max(40),
    shadow: z.boolean(),
    crop: z.object({
      x: z.number().finite().min(0).max(0.95),
      y: z.number().finite().min(0).max(0.95),
      w: z.number().finite().min(0.05).max(1),
      h: z.number().finite().min(0.05).max(1),
    }),
    fit: z.enum(['cover', 'contain']),
  }),
  storyBaseSchema.extend({
    type: z.literal('sticker'),
    kind: storyStickerKindSchema,
    color: storyColorSchema,
    secondaryColor: storyColorSchema,
    flipX: z.boolean().optional(),
  }),
]);

const storyDocSchema = z.object({
  version: z.literal(1),
  width: z.literal(1080),
  height: z.literal(1920),
  brandName: z.string().max(120),
  background: z.object({
    type: z.enum(['solid', 'gradient']),
    color1: storyColorSchema,
    color2: storyColorSchema,
    gradientAngle: z.number().finite().min(0).max(360),
    showFrame: z.boolean(),
    frameInset: z.number().finite().min(0).max(200),
    frameRadius: z.number().finite().min(0).max(300),
    frameColor: storyColorSchema,
    frameWidth: z.number().finite().min(0).max(24),
  }),
  elements: z.array(storyElementSchema).max(80),
});

const storyCategorySchema = z.enum([
  'new_arrival',
  'price',
  'last_pieces',
  'available',
  'sold_out',
  'reviews',
  'general',
  'custom',
]);

app.get('/api/story-templates', requireAuth, requireActiveUser, async (_req: AuthRequest, res: Response) => {
  try {
    const templates = await listStoryTemplates();
    res.json({ templates });
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/story-templates', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        name: z.string().trim().min(1, 'اسم القالب مطلوب').max(120),
        category: storyCategorySchema.default('custom'),
        previewImageId: storyUuidOrNull.optional(),
        doc: storyDocSchema,
      })
      .parse(req.body);
    const template = await createStoryTemplate(parsed, req.appUser!);
    realtimeHub.broadcast({ type: 'story:changed', timestamp: new Date().toISOString() });
    res.status(201).json({ template });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete('/api/story-templates/:id', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    await deleteStoryTemplate(String(req.params.id), req.appUser!);
    realtimeHub.broadcast({ type: 'story:changed', timestamp: new Date().toISOString() });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

app.get('/api/story-designs', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    const productId = typeof req.query.productId === 'string' && req.query.productId ? req.query.productId : undefined;
    const designs = await listStoryDesigns(productId);
    res.json({ designs });
  } catch (error) {
    handleError(res, error);
  }
});

app.post('/api/story-designs', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        name: z.string().trim().min(1, 'اسم التصميم مطلوب').max(160),
        productId: z.string().max(64).nullable().optional(),
        templateKey: z.string().max(64).optional(),
        previewImageId: storyUuidOrNull.optional(),
        doc: storyDocSchema,
      })
      .parse(req.body);
    const design = await createStoryDesign(parsed, req.appUser!);
    realtimeHub.broadcast({ type: 'story:changed', timestamp: new Date().toISOString() });
    res.status(201).json({ design });
  } catch (error) {
    handleError(res, error);
  }
});

app.patch('/api/story-designs/:id', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(160).optional(),
        previewImageId: storyUuidOrNull.optional(),
        doc: storyDocSchema.optional(),
      })
      .parse(req.body);
    const design = await updateStoryDesign(String(req.params.id), parsed, req.appUser!);
    realtimeHub.broadcast({ type: 'story:changed', timestamp: new Date().toISOString() });
    res.json({ design });
  } catch (error) {
    handleError(res, error);
  }
});

app.delete('/api/story-designs/:id', requireAuth, requireActiveUser, async (req: AuthRequest, res: Response) => {
  try {
    await deleteStoryDesign(String(req.params.id), req.appUser!);
    realtimeHub.broadcast({ type: 'story:changed', timestamp: new Date().toISOString() });
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error);
  }
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Hosting
// ---------------------------------------------------------------------------

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const httpServer = http.createServer(app);
  realtimeHub.attach(httpServer);

  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // Vite 8 still injects /@vite/client (which opens a WebSocket on port 24678)
    // even when server.hmr and server.ws are false in middleware mode.
    // Serve a WebSocket-free /@vite/client implementing all 5 public exports
    // so CSS injection and React Refresh keep working without console errors.
    const noWsViteClient = `
const sheetsMap = new Map();
const noop = () => {};

export class ErrorOverlay extends HTMLElement {
  constructor(err) {
    super();
    this.err = err;
  }
}

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function injectQuery(url, queryToInject) {
  if (typeof url !== 'string' || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}

export function createHotContext() {
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
`;
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(noWsViteClient);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Makhzani server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
