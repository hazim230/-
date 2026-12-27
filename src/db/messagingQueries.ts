import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gt, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  conversationNotes,
  conversations,
  metaErrorLogs,
  metaSettings,
  messages,
  orders,
  quickReplies,
} from './schema.ts';
import type {
  ConversationMessage,
  ConversationNote,
  ConversationStatus,
  ConversationSummary,
  MessageAttachment,
  MessageDeliveryStatus,
  MessageDirection,
  MessageType,
  MessagingChannel,
  QuickReply,
  MetaErrorLog,
} from '../shared/messagingTypes.ts';
import type { AppUser } from '../shared/types.ts';

const WINDOW_24H_MS = 24 * 60 * 60 * 1000;

export function mapConversationRow(row: typeof conversations.$inferSelect): ConversationSummary {
  const lastInboundMs = row.lastInboundAt ? row.lastInboundAt.getTime() : 0;
  const expiresMs = lastInboundMs > 0 ? lastInboundMs + WINDOW_24H_MS : 0;
  const windowOpen = expiresMs > Date.now();
  return {
    id: row.id,
    channel: row.channel === 'instagram' ? 'instagram' : 'whatsapp',
    externalConversationId: row.externalConversationId,
    customerExternalId: row.customerExternalId,
    customerName: row.customerName,
    customerUsername: row.customerUsername,
    customerPhone: row.customerPhone,
    customerAvatarUrl: row.customerAvatarUrl,
    status: (['open', 'pending_order', 'completed', 'archived'].includes(row.status)
      ? row.status
      : 'open') as ConversationStatus,
    assignedUserId: row.assignedUserId,
    assignedUserName: row.assignedUserName,
    activeOrderId: row.activeOrderId,
    activeOrderNumber: row.activeOrderNumber,
    activeOrderStatus: row.activeOrderStatus,
    lastMessageText: row.lastMessageText,
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastInboundAt: row.lastInboundAt ? row.lastInboundAt.toISOString() : null,
    unreadCount: row.unreadCount,
    isPinned: row.isPinned,
    isMuted: row.isMuted,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    windowOpen,
    windowExpiresAt: expiresMs > 0 ? new Date(expiresMs).toISOString() : null,
  };
}

