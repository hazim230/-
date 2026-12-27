import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type {
  AdminNotificationPrefs,
  CustomSpec,
  ShortcutPrefs,
  StockResetSnapshot,
  UserPermissions,
} from '../shared/types.ts';
import type { StoryDesignDoc } from '../shared/storyTypes.ts';
import type { OrderItemSnapshot } from '../shared/orderTypes.ts';
import type { MessageAttachment } from '../shared/messagingTypes.ts';

export const appSettings = pgTable('app_settings', {
  id: integer('id').primaryKey().default(1),
  storeName: text('store_name').notNull().default('مخزني'),
  currencyLabel: text('currency_label').notNull().default(''),
  defaultLowStockThreshold: integer('default_low_stock_threshold').notNull().default(5),
  staleDaysThreshold: integer('stale_days_threshold').notNull().default(30),
  storeWhatsappPhone: text('store_whatsapp_phone').notNull().default(''),
  deliveryPolicyText: text('delivery_policy_text')
    .notNull()
    .default('توصيل متوفر لجميع محافظات العراق مع إمكانية الفحص قبل الاستلام.'),
  autoApproveNewUsers: boolean('auto_approve_new_users').notNull().default(true),
  nextProductSeq: integer('next_product_seq').notNull().default(1),
  nextOrderSeq: integer('next_order_seq').notNull().default(1001),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull().default('employee'),
    isActive: boolean('is_active').notNull().default(true),
    permissions: jsonb('permissions').$type<UserPermissions>().notNull(),
    avatarUrl: text('avatar_url'),
    themeMode: text('theme_mode').notNull().default('light'),
    shortcutPrefs: jsonb('shortcut_prefs')
      .$type<ShortcutPrefs>()
      .notNull()
      .default({ pinned: [], order: [] }),
    notificationPrefs: jsonb('notification_prefs')
      .$type<AdminNotificationPrefs>()
      .notNull()
      .default({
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
      }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    lastSeenAt: timestamp('last_seen_at').defaultNow(),
  },
  (table) => [index('users_email_idx').on(table.email)]
);

export const mediaAssets = pgTable('media_assets', {
  id: text('id').primaryKey(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable(
  'products',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    category: text('category').notNull().default(''),
    imageId: text('image_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    salePrice: doublePrecision('sale_price').notNull().default(0),
    purchasePrice: doublePrecision('purchase_price').notNull().default(0),
    specs: jsonb('specs').$type<CustomSpec[]>().notNull().default([]),
    notes: text('notes').notNull().default(''),
    lowStockThreshold: integer('low_stock_threshold'),
    baseStock: integer('base_stock').notNull().default(0),
    version: integer('version').notNull().default(1),
    createdByName: text('created_by_name').notNull().default(''),
    updatedByName: text('updated_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('products_category_idx').on(table.category),
    index('products_name_idx').on(table.name),
    check('products_base_stock_non_negative', sql`${table.baseStock} >= 0`),
    check('products_sale_price_non_negative', sql`${table.salePrice} >= 0`),
    check('products_purchase_price_non_negative', sql`${table.purchasePrice} >= 0`),
  ]
);

export const productNodes = pgTable(
  'product_nodes',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    imageId: text('image_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    quantity: integer('quantity').notNull().default(0),
    specs: jsonb('specs').$type<CustomSpec[]>().notNull().default([]),
    sortOrder: integer('sort_order').notNull().default(0),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('product_nodes_product_id_idx').on(table.productId),
    index('product_nodes_parent_id_idx').on(table.parentId),
    check('product_nodes_quantity_non_negative', sql`${table.quantity} >= 0`),
  ]
);

export const inventoryLogs = pgTable(
  'inventory_logs',
  {
    id: serial('id').primaryKey(),
    productId: text('product_id'),
    productName: text('product_name').notNull(),
    productCode: text('product_code').notNull().default(''),
    nodeId: text('node_id'),
    branchPath: text('branch_path').notNull().default(''),
    operationType: text('operation_type').notNull(),
    quantityBefore: integer('quantity_before'),
    quantityAfter: integer('quantity_after'),
    delta: integer('delta'),
    note: text('note').notNull().default(''),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    employeeName: text('employee_name').notNull(),
    employeeEmail: text('employee_email').notNull().default(''),
    restoreSnapshot: jsonb('restore_snapshot').$type<StockResetSnapshot | null>(),
    restoredAt: timestamp('restored_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('inventory_logs_created_at_idx').on(table.createdAt),
    index('inventory_logs_product_id_idx').on(table.productId),
    index('inventory_logs_operation_type_idx').on(table.operationType),
  ]
);

export const storyTemplates = pgTable(
  'story_templates',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    category: text('category').notNull().default('custom'),
    previewImageId: text('preview_image_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    docJson: jsonb('doc_json').$type<StoryDesignDoc>().notNull(),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('story_templates_category_idx').on(table.category)]
);

export const storyDesigns = pgTable(
  'story_designs',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    productId: text('product_id').references(() => products.id, { onDelete: 'set null' }),
    templateKey: text('template_key').notNull().default(''),
    previewImageId: text('preview_image_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    docJson: jsonb('doc_json').$type<StoryDesignDoc>().notNull(),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('story_designs_product_id_idx').on(table.productId),
    index('story_designs_updated_at_idx').on(table.updatedAt),
  ]
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    clientRequestId: text('client_request_id').notNull().unique(),
    orderNumber: text('order_number').notNull().unique(),
    status: text('status').notNull().default('confirmed'),
    orderSource: text('order_source').notNull().default('direct'),
    orderSourceOther: text('order_source_other').notNull().default(''),
    customerName: text('customer_name').notNull().default(''),
    customerPhone: text('customer_phone').notNull().default(''),
    customerPhone2: text('customer_phone_2').notNull().default(''),
    governorate: text('governorate').notNull().default(''),
    area: text('area').notNull().default(''),
    address: text('address').notNull().default(''),
    notes: text('notes').notNull().default(''),
    items: jsonb('items').$type<OrderItemSnapshot[]>().notNull().default([]),
    subtotal: doublePrecision('subtotal').notNull().default(0),
    discount: doublePrecision('discount').notNull().default(0),
    deliveryFee: doublePrecision('delivery_fee').notNull().default(5000),
    paymentMethod: text('payment_method').notNull().default('cod'),
    totalAmount: doublePrecision('total_amount').notNull().default(0),
    stockDeducted: boolean('stock_deducted').notNull().default(true),
    stockRestoredAt: timestamp('stock_restored_at'),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull().default(''),
    createdByEmail: text('created_by_email').notNull().default(''),
    cancelledByUserId: integer('cancelled_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    cancelledByName: text('cancelled_by_name'),
    cancelledAt: timestamp('cancelled_at'),
    conversationId: text('conversation_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('orders_created_at_idx').on(table.createdAt),
    index('orders_status_idx').on(table.status),
    index('orders_source_idx').on(table.orderSource),
    index('orders_phone_idx').on(table.customerPhone),
    index('orders_order_number_idx').on(table.orderNumber),
    check('orders_subtotal_non_negative', sql`${table.subtotal} >= 0`),
    check('orders_discount_non_negative', sql`${table.discount} >= 0`),
    check('orders_delivery_fee_non_negative', sql`${table.deliveryFee} >= 0`),
    check('orders_total_non_negative', sql`${table.totalAmount} >= 0`),
  ]
);

export const catalogs = pgTable(
  'catalogs',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    storeName: text('store_name').notNull().default('ايليا للالبسة التركية'),
    logoImageId: text('logo_image_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    primaryColor: text('primary_color').notNull().default('#8F485E'),
    accentColor: text('accent_color').notNull().default('#F6DDE3'),
    whatsappPhone: text('whatsapp_phone').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    outOfStockMode: text('out_of_stock_mode').notNull().default('show_sold_out'),
    lastPiecesThreshold: integer('last_pieces_threshold').notNull().default(3),
    includeAllProducts: boolean('include_all_products').notNull().default(true),
    autoIncludeNewProducts: boolean('auto_include_new_products').notNull().default(true),
    selectedProductIds: jsonb('selected_product_ids').$type<string[]>().notNull().default([]),
    hiddenProductIds: jsonb('hidden_product_ids').$type<string[]>().notNull().default([]),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('catalogs_slug_idx').on(table.slug),
    index('catalogs_active_idx').on(table.isActive),
    check('catalogs_last_pieces_non_negative', sql`${table.lastPiecesThreshold} >= 0`),
  ]
);

export const marketingPosts = pgTable(
  'marketing_posts',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    productIds: jsonb('product_ids').$type<string[]>().notNull().default([]),
    postType: text('post_type').notNull(),
    dialect: text('dialect').notNull().default('iraqi'),
    length: text('length').notNull().default('medium'),
    useEmoji: boolean('use_emoji').notNull().default(true),
    content: text('content').notNull(),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('marketing_posts_product_id_idx').on(table.productId),
    index('marketing_posts_created_at_idx').on(table.createdAt),
  ]
);

// ---------------------------------------------------------------------------
// Meta Messaging System (Instagram Messaging API + WhatsApp Cloud API)
// Manual replies only — zero AI auto-reply
// ---------------------------------------------------------------------------

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    channel: text('channel').notNull(), // 'instagram' | 'whatsapp'
    externalConversationId: text('external_conversation_id').notNull(),
    customerExternalId: text('customer_external_id').notNull(),
    customerName: text('customer_name').notNull().default('زبون'),
    customerUsername: text('customer_username').notNull().default(''),
    customerPhone: text('customer_phone').notNull().default(''),
    customerAvatarUrl: text('customer_avatar_url'),
    status: text('status').notNull().default('open'), // 'open' | 'pending_order' | 'completed' | 'archived'
    assignedUserId: integer('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
    assignedUserName: text('assigned_user_name').notNull().default(''),
    activeOrderId: text('active_order_id').references(() => orders.id, { onDelete: 'set null' }),
    activeOrderNumber: text('active_order_number'),
    activeOrderStatus: text('active_order_status'),
    lastMessageText: text('last_message_text').notNull().default(''),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    lastInboundAt: timestamp('last_inbound_at'),
    unreadCount: integer('unread_count').notNull().default(0),
    isPinned: boolean('is_pinned').notNull().default(false),
    isMuted: boolean('is_muted').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('conversations_channel_idx').on(table.channel),
    index('conversations_status_idx').on(table.status),
    index('conversations_last_msg_idx').on(table.lastMessageAt),
    index('conversations_ext_unique_idx').on(table.channel, table.externalConversationId),
  ]
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    externalMessageId: text('external_message_id').unique(),
    clientSendId: text('client_send_id').unique(),
    channel: text('channel').notNull(),
    direction: text('direction').notNull(), // 'inbound' | 'outbound'
    messageType: text('message_type').notNull().default('text'),
    body: text('body').notNull().default(''),
    attachments: jsonb('attachments').$type<MessageAttachment[]>().notNull().default([]),
    status: text('status').notNull().default('sent'), // 'pending' | 'sent' | 'delivered' | 'read' | 'failed'
    errorMessage: text('error_message'),
    sentByUserId: integer('sent_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    sentByName: text('sent_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_conversation_id_idx').on(table.conversationId),
    index('messages_created_at_idx').on(table.createdAt),
  ]
);

export const conversationNotes = pgTable(
  'conversation_notes',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('conversation_notes_conv_idx').on(table.conversationId)]
);

export const quickReplies = pgTable(
  'quick_replies',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    category: text('category').notNull().default('عام'),
    body: text('body').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('quick_replies_sort_idx').on(table.sortOrder)]
);

export const metaSettings = pgTable('meta_settings', {
  id: integer('id').primaryKey().default(1),
  instagramEnabled: boolean('instagram_enabled').notNull().default(false),
  instagramConnectionSource: text('instagram_connection_source').notNull().default('none'), // 'none' | 'oauth' | 'env'
  instagramAccountId: text('instagram_account_id').notNull().default(''),
  instagramPageId: text('instagram_page_id').notNull().default(''),
  instagramPageName: text('instagram_page_name').notNull().default(''),
  instagramHandle: text('instagram_handle').notNull().default(''),
  instagramAvatarUrl: text('instagram_avatar_url'),
  instagramTokenEncrypted: text('instagram_token_encrypted'),
  instagramTokenExpiresAt: timestamp('instagram_token_expires_at'),
  instagramScopes: text('instagram_scopes').notNull().default(''),
  instagramWebhookSubscribed: boolean('instagram_webhook_subscribed').notNull().default(false),
  instagramConnectedByUserId: integer('instagram_connected_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  instagramConnectedByName: text('instagram_connected_by_name').notNull().default(''),
  instagramConnectedAt: timestamp('instagram_connected_at'),
  instagramDisconnectedManually: boolean('instagram_disconnected_manually').notNull().default(false),
  whatsappEnabled: boolean('whatsapp_enabled').notNull().default(false),
  whatsappDisplayPhone: text('whatsapp_display_phone').notNull().default(''),
  lastWebhookAt: timestamp('last_webhook_at'),
  lastTestAt: timestamp('last_test_at'),
  lastTestResult: text('last_test_result'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const metaErrorLogs = pgTable(
  'meta_error_logs',
  {
    id: serial('id').primaryKey(),
    channel: text('channel').notNull().default('meta'),
    context: text('context').notNull().default(''),
    message: text('message').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('meta_error_logs_created_idx').on(table.createdAt)]
);

export const adminNotifications = pgTable(
  'admin_notifications',
  {
    id: serial('id').primaryKey(),
    category: text('category').notNull().default('system'), // 'products' | 'stock' | 'orders' | 'customers' | 'prices' | 'settings' | 'users' | 'system'
    actionType: text('action_type').notNull().default('action'),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: text('actor_name').notNull().default('مستخدم'),
    actorRole: text('actor_role').notNull().default('employee'),
    title: text('title').notNull(),
    details: text('details').notNull().default(''),
    entityType: text('entity_type').notNull().default('system'), // 'product' | 'order' | 'user' | 'settings' | 'customer' | 'system'
    entityId: text('entity_id'),
    entityLabel: text('entity_label').notNull().default(''),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('admin_notifications_created_idx').on(table.createdAt),
    index('admin_notifications_read_idx').on(table.isRead),
    index('admin_notifications_category_idx').on(table.category),
  ]
);


