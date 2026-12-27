import { useCallback, useEffect, useRef, useState } from 'react';
import { authFetch } from '../lib/firebase.ts';

function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export function useInstagramOAuth(options: {
  onSuccess: () => void;
  onSelectAccount?: () => void;
  onError: (msg: string) => void;
}) {
  const [connecting, setConnecting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data?.type) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        callbacksRef.current.onSuccess();
      } else if (data.type === 'OAUTH_AUTH_SELECT_ACCOUNT') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        if (callbacksRef.current.onSelectAccount) {
          callbacksRef.current.onSelectAccount();
        } else {
          callbacksRef.current.onSuccess();
        }
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        callbacksRef.current.onError(data.error || 'فشل ربط حساب الإنستغرام.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [stopPolling]);

  const startConnect = useCallback(async () => {
    setConnecting(true);
    try {
      const res = await authFetch('/api/messaging/instagram/oauth/url');
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setConnecting(false);
        callbacksRef.current.onError(
          data.error || 'تعذر إنشاء رابط تسجيل الدخول الرسمي من Meta.'
        );
        return;
      }

      // Open Meta's OAuth authorization URL directly (never a container route)
      const popup = window.open(
        data.url,
        'instagram_oauth_popup',
        'width=620,height=740,scrollbars=yes,resizable=yes'
      );
      if (!popup) {
        setConnecting(false);
        callbacksRef.current.onError(
          'المتصفح منع فتح نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة (Popups) لهذا الموقع والمحاولة مرة أخرى.'
        );
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        // Re-check status in case Cross-Origin-Opener-Policy severed window.opener
        try {
          const checkRes = await authFetch('/api/messaging/connection-summary');
          if (checkRes.ok) {
            const summary = (await checkRes.json()) as { instagramConnected?: boolean };
            if (summary.instagramConnected) {
              callbacksRef.current.onSuccess();
            }
          }
        } catch {
          // ignore transient check errors
        }
      }, 600);
    } catch (err) {
      setConnecting(false);
      callbacksRef.current.onError(
        err instanceof Error ? err.message : 'تعذر بدء عملية ربط الإنستغرام.'
      );
    }
  }, [stopPolling]);

  return { connecting, startConnect };
}
