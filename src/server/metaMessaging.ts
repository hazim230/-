import crypto from 'node:crypto';
import type {
  ConversationSummary,
  MessageAttachment,
  MessageDeliveryStatus,
  MessageType,
  MetaConnectionStatus,
  MetaRequirementItem,
} from '../shared/messagingTypes.ts';
import {
  getMetaSettingsRow,
  logMetaError,
  recordIncomingMessage,
  updateMessageStatusByExternalId,
  updateMetaSettingsRow,
  upsertInboundConversation,
} from '../db/messagingQueries.ts';
import {
  decryptMetaToken,
  getAppUrl,
  getMetaAppId,
  getMetaAppSecret,
  getMetaGraphVersion,
  getOAuthRedirectUri,
  getPendingPageChoicesForAdmin,
} from './metaOAuth.ts';

function getEnvInstagramToken(): string {
  return (process.env['INSTAGRAM_ACCESS_TOKEN'] || '').trim();
}

function getEnvInstagramAccountId(): string {
  return (process.env['INSTAGRAM_ACCOUNT_ID'] || '').trim();
}

function getWhatsappToken(): string {
  return (process.env['WHATSAPP_ACCESS_TOKEN'] || '').trim();
}

function getWhatsappPhoneNumberId(): string {
  return (process.env['WHATSAPP_PHONE_NUMBER_ID'] || '').trim();
}

function getMetaVerifyToken(): string {
  return (process.env['META_WEBHOOK_VERIFY_TOKEN'] || '').trim();
}

export async function resolveInstagramCredentials(): Promise<{
  source: 'oauth' | 'env' | 'none';
  token: string;
  accountId: string;
  pageId: string;
}> {
  const row = await getMetaSettingsRow();
  if (row?.instagramConnectionSource === 'oauth' && row.instagramEnabled) {
    const token = decryptMetaToken(row.instagramTokenEncrypted);
    if (token && row.instagramAccountId) {
      return {
        source: 'oauth',
        token,
        accountId: row.instagramAccountId,
        pageId: row.instagramPageId || '',
      };
    }
  }

  // Only fall back to env vars if the admin has NOT explicitly disconnected
  if (!row?.instagramDisconnectedManually) {
    const envToken = getEnvInstagramToken();
    const envId = getEnvInstagramAccountId();
    if (envToken && envId) {
      return {
        source: 'env',
        token: envToken,
        accountId: envId,
        pageId: '',
      };
    }
  }

  return { source: 'none', token: '', accountId: '', pageId: '' };
}