function mapMessageRow(row: typeof messages.$inferSelect): ConversationMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    externalMessageId: row.externalMessageId,
    clientSendId: row.clientSendId,
    channel: row.channel === 'instagram' ? 'instagram' : 'whatsapp',
    direction: row.direction === 'inbound' ? 'inbound' : 'outbound',
    messageType: row.messageType as MessageType,
    body: row.body,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    status: row.status as MessageDeliveryStatus,
    errorMessage: row.errorMessage,
    sentByUserId: row.sentByUserId,
    sentByName: row.sentByName,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapNoteRow(row: typeof conversationNotes.$inferSelect): ConversationNote {
  return {
    id: row.id,
    conversationId: row.conversationId,
    content: row.content,
    createdByUserId: row.createdByUserId,
    createdByName: row.createdByName,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapQuickReplyRow(row: typeof quickReplies.$inferSelect): QuickReply {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    body: row.body,
    sortOrder: row.sortOrder,
    createdByName: row.createdByName,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getTotalUnreadMessagesCount(): Promise<number> {
  const rows = await db
    .select({ total: sql<number>`coalesce(sum(${conversations.unreadCount}), 0)::int` })
    .from(conversations)
    .where(and(gt(conversations.unreadCount, 0), eq(conversations.isMuted, false)));
  return rows[0]?.total ?? 0;
}

export async function listConversations(params: {
  tab?: 'all' | 'instagram' | 'whatsapp' | 'unread' | 'pending_order' | 'completed' | 'archived';
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ conversations: ConversationSummary[]; totalUnread: number }> {
  const conds = [];
  const tab = params.tab ?? 'all';
  if (tab === 'instagram') conds.push(eq(conversations.channel, 'instagram'));
  if (tab === 'whatsapp') conds.push(eq(conversations.channel, 'whatsapp'));
  if (tab === 'unread') conds.push(gt(conversations.unreadCount, 0));
  if (tab === 'pending_order') conds.push(eq(conversations.status, 'pending_order'));
  if (tab === 'completed') conds.push(eq(conversations.status, 'completed'));
  if (tab === 'archived') {
    conds.push(eq(conversations.status, 'archived'));
  } else if (tab === 'all') {
    conds.push(sql`${conversations.status} <> 'archived'`);
  }

  const q = params.search?.trim();
  if (q) {
    const pattern = `%${q}%`;
    conds.push(
      or(
        ilike(conversations.customerName, pattern),
        ilike(conversations.customerUsername, pattern),
        ilike(conversations.customerPhone, pattern),
        ilike(conversations.lastMessageText, pattern)
      )
    );
  }

  const limit = Math.max(1, Math.min(100, params.limit ?? 50));
  const offset = Math.max(0, params.offset ?? 0);

  const query = db
    .select()
    .from(conversations)
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(conversations.isPinned), desc(conversations.lastMessageAt))
    .limit(limit)
    .offset(offset);

  const [rows, totalUnread] = await Promise.all([query, getTotalUnreadMessagesCount()]);
  return {
    conversations: rows.map(mapConversationRow),
    totalUnread,
  };
}

export async function getConversationById(id: string): Promise<ConversationSummary | null> {
  const rows = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
  return rows[0] ? mapConversationRow(rows[0]) : null;
}

export async function upsertInboundConversation(input: {
  channel: MessagingChannel;
  externalConversationId: string;
  customerExternalId: string;
  customerName?: string;
  customerUsername?: string;
  customerPhone?: string;
  customerAvatarUrl?: string | null;
}): Promise<ConversationSummary> {
  const existing = await db
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.channel, input.channel),
        eq(conversations.externalConversationId, input.externalConversationId)
      )
    )
    .limit(1);

  if (existing[0]) {
    const patch: Partial<typeof conversations.$inferInsert> = { updatedAt: new Date() };
    if (input.customerName && input.customerName.trim()) patch.customerName = input.customerName.trim();
    if (input.customerUsername && input.customerUsername.trim()) patch.customerUsername = input.customerUsername.trim();
    if (input.customerPhone && input.customerPhone.trim()) patch.customerPhone = input.customerPhone.trim();
    if (input.customerAvatarUrl) patch.customerAvatarUrl = input.customerAvatarUrl;
    const [updated] = await db
      .update(conversations)
      .set(patch)
      .where(eq(conversations.id, existing[0].id))
      .returning();
    return mapConversationRow(updated);
  }

  const id = `conv_${randomUUID().slice(0, 12)}`;
  const [created] = await db
    .insert(conversations)
    .values({
      id,
      channel: input.channel,
      externalConversationId: input.externalConversationId,
      customerExternalId: input.customerExternalId,
      customerName: input.customerName?.trim() || input.customerPhone?.trim() || 'زبون جديد',
      customerUsername: input.customerUsername?.trim() || '',
      customerPhone: input.customerPhone?.trim() || '',
      customerAvatarUrl: input.customerAvatarUrl ?? null,
      status: 'open',
      lastMessageText: '',
      lastMessageAt: new Date(),
      lastInboundAt: new Date(),
      unreadCount: 0,
    })
    .returning();
  return mapConversationRow(created);
}

export async function recordIncomingMessage(input: {
  conversationId: string;
  externalMessageId: string;
  channel: MessagingChannel;
  messageType: MessageType;
  body: string;
  attachments?: MessageAttachment[];
  timestamp?: Date;
}): Promise<{ message: ConversationMessage | null; duplicate: boolean }> {
  const existing = await db
    .select()
    .from(messages)
    .where(eq(messages.externalMessageId, input.externalMessageId))
    .limit(1);
  if (existing[0]) return { message: null, duplicate: true };

  const id = `msg_${randomUUID().slice(0, 12)}`;
  const createdAt = input.timestamp ?? new Date();
  const [inserted] = await db
    .insert(messages)
    .values({
      id,
      conversationId: input.conversationId,
      externalMessageId: input.externalMessageId,
      channel: input.channel,
      direction: 'inbound' as MessageDirection,
      messageType: input.messageType,
      body: input.body,
      attachments: input.attachments ?? [],
      status: 'delivered',
      sentByName: '',
      createdAt,
    })
    .onConflictDoNothing({ target: messages.externalMessageId })
    .returning();

  if (!inserted) return { message: null, duplicate: true };

  const preview =
    input.body.trim() ||
    (input.messageType === 'image'
      ? 'صورة'
      : input.messageType === 'video'
      ? 'فيديو'
      : input.messageType === 'audio'
      ? 'رسالة صوتية'
      : input.messageType === 'file'
      ? 'ملف'
      : 'رسالة جديدة');

  await db
    .update(conversations)
    .set({
      lastMessageText: preview.slice(0, 200),
      lastMessageAt: createdAt,
      lastInboundAt: createdAt,
      unreadCount: sql`${conversations.unreadCount} + 1`,
      // Re-open archived conversation on fresh customer reply
      status: sql`case when ${conversations.status} = 'archived' then 'open' else ${conversations.status} end`,
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, input.conversationId));

  return { message: mapMessageRow(inserted), duplicate: false };
}

