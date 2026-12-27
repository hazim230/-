import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronRight,
  Clock,
  Copy,
  Image as ImageIcon,
  Instagram,
  Loader2,
  MessageCircle,
  Package,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShoppingCart,
  StickyNote,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useInstagramOAuth } from '../hooks/useInstagramOAuth.ts';
import { authFetch } from '../lib/firebase.ts';
import { uploadImageFile } from '../lib/imageUpload.ts';
import { copyTextToClipboard } from '../lib/shareUtils.ts';
import { mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings, AppUser, Product, ProductNodeWithMeta } from '../shared/types.ts';
import type {
  ConversationMessage,
  ConversationNote,
  ConversationStatus,
  ConversationSummary,
  QuickReply,
} from '../shared/messagingTypes.ts';
import { ChatProductPickerModal } from '../components/ChatProductPickerModal.tsx';
import { MetaSettingsModal } from '../components/MetaSettingsModal.tsx';

type InboxTab = 'all' | 'instagram' | 'whatsapp' | 'unread' | 'pending_order' | 'completed' | 'archived';

const TAB_LIST: Array<{ id: InboxTab; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'instagram', label: 'إنستغرام' },
  { id: 'whatsapp', label: 'واتساب' },
  { id: 'unread', label: 'غير مقروءة' },
  { id: 'pending_order', label: 'قيد الطلب' },
  { id: 'completed', label: 'مكتملة' },
  { id: 'archived', label: 'مؤرشفة' },
];

const STATUS_LABELS: Record<ConversationStatus, string> = {
  open: 'مفتوحة',
  pending_order: 'قيد الطلب',
  completed: 'مكتملة',
  archived: 'مؤرشفة',
};

const SOUND_PREF_KEY = 'elia_messages_sound_enabled';

function playSoftPing() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // ignore autoplay restriction
  }
}

interface ConnectionSummaryState {
  instagramConnected: boolean;
  instagramHandle: string;
  instagramAvatarUrl: string | null;
  instagramWebhookSubscribed: boolean;
  oauthConfigured: boolean;
  lastWebhookAt: string | null;
  missingCount: number;
}