export function verifyMetaWebhookSignature(rawBody: Buffer | undefined, signatureHeader: string | undefined): boolean {
  const secret = getMetaAppSecret();
  if (!secret) {
    // Reject unsigned webhooks when secret is not configured to keep production safe
    return false;
  }
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const receivedHex = signatureHeader.slice('sha256='.length).trim();
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    const a = Buffer.from(receivedHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyMetaWebhookChallenge(mode: unknown, token: unknown, challenge: unknown): string | null {
  const expected = getMetaVerifyToken();
  if (!expected) return null;
  if (mode === 'subscribe' && typeof token === 'string' && typeof challenge === 'string') {
    try {
      const a = Buffer.from(token);
      const b = Buffer.from(expected);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        return challenge;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function buildMetaConnectionStatus(
  baseAppUrl: string,
  adminUserId?: number
): Promise<MetaConnectionStatus> {
  const row = await getMetaSettingsRow();
  const igCreds = await resolveInstagramCredentials();
  const waToken = getWhatsappToken();
  const waId = getWhatsappPhoneNumberId();
  const appId = getMetaAppId();
  const secret = getMetaAppSecret();
  const verify = getMetaVerifyToken();
  const envAppUrl = getAppUrl();

  const cleanBase = (envAppUrl || baseAppUrl || '').replace(/\/+$/, '');
  const oauthRedirectUri = envAppUrl ? getOAuthRedirectUri() : cleanBase ? `${cleanBase}/auth/callback` : '/auth/callback';
  const webhookCallbackUrl = cleanBase ? `${cleanBase}/api/webhooks/meta` : '/api/webhooks/meta';

  const instagramConnected =
    igCreds.source === 'oauth'
      ? Boolean(row?.instagramEnabled && igCreds.token && igCreds.accountId)
      : igCreds.source === 'env'
      ? Boolean(row?.instagramEnabled && igCreds.token && igCreds.accountId)
      : false;

  const missingRequirements: MetaRequirementItem[] = [
    {
      key: 'META_APP_ID',
      label: 'معرّف تطبيق Meta (META_APP_ID)',
      description: 'مطلوب لتفعيل زر «ربط الإنستغرام» وتسجيل الدخول الرسمي عبر Meta.',
      required: true,
      configured: Boolean(appId),
    },
    {
      key: 'META_APP_SECRET',
      label: 'المفتاح السري لتطبيق Meta (META_APP_SECRET)',
      description: 'مطلوب لتبادل رمز الدخول بأمان، تشفير بيانات الاتصال، والتحقق من توقيع Webhooks.',
      required: true,
      configured: Boolean(secret),
    },
    {
      key: 'META_WEBHOOK_VERIFY_TOKEN',
      label: 'رمز التحقق من الـ Webhook (META_WEBHOOK_VERIFY_TOKEN)',
      description: 'كلمة سر عشوائية تختارها أنت وتطابقها داخل إعدادات Webhooks في Meta for Developers.',
      required: true,
      configured: Boolean(verify),
    },
    {
      key: 'INSTAGRAM_ACCOUNT',
      label: 'ربط حساب إنستغرام احترافي (Business/Creator)',
      description: 'اضغط زر «ربط الإنستغرام» أو أضف INSTAGRAM_ACCOUNT_ID و INSTAGRAM_ACCESS_TOKEN.',
      required: true,
      configured: igCreds.source !== 'none',
    },
    {
      key: 'WEBHOOK_SUBSCRIPTION',
      label: 'اشتراك Webhooks لاستقبال رسائل Instagram',
      description: 'تفعيل حقل messages في Meta for Developers ووضع Callback URL أدناه.',
      required: true,
      configured: Boolean(row?.instagramWebhookSubscribed || row?.lastWebhookAt),
    },
  ];

  return {
    instagramConnected,
    instagramConnectionSource: igCreds.source,
    instagramAccountId: igCreds.accountId,
    instagramHandle: row?.instagramHandle || '',
    instagramAvatarUrl: row?.instagramAvatarUrl ?? null,
    instagramPageId: row?.instagramPageId || '',
    instagramPageName: row?.instagramPageName || '',
    instagramTokenExpiresAt: row?.instagramTokenExpiresAt ? row.instagramTokenExpiresAt.toISOString() : null,
    instagramWebhookSubscribed: Boolean(row?.instagramWebhookSubscribed),
    instagramConnectedByName: row?.instagramConnectedByName || '',
    instagramConnectedAt: row?.instagramConnectedAt ? row.instagramConnectedAt.toISOString() : null,
    whatsappConnected: Boolean(row?.whatsappEnabled && waToken && waId),
    whatsappPhoneNumberId: waId,
    whatsappDisplayPhone: row?.whatsappDisplayPhone || '',
    oauthConfigured: Boolean(appId && secret && envAppUrl),
    oauthAppIdConfigured: Boolean(appId),
    oauthRedirectUri,
    appUrlConfigured: Boolean(envAppUrl),
    webhookConfigured: Boolean(secret && verify),
    webhookVerifyConfigured: Boolean(verify),
    appSecretConfigured: Boolean(secret),
    graphApiVersion: getMetaGraphVersion(),
    webhookCallbackUrl,
    lastWebhookAt: row?.lastWebhookAt ? row.lastWebhookAt.toISOString() : null,
    lastTestAt: row?.lastTestAt ? row.lastTestAt.toISOString() : null,
    lastTestResult: row?.lastTestResult ?? null,
    missingRequirements,
    pendingPageChoices: getPendingPageChoicesForAdmin(adminUserId),
  };
}

export async function testMetaConnection(): Promise<{ ok: boolean; summary: string }> {
  const results: string[] = [];
  const version = getMetaGraphVersion();
  const igCreds = await resolveInstagramCredentials();
  const waToken = getWhatsappToken();
  const waId = getWhatsappPhoneNumberId();
  let anyOk = false;

  if (!igCreds.token && !waToken) {
    const summary = 'لم يتم ربط حساب إنستغرام أو ضبط مفاتيح Meta بعد.';
    await updateMetaSettingsRow({ lastTestAt: new Date(), lastTestResult: summary });
    return { ok: false, summary };
  }

  if (igCreds.token && igCreds.accountId) {
    try {
      const resp = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(
          igCreds.accountId
        )}?fields=id,username,name,profile_picture_url`,
        {
          headers: { Authorization: `Bearer ${igCreds.token}` },
          signal: AbortSignal.timeout(10_000),
        }
      );
      const data = (await resp.json()) as {
        username?: string;
        name?: string;
        profile_picture_url?: string;
        error?: { message?: string };
      };
      if (!resp.ok) {
        const msg = data.error?.message || `HTTP ${resp.status}`;
        await logMetaError('instagram', 'test_connection', msg);
        results.push(`إنستغرام: فشل (${msg})`);
      } else {
        anyOk = true;
        const handle = data.username ? `@${data.username}` : data.name || igCreds.accountId;
        await updateMetaSettingsRow({
          instagramEnabled: true,
          instagramHandle: handle,
          ...(data.profile_picture_url ? { instagramAvatarUrl: data.profile_picture_url } : {}),
        });
        results.push(`إنستغرام: متصل (${handle})`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'انتهت مهلة الاتصال';
      await logMetaError('instagram', 'test_connection', msg);
      results.push(`إنستغرام: تعذر الاتصال (${msg})`);
    }
  } else {
    results.push('إنستغرام: غير متصل بعد');
  }

  if (waToken && waId) {
    try {
      const resp = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(waId)}?fields=display_phone_number,verified_name`,
        {
          headers: { Authorization: `Bearer ${waToken}` },
          signal: AbortSignal.timeout(10_000),
        }
      );
      const data = (await resp.json()) as {
        display_phone_number?: string;
        verified_name?: string;
        error?: { message?: string };
      };
      if (!resp.ok) {
        const msg = data.error?.message || `HTTP ${resp.status}`;
        await logMetaError('whatsapp', 'test_connection', msg);
        results.push(`واتساب: فشل (${msg})`);
      } else {
        anyOk = true;
        const phone = data.display_phone_number || waId;
        await updateMetaSettingsRow({ whatsappEnabled: true, whatsappDisplayPhone: phone });
        results.push(`واتساب: متصل (${phone})`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'انتهت مهلة الاتصال';
      await logMetaError('whatsapp', 'test_connection', msg);
      results.push(`واتساب: تعذر الاتصال (${msg})`);
    }
  } else {
    results.push('واتساب: غير مهيأ بعد');
  }

  const summary = results.join(' · ');
  await updateMetaSettingsRow({ lastTestAt: new Date(), lastTestResult: summary });
  return { ok: anyOk, summary };
}

// Fetch real Instagram customer profile (name, username, profile_pic) when available
async function fetchInstagramSenderProfile(senderId: string): Promise<{
  name?: string;
  username?: string;
  avatarUrl?: string | null;
}> {
  const igCreds = await resolveInstagramCredentials();
  if (!igCreds.token || !senderId) return {};
  const version = getMetaGraphVersion();
  try {
    const resp = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(senderId)}?fields=name,username,profile_pic`,
      {
        headers: { Authorization: `Bearer ${igCreds.token}` },
        signal: AbortSignal.timeout(6_000),
      }
    );
    if (!resp.ok) return {};
    const data = (await resp.json()) as {
      name?: string;
      username?: string;
      profile_pic?: string;
    };
    return {
      name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : undefined,
      username: typeof data.username === 'string' && data.username.trim() ? data.username.trim() : undefined,
      avatarUrl: typeof data.profile_pic === 'string' && data.profile_pic.startsWith('http')
        ? data.profile_pic
        : null,
    };
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Incoming Webhook Ingestion (Strictly manual — ZERO AI auto-reply!)
// ---------------------------------------------------------------------------

export async function processMetaWebhookPayload(
  payload: Record<string, unknown>
): Promise<{ touchedConversationIds: string[]; ingestedCount: number; hasNewInbound: boolean }> {
  const touched = new Set<string>();
  let ingestedCount = 0;
  let hasNewInbound = false;

  await updateMetaSettingsRow({ lastWebhookAt: new Date(), instagramWebhookSubscribed: true });

  const objectType = String(payload.object || '');
  const entries = Array.isArray(payload.entry) ? payload.entry : [];

  for (const rawEntry of entries) {
    const entry = rawEntry as Record<string, unknown>;

    // 1. Instagram Messaging API events
    if (objectType === 'instagram' || Array.isArray(entry.messaging)) {
      const events = Array.isArray(entry.messaging) ? entry.messaging : [];
      for (const rawEv of events) {
        const ev = rawEv as Record<string, unknown>;
        const sender = ev.sender as { id?: string } | undefined;
        const msg = ev.message as Record<string, unknown> | undefined;
        const timestampMs = typeof ev.timestamp === 'number' ? ev.timestamp : Date.now();
        const senderId = sender?.id ? String(sender.id) : '';
        if (!senderId || !msg || msg.is_echo) continue;

        const externalMsgId = msg.mid ? String(msg.mid) : '';
        if (!externalMsgId) continue;

        const text = typeof msg.text === 'string' ? msg.text : '';
        const rawAttachments = Array.isArray(msg.attachments) ? msg.attachments : [];
        const attachments: MessageAttachment[] = [];
        let messageType: MessageType = 'text';

        for (let i = 0; i < rawAttachments.length; i++) {
          const att = rawAttachments[i] as Record<string, unknown>;
          const aType = String(att.type || '');
          const pl = (att.payload as Record<string, unknown> | undefined) || {};
          const remoteUrl = typeof pl.url === 'string' ? pl.url : null;
          const mappedType: MessageType =
            aType === 'image'
              ? 'image'
              : aType === 'video'
              ? 'video'
              : aType === 'audio'
              ? 'audio'
              : aType === 'file'
              ? 'file'
              : 'unsupported';
          if (i === 0) messageType = mappedType;
          attachments.push({
            id: `${externalMsgId}_att_${i}`,
            mediaAssetId: null,
            remoteUrl,
            mimeType: aType,
            fileName: aType || 'مرفق',
            type: mappedType,
          });
        }

        // Enrich with real Instagram customer name, @username, and avatar photo when permitted
        const profile = await fetchInstagramSenderProfile(senderId);

        const conv = await upsertInboundConversation({
          channel: 'instagram',
          externalConversationId: senderId,
          customerExternalId: senderId,
          customerName: profile.name || (profile.username ? `@${profile.username}` : 'مستخدم إنستغرام'),
          customerUsername: profile.username,
          customerAvatarUrl: profile.avatarUrl,
        });

        const rec = await recordIncomingMessage({
          conversationId: conv.id,
          externalMessageId: externalMsgId,
          channel: 'instagram',
          messageType,
          body: text,
          attachments,
          timestamp: new Date(timestampMs),
        });
        if (!rec.duplicate) {
          ingestedCount += 1;
          hasNewInbound = true;
          touched.add(conv.id);
        }
      }
    }

    // 2. WhatsApp Cloud API events
    if (objectType === 'whatsapp_business_account' || Array.isArray(entry.changes)) {
      const changes = Array.isArray(entry.changes) ? entry.changes : [];
      for (const rawChange of changes) {
        const change = rawChange as Record<string, unknown>;
        if (change.field && change.field !== 'messages') continue;
        const value = (change.value as Record<string, unknown> | undefined) || {};

        // Delivery/Read status callbacks
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        for (const rawStatus of statuses) {
          const st = rawStatus as Record<string, unknown>;
          const extId = st.id ? String(st.id) : '';
          const statusVal = String(st.status || '') as MessageDeliveryStatus;
          if (extId && ['sent', 'delivered', 'read', 'failed'].includes(statusVal)) {
            const errList = Array.isArray(st.errors) ? (st.errors as Array<{ title?: string }>) : [];
            const convId = await updateMessageStatusByExternalId(
              extId,
              statusVal,
              statusVal === 'failed' ? errList[0]?.title || 'فشل الإرسال' : undefined
            );
            if (convId) touched.add(convId);
          }
        }

        // Contacts map for profile names
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        const contactNames = new Map<string, string>();
        for (const rawContact of contacts) {
          const c = rawContact as { wa_id?: string; profile?: { name?: string } };
          if (c.wa_id && c.profile?.name) {
            contactNames.set(String(c.wa_id), String(c.profile.name));
          }
        }

        // Incoming WhatsApp messages
        const waMessages = Array.isArray(value.messages) ? value.messages : [];
        for (const rawMsg of waMessages) {
          const m = rawMsg as Record<string, unknown>;
          const from = m.from ? String(m.from) : '';
          const extId = m.id ? String(m.id) : '';
          if (!from || !extId) continue;

          const tsSec = Number(m.timestamp);
          const createdAt = Number.isFinite(tsSec) && tsSec > 0 ? new Date(tsSec * 1000) : new Date();
          const mTypeRaw = String(m.type || 'text');
          let text = '';
          let messageType: MessageType = 'text';
          const attachments: MessageAttachment[] = [];

          if (mTypeRaw === 'text') {
            const txtObj = m.text as { body?: string } | undefined;
            text = txtObj?.body || '';
          } else if (mTypeRaw === 'image' || mTypeRaw === 'video' || mTypeRaw === 'audio' || mTypeRaw === 'document') {
            messageType = mTypeRaw === 'document' ? 'file' : (mTypeRaw as MessageType);
            const mediaObj = (m[mTypeRaw] as Record<string, unknown> | undefined) || {};
            text = typeof mediaObj.caption === 'string' ? mediaObj.caption : '';
            attachments.push({
              id: `${extId}_media`,
              mediaAssetId: null,
              remoteUrl: typeof mediaObj.id === 'string' ? `meta-media:${mediaObj.id}` : null,
              mimeType: typeof mediaObj.mime_type === 'string' ? mediaObj.mime_type : mTypeRaw,
              fileName: typeof mediaObj.filename === 'string' ? mediaObj.filename : mTypeRaw,
              type: messageType,
            });
          } else {
            messageType = 'unsupported';
            text = `[رسالة بنوع ${mTypeRaw}]`;
          }

          const profileName = contactNames.get(from) || from;
          const conv = await upsertInboundConversation({
            channel: 'whatsapp',
            externalConversationId: from,
            customerExternalId: from,
            customerName: profileName,
            customerPhone: from.startsWith('+') ? from : `+${from}`,
          });

          const rec = await recordIncomingMessage({
            conversationId: conv.id,
            externalMessageId: extId,
            channel: 'whatsapp',
            messageType,
            body: text,
            attachments,
            timestamp: createdAt,
          });
          if (!rec.duplicate) {
            ingestedCount += 1;
            hasNewInbound = true;
            touched.add(conv.id);
          }
        }
      }
    }
  }

  return {
    touchedConversationIds: Array.from(touched),
    ingestedCount,
    hasNewInbound,
  };
}

// ---------------------------------------------------------------------------
// Outbound Manual Reply Sender (Enforces Meta 24-hour messaging window!)
// ---------------------------------------------------------------------------

async function sendInstagramApiCall(
  version: string,
  igId: string,
  token: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; messageId?: string | null; error?: string | null }> {
  try {
    const resp = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(igId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000),
      }
    );
    const data = (await resp.json()) as {
      message_id?: string;
      error?: { message?: string };
    };
    if (!resp.ok) {
      const msg = data.error?.message || `فشل إرسال رسالة إنستغرام (${resp.status})`;
      await logMetaError('instagram', 'send_message', msg);
      return { ok: false, error: msg };
    }
    return { ok: true, messageId: data.message_id ?? null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'تعذر الاتصال بخادم Meta.';
    await logMetaError('instagram', 'send_message', msg);
    return { ok: false, error: msg };
  }
}

export async function sendManualMetaMessage(params: {
  conversation: ConversationSummary;
  text: string;
  imagePublicUrl?: string | null;
}): Promise<{ ok: boolean; externalMessageId?: string | null; error?: string | null }> {
  const { conversation, text, imagePublicUrl } = params;
  const version = getMetaGraphVersion();

  // Enforce 24-hour customer care messaging window check
  if (!conversation.windowOpen) {
    return {
      ok: false,
      error:
        'انتهت نافذة المراسلة المسموحة من Meta (24 ساعة من آخر رسالة من الزبون). لا يمكن إرسال رد عادي خارج النافذة.',
    };
  }

  if (conversation.channel === 'whatsapp') {
    const token = getWhatsappToken();
    const phoneId = getWhatsappPhoneNumberId();
    if (!token || !phoneId) {
      return {
        ok: false,
        error: 'ربط WhatsApp Cloud API غير مهيأ بعد. أضف المفاتيح في إعدادات البيئة (Secrets) وأعد المحاولة.',
      };
    }

    const bodyPayload: Record<string, unknown> = imagePublicUrl
      ? {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: conversation.customerExternalId,
          type: 'image',
          image: {
            link: imagePublicUrl,
            ...(text.trim() ? { caption: text.trim() } : {}),
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: conversation.customerExternalId,
          type: 'text',
          text: { preview_url: false, body: text.trim() },
        };

    try {
      const resp = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(phoneId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(bodyPayload),
          signal: AbortSignal.timeout(15_000),
        }
      );
      const data = (await resp.json()) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      if (!resp.ok) {
        const msg = data.error?.message || `فشل إرسال رسالة واتساب (${resp.status})`;
        await logMetaError('whatsapp', 'send_message', msg);
        return { ok: false, error: msg };
      }
      return { ok: true, externalMessageId: data.messages?.[0]?.id ?? null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر الاتصال بخادم Meta.';
      await logMetaError('whatsapp', 'send_message', msg);
      return { ok: false, error: msg };
    }
  }

  // Instagram Messaging API (uses encrypted OAuth DB credentials first, falls back to env vars)
  const igCreds = await resolveInstagramCredentials();
  if (!igCreds.token || !igCreds.accountId) {
    return {
      ok: false,
      error: 'حساب الإنستغرام غير مرتبط بعد. اضغط «ربط الإنستغرام» داخل قسم الرسائل أو أضف المفاتيح في إعدادات الخادم.',
    };
  }

  const trimmedText = text.trim();

  // Instagram Messaging API requires separate calls for image attachment and text caption
  if (imagePublicUrl && trimmedText) {
    const imgRes = await sendInstagramApiCall(version, igCreds.accountId, igCreds.token, {
      recipient: { id: conversation.customerExternalId },
      message: {
        attachment: {
          type: 'image',
          payload: { url: imagePublicUrl, is_reusable: false },
        },
      },
    });
    if (!imgRes.ok) {
      return { ok: false, error: imgRes.error };
    }
    const textRes = await sendInstagramApiCall(version, igCreds.accountId, igCreds.token, {
      recipient: { id: conversation.customerExternalId },
      message: { text: trimmedText },
    });
    if (!textRes.ok) {
      return { ok: false, externalMessageId: imgRes.messageId, error: textRes.error };
    }
    return { ok: true, externalMessageId: textRes.messageId || imgRes.messageId };
  }

  if (imagePublicUrl) {
    const imgRes = await sendInstagramApiCall(version, igCreds.accountId, igCreds.token, {
      recipient: { id: conversation.customerExternalId },
      message: {
        attachment: {
          type: 'image',
          payload: { url: imagePublicUrl, is_reusable: false },
        },
      },
    });
    return { ok: imgRes.ok, externalMessageId: imgRes.messageId, error: imgRes.error };
  }

  const textRes = await sendInstagramApiCall(version, igCreds.accountId, igCreds.token, {
    recipient: { id: conversation.customerExternalId },
    message: { text: trimmedText },
  });
  return { ok: textRes.ok, externalMessageId: textRes.messageId, error: textRes.error };
}
