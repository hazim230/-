import crypto from 'node:crypto';
import type { InstagramOAuthPageChoice } from '../shared/messagingTypes.ts';
import { getMetaSettingsRow, logMetaError, updateMetaSettingsRow } from '../db/messagingQueries.ts';

export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';
export const INSTAGRAM_OAUTH_SCOPES = [
  'instagram_basic',
  'instagram_manage_messages',
  'pages_show_list',
  'pages_manage_metadata',
  'business_management',
];

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SELECTION_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_SELECTIONS = 200;

interface PendingStateEntry {
  nonceHash: string;
  adminUserId: number;
  adminUserName: string;
  expiresAt: number;
}

interface PendingAccountCandidate extends InstagramOAuthPageChoice {
  pageAccessToken: string;
  tokenExpiresAt: Date | null;
  scopes: string;
}

interface PendingSelectionEntry {
  candidates: PendingAccountCandidate[];
  adminUserId: number;
  adminUserName: string;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __metaIgOAuthStates?: Map<string, PendingStateEntry>;
  __metaIgPendingSelections?: Map<number, PendingSelectionEntry>;
  __metaFallbackEncKey?: Buffer;
};

const pendingStates: Map<string, PendingStateEntry> = (globalStore.__metaIgOAuthStates ??= new Map());
const pendingSelections: Map<number, PendingSelectionEntry> = (globalStore.__metaIgPendingSelections ??= new Map());

export function getMetaGraphVersion(): string {
  return (process.env['META_GRAPH_API_VERSION'] || 'v21.0').trim().replace(/[^v0-9.]/g, '') || 'v21.0';
}

export function getMetaAppId(): string {
  return (process.env['META_APP_ID'] || '').trim();
}

export function getMetaAppSecret(): string {
  return (process.env['META_APP_SECRET'] || '').trim();
}

export function getAppUrl(): string {
  return (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
}

export function getExpectedOrigin(): string | null {
  const url = getAppUrl();
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function getOAuthRedirectUri(): string {
  const base = getAppUrl();
  return base ? `${base}/auth/callback` : '/auth/callback';
}

export function isAllowedOAuthOrigin(originHeader: string | undefined): boolean {
  const expected = getExpectedOrigin();
  return Boolean(expected && originHeader && originHeader === expected);
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function getEncryptionKey(): Buffer {
  const explicit = (process.env['META_TOKEN_ENCRYPTION_KEY'] || '').trim();
  const appSecret = getMetaAppSecret();
  const material = explicit || appSecret;
  if (material) {
    return crypto.createHash('sha256').update(`makhzani-meta-token:${material}`, 'utf8').digest();
  }
  // Ephemeral fallback when secrets aren't configured yet (never persists secrets to disk)
  if (!globalStore.__metaFallbackEncKey) {
    globalStore.__metaFallbackEncKey = crypto.randomBytes(32);
  }
  return globalStore.__metaFallbackEncKey;
}

export function encryptMetaToken(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptMetaToken(ciphertext: string | null | undefined): string {
  if (!ciphertext || !ciphertext.startsWith('v1:')) return '';
  const parts = ciphertext.split(':');
  if (parts.length !== 4) return '';
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const authTag = Buffer.from(parts[2], 'base64');
    const encrypted = Buffer.from(parts[3], 'base64');
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function createInstagramOAuthState(adminUserId: number, adminUserName: string): {
  state: string;
  nonce: string;
} {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    adminUserId,
    adminUserName,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeInstagramOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: true; adminUserId: number; adminUserName: string } | { valid: false } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const ok =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!ok) return { valid: false };
  return {
    valid: true,
    adminUserId: entry.adminUserId,
    adminUserName: entry.adminUserName,
  };
}

export function buildInstagramAuthorizeUrl(state: string): string {
  const appId = getMetaAppId();
  const version = getMetaGraphVersion();
  const redirectUri = getOAuthRedirectUri();
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: INSTAGRAM_OAUTH_SCOPES.join(','),
    state,
    auth_type: 'rerequest',
  });
  return `https://www.facebook.com/${version}/dialog/oauth?${params.toString()}`;
}

export function getPendingPageChoicesForAdmin(adminUserId: number | undefined): InstagramOAuthPageChoice[] {
  if (!adminUserId) return [];
  const entry = pendingSelections.get(adminUserId);
  if (!entry) return [];
  if (entry.expiresAt <= Date.now()) {
    pendingSelections.delete(adminUserId);
    return [];
  }
  // Never expose pageAccessToken to frontend
  return entry.candidates.map((c) => ({
    pageId: c.pageId,
    pageName: c.pageName,
    igAccountId: c.igAccountId,
    igUsername: c.igUsername,
    igName: c.igName,
    igAvatarUrl: c.igAvatarUrl,
  }));
}

function storePendingPageChoices(
  adminUserId: number,
  adminUserName: string,
  candidates: PendingAccountCandidate[]
): void {
  const now = Date.now();
  for (const [k, v] of pendingSelections.entries()) {
    if (v.expiresAt <= now) pendingSelections.delete(k);
  }
  while (pendingSelections.size >= MAX_PENDING_SELECTIONS) {
    const oldest = pendingSelections.keys().next().value;
    if (!oldest) break;
    pendingSelections.delete(oldest);
  }
  pendingSelections.set(adminUserId, {
    candidates,
    adminUserId,
    adminUserName,
    expiresAt: now + SELECTION_TTL_MS,
  });
}

async function subscribePageToWebhooks(pageId: string, pageAccessToken: string): Promise<boolean> {
  const version = getMetaGraphVersion();
  try {
    const url = `https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}/subscribed_apps`;
    const body = new URLSearchParams({
      subscribed_fields: 'messages,messaging_postbacks',
    });
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pageAccessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(12_000),
    });
    const data = (await resp.json()) as { success?: boolean; error?: { message?: string } };
    if (!resp.ok || !data.success) {
      await logMetaError(
        'instagram',
        'webhook_subscribe',
        data.error?.message || `HTTP ${resp.status} أثناء اشتراك الصفحة في Webhooks.`
      );
      return false;
    }
    return true;
  } catch (err) {
    await logMetaError(
      'instagram',
      'webhook_subscribe',
      err instanceof Error ? err.message : 'تعذر الاشتراك التلقائي في Webhooks.'
    );
    return false;
  }
}