export const MessagesPage: React.FC<{
  currentUser: AppUser;
  users: AppUser[];
  products: Product[];
  settings: AppSettings;
  cartItemCount: number;
  realtimeTick: number;
  initialDraftText?: string | null;
  onClearInitialDraft?: () => void;
  onUnreadChange: (count: number) => void;
  onCreateOrderFromConversation: (conv: ConversationSummary) => void;
  onAddBranchToCart: (product: Product, branch: ProductNodeWithMeta | null) => void;
  onOpenCart: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({
  currentUser,
  users,
  products,
  settings,
  cartItemCount,
  realtimeTick,
  initialDraftText,
  onClearInitialDraft,
  onUnreadChange,
  onCreateOrderFromConversation,
  onAddBranchToCart,
  onOpenCart,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const canReply = isAdmin || Boolean(currentUser.permissions.canReplyMessages);
  const canArchive = isAdmin || Boolean(currentUser.permissions.canArchiveMessages);
  const canDelete = isAdmin || Boolean(currentUser.permissions.canDeleteMessages);

  const [tab, setTab] = useState<InboxTab>('all');
  const [search, setSearch] = useState('');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeConv, setActiveConv] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [notes, setNotes] = useState<ConversationNote[]>([]);
  const [loadingChat, setLoadingChat] = useState(false);

  // Composer isolated local state (typing never re-renders the conversation list)
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attachedImageId, setAttachedImageId] = useState<string | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Panels & modals
  const [metaModalOpen, setMetaModalOpen] = useState(false);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [connSummary, setConnSummary] = useState<ConnectionSummaryState | null>(null);
  const [headerAvatarError, setHeaderAvatarError] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);
  const [newQrTitle, setNewQrTitle] = useState('');
  const [newQrBody, setNewQrBody] = useState('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SOUND_PREF_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const prevUnreadRef = useRef<number>(0);

  // Pre-fill draft if sent from Price & Specs tool
  useEffect(() => {
    if (initialDraftText) {
      setDraft(initialDraftText);
      onClearInitialDraft?.();
    }
  }, [initialDraftText, onClearInitialDraft]);

  const fetchConversations = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingList(true);
      try {
        const params = new URLSearchParams({ tab, search, limit: '50', offset: '0' });
        const res = await authFetch(`/api/messaging/conversations?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          conversations: ConversationSummary[];
          totalUnread: number;
        };
        setConversations(data.conversations);
        onUnreadChange(data.totalUnread);
        if (silent && data.totalUnread > prevUnreadRef.current && soundEnabled) {
          playSoftPing();
        }
        prevUnreadRef.current = data.totalUnread;
      } finally {
        if (!silent) setLoadingList(false);
      }
    },
    [tab, search, onUnreadChange, soundEnabled]
  );

  const fetchChat = useCallback(async (id: string, markRead = true) => {
    setLoadingChat(true);
    try {
      const res = await authFetch(`/api/messaging/conversations/${id}/messages?limit=100`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        conversation: ConversationSummary;
        messages: ConversationMessage[];
        notes: ConversationNote[];
      };
      setActiveConv(data.conversation);
      setMessages(data.messages);
      setNotes(data.notes);
      if (markRead && data.conversation.unreadCount > 0) {
        void authFetch(`/api/messaging/conversations/${id}/read`, { method: 'POST' });
      }
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } finally {
      setLoadingChat(false);
    }
  }, []);

  const fetchQuickReplies = useCallback(async () => {
    const res = await authFetch('/api/messaging/quick-replies');
    if (res.ok) {
      const data = (await res.json()) as { quickReplies: QuickReply[] };
      setQuickReplies(data.quickReplies);
    }
  }, []);

  const fetchConnectionSummary = useCallback(async () => {
    try {
      const res = await authFetch('/api/messaging/connection-summary');
      if (res.ok) {
        const data = (await res.json()) as ConnectionSummaryState;
        setConnSummary(data);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  const { connecting: igConnecting, startConnect: startIgConnect } = useInstagramOAuth({
    onSuccess: () => {
      onNotify('success', 'تم ربط حساب الإنستغرام بنجاح.');
      void fetchConnectionSummary();
      void fetchConversations(true);
    },
    onSelectAccount: () => {
      setMetaModalOpen(true);
      onNotify('success', 'تم العثور على أكثر من حساب إنستغرام — اختر الحساب المطلوب.');
    },
    onError: (msg) => {
      onNotify('error', msg);
      setMetaModalOpen(true);
    },
  });

  useEffect(() => {
    void fetchConversations(false);
  }, [fetchConversations]);

  useEffect(() => {
    void fetchQuickReplies();
    void fetchConnectionSummary();
  }, [fetchQuickReplies, fetchConnectionSummary]);

  useEffect(() => {
    setHeaderAvatarError(false);
    if (selectedId) void fetchChat(selectedId, true);
  }, [selectedId, fetchChat]);

  // Refresh silently on WebSocket messages:changed tick
  useEffect(() => {
    if (realtimeTick <= 0) return;
    void fetchConversations(true);
    void fetchConnectionSummary();
    if (selectedId) void fetchChat(selectedId, false);
  }, [realtimeTick]);

  // Gentle silent background fallback poll (12s) while tab is visible
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void fetchConversations(true);
      if (selectedId) void fetchChat(selectedId, false);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [fetchConversations, fetchChat, selectedId]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(SOUND_PREF_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
    if (next && 'Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined);
    }
  };

  const handleUploadAttachment = async (file: File) => {
    setUploadingImg(true);
    try {
      const id = await uploadImageFile(file);
      setAttachedImageId(id);
      onNotify('success', 'تم تجهيز الصورة للإرسال.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setUploadingImg(false);
    }
  };

  const sendPayloadToActiveChat = async (payload: {
    body: string;
    imageAssetId: string | null;
    clearComposer?: boolean;
  }) => {
    if (!selectedId || !canReply || sending) return;
    if (!payload.body.trim() && !payload.imageAssetId) return;
    setSending(true);
    const clientSendId = `snd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const res = await authFetch(`/api/messaging/conversations/${selectedId}/send`, {
        method: 'POST',
        body: JSON.stringify({
          clientSendId,
          body: payload.body.trim(),
          imageAssetId: payload.imageAssetId,
        }),
      });
      const data = (await res.json()) as { message?: ConversationMessage; error?: string };
      if (!res.ok) {
        onNotify('error', data.error || 'تعذر إرسال الرسالة.');
      } else if (payload.clearComposer) {
        setDraft('');
        setAttachedImageId(null);
      } else {
        onNotify('success', 'تم إرسال الرسالة بنجاح.');
      }
      await fetchChat(selectedId, false);
      void fetchConversations(true);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل الاتصال أثناء الإرسال.');
    } finally {
      setSending(false);
    }
  };

  const handleSend = async () => {
    await sendPayloadToActiveChat({
      body: draft,
      imageAssetId: attachedImageId,
      clearComposer: true,
    });
  };

  const handleRetryMessage = async (msgId: string) => {
    try {
      const res = await authFetch(`/api/messaging/messages/${msgId}/retry`, { method: 'POST' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) onNotify('error', data.error || 'تعذر إعادة الإرسال.');
      else onNotify('success', 'تمت إعادة الإرسال بنجاح.');
      if (selectedId) await fetchChat(selectedId, false);
    } catch {
      onNotify('error', 'فشل الاتصال أثناء إعادة الإرسال.');
    }
  };

  const updateConvField = async (patch: Record<string, unknown>, msg?: string) => {
    if (!selectedId) return;
    const res = await authFetch(`/api/messaging/conversations/${selectedId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { conversation?: ConversationSummary; error?: string };
    if (!res.ok) {
      onNotify('error', data.error || 'تعذر تحديث المحادثة.');
      return;
    }
    if (data.conversation) setActiveConv(data.conversation);
    void fetchConversations(true);
    if (msg) onNotify('success', msg);
  };

  const handleAddNote = async () => {
    if (!selectedId || !noteInput.trim()) return;
    const res = await authFetch(`/api/messaging/conversations/${selectedId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ content: noteInput.trim() }),
    });
    if (res.ok) {
      setNoteInput('');
      await fetchChat(selectedId, false);
      onNotify('success', 'تمت إضافة الملاحظة الداخلية.');
    }
  };

  const handleAddQuickReply = async () => {
    if (!isAdmin || !newQrTitle.trim() || !newQrBody.trim()) return;
    const res = await authFetch('/api/messaging/quick-replies', {
      method: 'POST',
      body: JSON.stringify({ title: newQrTitle.trim(), category: 'عام', body: newQrBody.trim() }),
    });
    if (res.ok) {
      setNewQrTitle('');
      setNewQrBody('');
      await fetchQuickReplies();
      onNotify('success', 'تمت إضافة الرد الجاهز.');
    }
  };

  const handleDeleteQuickReply = async (id: string) => {
    if (!isAdmin) return;
    const res = await authFetch(`/api/messaging/quick-replies/${id}`, { method: 'DELETE' });
    if (res.ok) await fetchQuickReplies();
  };

  const handleDeleteConversation = async () => {
    if (!selectedId || !canDelete) return;
    const res = await authFetch(`/api/messaging/conversations/${selectedId}`, { method: 'DELETE' });
    if (res.ok) {
      setSelectedId(null);
      setActiveConv(null);
      setMessages([]);
      void fetchConversations(false);
      onNotify('success', 'تم حذف المحادثة.');
    }
  };

  const listEmptyMessage = useMemo(() => {
    if (search.trim()) return 'لا توجد محادثات مطابقة للبحث.';
    if (tab === 'unread') return 'لا توجد رسائل غير مقروءة حالياً.';
    return 'لا توجد محادثات بعد — ستظهر رسائل إنستغرام وواتساب هنا فور تفعيل ربط Meta.';
  }, [tab, search]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-lg font-extrabold text-[#14213D]">الرسائل (رد يدوي فقط)</h1>
            {connSummary && (
              <button
                type="button"
                onClick={() => isAdmin && setMetaModalOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  connSummary.instagramConnected
                    ? 'bg-[#ECFDF5] text-[#15803D]'
                    : 'bg-[#FFFBEB] text-[#B45309]'
                } ${isAdmin ? 'cursor-pointer hover:opacity-85' : 'cursor-default'}`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    connSummary.instagramConnected ? 'bg-[#16A34A]' : 'bg-[#D97706]'
                  }`}
                />
                {connSummary.instagramConnected
                  ? `إنستغرام متصل ${connSummary.instagramHandle || ''}`
                  : 'إنستغرام غير متصل'}
              </button>
            )}
          </div>
          <p className="text-xs text-[#14213D]/60">
            ربط مباشر مع Instagram API الرسمية — تحديث تلقائي وإشعارات فورية بدون رد تلقائي أو ذكاء اصطناعي
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && !connSummary?.instagramConnected && (
            <button
              type="button"
              disabled={igConnecting}
              onClick={() => void startIgConnect()}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-l from-[#C13584] to-[#833AB4] px-3.5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-55 cursor-pointer"
            >
              {igConnecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Instagram className="h-4 w-4" />}
              <span>{igConnecting ? 'جاري الربط...' : 'ربط الإنستغرام'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? 'كتم صوت الإشعارات' : 'تشغيل صوت الإشعارات'}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3 text-xs font-bold text-[#14213D] cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-[#15803D]" /> : <VolumeX className="h-4 w-4 text-[#14213D]/50" />}
            <span className="hidden sm:inline">{soundEnabled ? 'الصوت مفعّل' : 'مكتوم'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void fetchConversations(false);
              void fetchConnectionSummary();
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3 text-xs font-bold text-[#14213D] cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setMetaModalOpen(true)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#14213D] px-3.5 text-xs font-bold text-white cursor-pointer"
            >
              <Settings2 className="h-4 w-4" />
              <span>إعدادات الربط</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TAB_LIST.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[38px] rounded-xl px-3.5 text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
              tab === t.id ? 'bg-[#8F485E] text-white' : 'bg-white text-[#14213D]/70 hover:bg-[#FCEEF2]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Split Inbox Layout */}
      <div className="grid min-h-[68dvh] gap-4 lg:grid-cols-12">
        {/* Conversations List */}
        <section
          className={`flex flex-col rounded-2xl bg-white shadow-sm lg:col-span-4 overflow-hidden ${
            selectedId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="border-b border-[#14213D]/8 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#14213D]/40" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم أو الهاتف أو الرسالة..."
                className="min-h-[42px] w-full rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] pr-9 pl-3 text-xs focus:border-[#8F485E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 divide-y divide-[#14213D]/6 overflow-y-auto max-h-[62dvh]">
            {loadingList && conversations.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#14213D]/55">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري تحميل المحادثات...</span>
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <MessageCircle className="mx-auto h-9 w-9 text-[#14213D]/25" />
                <p className="text-xs leading-relaxed text-[#14213D]/60">{listEmptyMessage}</p>
                {isAdmin && (
                  <div className="mt-3 flex flex-col items-center gap-2">
                    <button
                      type="button"
                      disabled={igConnecting}
                      onClick={() => void startIgConnect()}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#C13584] to-[#833AB4] px-4 text-xs font-bold text-white shadow-sm cursor-pointer disabled:opacity-55"
                    >
                      {igConnecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Instagram className="h-4 w-4" />}
                      {connSummary?.instagramConnected ? 'إعادة ربط الإنستغرام' : 'ربط الإنستغرام'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetaModalOpen(true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3.5 text-xs font-bold text-[#8F485E] cursor-pointer"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      عرض المتطلبات وإعدادات الربط
                    </button>
                  </div>
                )}
              </div>
            ) : (
              conversations.map((conv) => {
                const active = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    className={`flex w-full items-start gap-3 p-3.5 text-right transition cursor-pointer ${
                      active ? 'bg-[#FCEEF2]/65' : 'hover:bg-[#FAF8F5]'
                    }`}
                  >
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F6F3EE] text-[#14213D]">
                      {conv.customerAvatarUrl ? (
                        <img
                          src={conv.customerAvatarUrl}
                          alt={conv.customerName}
                          referrerPolicy="no-referrer"
                          className="h-11 w-11 rounded-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-sm font-extrabold">
                          {(conv.customerName || 'ز').slice(0, 1)}
                        </span>
                      )}
                      <span
                        className={`absolute -bottom-0.5 -left-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white text-white ${
                          conv.channel === 'instagram' ? 'bg-[#C13584]' : 'bg-[#16A34A]'
                        }`}
                      >
                        {conv.channel === 'instagram' ? (
                          <Instagram className="h-3 w-3" />
                        ) : (
                          <MessageCircle className="h-3 w-3" />
                        )}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1 truncate text-xs font-bold text-[#14213D]">
                          {conv.isPinned && <Pin className="h-3 w-3 text-[#8F485E] shrink-0" />}
                          {conv.customerName}
                        </span>
                        <span className="text-[10px] text-[#14213D]/50 whitespace-nowrap font-mono tabular-nums">
                          {new Date(conv.lastMessageAt).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <p className="truncate text-[11px] text-[#14213D]/65">
                        {conv.lastMessageText || 'لا توجد رسائل'}
                      </p>

                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-[#14213D]/50 truncate">
                          {STATUS_LABELS[conv.status]}
                          {conv.assignedUserName ? ` · ${conv.assignedUserName}` : ''}
                        </span>
                        {conv.unreadCount > 0 && (
                          <span className="min-w-[18px] rounded-full bg-[#B91C1C] px-1.5 py-0.5 text-center font-mono text-[10px] font-bold text-white">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Active Conversation Pane */}
        <section
          className={`flex flex-col rounded-2xl bg-white shadow-sm lg:col-span-8 overflow-hidden ${
            !selectedId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!activeConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center text-[#14213D]/50">
              <MessageCircle className="h-12 w-12 opacity-25" />
              <p className="mt-3 font-display text-base font-bold text-[#14213D]/70">اختر محادثة لعرض الرسائل</p>
              <p className="mt-1 text-xs">كل الردود يدوية بالكامل ومربوطة بحساباتك الرسمية فقط.</p>
            </div>
          ) : (
            <>
              {/* Conversation Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#14213D]/10 px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] lg:hidden cursor-pointer"
                    aria-label="العودة"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F6F3EE] text-[#14213D]">
                    {activeConv.customerAvatarUrl && !headerAvatarError ? (
                      <img
                        src={activeConv.customerAvatarUrl}
                        alt={activeConv.customerName}
                        referrerPolicy="no-referrer"
                        onError={() => setHeaderAvatarError(true)}
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-sm font-extrabold">
                        {(activeConv.customerName || 'ز').slice(0, 1)}
                      </span>
                    )}
                    <span
                      className={`absolute -bottom-0.5 -left-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white text-white ${
                        activeConv.channel === 'instagram' ? 'bg-[#C13584]' : 'bg-[#16A34A]'
                      }`}
                    >
                      {activeConv.channel === 'instagram' ? (
                        <Instagram className="h-2.5 w-2.5" />
                      ) : (
                        <MessageCircle className="h-2.5 w-2.5" />
                      )}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-sm font-extrabold text-[#14213D]">
                      {activeConv.customerName}
                    </h2>
                    <p className="truncate text-[11px] text-[#14213D]/60">
                      {activeConv.channel === 'instagram' ? 'إنستغرام' : 'واتساب'}
                      {activeConv.customerPhone ? ` · ${activeConv.customerPhone}` : ''}
                      {activeConv.customerUsername ? ` · @${activeConv.customerUsername.replace(/^@/, '')}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={activeConv.status}
                    onChange={(e) => void updateConvField({ status: e.target.value }, 'تم تغيير حالة المحادثة.')}
                    className="min-h-[36px] rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] px-2.5 text-[11px] font-bold"
                  >
                    <option value="open">مفتوحة</option>
                    <option value="pending_order">قيد الطلب</option>
                    <option value="completed">مكتملة</option>
                    {canArchive && <option value="archived">مؤرشفة</option>}
                  </select>

                  <select
                    value={activeConv.assignedUserId ?? ''}
                    onChange={(e) => {
                      const uid = e.target.value ? Number(e.target.value) : null;
                      const found = users.find((u) => u.id === uid);
                      void updateConvField(
                        { assignedUserId: uid, assignedUserName: found?.displayName || '' },
                        'تم تحديد الموظف المسؤول.'
                      );
                    }}
                    className="min-h-[36px] rounded-xl border border-[#14213D]/12 bg-white px-2.5 text-[11px] font-semibold"
                    title="تحديد الموظف المسؤول"
                  >
                    <option value="">غير معين</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.displayName}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => void updateConvField({ isPinned: !activeConv.isPinned })}
                    title="تثبيت المحادثة"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl cursor-pointer ${
                      activeConv.isPinned ? 'bg-[#FCEEF2] text-[#8F485E]' : 'bg-[#F6F3EE] text-[#14213D]/60'
                    }`}
                  >
                    <Pin className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void updateConvField({ isMuted: !activeConv.isMuted })}
                    title="كتم المحادثة"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl cursor-pointer ${
                      activeConv.isMuted ? 'bg-[#FEF2F2] text-[#B91C1C]' : 'bg-[#F6F3EE] text-[#14213D]/60'
                    }`}
                  >
                    {activeConv.isMuted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setNotesOpen((v) => !v)}
                    title="ملاحظات داخلية"
                    className={`flex h-9 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold cursor-pointer ${
                      notesOpen ? 'bg-[#FFFBEB] text-[#B45309]' : 'bg-[#F6F3EE] text-[#14213D]/70'
                    }`}
                  >
                    <StickyNote className="h-4 w-4" />
                    <span className="hidden sm:inline">{notes.length}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenCart}
                    title="فتح السلة"
                    className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3 text-xs font-bold text-[#14213D] hover:bg-[#EAE5DC] cursor-pointer"
                  >
                    <ShoppingCart className="h-3.5 w-3.5 text-[#8F485E]" />
                    <span>السلة</span>
                    {cartItemCount > 0 && (
                      <span className="min-w-[18px] rounded-full bg-[#8F485E] px-1.5 py-0.5 text-center font-mono text-[10px] font-bold text-white">
                        {cartItemCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onCreateOrderFromConversation(activeConv)}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#8F485E] px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>إنشاء طلب</span>
                  </button>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation()}
                      title="حذف المحادثة"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Linked Order Bar */}
              {activeConv.activeOrderNumber && (
                <div className="flex items-center justify-between gap-2 border-b border-[#15803D]/15 bg-[#ECFDF5] px-4 py-2 text-xs text-[#15803D]">
                  <span className="font-bold">
                    الطلب المرتبط: {activeConv.activeOrderNumber} · الحالة: {activeConv.activeOrderStatus === 'cancelled' ? 'ملغي ومُعاد للمخزون' : 'مؤكد'}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenCart}
                    className="font-bold underline cursor-pointer"
                  >
                    فتح الطلبات
                  </button>
                </div>
              )}

              {/* 24-Hour Meta Window Alert */}
              {!activeConv.windowOpen && (
                <div className="flex items-center gap-2 border-b border-[#B45309]/25 bg-[#FFFBEB] px-4 py-2.5 text-xs font-bold text-[#B45309]">
                  <Clock className="h-4 w-4 shrink-0" />
                  <span>
                    انتهت نافذة الرد العادي (24 ساعة من آخر رسالة للزبون). حسب سياسة Meta لا يمكن إرسال رد عادي خارج النافذة.
                  </span>
                </div>
              )}

              {/* Internal Notes Drawer */}
              {notesOpen && (
                <div className="border-b border-[#B45309]/20 bg-[#FFFDF5] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="اكتب ملاحظة داخلية (لا تظهر للزبون)..."
                      className="min-h-[38px] flex-1 rounded-xl border border-[#B45309]/25 bg-white px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddNote()}
                      className="min-h-[38px] rounded-xl bg-[#B45309] px-3 text-xs font-bold text-white cursor-pointer"
                    >
                      حفظ
                    </button>
                  </div>
                  <div className="max-h-28 space-y-1 overflow-y-auto">
                    {notes.map((n) => (
                      <p key={n.id} className="text-[11px] text-[#78350F]">
                        <strong>{n.createdByName}:</strong> {n.content}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Messages Stream */}
              <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#FAF8F5] p-4 max-h-[48dvh]">
                {loadingChat ? (
                  <div className="flex justify-center py-8 text-xs text-[#14213D]/55 gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري تحميل الرسائل...</span>
                  </div>
                ) : (
                  messages.map((m) => {
                    const out = m.direction === 'outbound';
                    return (
                      <div key={m.id} className={`flex flex-col ${out ? 'items-start' : 'items-end'}`}>
                        <div
                          className={`group relative max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm ${
                            out
                              ? 'bg-[#14213D] text-white'
                              : 'bg-white text-[#14213D]'
                          }`}
                        >
                          {m.attachments.map((att) =>
                            att.type === 'image' && (att.mediaAssetId || (att.remoteUrl && att.remoteUrl.startsWith('http'))) ? (
                              <img
                                key={att.id}
                                src={att.mediaAssetId ? mediaUrl(att.mediaAssetId) || '' : att.remoteUrl || ''}
                                alt="مرفق"
                                referrerPolicy="no-referrer"
                                className="mb-2 max-h-60 rounded-xl object-contain"
                              />
                            ) : (
                              <p key={att.id} className="mb-1 text-xs opacity-80">[{att.fileName || att.type}]</p>
                            )
                          )}
                          {m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
                          <div className={`mt-1 flex items-center gap-1.5 text-[10px] ${out ? 'text-white/65' : 'text-[#14213D]/45'}`}>
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {out && m.sentByName && <span>· {m.sentByName}</span>}
                            {out && m.status === 'read' && <CheckCheck className="h-3.5 w-3.5 text-[#38BDF8]" />}
                            {out && m.status === 'delivered' && <CheckCheck className="h-3.5 w-3.5" />}
                            {out && m.status === 'sent' && <Check className="h-3.5 w-3.5" />}
                            {out && m.status === 'failed' && <AlertTriangle className="h-3.5 w-3.5 text-[#FCA5A5]" />}
                            {m.body && (
                              <button
                                type="button"
                                onClick={() => void copyTextToClipboard(m.body).then(() => onNotify('success', 'تم نسخ الرسالة.'))}
                                className="mr-1 opacity-70 hover:opacity-100 cursor-pointer"
                                title="نسخ"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        {out && m.status === 'failed' && (
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-[#B91C1C]">
                            <span>{m.errorMessage || 'فشل الإرسال'}</span>
                            <button
                              type="button"
                              onClick={() => void handleRetryMessage(m.id)}
                              className="font-bold underline cursor-pointer"
                            >
                              إعادة المحاولة
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {/* Quick Replies Picker (inserts ONLY into input — never auto-sends) */}
              {quickOpen && (
                <div className="border-t border-[#14213D]/10 bg-white p-3 space-y-2.5 max-h-56 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#14213D]">الردود الجاهزة اليدوية (توضع في حقل الكتابة فقط)</span>
                    <button type="button" onClick={() => setQuickOpen(false)} className="text-[#14213D]/50 cursor-pointer">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {quickReplies.map((qr) => (
                      <div key={qr.id} className="inline-flex items-center gap-1 rounded-xl bg-[#FCEEF2] pr-2.5 pl-1 py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setDraft((d) => (d.trim() ? `${d.trim()}\n${qr.body}` : qr.body));
                            setQuickOpen(false);
                          }}
                          className="text-[11px] font-bold text-[#8F485E] cursor-pointer"
                        >
                          {qr.title}
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteQuickReply(qr.id)}
                            className="p-0.5 text-[#8F485E]/50 hover:text-[#B91C1C] cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {isAdmin && (
                    <div className="flex flex-wrap gap-2 border-t border-[#14213D]/8 pt-2">
                      <input
                        type="text"
                        value={newQrTitle}
                        onChange={(e) => setNewQrTitle(e.target.value)}
                        placeholder="عنوان الرد..."
                        className="min-h-[36px] w-36 rounded-xl border border-[#14213D]/15 px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        value={newQrBody}
                        onChange={(e) => setNewQrBody(e.target.value)}
                        placeholder="نص الرد الجاهز..."
                        className="min-h-[36px] flex-1 rounded-xl border border-[#14213D]/15 px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddQuickReply()}
                        className="flex min-h-[36px] items-center gap-1 rounded-xl bg-[#14213D] px-3 text-xs font-bold text-white cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        إضافة
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Composer */}
              <div className="border-t border-[#14213D]/10 bg-white p-3 space-y-2">
                {attachedImageId && (
                  <div className="flex items-center gap-2.5 rounded-xl bg-[#ECFDF5]/70 px-3 py-2 text-xs text-[#15803D]">
                    <img
                      src={mediaUrl(attachedImageId) || ''}
                      alt="معاينة الصورة"
                      className="h-10 w-10 rounded-lg object-cover border border-[#15803D]/25"
                    />
                    <span className="flex-1 font-bold">صورة مرفقة جاهزة للإرسال</span>
                    <button
                      type="button"
                      onClick={() => setAttachedImageId(null)}
                      className="text-[#B91C1C] font-bold cursor-pointer"
                    >
                      إزالة
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-1.5 sm:gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadAttachment(f);
                      e.target.value = '';
                    }}
                  />

                  <button
                    type="button"
                    disabled={!canReply || uploadingImg}
                    onClick={() => fileInputRef.current?.click()}
                    title="إرفاق صورة"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] cursor-pointer disabled:opacity-40"
                  >
                    {uploadingImg ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-5 w-5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setProductPickerOpen(true)}
                    title="إرسال كليشة السعر والمواصفات وصورة منتج"
                    className="flex h-11 shrink-0 items-center gap-1 rounded-xl bg-[#FCEEF2] px-2.5 text-[#8F485E] hover:bg-[#F8DCE6] cursor-pointer"
                  >
                    <Package className="h-4 w-4" />
                    <span className="hidden sm:inline text-xs font-bold">منتج</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuickOpen((v) => !v)}
                    title="ردود جاهزة يدوية"
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer ${
                      quickOpen ? 'bg-[#FCEEF2] text-[#8F485E]' : 'bg-[#F6F3EE] text-[#14213D]'
                    }`}
                  >
                    <Zap className="h-5 w-5" />
                  </button>

                  <textarea
                    rows={1}
                    value={draft}
                    disabled={!canReply}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={canReply ? 'اكتب ردك اليدوي هنا...' : 'ليست لديك صلاحية الرد على الرسائل'}
                    className="min-h-[44px] max-h-28 flex-1 resize-none rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] px-3.5 py-2.5 text-sm focus:border-[#8F485E] focus:bg-white focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={!canReply || sending || (!draft.trim() && !attachedImageId)}
                    onClick={() => void handleSend()}
                    className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#14213D] px-4 text-xs font-bold text-white hover:bg-[#1E2F54] disabled:opacity-45 cursor-pointer"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    <span>إرسال</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      <MetaSettingsModal
        open={metaModalOpen}
        onClose={() => setMetaModalOpen(false)}
        onStatusChange={() => {
          void fetchConnectionSummary();
          void fetchConversations(true);
        }}
        onNotify={onNotify}
      />

      <ChatProductPickerModal
        open={productPickerOpen}
        products={products}
        settings={settings}
        canReply={canReply}
        sending={sending}
        onClose={() => setProductPickerOpen(false)}
        onSendProductToChat={async ({ caption, imageAssetId }) => {
          await sendPayloadToActiveChat({
            body: caption,
            imageAssetId,
            clearComposer: false,
          });
        }}
        onInsertCaptionToDraft={(caption, imageAssetId) => {
          setDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${caption}` : caption));
          if (imageAssetId) setAttachedImageId(imageAssetId);
          onNotify('success', 'تم وضع الكليشة في خانة الكتابة.');
        }}
        onAddProductToCart={(product, branch) => {
          onAddBranchToCart(product, branch);
        }}
      />
    </div>
  );
};