export async function updateMessageStatusByExternalId(
  externalMessageId: string,
  status: MessageDeliveryStatus,
  errorMessage?: string | null
): Promise<string | null> {
  const rows = await db
    .select({ id: messages.id, conversationId: messages.conversationId, status: messages.status })
    .from(messages)
    .where(eq(messages.externalMessageId, externalMessageId))
    .limit(1);
  const current = rows[0];
  if (!current) return null;

  // Never downgrade read -> delivered -> sent
  const rank: Record<string, number> = { pending: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
  if (status !== 'failed' && (rank[current.status] ?? 0) > (rank[status] ?? 0)) {
    return current.conversationId;
  }

  await db
    .update(messages)
    .set({
      status,
      ...(errorMessage !== undefined ? { errorMessage } : {}),
    })
    .where(eq(messages.id, current.id));
  return current.conversationId;
}

export async function listConversationMessages(
  conversationId: string,
  limit = 80,
  beforeIso?: string
): Promise<ConversationMessage[]> {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const conds = [eq(messages.conversationId, conversationId)];
  if (beforeIso) {
    const dt = new Date(beforeIso);
    if (!Number.isNaN(dt.getTime())) {
      conds.push(sql`${messages.createdAt} < ${dt}`);
    }
  }
  const rows = await db
    .select()
    .from(messages)
    .where(and(...conds))
    .orderBy(desc(messages.createdAt))
    .limit(safeLimit);
  return rows.reverse().map(mapMessageRow);
}

export async function markConversationRead(conversationId: string): Promise<void> {
  await db
    .update(conversations)
    .set({ unreadCount: 0, updatedAt: new Date() })
    .where(eq(conversations.id, conversationId));
}

export async function updateConversationMeta(
  conversationId: string,
  patch: {
    status?: ConversationStatus;
    assignedUserId?: number | null;
    assignedUserName?: string;
    isPinned?: boolean;
    isMuted?: boolean;
    customerName?: string;
    customerPhone?: string;
  }
): Promise<ConversationSummary | null> {
  const updateData: Partial<typeof conversations.$inferInsert> = { updatedAt: new Date() };
  if (patch.status !== undefined) updateData.status = patch.status;
  if (patch.assignedUserId !== undefined) updateData.assignedUserId = patch.assignedUserId;
  if (patch.assignedUserName !== undefined) updateData.assignedUserName = patch.assignedUserName;
  if (patch.isPinned !== undefined) updateData.isPinned = patch.isPinned;
  if (patch.isMuted !== undefined) updateData.isMuted = patch.isMuted;
  if (patch.customerName !== undefined) updateData.customerName = patch.customerName.trim() || 'زبون';
  if (patch.customerPhone !== undefined) updateData.customerPhone = patch.customerPhone.trim();

  const [row] = await db
    .update(conversations)
    .set(updateData)
    .where(eq(conversations.id, conversationId))
    .returning();
  return row ? mapConversationRow(row) : null;
}

export async function deleteConversationById(conversationId: string): Promise<boolean> {
  const rows = await db.delete(conversations).where(eq(conversations.id, conversationId)).returning({ id: conversations.id });
  return rows.length > 0;
}

export async function createOutboundMessagePending(input: {
  conversationId: string;
  clientSendId: string;
  channel: MessagingChannel;
  messageType: MessageType;
  body: string;
  attachments: MessageAttachment[];
  user: AppUser;
}): Promise<{ message: ConversationMessage; duplicate: boolean }> {
  const existing = await db
    .select()
    .from(messages)
    .where(eq(messages.clientSendId, input.clientSendId))
    .limit(1);
  if (existing[0]) {
    return { message: mapMessageRow(existing[0]), duplicate: true };
  }

  const id = `msg_${randomUUID().slice(0, 12)}`;
  const [inserted] = await db
    .insert(messages)
    .values({
      id,
      conversationId: input.conversationId,
      clientSendId: input.clientSendId,
      channel: input.channel,
      direction: 'outbound',
      messageType: input.messageType,
      body: input.body,
      attachments: input.attachments,
      status: 'pending',
      sentByUserId: input.user.id,
      sentByName: input.user.displayName,
    })
    .onConflictDoNothing({ target: messages.clientSendId })
    .returning();

  if (!inserted) {
    const again = await db
      .select()
      .from(messages)
      .where(eq(messages.clientSendId, input.clientSendId))
      .limit(1);
    return { message: mapMessageRow(again[0]), duplicate: true };
  }

  const preview = input.body.trim() || (input.messageType === 'image' ? 'صورة' : 'مرفق');
  await db
    .update(conversations)
    .set({
      lastMessageText: preview.slice(0, 200),
      lastMessageAt: new Date(),
      unreadCount: 0,
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, input.conversationId));

  return { message: mapMessageRow(inserted), duplicate: false };
}

export async function finalizeOutboundMessage(
  messageId: string,
  result: { ok: boolean; externalMessageId?: string | null; error?: string | null }
): Promise<ConversationMessage | null> {
  const [row] = await db
    .update(messages)
    .set({
      status: result.ok ? 'sent' : 'failed',
      externalMessageId: result.externalMessageId ?? null,
      errorMessage: result.ok ? null : result.error ?? 'تعذر إرسال الرسالة عبر Meta.',
    })
    .where(eq(messages.id, messageId))
    .returning();
  return row ? mapMessageRow(row) : null;
}

export async function getMessageById(id: string): Promise<ConversationMessage | null> {
  const rows = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
  return rows[0] ? mapMessageRow(rows[0]) : null;
}

// Notes
export async function listConversationNotes(conversationId: string): Promise<ConversationNote[]> {
  const rows = await db
    .select()
    .from(conversationNotes)
    .where(eq(conversationNotes.conversationId, conversationId))
    .orderBy(desc(conversationNotes.createdAt));
  return rows.map(mapNoteRow);
}

export async function addConversationNote(
  conversationId: string,
  content: string,
  user: AppUser
): Promise<ConversationNote> {
  const [row] = await db
    .insert(conversationNotes)
    .values({
      id: `note_${randomUUID().slice(0, 12)}`,
      conversationId,
      content: content.trim(),
      createdByUserId: user.id,
      createdByName: user.displayName,
    })
    .returning();
  return mapNoteRow(row);
}

// Order Linking
export async function linkOrderToConversation(
  conversationId: string,
  orderId: string,
  orderNumber: string,
  orderStatus: string
): Promise<void> {
  await db
    .update(conversations)
    .set({
      activeOrderId: orderId,
      activeOrderNumber: orderNumber,
      activeOrderStatus: orderStatus,
      status: orderStatus === 'confirmed' ? 'pending_order' : 'open',
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conversationId));
  await db.update(orders).set({ conversationId }).where(eq(orders.id, orderId));
}

export async function syncConversationOrderStatusByOrderId(
  orderId: string,
  orderStatus: string
): Promise<void> {
  await db
    .update(conversations)
    .set({
      activeOrderStatus: orderStatus,
      ...(orderStatus === 'cancelled' ? { status: 'open' } : {}),
      updatedAt: new Date(),
    })
    .where(eq(conversations.activeOrderId, orderId));
}

// Quick Replies
const DEFAULT_QUICK_REPLIES: Array<{ title: string; category: string; body: string }> = [
  { title: 'السعر', category: 'أسعار', body: 'أهلاً بك! سعر هذا الموديل موضح في الكليشة، للتأكيد يرجى إرسال اللون والقياس المطلوب.' },
  { title: 'القياسات المتوفرة', category: 'مخزون', body: 'تتوفر قياسات محددة حسب المخزون الحالي — اكتب لي العمر أو القياس المطلوب وأتأكد لك حالاً.' },
  { title: 'الألوان المتوفرة', category: 'مخزون', body: 'الألوان المتوفرة حالياً محدّثة من المخزن — أي لون تحب نتأكد لك من قياسه؟' },
  { title: 'أجور التوصيل', category: 'توصيل', body: 'أجور التوصيل لجميع محافظات العراق: 5,000 دينار عراقي فقط.' },
  { title: 'مدة التوصيل', category: 'توصيل', body: 'مدة التوصيل داخل بغداد خلال 24 ساعة، وللمحافظات من 2 إلى 3 أيام عمل.' },
  { title: 'الفحص أمام المندوب', category: 'سياسة', body: 'فحص الطلب متاح أمام المندوب قبل الدفع، وفي حال وجود أي اختلاف يرجع الطلب بدون دفع أجور.' },
  { title: 'تأكيد الطلب', category: 'طلبات', body: 'لتثبيت الطلب يرجى إرسال: الاسم الكامل + رقم الهاتف + المحافظة والعنوان بالتفصيل.' },
  { title: 'الطلبات النافدة', category: 'مخزون', body: 'نعتذر، هذا القياس/اللون نفد حالياً من المخزن. تحب نرشح لك موديلاً مشابهاً متوفراً؟' },
];

export async function listQuickReplies(): Promise<QuickReply[]> {
  let rows = await db.select().from(quickReplies).orderBy(asc(quickReplies.sortOrder), asc(quickReplies.createdAt));
  if (rows.length === 0) {
    // Seed initial helpful Iraqi-Arabic manual quick replies once
    for (let i = 0; i < DEFAULT_QUICK_REPLIES.length; i++) {
      const d = DEFAULT_QUICK_REPLIES[i];
      await db
        .insert(quickReplies)
        .values({
          id: `qr_default_${i + 1}`,
          title: d.title,
          category: d.category,
          body: d.body,
          sortOrder: i,
          createdByName: 'النظام',
        })
        .onConflictDoNothing();
    }
    rows = await db.select().from(quickReplies).orderBy(asc(quickReplies.sortOrder), asc(quickReplies.createdAt));
  }
  return rows.map(mapQuickReplyRow);
}

export async function createQuickReply(
  input: { title: string; category: string; body: string },
  user: AppUser
): Promise<QuickReply> {
  const [row] = await db
    .insert(quickReplies)
    .values({
      id: `qr_${randomUUID().slice(0, 10)}`,
      title: input.title.trim(),
      category: input.category.trim() || 'عام',
      body: input.body.trim(),
      sortOrder: 50,
      createdByUserId: user.id,
      createdByName: user.displayName,
    })
    .returning();
  return mapQuickReplyRow(row);
}

export async function updateQuickReply(
  id: string,
  input: { title?: string; category?: string; body?: string }
): Promise<QuickReply | null> {
  const patch: Partial<typeof quickReplies.$inferInsert> = { updatedAt: new Date() };
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.category !== undefined) patch.category = input.category.trim() || 'عام';
  if (input.body !== undefined) patch.body = input.body.trim();
  const [row] = await db.update(quickReplies).set(patch).where(eq(quickReplies.id, id)).returning();
  return row ? mapQuickReplyRow(row) : null;
}