async function persistSelectedInstagramAccount(
  candidate: PendingAccountCandidate,
  adminUserId: number,
  adminUserName: string
): Promise<{ handle: string; webhookSubscribed: boolean }> {
  const handle = candidate.igUsername
    ? `@${candidate.igUsername.replace(/^@/, '')}`
    : candidate.igName || candidate.igAccountId;
  const encrypted = encryptMetaToken(candidate.pageAccessToken);
  const webhookSubscribed = await subscribePageToWebhooks(candidate.pageId, candidate.pageAccessToken);

  await updateMetaSettingsRow({
    instagramEnabled: true,
    instagramConnectionSource: 'oauth',
    instagramAccountId: candidate.igAccountId,
    instagramPageId: candidate.pageId,
    instagramPageName: candidate.pageName,
    instagramHandle: handle,
    instagramAvatarUrl: candidate.igAvatarUrl,
    instagramTokenEncrypted: encrypted,
    instagramTokenExpiresAt: candidate.tokenExpiresAt,
    instagramScopes: candidate.scopes,
    instagramWebhookSubscribed: webhookSubscribed,
    instagramConnectedByUserId: adminUserId,
    instagramConnectedByName: adminUserName,
    instagramConnectedAt: new Date(),
    instagramDisconnectedManually: false,
    lastTestAt: new Date(),
    lastTestResult: webhookSubscribed
      ? `إنستغرام: متصل بنجاح (${handle}) وتم تفعيل اشتراك Webhooks.`
      : `إنستغرام: متصل (${handle}) — يرجى التحقق من اشتراك Webhooks داخل Meta for Developers.`,
  });

  return { handle, webhookSubscribed };
}

export async function selectPendingInstagramAccount(
  adminUserId: number,
  igAccountId: string
): Promise<{ ok: boolean; handle?: string; webhookSubscribed?: boolean; error?: string }> {
  const entry = pendingSelections.get(adminUserId);
  if (!entry || entry.expiresAt <= Date.now()) {
    pendingSelections.delete(adminUserId);
    return { ok: false, error: 'انتهت جلسة اختيار الحساب. اضغط «ربط الإنستغرام» مرة أخرى.' };
  }
  const chosen = entry.candidates.find((c) => c.igAccountId === igAccountId);
  if (!chosen) {
    return { ok: false, error: 'الحساب المختار غير موجود في القائمة.' };
  }
  const result = await persistSelectedInstagramAccount(chosen, entry.adminUserId, entry.adminUserName);
  pendingSelections.delete(adminUserId);
  return { ok: true, ...result };
}

