import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Instagram,
  Loader2,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Unplug,
  X,
} from 'lucide-react';
import { useInstagramOAuth } from '../hooks/useInstagramOAuth.ts';
import { authFetch } from '../lib/firebase.ts';
import { copyTextToClipboard } from '../lib/shareUtils.ts';
import type { MetaConnectionStatus, MetaErrorLog } from '../shared/messagingTypes.ts';

export const MetaSettingsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onStatusChange?: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ open, onClose, onStatusChange, onNotify }) => {
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [status, setStatus] = useState<MetaConnectionStatus | null>(null);
  const [errors, setErrors] = useState<MetaErrorLog[]>([]);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/messaging/meta-status');
      const data = (await res.json()) as {
        status?: MetaConnectionStatus;
        errors?: MetaErrorLog[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'تعذر تحميل حالة الربط.');
      if (data.status) setStatus(data.status);
      setErrors(data.errors ?? []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تحميل حالة الربط.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    if (open) void loadStatus();
  }, [open, loadStatus]);

  const { connecting: oauthConnecting, startConnect: startInstagramOAuth } = useInstagramOAuth({
    onSuccess: () => {
      onNotify('success', 'تم ربط حساب الإنستغرام بنجاح وتفعيل الاتصال.');
      void loadStatus();
      onStatusChange?.();
    },
    onSelectAccount: () => {
      onNotify('success', 'تم العثور على أكثر من حساب إنستغرام — اختر الحساب المطلوب من القائمة.');
      void loadStatus();
    },
    onError: (msg) => {
      onNotify('error', msg);
      void loadStatus();
    },
  });

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await authFetch('/api/messaging/meta-test', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        summary?: string;
        status?: MetaConnectionStatus;
        errors?: MetaErrorLog[];
        error?: string;
      };
      if (data.status) setStatus(data.status);
      if (data.errors) setErrors(data.errors);
      onStatusChange?.();
      onNotify(data.ok ? 'success' : 'error', data.summary || data.error || 'اكتمل اختبار الاتصال.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل اختبار الاتصال.');
    } finally {
      setTesting(false);
    }
  };

  const handleSelectAccount = async (igAccountId: string) => {
    setSelectingId(igAccountId);
    try {
      const res = await authFetch('/api/messaging/instagram/oauth/select-account', {
        method: 'POST',
        body: JSON.stringify({ igAccountId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        handle?: string;
        status?: MetaConnectionStatus;
        errors?: MetaErrorLog[];
        error?: string;
      };
      if (data.status) setStatus(data.status);
      if (data.errors) setErrors(data.errors);
      if (!res.ok || !data.ok) {
        onNotify('error', data.error || 'تعذر ربط الحساب المختار.');
      } else {
        onNotify('success', `تم ربط حساب ${data.handle || 'إنستغرام'} بنجاح.`);
        onStatusChange?.();
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ أثناء ربط الحساب.');
    } finally {
      setSelectingId(null);
    }
  };

  const handleDisconnect = async (channel: 'instagram' | 'whatsapp') => {
    setDisconnecting(channel);
    try {
      const res = await authFetch('/api/messaging/meta-disconnect', {
        method: 'POST',
        body: JSON.stringify({ channel }),
      });
      if (!res.ok) throw new Error('تعذر فصل الحساب.');
      await loadStatus();
      onStatusChange?.();
      onNotify(
        'success',
        `تم فصل ${channel === 'instagram' ? 'حساب الإنستغرام' : 'رقم واتساب'} وحذف بيانات الجلسة من النظام.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ.');
    } finally {
      setDisconnecting(null);
    }
  };

  const copyValue = async (val: string, label: string) => {
    const ok = await copyTextToClipboard(val);
    onNotify(ok ? 'success' : 'error', ok ? `تم نسخ ${label}.` : 'تعذر النسخ.');
  };

  const displayOAuthRedirect =
    status?.oauthRedirectUri && status.oauthRedirectUri.startsWith('http')
      ? status.oauthRedirectUri
      : `${window.location.origin}/auth/callback`;

  const displayWebhookUrl =
    status?.webhookCallbackUrl && status.webhookCallbackUrl.startsWith('http')
      ? status.webhookCallbackUrl
      : `${window.location.origin}/api/webhooks/meta`;

  const missingCount = status
    ? status.missingRequirements.filter((r) => r.required && !r.configured).length
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14213D]/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF8F5] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#14213D]/10 bg-white px-5 py-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <Settings2 className="h-5 w-5 text-[#14213D]" />
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#14213D]">
                إعدادات ربط الإنستغرام و Meta الرسمية
              </h2>
              <p className="text-xs text-[#14213D]/60">
                ربط مباشر وآمن مع حفظ مشفّر على الخادم بدون عرض أي مفاتيح سرية
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading && !status ? (
            <div className="flex items-center justify-center py-12 text-sm text-[#14213D]/60 gap-2">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>جاري التحقق من حالة الربط...</span>
            </div>
          ) : status ? (
            <>
              {/* Instagram Account Connection Card */}
              <div className="rounded-2xl bg-white p-4 shadow-sm space-y-3 border border-[#C13584]/15">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {status.instagramAvatarUrl ? (
                      <img
                        src={status.instagramAvatarUrl}
                        alt={status.instagramHandle || 'إنستغرام'}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-full object-cover border border-[#C13584]/25"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FCEEF2] text-[#C13584]">
                        <Instagram className="h-6 w-6" />
                      </div>
                    )}
                    <div>
                      <h3 className="font-display text-sm font-extrabold text-[#14213D]">
                        Instagram Messaging API
                      </h3>
                      <p className="text-xs text-[#14213D]/65 font-mono" dir="ltr">
                        {status.instagramConnected
                          ? status.instagramHandle || status.instagramAccountId
                          : 'غير متصل'}
                      </p>
                      {status.instagramConnected && status.instagramPageName && (
                        <p className="text-[11px] text-[#14213D]/55">
                          الصفحة: {status.instagramPageName}
                          {status.instagramConnectionSource === 'oauth'
                            ? ' · عبر تسجيل دخول Meta'
                            : ' · عبر متغيرات الخادم'}
                        </p>
                      )}
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                      status.instagramConnected
                        ? 'bg-[#ECFDF5] text-[#15803D]'
                        : 'bg-[#FFFBEB] text-[#B45309]'
                    }`}
                  >
                    {status.instagramConnected ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5" />
                    )}
                    {status.instagramConnected ? 'متصل' : 'غير متصل'}
                  </span>
                </div>

                {status.instagramConnected && (
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#14213D]/70 bg-[#FAF8F5] rounded-xl px-3 py-2">
                    <span>
                      حالة Webhook:{' '}
                      <strong
                        className={
                          status.instagramWebhookSubscribed ? 'text-[#15803D]' : 'text-[#B45309]'
                        }
                      >
                        {status.instagramWebhookSubscribed ? 'مشترك' : 'بانتظار التفعيل'}
                      </strong>
                    </span>
                    {status.instagramConnectedByName && (
                      <span>· ربط بواسطة: {status.instagramConnectedByName}</span>
                    )}
                    {status.lastWebhookAt && (
                      <span>
                        · آخر استقبال:{' '}
                        {new Date(status.lastWebhookAt).toLocaleString('ar-IQ')}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={oauthConnecting}
                    onClick={() => void startInstagramOAuth()}
                    className="flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#C13584] to-[#833AB4] px-4 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-55 cursor-pointer"
                  >
                    {oauthConnecting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Instagram className="h-4 w-4" />
                    )}
                    <span>
                      {oauthConnecting
                        ? 'بانتظار تسجيل الدخول من Meta...'
                        : status.instagramConnected
                        ? 'إعادة ربط الإنستغرام'
                        : 'ربط الإنستغرام'}
                    </span>
                  </button>

                  {status.instagramConnected && (
                    <button
                      type="button"
                      disabled={disconnecting === 'instagram'}
                      onClick={() => void handleDisconnect('instagram')}
                      className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#FEF2F2] px-3.5 text-xs font-bold text-[#B91C1C] cursor-pointer disabled:opacity-50"
                    >
                      {disconnecting === 'instagram' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Unplug className="h-3.5 w-3.5" />
                      )}
                      فصل الحساب
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleTest()}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#14213D] px-3.5 text-xs font-bold text-white hover:bg-[#1E2F54] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
                    اختبار الاتصال
                  </button>
                </div>

                {status.lastTestResult && (
                  <p className="rounded-xl bg-[#FAF8F5] px-3 py-2 text-xs text-[#14213D]/80">
                    آخر فحص: {status.lastTestResult}
                  </p>
                )}
              </div>

              {/* Multi-Account Picker (only when Meta OAuth returned multiple IG accounts) */}
              {status.pendingPageChoices.length > 0 && (
                <div className="rounded-2xl border-2 border-[#C13584]/35 bg-[#FCEEF2]/60 p-4 space-y-2.5">
                  <h3 className="font-display text-sm font-extrabold text-[#14213D]">
                    اختر حساب الإنستغرام المطلوب ربطه بالمخزن:
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {status.pendingPageChoices.map((choice) => (
                      <button
                        key={choice.igAccountId}
                        type="button"
                        disabled={selectingId === choice.igAccountId}
                        onClick={() => void handleSelectAccount(choice.igAccountId)}
                        className="flex items-center gap-3 rounded-xl bg-white p-3 text-right shadow-sm hover:ring-2 hover:ring-[#C13584] cursor-pointer disabled:opacity-50"
                      >
                        {choice.igAvatarUrl ? (
                          <img
                            src={choice.igAvatarUrl}
                            alt={choice.igUsername}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-full object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FCEEF2] text-[#C13584]">
                            <Instagram className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-[#14213D]" dir="ltr">
                            @{choice.igUsername || choice.igAccountId}
                          </p>
                          <p className="truncate text-[11px] text-[#14213D]/60">
                            صفحة: {choice.pageName}
                          </p>
                        </div>
                        {selectingId === choice.igAccountId && (
                          <Loader2 className="h-4 w-4 animate-spin text-[#C13584]" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Missing Requirements Checklist */}
              <div className="rounded-2xl bg-white p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#14213D]" />
                    <h3 className="font-display text-sm font-bold text-[#14213D]">
                      حالة الإعدادات والمتطلبات المطلوبة
                    </h3>
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      missingCount === 0 ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {missingCount === 0
                      ? 'جميع المتطلبات مكتملة'
                      : `${missingCount} إعداد ناقص`}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {status.missingRequirements.map((req) => (
                    <div
                      key={req.key}
                      className={`flex items-start gap-2.5 rounded-xl px-3 py-2 text-xs ${
                        req.configured
                          ? 'bg-[#ECFDF5]/70 text-[#14532D]'
                          : 'bg-[#FFFBEB] text-[#92400E]'
                      }`}
                    >
                      {req.configured ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{req.label}</p>
                        <p className="text-[11px] opacity-85">{req.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* URLs to paste in Meta for Developers */}
              <div className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
                <h3 className="font-display text-sm font-bold text-[#14213D]">
                  الروابط المطلوب لصقها داخل Meta for Developers
                </h3>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#14213D]/70">
                    1) رابط إعادة التوجيه لتسجيل الدخول (Valid OAuth Redirect URI):
                  </p>
                  <div className="flex items-center gap-2 rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] p-2">
                    <code
                      className="flex-1 truncate font-mono text-[11px] text-[#14213D]"
                      dir="ltr"
                    >
                      {displayOAuthRedirect}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyValue(displayOAuthRedirect, 'رابط OAuth Redirect')}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-2.5 text-[11px] font-bold text-[#14213D] shadow-sm cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      نسخ
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#14213D]/70">
                    2) رابط استقبال الرسائل الفوري (Webhook Callback URL):
                  </p>
                  <div className="flex items-center gap-2 rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] p-2">
                    <code
                      className="flex-1 truncate font-mono text-[11px] text-[#14213D]"
                      dir="ltr"
                    >
                      {displayWebhookUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyValue(displayWebhookUrl, 'رابط Webhook')}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-2.5 text-[11px] font-bold text-[#14213D] shadow-sm cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      نسخ
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#FAF8F5] p-3 text-[11px] leading-relaxed text-[#14213D]/80 space-y-1">
                  <p className="font-bold text-[#14213D]">
                    المتغيرات المطلوبة في Settings &gt; Secrets (على الخادم فقط):
                  </p>
                  <p className="font-mono" dir="ltr">
                    META_APP_ID · META_APP_SECRET · META_WEBHOOK_VERIFY_TOKEN
                  </p>
                  <p className="text-[#14213D]/65">
                    تأكد أن حساب الإنستغرام احترافي (Business/Creator) ومرتبط بصفحة فيسبوك، وأضف الرابطين أعلاه في تطبيق Meta ثم فعّل اشتراك حقل <code dir="ltr">messages</code>. بعدها اضغط زر «ربط الإنستغرام» — لا يتم حفظ أو عرض أي مفاتيح سرية داخل الواجهة.
                  </p>
                </div>
              </div>

              {/* WhatsApp Status Card (compact) */}
              <div className="rounded-2xl bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-display text-sm font-bold text-[#14213D]">
                    WhatsApp Cloud API
                  </span>
                  <p className="text-xs text-[#14213D]/60 font-mono" dir="ltr">
                    {status.whatsappDisplayPhone || status.whatsappPhoneNumberId || 'غير مهيأ'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold ${
                      status.whatsappConnected ? 'text-[#15803D]' : 'text-[#B45309]'
                    }`}
                  >
                    {status.whatsappConnected ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <AlertCircle className="h-4 w-4" />
                    )}
                    {status.whatsappConnected ? 'متصل' : 'بانتظار الربط'}
                  </span>
                  {status.whatsappConnected && (
                    <button
                      type="button"
                      disabled={disconnecting === 'whatsapp'}
                      onClick={() => void handleDisconnect('whatsapp')}
                      className="rounded-xl bg-[#FEF2F2] px-3 py-1.5 text-xs font-bold text-[#B91C1C] cursor-pointer"
                    >
                      فصل
                    </button>
                  )}
                </div>
              </div>

              {/* Error Log */}
              <div className="rounded-2xl bg-white p-4 shadow-sm space-y-2">
                <h3 className="font-display text-sm font-bold text-[#14213D]">سجل أخطاء الاتصال</h3>
                {errors.length === 0 ? (
                  <p className="text-xs text-[#14213D]/55">لا توجد أخطاء اتصال مسجلة.</p>
                ) : (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {errors.map((err) => (
                      <div
                        key={err.id}
                        className="rounded-xl bg-[#FEF2F2] px-3 py-2 text-[11px] text-[#991B1B]"
                      >
                        <span className="font-bold">
                          {err.channel} · {err.context}:{' '}
                        </span>
                        <span>{err.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