export async function deleteQuickReply(id: string): Promise<boolean> {
  const rows = await db.delete(quickReplies).where(eq(quickReplies.id, id)).returning({ id: quickReplies.id });
  return rows.length > 0;
}

// Meta settings & error logs
export async function getMetaSettingsRow() {
  const rows = await db.select().from(metaSettings).where(eq(metaSettings.id, 1)).limit(1);
  if (rows[0]) return rows[0];
  const [created] = await db.insert(metaSettings).values({ id: 1 }).onConflictDoNothing().returning();
  if (created) return created;
  const retry = await db.select().from(metaSettings).where(eq(metaSettings.id, 1)).limit(1);
  return retry[0];
}

export async function updateMetaSettingsRow(patch: Partial<typeof metaSettings.$inferInsert>) {
  await getMetaSettingsRow();
  const [updated] = await db
    .update(metaSettings)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(metaSettings.id, 1))
    .returning();
  return updated;
}

export async function logMetaError(channel: string, context: string, message: string): Promise<void> {
  try {
    await db.insert(metaErrorLogs).values({
      channel: channel.slice(0, 40),
      context: context.slice(0, 120),
      message: message.slice(0, 1000),
    });
  } catch {
    // never crash webhook handler on log failure
  }
}

export async function listMetaErrorLogs(limit = 30): Promise<MetaErrorLog[]> {
  const rows = await db
    .select()
    .from(metaErrorLogs)
    .orderBy(desc(metaErrorLogs.createdAt))
    .limit(Math.max(1, Math.min(100, limit)));
  return rows.map((r) => ({
    id: r.id,
    channel: r.channel,
    context: r.context,
    message: r.message,
    createdAt: r.createdAt.toISOString(),
  }));
}