export async function exchangeInstagramOAuthCode(params: {
  code: string;
  adminUserId: number;
  adminUserName: string;
}): Promise<
  | { status: 'connected'; handle: string; webhookSubscribed: boolean }
  | { status: 'select_account'; count: number }
  | { status: 'error'; error: string }
> {
  const appId = getMetaAppId();
  const appSecret = getMetaAppSecret();
  const redirectUri = getOAuthRedirectUri();
  const version = getMetaGraphVersion();

  if (!appId || !appSecret || !getAppUrl()) {
    return {
      status: 'error',
      error: 'يرجى ضبط META_APP_ID و META_APP_SECRET في إعدادات الخادم (Secrets) أولاً.',
    };
  }

  try {
    // 1. Exchange code for short-lived user access token
    const tokenUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', appId);
    tokenUrl.searchParams.set('client_secret', appSecret);
    tokenUrl.searchParams.set('redirect_uri', redirectUri);
    tokenUrl.searchParams.set('code', params.code);

    const shortResp = await fetch(tokenUrl.toString(), { signal: AbortSignal.timeout(15_000) });
    const shortData = (await shortResp.json()) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!shortResp.ok || !shortData.access_token) {
      const msg = shortData.error?.message || `فشل استبدال رمز الدخول (${shortResp.status}).`;
      await logMetaError('instagram', 'oauth_exchange', msg);
      return { status: 'error', error: msg };
    }

    // 2. Exchange short-lived user token for long-lived user token (~60 days)
    let userToken = shortData.access_token;
    let tokenExpiresAt: Date | null = null;
    try {
      const longUrl = new URL(`https://graph.facebook.com/${version}/oauth/access_token`);
      longUrl.searchParams.set('grant_type', 'fb_exchange_token');
      longUrl.searchParams.set('client_id', appId);
      longUrl.searchParams.set('client_secret', appSecret);
      longUrl.searchParams.set('fb_exchange_token', userToken);
      const longResp = await fetch(longUrl.toString(), { signal: AbortSignal.timeout(15_000) });
      const longData = (await longResp.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (longResp.ok && longData.access_token) {
        userToken = longData.access_token;
        if (typeof longData.expires_in === 'number' && longData.expires_in > 0) {
          tokenExpiresAt = new Date(Date.now() + longData.expires_in * 1000);
        }
      }
    } catch {
      // keep short-lived token if long-lived exchange times out
    }

    // 3. Query managed Facebook Pages and linked Instagram Business Accounts
    const pagesUrl = new URL(`https://graph.facebook.com/${version}/me/accounts`);
    pagesUrl.searchParams.set(
      'fields',
      'id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}'
    );
    pagesUrl.searchParams.set('limit', '50');
    const pagesResp = await fetch(pagesUrl.toString(), {
      headers: { Authorization: `Bearer ${userToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    const pagesData = (await pagesResp.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        access_token?: string;
        instagram_business_account?: {
          id?: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        };
      }>;
      error?: { message?: string };
    };

    if (!pagesResp.ok) {
      const msg = pagesData.error?.message || `تعذر قراءة الصفحات المرتبطة (${pagesResp.status}).`;
      await logMetaError('instagram', 'oauth_pages', msg);
      return { status: 'error', error: msg };
    }

    const candidates: PendingAccountCandidate[] = [];
    for (const p of pagesData.data ?? []) {
      const ig = p.instagram_business_account;
      if (p.id && p.access_token && ig?.id) {
        candidates.push({
          pageId: String(p.id),
          pageName: String(p.name || ''),
          pageAccessToken: String(p.access_token),
          igAccountId: String(ig.id),
          igUsername: ig.username ? String(ig.username) : '',
          igName: ig.name ? String(ig.name) : '',
          igAvatarUrl: typeof ig.profile_picture_url === 'string' ? ig.profile_picture_url : null,
          // Page access tokens derived from a long-lived user token don't expire automatically
          tokenExpiresAt: null,
          scopes: INSTAGRAM_OAUTH_SCOPES.join(','),
        });
      }
    }

    if (candidates.length === 0) {
      const msg =
        'لم يتم العثور على حساب إنستغرام احترافي (Business/Creator) مرتبط بصفحة فيسبوك تديرها. يرجى ربط الحساب بالصفحة داخل Meta Business Suite ثم إعادة المحاولة.';
      await logMetaError('instagram', 'oauth_no_ig', msg);
      return { status: 'error', error: msg };
    }

    if (candidates.length === 1) {
      const connected = await persistSelectedInstagramAccount(
        candidates[0],
        params.adminUserId,
        params.adminUserName
      );
      pendingSelections.delete(params.adminUserId);
      return { status: 'connected', ...connected };
    }

    // Multiple Instagram Business accounts found -> let admin pick in UI
    storePendingPageChoices(params.adminUserId, params.adminUserName, candidates);
    void tokenExpiresAt;
    return { status: 'select_account', count: candidates.length };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء إتمام الربط مع Meta.';
    await logMetaError('instagram', 'oauth_callback', msg);
    return { status: 'error', error: msg };
  }
}

export async function disconnectInstagramOAuth(): Promise<void> {
  const row = await getMetaSettingsRow();
  if (row?.instagramPageId && row?.instagramTokenEncrypted) {
    const pageToken = decryptMetaToken(row.instagramTokenEncrypted);
    if (pageToken) {
      try {
        const version = getMetaGraphVersion();
        await fetch(
          `https://graph.facebook.com/${version}/${encodeURIComponent(row.instagramPageId)}/subscribed_apps`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${pageToken}` },
            signal: AbortSignal.timeout(8_000),
          }
        );
      } catch {
        // Best-effort unsubscribe
      }
    }
  }

  await updateMetaSettingsRow({
    instagramEnabled: false,
    instagramConnectionSource: 'none',
    instagramAccountId: '',
    instagramPageId: '',
    instagramPageName: '',
    instagramHandle: '',
    instagramAvatarUrl: null,
    instagramTokenEncrypted: null,
    instagramTokenExpiresAt: null,
    instagramScopes: '',
    instagramWebhookSubscribed: false,
    instagramConnectedByUserId: null,
    instagramConnectedByName: '',
    instagramConnectedAt: null,
    instagramDisconnectedManually: true,
    lastTestAt: new Date(),
    lastTestResult: 'تم فصل حساب إنستغرام من النظام.',
  });
}

export function renderOAuthCallbackHtml(
  mode: 'success' | 'select_account' | 'error',
  errorMessage?: string
): string {
  const payload =
    mode === 'success'
      ? { type: 'OAUTH_AUTH_SUCCESS' }
      : mode === 'select_account'
      ? { type: 'OAUTH_AUTH_SELECT_ACCOUNT' }
      : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'تعذر إتمام الربط مع إنستغرام.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const title =
    mode === 'success'
      ? 'تم ربط إنستغرام بنجاح'
      : mode === 'select_account'
      ? 'اختر حساب إنستغرام'
      : 'فشل ربط إنستغرام';
  const bodyText =
    mode === 'success'
      ? 'تم ربط حساب الإنستغرام بنجاح. ستُغلق هذه النافذة تلقائياً...'
      : mode === 'select_account'
      ? 'تم العثور على أكثر من حساب إنستغرام. يرجى العودة للبرنامج واختيار الحساب المطلوب.'
      : errorMessage || 'تعذر إتمام الربط. يمكنك إغلاق هذه النافذة والمحاولة مرة أخرى.';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #FAF8F5; color: #14213D; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      .card { background: #fff; padding: 28px; border-radius: 20px; max-width: 420px; box-shadow: 0 10px 30px rgba(20,33,61,.08); }
      h1 { font-size: 18px; margin: 0 0 10px; }
      p { font-size: 14px; line-height: 1.6; opacity: .8; margin: 0; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${title}</h1>
      <p>${bodyText.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          if (msg.type !== 'OAUTH_AUTH_ERROR') {
            window.close();
          }
        }
      })();
    </script>
  </body>
</html>`;
}
