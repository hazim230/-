import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import { useRealtime } from './hooks/useRealtime.ts';
import {
  DEFAULT_ADMIN_NOTIFICATION_PREFS,
  hasEffectivePermission,
  type AdminNotificationRecord,
  type AppSettings,
  type AppUser,
  type DashboardSummary,
  type InventoryLog,
  type Product,
  type ProductNode,
  type ProductNodeWithMeta,
  type RealtimeEvent,
  type ShortcutPrefs,
  type ThemeMode,
} from './shared/types.ts';
import type { ShortcutId } from './shared/shortcutsConfig.ts';
import type { OrderRecord } from './shared/orderTypes.ts';
import { useCart } from './lib/useCart.ts';
import { AppShell, type AppPage } from './components/AppShell.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { CloneProductModal } from './components/CloneProductModal.tsx';
import { ConfirmModal } from './components/ConfirmModal.tsx';
import { NodeFormModal } from './components/NodeFormModal.tsx';
import { ProductFormModal } from './components/ProductFormModal.tsx';
import {
  buildAvailableText,
  buildProductDetailsText,
  copyTextToClipboard,
} from './lib/shareUtils.ts';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ShortcutsPage } from './pages/ShortcutsPage.tsx';
import { LogsPage } from './pages/LogsPage.tsx';
import { ProductsPage } from './pages/ProductsPage.tsx';
import { ProductTreePage } from './pages/ProductTreePage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SettingsUsersPage } from './pages/SettingsUsersPage.tsx';
import { StoryDesignerPage } from './pages/StoryDesignerPage.tsx';
import { CartPage } from './pages/CartPage.tsx';
import { CatalogsManagerPage } from './pages/CatalogsManagerPage.tsx';
import { MessagesPage } from './pages/MessagesPage.tsx';
import { AdminNotificationsPage } from './pages/AdminNotificationsPage.tsx';
import {
  playAdminNotificationSound,
  showBrowserAdminNotification,
} from './lib/adminNotificationSound.ts';
import { WarehouseAssistantWidget } from './components/WarehouseAssistantWidget.tsx';
import { MarketingStudioModal } from './components/MarketingStudioModal.tsx';
import { ShareAvailableModal } from './components/ShareAvailableModal.tsx';
import { PriceSpecsCardModal } from './components/PriceSpecsCardModal.tsx';
import { ProfitCalculatorModal } from './components/ProfitCalculatorModal.tsx';
import {
  WelcomeSplash,
  markWelcomeShownForUser,
  resetWelcomeSession,
  shouldShowWelcomeForUser,
} from './components/WelcomeSplash.tsx';
import type { ConversationSummary } from './shared/messagingTypes.ts';

const DEFAULT_SETTINGS: AppSettings = {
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

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseSignedIn, setFirebaseSignedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [productsStatusFilter, setProductsStatusFilter] = useState<
    'all' | 'in_stock' | 'low_stock' | 'out_of_stock'
  >('all');

  const [products, setProducts] = useState<Product[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [logs, setLogs] = useState<InventoryLog[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [initialLoading, setInitialLoading] = useState(false);
  const cart = useCart(currentUser?.id);

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteProductTarget, setDeleteProductTarget] = useState<Product | null>(null);
  const [deleteProductBusy, setDeleteProductBusy] = useState(false);

  const [nodeModalOpen, setNodeModalOpen] = useState(false);
  const [editingNode, setEditingNode] = useState<ProductNode | null>(null);
  const [nodeDefaultParentId, setNodeDefaultParentId] = useState<string | null>(null);
  const [nodeFocusSpecs, setNodeFocusSpecs] = useState(false);
  const [deleteNodeTarget, setDeleteNodeTarget] = useState<ProductNode | null>(null);
  const [deleteNodeBusy, setDeleteNodeBusy] = useState(false);

  const [storyProductId, setStoryProductId] = useState<string | null>(null);
  const [storyMarketingText, setStoryMarketingText] = useState<string | null>(null);
  const [storyReturnPage, setStoryReturnPage] = useState<AppPage>('products');
  const [marketingProduct, setMarketingProduct] = useState<Product | null>(null);
  const [cloneProduct, setCloneProduct] = useState<Product | null>(null);

  // New modals & welcome splash
  const [showWelcome, setShowWelcome] = useState(false);
  const [shareAvailableOpen, setShareAvailableOpen] = useState(false);
  const [priceSpecsOpen, setPriceSpecsOpen] = useState(false);
  const [priceSpecsProductId, setPriceSpecsProductId] = useState<string | null>(null);
  const [profitCalcOpen, setProfitCalcOpen] = useState(false);

  // Per-user theme mode & shortcut preferences
  const [savingTheme, setSavingTheme] = useState(false);
  const [cartNavTarget, setCartNavTarget] = useState<{
    tab: 'cart' | 'orders';
    statusFilter: 'all' | 'confirmed' | 'cancelled';
    tick: number;
  }>({ tab: 'cart', statusFilter: 'all', tick: 0 });

  // Messaging state
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [messagesRealtimeTick, setMessagesRealtimeTick] = useState(0);
  const [messagesDraftText, setMessagesDraftText] = useState<string | null>(null);
  const [linkedConversation, setLinkedConversation] = useState<{ id: string; label: string } | null>(null);

  const [resetProductTarget, setResetProductTarget] = useState<Product | null>(null);
  const [resetProductBusy, setResetProductBusy] = useState(false);
  const [resetBranchTarget, setResetBranchTarget] = useState<ProductNode | null>(null);
  const [resetBranchBusy, setResetBranchBusy] = useState(false);
  const [restoreLogTarget, setRestoreLogTarget] = useState<InventoryLog | null>(null);
  const [restoreLogBusy, setRestoreLogBusy] = useState(false);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<OrderRecord | null>(null);
  const [cancelOrderBusy, setCancelOrderBusy] = useState(false);
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<OrderRecord | null>(null);
  const [deleteOrderBusy, setDeleteOrderBusy] = useState(false);

  // Admin-only notifications state (never populated or displayed for employees)
  const [adminNotifications, setAdminNotifications] = useState<AdminNotificationRecord[]>([]);
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [loadingAdminNotifs, setLoadingAdminNotifs] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Sync per-user Dark Mode onto <html> (independent per employee; resets to light when signed out)
  const activeThemeMode: ThemeMode = currentUser?.themeMode === 'dark' ? 'dark' : 'light';
  useEffect(() => {
    if (!currentUser) {
      document.documentElement.classList.remove('dark');
      return;
    }
    document.documentElement.classList.toggle('dark', activeThemeMode === 'dark');
    try {
      window.localStorage.setItem(`makhzani_theme_${currentUser.id}`, activeThemeMode);
    } catch {
      // ignore storage errors
    }
  }, [currentUser?.id, activeThemeMode, currentUser]);

  const handleChangeTheme = useCallback(
    async (nextMode: ThemeMode) => {
      if (!currentUser) return;
      const prevMode = currentUser.themeMode;
      setCurrentUser((prev) => (prev ? { ...prev, themeMode: nextMode } : prev));
      setSavingTheme(true);
      try {
        const res = await authFetch('/api/users/me/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ themeMode: nextMode }),
        });
        const data = (await res.json()) as { user?: AppUser; error?: string };
        if (!res.ok || !data.user) {
          throw new Error(data.error || 'تعذر حفظ تفضيل المظهر.');
        }
        setCurrentUser(data.user);
        notify('success', nextMode === 'dark' ? 'تم تفعيل الوضع الليلي لحسابك.' : 'تم تفعيل الوضع النهاري لحسابك.');
      } catch (err) {
        setCurrentUser((prev) => (prev ? { ...prev, themeMode: prevMode } : prev));
        notify('error', err instanceof Error ? err.message : 'تعذر حفظ تفضيل المظهر.');
      } finally {
        setSavingTheme(false);
      }
    },
    [currentUser, notify]
  );

  const handleSaveShortcutPrefs = useCallback(
    async (nextPrefs: ShortcutPrefs) => {
      if (!currentUser) return;
      const prevPrefs = currentUser.shortcutPrefs;
      setCurrentUser((prev) => (prev ? { ...prev, shortcutPrefs: nextPrefs } : prev));
      try {
        const res = await authFetch('/api/users/me/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ shortcutPrefs: nextPrefs }),
        });
        const data = (await res.json()) as { user?: AppUser; error?: string };
        if (!res.ok || !data.user) {
          throw new Error(data.error || 'تعذر حفظ ترتيب الاختصارات.');
        }
        setCurrentUser(data.user);
      } catch (err) {
        setCurrentUser((prev) => (prev ? { ...prev, shortcutPrefs: prevPrefs } : prev));
        notify('error', err instanceof Error ? err.message : 'تعذر حفظ ترتيب الاختصارات.');
      }
    },
    [currentUser, notify]
  );

  const activePageRef = useRef<AppPage>(activePage);
  activePageRef.current = activePage;

  const fetchMe = useCallback(async () => {
    try {
      setAuthError(null);
      const res = await authFetch('/api/me');
      const data = (await res.json()) as {
        user?: AppUser;
        settings?: AppSettings;
        error?: string;
      };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'تعذر التحقق من الحساب.');
      }
      setCurrentUser(data.user);
      if (data.settings) setSettings(data.settings);
      return data.user;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل الحساب.');
      return null;
    }
  }, []);

  const refreshProducts = useCallback(async () => {
    const res = await authFetch('/api/products');
    if (res.ok) {
      const data = (await res.json()) as { products: Product[] };
      setProducts(data.products);
    }
  }, []);

  const refreshDashboard = useCallback(async () => {
    const res = await authFetch('/api/dashboard');
    if (res.ok) {
      const data = (await res.json()) as { summary: DashboardSummary; settings: AppSettings };
      setSummary(data.summary);
      if (data.settings) setSettings(data.settings);
    }
  }, []);

  const refreshLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await authFetch('/api/logs?limit=300');
      if (res.ok) {
        const data = (await res.json()) as { logs: InventoryLog[] };
        setLogs(data.logs);
      }
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  const refreshUsers = useCallback(async () => {
    const res = await authFetch('/api/users');
    if (res.ok) {
      const data = (await res.json()) as { users: AppUser[] };
      setUsers(data.users);
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await authFetch('/api/orders?limit=150');
      if (res.ok) {
        const data = (await res.json()) as { orders: OrderRecord[] };
        setOrders(data.orders);
      }
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  const prevGlobalUnreadRef = useRef<number | null>(null);

  const playIncomingMessageAlert = useCallback((newCount: number) => {
    let soundOn = true;
    try {
      soundOn = localStorage.getItem('elia_messages_sound_enabled') !== '0';
    } catch {
      soundOn = true;
    }
    if (soundOn) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 720;
          gain.gain.value = 0.06;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.16);
        }
      } catch {
        // ignore autoplay restrictions
      }
    }
    if (activePageRef.current !== 'messages') {
      notify('success', `وصلت رسالة جديدة في قسم الرسائل (${newCount} غير مقروءة).`);
    }
    if (
      document.visibilityState === 'hidden' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification('رسالة جديدة في مخزني', {
          body: `لديك ${newCount} رسالة غير مقروءة.`,
          icon: '/pwa-192x192.png',
        });
      } catch {
        // ignore notification errors
      }
    }
  }, [notify]);

  const refreshUnreadMessages = useCallback(async (fromRealtime = false) => {
    try {
      const res = await authFetch('/api/messaging/unread-count');
      if (res.ok) {
        const data = (await res.json()) as { totalUnread?: number };
        const next = Number(data.totalUnread) || 0;
        const prev = prevGlobalUnreadRef.current;
        prevGlobalUnreadRef.current = next;
        setUnreadMessagesCount(next);
        if (fromRealtime && prev !== null && next > prev) {
          playIncomingMessageAlert(next);
        }
      }
    } catch {
      // ignore transient error
    }
  }, [playIncomingMessageAlert]);

  const refreshAdminNotifications = useCallback(async () => {
    const user = currentUserRef.current;
    if (!user || user.role !== 'admin') return;
    setLoadingAdminNotifs(true);
    try {
      const res = await authFetch('/api/admin/notifications?limit=200');
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: AdminNotificationRecord[];
          unreadCount?: number;
        };
        setAdminNotifications(Array.isArray(data.notifications) ? data.notifications : []);
        setAdminUnreadCount(Number(data.unreadCount) || 0);
      }
    } catch {
      // ignore transient errors
    } finally {
      setLoadingAdminNotifs(false);
    }
  }, []);

  const handleMarkAdminNotifRead = useCallback(
    async (id: number) => {
      if (currentUserRef.current?.role !== 'admin') return;
      try {
        const res = await authFetch(`/api/admin/notifications/${id}/read`, {
          method: 'POST',
        });
        if (res.ok) {
          const data = (await res.json()) as { unreadCount?: number };
          setAdminNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
          );
          if (typeof data.unreadCount === 'number') {
            setAdminUnreadCount(data.unreadCount);
          } else {
            setAdminUnreadCount((prev) => Math.max(0, prev - 1));
          }
        }
      } catch {
        notify('error', 'تعذر تحديث حالة الإشعار.');
      }
    },
    [notify]
  );

  const handleMarkAllAdminNotifsRead = useCallback(async () => {
    if (currentUserRef.current?.role !== 'admin') return;
    try {
      const res = await authFetch('/api/admin/notifications/read-all', {
        method: 'POST',
      });
      if (res.ok) {
        setAdminNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setAdminUnreadCount(0);
        notify('success', 'تم تحديد جميع الإشعارات كمقروءة.');
      }
    } catch {
      notify('error', 'تعذر تحديد الإشعارات كمقروءة.');
    }
  }, [notify]);

  const handleOpenAdminNotifEntity = useCallback(
    (notif: AdminNotificationRecord) => {
      if (!notif.isRead) {
        void handleMarkAdminNotifRead(notif.id);
      }
      if (notif.entityType === 'order') {
        setCartNavTarget((prev) => ({ tab: 'orders', statusFilter: 'all', tick: prev.tick + 1 }));
        setActivePage('cart');
        void refreshOrders();
      } else if (notif.entityType === 'product' && notif.entityId) {
        setSelectedProductId(notif.entityId);
        setActivePage('tree');
      } else if (notif.category === 'customers') {
        setActivePage('messages');
        void refreshUnreadMessages();
      } else if (notif.category === 'other') {
        setActivePage('settings');
        if (currentUserRef.current?.role === 'admin') void refreshUsers();
      }
    },
    [handleMarkAdminNotifRead, refreshOrders, refreshUnreadMessages, refreshUsers]
  );

  const handleRunShortcut = useCallback(
    (id: ShortcutId) => {
      const user = currentUserRef.current;
      if (!user) return;
      switch (id) {
        case 'warehouse':
          setProductsStatusFilter('all');
          setActivePage('products');
          break;
        case 'orders':
          setCartNavTarget((prev) => ({ tab: 'orders', statusFilter: 'all', tick: prev.tick + 1 }));
          setActivePage('cart');
          void refreshOrders();
          break;
        case 'returns_cancelled':
          setCartNavTarget((prev) => ({
            tab: 'orders',
            statusFilter: 'cancelled',
            tick: prev.tick + 1,
          }));
          setActivePage('cart');
          void refreshOrders();
          break;
        case 'cart':
          setCartNavTarget((prev) => ({
            tab: 'cart',
            statusFilter: prev.statusFilter,
            tick: prev.tick + 1,
          }));
          setActivePage('cart');
          break;
        case 'customers_messages':
          if (user.role === 'admin' || Boolean(user.permissions.canViewMessages)) {
            setActivePage('messages');
            void refreshUnreadMessages();
          } else {
            setCartNavTarget((prev) => ({ tab: 'orders', statusFilter: 'all', tick: prev.tick + 1 }));
            setActivePage('cart');
            void refreshOrders();
          }
          break;
        case 'catalog':
          if (user.role === 'admin') {
            setActivePage('catalogs');
          } else {
            setShareAvailableOpen(true);
          }
          break;
        case 'profit_calculator':
          setProfitCalcOpen(true);
          break;
        case 'reports':
          setActivePage('reports');
          void refreshLogs();
          break;
        case 'employees':
        case 'settings':
          setActivePage('settings');
          if (user.role === 'admin') void refreshUsers();
          break;
        case 'notifications':
          if (user.role === 'admin') {
            setActivePage('notifications');
            void refreshAdminNotifications();
          }
          break;
        case 'story_designer':
          setStoryReturnPage(activePageRef.current);
          setActivePage('story');
          break;
        case 'share_available':
          setShareAvailableOpen(true);
          break;
        case 'logs':
          setActivePage('logs');
          void refreshLogs();
          break;
      }
    },
    [refreshAdminNotifications, refreshLogs, refreshOrders, refreshUnreadMessages, refreshUsers]
  );

  const refreshAllData = useCallback(
    async (user: AppUser) => {
      const tasks: Array<Promise<unknown>> = [
        refreshDashboard(),
        refreshOrders(),
        refreshUnreadMessages(),
      ];
      if (hasEffectivePermission(user, 'canViewProducts')) tasks.push(refreshProducts());
      if (hasEffectivePermission(user, 'canViewLogs')) tasks.push(refreshLogs());
      if (user.role === 'admin') {
        tasks.push(refreshUsers());
        tasks.push(
          (async () => {
            setLoadingAdminNotifs(true);
            try {
              const res = await authFetch('/api/admin/notifications?limit=200');
              if (res.ok) {
                const data = (await res.json()) as {
                  notifications?: AdminNotificationRecord[];
                  unreadCount?: number;
                };
                setAdminNotifications(
                  Array.isArray(data.notifications) ? data.notifications : []
                );
                setAdminUnreadCount(Number(data.unreadCount) || 0);
              }
            } finally {
              setLoadingAdminNotifs(false);
            }
          })()
        );
      }
      await Promise.all(tasks);
    },
    [refreshDashboard, refreshOrders, refreshProducts, refreshLogs, refreshUsers, refreshUnreadMessages]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        resetWelcomeSession();
        setShowWelcome(false);
        setFirebaseSignedIn(false);
        setCurrentUser(null);
        setProducts([]);
        setSummary(null);
        setLogs([]);
        setUsers([]);
        setAdminNotifications([]);
        setAdminUnreadCount(0);
        setAuthReady(true);
        return;
      }
      setFirebaseSignedIn(true);
      setInitialLoading(true);
      try {
        const me = await fetchMe();
        if (me && me.isActive) {
          if (shouldShowWelcomeForUser(me.id)) {
            markWelcomeShownForUser(me.id);
            setShowWelcome(true);
          }
          await refreshAllData(me);
        }
      } finally {
        setInitialLoading(false);
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [fetchMe, refreshAllData]);

  // Coalesced / debounced Real-time WebSocket updates to prevent re-render storms while typing
  const pendingRtRef = useRef({
    products: false,
    dashboard: false,
    orders: false,
    logs: false,
    me: false,
    users: false,
  });
  const rtTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentUserRef = useRef<AppUser | null>(currentUser);
  currentUserRef.current = currentUser;

  useEffect(() => {
    return () => {
      if (rtTimerRef.current) {
        clearTimeout(rtTimerRef.current);
        rtTimerRef.current = null;
      }
    };
  }, []);

  const flushRealtimeRefresh = useCallback(() => {
    rtTimerRef.current = null;
    const user = currentUserRef.current;
    if (!user?.isActive) return;
    const flags = pendingRtRef.current;
    const page = activePageRef.current;

    const doProducts = flags.products;
    const doDashboard = flags.dashboard && page === 'dashboard';
    const doOrders = flags.orders && page === 'cart';
    const doLogs =
      flags.logs &&
      (page === 'logs' || page === 'reports') &&
      hasEffectivePermission(user, 'canViewLogs');
    const doMe = flags.me;
    const doUsers = flags.users && user.role === 'admin' && page === 'settings';

    flags.products = false;
    flags.dashboard = false;
    flags.orders = false;
    flags.logs = false;
    flags.me = false;
    flags.users = false;

    if (doProducts) void refreshProducts();
    if (doDashboard) void refreshDashboard();
    if (doOrders) void refreshOrders();
    if (doLogs) void refreshLogs();
    if (doMe) void fetchMe();
    if (doUsers) void refreshUsers();
  }, [fetchMe, refreshDashboard, refreshLogs, refreshOrders, refreshProducts, refreshUsers]);

  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      if (!currentUserRef.current?.isActive) return;
      const flags = pendingRtRef.current;
      if (
        event.type === 'product:created' ||
        event.type === 'product:updated' ||
        event.type === 'product:deleted' ||
        event.type === 'node:changed' ||
        event.type === 'stock:updated' ||
        event.type === 'bulk:changed' ||
        event.type === 'order:changed'
      ) {
        flags.products = true;
        flags.dashboard = true;
        flags.logs = true;
        if (event.type === 'order:changed') flags.orders = true;
      } else if (event.type === 'user:changed') {
        flags.me = true;
        flags.users = true;
      } else if (event.type === 'settings:changed') {
        flags.dashboard = true;
        flags.products = true;
      } else if (event.type === 'messages:changed') {
        setMessagesRealtimeTick((t) => t + 1);
        void refreshUnreadMessages(true);
        return;
      } else if (event.type === 'admin_notification:created') {
        const user = currentUserRef.current;
        if (!user || user.role !== 'admin') return;
        const notif = event.notification;
        if (notif) {
          setAdminNotifications((prev) =>
            prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]
          );
          if (!notif.isRead) {
            setAdminUnreadCount((prev) => prev + 1);
          }
          const prefs = user.notificationPrefs ?? DEFAULT_ADMIN_NOTIFICATION_PREFS;
          const categoryAllowed = prefs.categories?.[notif.category] !== false;
          if (categoryAllowed) {
            if (prefs.soundEnabled) {
              playAdminNotificationSound(prefs.soundTone, prefs.soundVolume);
            }
            if (activePageRef.current !== 'notifications') {
              notify('success', notif.title);
            }
            if (prefs.browserPushEnabled) {
              showBrowserAdminNotification(notif);
            }
          }
        } else {
          void refreshAdminNotifications();
        }
        return;
      } else if (event.type === 'admin_notification:read') {
        if (currentUserRef.current?.role === 'admin') {
          void refreshAdminNotifications();
        }
        return;
      } else {
        return;
      }

      if (rtTimerRef.current) clearTimeout(rtTimerRef.current);
      // Slightly gentler coalescing on CartPage so typing never stutters on colleague updates
      const delay = activePageRef.current === 'cart' ? 1200 : 450;
      rtTimerRef.current = setTimeout(flushRealtimeRefresh, delay);
    },
    [flushRealtimeRefresh, notify, refreshAdminNotifications, refreshUnreadMessages]
  );

  const { activeUsers } = useRealtime({
    enabled: Boolean(currentUser?.isActive && firebaseSignedIn),
    onEvent: handleRealtimeEvent,
  });

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category.trim()) set.add(p.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [products]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId]
  );

  const inCartQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < cart.items.length; i += 1) {
      const it = cart.items[i];
      const key = `${it.productId}::${it.nodeId ?? 'BASE'}`;
      map[key] = (map[key] ?? 0) + it.quantity;
    }
    return map;
  }, [cart.items]);

  // Stock & CRUD actions
  const handleAdjustNodeStock = async (
    node: ProductNode,
    mode: 'delta' | 'set',
    value: number
  ) => {
    // Optimistic update for snappy mobile feel
    const previousProducts = products;
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== node.productId) return p;
        const nextNodes = p.nodes.map((n) => {
          if (n.id !== node.id) return n;
          const nextQty = Math.max(0, mode === 'delta' ? n.quantity + value : value);
          return { ...n, quantity: nextQty };
        });
        return { ...p, nodes: nextNodes };
      })
    );
    try {
      const res = await authFetch(`/api/nodes/${node.id}/stock`, {
        method: 'POST',
        body: JSON.stringify({ mode, value }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر تعديل الكمية.');
      await Promise.all([refreshProducts(), refreshDashboard()]);
    } catch (err) {
      setProducts(previousProducts);
      notify('error', err instanceof Error ? err.message : 'تعذر تعديل الكمية.');
    }
  };

  const handleAdjustBaseStock = async (
    product: Product,
    mode: 'delta' | 'set',
    value: number
  ) => {
    try {
      const res = await authFetch(`/api/products/${product.id}/stock`, {
        method: 'POST',
        body: JSON.stringify({ mode, value }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر تعديل الكمية.');
      await Promise.all([refreshProducts(), refreshDashboard()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر تعديل الكمية.');
    }
  };

  const handleReorderNode = async (node: ProductNode, direction: 'up' | 'down') => {
    try {
      const res = await authFetch(`/api/nodes/${node.id}/reorder`, {
        method: 'POST',
        body: JSON.stringify({ direction }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر تغيير الترتيب.');
      await refreshProducts();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'حدث خطأ.');
    }
  };

  const handleCopyAvailable = async (product: Product) => {
    const text = buildAvailableText(product, settings);
    const ok = await copyTextToClipboard(text);
    notify(ok ? 'success' : 'error', ok ? 'تم نسخ المتوفر.' : 'تعذر النسخ إلى الحافظة.');
  };

  const handleCopyDetails = async (product: Product) => {
    const text = buildProductDetailsText(product, settings);
    const ok = await copyTextToClipboard(text);
    notify(ok ? 'success' : 'error', ok ? 'تم نسخ تفاصيل المنتج.' : 'تعذر النسخ إلى الحافظة.');
  };

  const confirmDeleteProduct = async () => {
    if (!deleteProductTarget) return;
    setDeleteProductBusy(true);
    try {
      const res = await authFetch(`/api/products/${deleteProductTarget.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر حذف المنتج.');
      if (selectedProductId === deleteProductTarget.id) {
        setSelectedProductId(null);
        setActivePage('products');
      }
      setDeleteProductTarget(null);
      notify('success', 'تم حذف المنتج بنجاح.');
      await Promise.all([refreshProducts(), refreshDashboard()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'حدث خطأ أثناء الحذف.');
    } finally {
      setDeleteProductBusy(false);
    }
  };

  const confirmDeleteNode = async () => {
    if (!deleteNodeTarget) return;
    setDeleteNodeBusy(true);
    try {
      const res = await authFetch(`/api/nodes/${deleteNodeTarget.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر حذف الفرع.');
      setDeleteNodeTarget(null);
      notify('success', 'تم حذف الفرع من الشجرة.');
      await Promise.all([refreshProducts(), refreshDashboard()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'حدث خطأ أثناء الحذف.');
    } finally {
      setDeleteNodeBusy(false);
    }
  };

  const confirmResetProductStock = async () => {
    if (!resetProductTarget) return;
    setResetProductBusy(true);
    try {
      const res = await authFetch(`/api/products/${resetProductTarget.id}/reset-stock`, {
        method: 'POST',
      });
      const data = (await res.json()) as { error?: string; zeroedCount?: number };
      if (!res.ok) throw new Error(data.error || 'تعذر تصفير مخزون المنتج.');
      setResetProductTarget(null);
      notify(
        'success',
        'تم تصفير مخزون المنتج بالكامل وجميع فروعه مع الاحتفاظ ببياناته. يمكنك التراجع من السجل.'
      );
      await Promise.all([
        refreshProducts(),
        refreshDashboard(),
        hasEffectivePermission(currentUser, 'canViewLogs') ? refreshLogs() : Promise.resolve(),
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر تصفير مخزون المنتج.');
    } finally {
      setResetProductBusy(false);
    }
  };

  const confirmResetBranchStock = async () => {
    if (!resetBranchTarget) return;
    setResetBranchBusy(true);
    try {
      const res = await authFetch(`/api/nodes/${resetBranchTarget.id}/reset-stock`, {
        method: 'POST',
      });
      const data = (await res.json()) as { error?: string; zeroedCount?: number };
      if (!res.ok) throw new Error(data.error || 'تعذر تصفير الفرع.');
      setResetBranchTarget(null);
      notify(
        'success',
        'تم تصفير هذا الفرع وجميع فروعه الفرعية. يمكنك استعادة الكميات من السجل.'
      );
      await Promise.all([
        refreshProducts(),
        refreshDashboard(),
        hasEffectivePermission(currentUser, 'canViewLogs') ? refreshLogs() : Promise.resolve(),
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر تصفير الفرع.');
    } finally {
      setResetBranchBusy(false);
    }
  };

  const confirmRestoreResetLog = async () => {
    if (!restoreLogTarget) return;
    setRestoreLogBusy(true);
    try {
      const res = await authFetch(`/api/logs/${restoreLogTarget.id}/restore-reset`, {
        method: 'POST',
      });
      const data = (await res.json()) as { error?: string; restoredCount?: number };
      if (!res.ok) throw new Error(data.error || 'تعذر استعادة الكميات السابقة.');
      setRestoreLogTarget(null);
      notify('success', 'تمت استعادة الكميات السابقة بنجاح.');
      await Promise.all([refreshProducts(), refreshDashboard(), refreshLogs()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر استعادة الكميات السابقة.');
    } finally {
      setRestoreLogBusy(false);
    }
  };

  const confirmCancelOrder = async () => {
    if (!cancelOrderTarget) return;
    setCancelOrderBusy(true);
    try {
      const res = await authFetch(`/api/orders/${cancelOrderTarget.id}/cancel`, {
        method: 'POST',
      });
      const data = (await res.json()) as { order?: OrderRecord; error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر إلغاء الطلب.');
      setCancelOrderTarget(null);
      notify('success', 'تم إلغاء الطلب وإرجاع جميع كمياته إلى المخزون.');
      await Promise.all([
        refreshOrders(),
        refreshProducts(),
        refreshDashboard(),
        hasEffectivePermission(currentUser, 'canViewLogs') ? refreshLogs() : Promise.resolve(),
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر إلغاء الطلب.');
    } finally {
      setCancelOrderBusy(false);
    }
  };

  const confirmDeleteOrder = async () => {
    if (!deleteOrderTarget || currentUser?.role !== 'admin') return;
    setDeleteOrderBusy(true);
    try {
      const res = await authFetch(`/api/orders/${deleteOrderTarget.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'تعذر حذف الطلب.');
      setDeleteOrderTarget(null);
      notify('success', 'تم حذف الطلب بنجاح.');
      await Promise.all([
        refreshOrders(),
        refreshProducts(),
        refreshDashboard(),
        hasEffectivePermission(currentUser, 'canViewLogs') ? refreshLogs() : Promise.resolve(),
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر حذف الطلب.');
    } finally {
      setDeleteOrderBusy(false);
    }
  };

  const handleAddProductToCart = (product: Product) => {
    const maxAvailable = product.nodes.length === 0 ? product.baseStock : undefined;
    const res = cart.addItem({
      productId: product.id,
      nodeId: null,
      productName: product.name,
      productCode: product.code,
      branchPath: 'المنتج الرئيسي',
      unitPrice: product.salePrice,
      quantity: 1,
      imageId: product.imageId,
      maxAvailable,
    });
    if (!res.ok) {
      notify('error', res.reason || 'الكمية غير متوفرة حالياً في المخزن.');
      return;
    }
    notify('success', `تمت إضافة «${product.name}» إلى السلة.`);
  };

  const handleAddBranchToCart = (
    product: Product,
    node: ProductNodeWithMeta | null,
    quantity = 1
  ) => {
    const safeQty = Math.max(1, Math.floor(quantity || 1));
    const maxAvailable = node
      ? node.quantity
      : product.nodes.length === 0
        ? product.baseStock
        : undefined;
    const res = cart.addItem({
      productId: product.id,
      nodeId: node ? node.id : null,
      productName: product.name,
      productCode: product.code,
      branchPath: node ? node.pathLabel || node.name : 'المنتج الرئيسي',
      unitPrice: product.salePrice,
      quantity: safeQty,
      imageId: node?.imageId ?? product.imageId,
      maxAvailable,
    });
    if (!res.ok) {
      notify('error', res.reason || 'الكمية المطلوبة غير متوفرة في المخزن.');
      return;
    }
    notify(
      'success',
      safeQty > 1
        ? `تمت إضافة ${safeQty} قطع من «${product.name}${node ? ` – ${node.name}` : ''}» إلى السلة.`
        : `تمت إضافة «${product.name}${node ? ` – ${node.name}` : ''}» إلى السلة.`
    );
  };

  // Stable memoized callbacks for React.memo(CartPage)
  const { clearCart: clearCartFn, setLastConfirmedOrder: setLastConfirmedOrderFn } = cart;
  const handleClearCart = useCallback(() => {
    clearCartFn();
    setLastConfirmedOrderFn(null);
  }, [clearCartFn, setLastConfirmedOrderFn]);

  const handleOrderConfirmed = useCallback(
    (order: OrderRecord) => {
      setLastConfirmedOrderFn(order);
      clearCartFn();
      void refreshOrders();
      void refreshProducts();
      void refreshDashboard();
      if (hasEffectivePermission(currentUserRef.current, 'canViewLogs')) {
        void refreshLogs();
      }
    },
    [clearCartFn, setLastConfirmedOrderFn, refreshOrders, refreshProducts, refreshDashboard, refreshLogs]
  );

  const handleRefreshOrdersCb = useCallback(() => {
    void refreshOrders();
  }, [refreshOrders]);

  const handleCancelOrderClick = useCallback((order: OrderRecord) => {
    setCancelOrderTarget(order);
  }, []);

  const handleDeleteOrderClick = useCallback((order: OrderRecord) => {
    setDeleteOrderTarget(order);
  }, []);

  const handleBrowseProducts = useCallback(() => {
    setActivePage('products');
  }, []);

  // Loading state
  if (!authReady || (firebaseSignedIn && initialLoading)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F3EE] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#6D28D9]" />
        <p className="text-sm font-medium text-[#14213D]/70">جاري تحميل مخزني...</p>
      </div>
    );
  }

  // Unauthenticated or Pending Approval Gate
  if (!firebaseSignedIn || !currentUser || !currentUser.isActive) {
    return (
      <AuthGate
        pendingUser={currentUser}
        error={authError}
        onSignedIn={async () => {
          const me = await fetchMe();
          if (me && me.isActive) await refreshAllData(me);
        }}
      />
    );
  }

  const canAddProduct = hasEffectivePermission(currentUser, 'canAddProducts');
  const canEditProduct = hasEffectivePermission(currentUser, 'canEditProducts');
  const canDeleteProduct = hasEffectivePermission(currentUser, 'canDeleteProducts');
  const canManageTree = hasEffectivePermission(currentUser, 'canManageTree');
  const canAdjustStock = hasEffectivePermission(currentUser, 'canAdjustStock');
  const canResetStock = hasEffectivePermission(currentUser, 'canResetStock');
  const canCancelOrders = hasEffectivePermission(currentUser, 'canCancelOrders');
  const canViewLogs = hasEffectivePermission(currentUser, 'canViewLogs');

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={(page) => {
          setActivePage(page);
          if (page === 'story') {
            setStoryReturnPage('dashboard');
          }
          if (page === 'dashboard') void refreshDashboard();
          if (page === 'logs' || page === 'reports') void refreshLogs();
          if (page === 'settings' && currentUser.role === 'admin') void refreshUsers();
          if (page === 'messages') void refreshUnreadMessages();
          if (page === 'notifications' && currentUser.role === 'admin') {
            void refreshAdminNotifications();
          }
        }}
        user={currentUser}
        settings={settings}
        activeUsers={activeUsers}
        cartCount={cart.totalUnits}
        unreadMessagesCount={unreadMessagesCount}
        adminUnreadCount={currentUser.role === 'admin' ? adminUnreadCount : 0}
        onOpenShareAvailable={() => setShareAvailableOpen(true)}
        onSignOut={() => {
          resetWelcomeSession();
          void logOut();
        }}
        onQuickAddProduct={() => {
          setEditingProduct(null);
          setProductModalOpen(true);
        }}
      >
        {activePage === 'dashboard' && (
          <DashboardPage
            user={currentUser}
            shortcutPrefs={currentUser.shortcutPrefs}
            products={products}
            summary={summary}
            settings={settings}
            canAddProduct={canAddProduct}
            cartCount={cart.totalUnits}
            unreadMessagesCount={unreadMessagesCount}
            adminUnreadCount={currentUser.role === 'admin' ? adminUnreadCount : 0}
            onAddProduct={() => {
              setEditingProduct(null);
              setProductModalOpen(true);
            }}
            onOpenTree={(productId) => {
              setSelectedProductId(productId);
              setActivePage('tree');
            }}
            onOpenProductsFilter={(status) => {
              setProductsStatusFilter(status);
              setActivePage('products');
            }}
            onRunShortcut={handleRunShortcut}
            onOpenAllShortcuts={() => setActivePage('shortcuts')}
          />
        )}

        {activePage === 'shortcuts' && (
          <ShortcutsPage
            user={currentUser}
            prefs={currentUser.shortcutPrefs}
            onSavePrefs={(next) => void handleSaveShortcutPrefs(next)}
            onRunShortcut={handleRunShortcut}
            cartCount={cart.totalUnits}
            unreadMessagesCount={unreadMessagesCount}
            adminUnreadCount={currentUser.role === 'admin' ? adminUnreadCount : 0}
          />
        )}

        {activePage === 'products' && (
          <ProductsPage
            products={products}
            categories={categories}
            settings={settings}
            statusFilter={productsStatusFilter}
            onStatusFilterChange={setProductsStatusFilter}
            canAddProduct={canAddProduct}
            canEditProduct={canEditProduct}
            canDeleteProduct={canDeleteProduct}
            canAdjustStock={canAdjustStock}
            onAddProduct={() => {
              setEditingProduct(null);
              setProductModalOpen(true);
            }}
            onEditProduct={(p) => {
              setEditingProduct(p);
              setProductModalOpen(true);
            }}
            onDeleteProduct={(p) => setDeleteProductTarget(p)}
            onOpenTree={(productId) => {
              setSelectedProductId(productId);
              setActivePage('tree');
            }}
            onAdjustBaseStock={handleAdjustBaseStock}
            onCopyAvailable={(p) => void handleCopyAvailable(p)}
            onCopyDetails={(p) => void handleCopyDetails(p)}
            onOpenStory={(p) => {
              setStoryProductId(p.id);
              setStoryReturnPage('products');
              setActivePage('story');
            }}
            onCloneProduct={(p) => setCloneProduct(p)}
            onAddProductToCart={handleAddProductToCart}
            onOpenShareAvailable={() => setShareAvailableOpen(true)}
            onOpenPriceSpecs={() => {
              setPriceSpecsProductId(null);
              setPriceSpecsOpen(true);
            }}
          />
        )}

        {activePage === 'tree' && selectedProduct && (
          <ProductTreePage
            product={selectedProduct}
            settings={settings}
            canManageTree={canManageTree}
            canAdjustStock={canAdjustStock}
            canEditProduct={canEditProduct}
            canAddProduct={canAddProduct}
            canResetStock={canResetStock}
            onBack={() => setActivePage('products')}
            onEditProduct={() => {
              setEditingProduct(selectedProduct);
              setProductModalOpen(true);
            }}
            onAddRootBranch={() => {
              setEditingNode(null);
              setNodeDefaultParentId(null);
              setNodeFocusSpecs(false);
              setNodeModalOpen(true);
            }}
            onAddChildBranch={(parentId) => {
              setEditingNode(null);
              setNodeDefaultParentId(parentId);
              setNodeFocusSpecs(false);
              setNodeModalOpen(true);
            }}
            onAddSpecToNode={(node) => {
              setEditingNode(node);
              setNodeDefaultParentId(node.parentId);
              setNodeFocusSpecs(true);
              setNodeModalOpen(true);
            }}
            onEditNode={(node) => {
              setEditingNode(node);
              setNodeDefaultParentId(node.parentId);
              setNodeFocusSpecs(false);
              setNodeModalOpen(true);
            }}
            onDeleteNode={(node) => setDeleteNodeTarget(node)}
            onReorderNode={handleReorderNode}
            onAdjustNodeStock={handleAdjustNodeStock}
            onAdjustBaseStock={handleAdjustBaseStock}
            onCopyAvailable={() => void handleCopyAvailable(selectedProduct)}
            onCopyDetails={() => void handleCopyDetails(selectedProduct)}
            onOpenStory={() => {
              setStoryProductId(selectedProduct.id);
              setStoryMarketingText(null);
              setStoryReturnPage('tree');
              setActivePage('story');
            }}
            onOpenMarketing={() => setMarketingProduct(selectedProduct)}
            onOpenPriceSpecs={() => {
              setPriceSpecsProductId(selectedProduct.id);
              setPriceSpecsOpen(true);
            }}
            onCloneProduct={() => setCloneProduct(selectedProduct)}
            onResetProductStock={() => setResetProductTarget(selectedProduct)}
            onResetBranchStock={(node) => setResetBranchTarget(node)}
            onAddBranchToCart={(node, qty) => handleAddBranchToCart(selectedProduct, node, qty)}
            inCartQtyMap={inCartQtyMap}
          />
        )}

        {activePage === 'tree' && !selectedProduct && (
          <div className="mx-auto max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
            <p className="font-display text-lg font-bold text-[#14213D]">لم يتم اختيار منتج</p>
            <button
              type="button"
              onClick={() => setActivePage('products')}
              className="mt-4 min-h-[44px] rounded-xl bg-[#14213D] px-6 text-sm font-semibold text-white cursor-pointer"
            >
              العودة إلى قائمة المنتجات
            </button>
          </div>
        )}

        {activePage === 'cart' && (
          <CartPage
            userId={currentUser.id}
            isAdmin={currentUser.role === 'admin'}
            products={products}
            items={cart.items}
            distinctCount={cart.distinctCount}
            totalUnits={cart.totalUnits}
            deliveryFee={cart.deliveryFee}
            discount={cart.discount}
            effectiveDiscount={cart.effectiveDiscount}
            paymentMethod={cart.paymentMethod}
            customer={cart.customer}
            orderSource={cart.orderSource}
            orderSourceOther={cart.orderSourceOther}
            customerSyncVersion={cart.customerSyncVersion}
            draftResetVersion={cart.draftResetVersion}
            clientRequestId={cart.clientRequestId}
            subtotal={cart.subtotal}
            totalAmount={cart.totalAmount}
            lastConfirmedOrder={cart.lastConfirmedOrder}
            orders={orders}
            loadingOrders={loadingOrders}
            canAdjustStock={canAdjustStock}
            canCancelOrders={canCancelOrders}
            initialTab={cartNavTarget.tab}
            initialOrderStatusFilter={cartNavTarget.statusFilter}
            initialNavTick={cartNavTarget.tick}
            onAddItem={cart.addItem}
            onUpdateQty={cart.updateItemQty}
            onRemoveItem={cart.removeItem}
            onSetDeliveryFee={cart.setDeliveryFee}
            onSetDiscount={cart.setDiscount}
            onSetPaymentMethod={cart.setPaymentMethod}
            onUpdateCustomer={cart.updateCustomer}
            onSetOrderSource={cart.setOrderSource}
            onSetOrderSourceOther={cart.setOrderSourceOther}
            onClearCart={handleClearCart}
            onStartNewOrder={handleClearCart}
            onOrderConfirmed={handleOrderConfirmed}
            onRefreshOrders={handleRefreshOrdersCb}
            onCancelOrder={handleCancelOrderClick}
            onDeleteOrder={currentUser.role === 'admin' ? handleDeleteOrderClick : undefined}
            onBrowseProducts={handleBrowseProducts}
            linkedConversationId={linkedConversation?.id ?? null}
            linkedConversationLabel={linkedConversation?.label ?? null}
            onClearLinkedConversation={() => setLinkedConversation(null)}
            onNotify={notify}
          />
        )}

        {activePage === 'messages' && (
          <MessagesPage
            currentUser={currentUser}
            users={users}
            products={products}
            settings={settings}
            cartItemCount={cart.totalUnits}
            realtimeTick={messagesRealtimeTick}
            initialDraftText={messagesDraftText}
            onClearInitialDraft={() => setMessagesDraftText(null)}
            onUnreadChange={setUnreadMessagesCount}
            onCreateOrderFromConversation={(conv: ConversationSummary) => {
              cart.updateCustomer(
                {
                  name: conv.customerName || '',
                  phone: conv.customerPhone || '',
                },
                true
              );
              cart.setOrderSource(conv.channel === 'instagram' ? 'instagram' : 'whatsapp');
              setLinkedConversation({
                id: conv.id,
                label: `${conv.customerName} (${conv.channel === 'instagram' ? 'إنستغرام' : 'واتساب'})`,
              });
              setCartNavTarget((prev) => ({ tab: 'cart', statusFilter: prev.statusFilter, tick: prev.tick + 1 }));
              setActivePage('cart');
              notify('success', `تم نقل بيانات «${conv.customerName}» إلى السلة.`);
            }}
            onAddBranchToCart={handleAddBranchToCart}
            onOpenCart={() => setActivePage('cart')}
            onNotify={notify}
          />
        )}

        {activePage === 'story' && (
          <StoryDesignerPage
            products={products}
            initialProductId={storyProductId}
            initialMarketingText={storyMarketingText}
            onClearMarketingText={() => setStoryMarketingText(null)}
            settings={settings}
            onBack={() => setActivePage(storyReturnPage)}
            onNotify={notify}
          />
        )}

        {activePage === 'catalogs' && currentUser.role === 'admin' && (
          <CatalogsManagerPage
            products={products}
            settings={settings}
            onNotify={notify}
          />
        )}

        {activePage === 'logs' && (
          <LogsPage
            logs={logs}
            loading={loadingLogs}
            canResetStock={canResetStock}
            onRestoreReset={(log) => setRestoreLogTarget(log)}
            onRefresh={() => void refreshLogs()}
          />
        )}

        {activePage === 'reports' && (
          <ReportsPage
            products={products}
            logs={logs}
            settings={settings}
            isAdmin={currentUser.role === 'admin'}
            onNotify={notify}
            onDataImported={() => {
              void refreshAllData(currentUser);
            }}
          />
        )}

        {activePage === 'notifications' && currentUser.role === 'admin' && (
          <AdminNotificationsPage
            notifications={adminNotifications}
            unreadCount={adminUnreadCount}
            loading={loadingAdminNotifs}
            onRefresh={() => void refreshAdminNotifications()}
            onMarkRead={handleMarkAdminNotifRead}
            onMarkAllRead={handleMarkAllAdminNotifsRead}
            onOpenEntity={handleOpenAdminNotifEntity}
            onOpenSoundSettings={() => {
              setActivePage('settings');
              void refreshUsers();
            }}
          />
        )}

        {activePage === 'settings' && (
          <SettingsUsersPage
            currentUser={currentUser}
            settings={settings}
            users={users}
            onRefreshUsers={() => void refreshUsers()}
            onSettingsUpdated={(next) => setSettings(next)}
            onUserPrefsUpdated={(next) => setCurrentUser(next)}
            onOpenCatalogs={currentUser.role === 'admin' ? () => setActivePage('catalogs') : undefined}
            themeMode={activeThemeMode}
            savingTheme={savingTheme}
            onChangeTheme={(mode) => void handleChangeTheme(mode)}
            onSignOut={() => void logOut()}
            onNotify={notify}
          />
        )}
      </AppShell>

      {/* Profit Calculator Modal */}
      <ProfitCalculatorModal
        open={profitCalcOpen}
        products={products}
        onClose={() => setProfitCalcOpen(false)}
      />

      {/* Product Form Modal */}
      <ProductFormModal
        open={productModalOpen}
        editingProduct={editingProduct}
        categories={categories}
        currencyLabel={settings.currencyLabel}
        onClose={() => setProductModalOpen(false)}
        onSaved={(saved) => {
          notify('success', editingProduct ? 'تم تحديث بيانات المنتج.' : 'تمت إضافة المنتج بنجاح.');
          void Promise.all([refreshProducts(), refreshDashboard()]);
          if (!editingProduct) {
            setSelectedProductId(saved.id);
          }
        }}
      />

      {/* Dynamic Tree Node Modal */}
      {selectedProduct && (
        <NodeFormModal
          open={nodeModalOpen}
          productId={selectedProduct.id}
          allNodes={selectedProduct.nodes}
          editingNode={editingNode}
          defaultParentId={nodeDefaultParentId}
          initialFocusSpecs={nodeFocusSpecs}
          onClose={() => setNodeModalOpen(false)}
          onSaved={() => {
            notify('success', editingNode ? 'تم تحديث الفرع.' : 'تمت إضافة الفرع إلى الشجرة.');
            void Promise.all([refreshProducts(), refreshDashboard()]);
          }}
        />
      )}

      {/* Clone Product Tree Modal */}
      <CloneProductModal
        open={Boolean(cloneProduct)}
        sourceProduct={cloneProduct}
        currencyLabel={settings.currencyLabel}
        onClose={() => setCloneProduct(null)}
        onCloned={(created) => {
          setProducts((prev) => (prev.some((p) => p.id === created.id) ? prev : [created, ...prev]));
          setSelectedProductId(created.id);
          setActivePage('tree');
          notify('success', 'تم نسخ شجرة المنتج بنجاح.');
          void Promise.all([refreshProducts(), refreshDashboard()]);
        }}
      />

      {/* Delete Product Confirmation */}
      <ConfirmModal
        open={Boolean(deleteProductTarget)}
        title="حذف المنتج"
        message={`هل أنت متأكد من حذف «${deleteProductTarget?.name}» وجميع فروعه في الشجرة؟ سيبقى سجل العمليات السابقة محفوظاً.`}
        confirmLabel="حذف المنتج"
        danger
        loading={deleteProductBusy}
        onCancel={() => setDeleteProductTarget(null)}
        onConfirm={() => void confirmDeleteProduct()}
      />

      {/* Delete Tree Node Confirmation */}
      <ConfirmModal
        open={Boolean(deleteNodeTarget)}
        title="حذف الفرع"
        message={`هل أنت متأكد من حذف «${deleteNodeTarget?.name}»؟ في حال وجود فروع تابعة له فسيتم حذفها أيضاً.`}
        confirmLabel="حذف الفرع"
        danger
        loading={deleteNodeBusy}
        onCancel={() => setDeleteNodeTarget(null)}
        onConfirm={() => void confirmDeleteNode()}
      />

      {/* Full Product Stock Reset Confirmation */}
      <ConfirmModal
        open={Boolean(resetProductTarget)}
        title="تصفير مخزون المنتج بالكامل"
        message="هل أنت متأكد من تصفير مخزون المنتج بالكامل وجميع فروعه؟"
        confirmLabel="تصفير المخزون"
        danger
        loading={resetProductBusy}
        onCancel={() => setResetProductTarget(null)}
        onConfirm={() => void confirmResetProductStock()}
      />

      {/* Subtree Branch Stock Reset Confirmation */}
      <ConfirmModal
        open={Boolean(resetBranchTarget)}
        title="تصفير الفرع وفروعه الفرعية"
        message={`هل أنت متأكد من تصفير «${resetBranchTarget?.name}» وجميع فروعه الفرعية؟`}
        confirmLabel="تصفير الفرع"
        danger
        loading={resetBranchBusy}
        onCancel={() => setResetBranchTarget(null)}
        onConfirm={() => void confirmResetBranchStock()}
      />

      {/* Restore Stock Reset Snapshot Confirmation */}
      <ConfirmModal
        open={Boolean(restoreLogTarget)}
        title="استعادة الكميات السابقة"
        message={`هل أنت متأكد من استعادة الكميات السابقة لـ «${restoreLogTarget?.productName}» من هذه العملية؟`}
        confirmLabel="استعادة الكميات"
        loading={restoreLogBusy}
        onCancel={() => setRestoreLogTarget(null)}
        onConfirm={() => void confirmRestoreResetLog()}
      />

      {/* Cancel Order & Restore Stock Confirmation */}
      <ConfirmModal
        open={Boolean(cancelOrderTarget)}
        title="إلغاء الطلب وإرجاع الكميات"
        message={`هل أنت متأكد من إلغاء الطلب ${cancelOrderTarget?.orderNumber} وإرجاع جميع كمياته إلى المخزون؟`}
        confirmLabel="إلغاء الطلب وإرجاع الكميات"
        danger
        loading={cancelOrderBusy}
        onCancel={() => setCancelOrderTarget(null)}
        onConfirm={() => void confirmCancelOrder()}
      />

      {/* Delete Order Confirmation (Admin Only) */}
      {currentUser.role === 'admin' && (
        <ConfirmModal
          open={Boolean(deleteOrderTarget)}
          title="حذف الطلب نهائياً"
          message={`هل أنت متأكد من حذف الطلب ${deleteOrderTarget?.orderNumber} نهائياً؟ (إن كان مؤكداً ستتم إعادة كمياته إلى المخزون قبل الحذف)`}
          confirmLabel="حذف الطلب"
          danger
          loading={deleteOrderBusy}
          onCancel={() => setDeleteOrderTarget(null)}
          onConfirm={() => void confirmDeleteOrder()}
        />
      )}

      {/* AI Marketing Content Studio Modal */}
      {marketingProduct && (
        <MarketingStudioModal
          open={Boolean(marketingProduct)}
          primaryProduct={marketingProduct}
          allProducts={products}
          onClose={() => setMarketingProduct(null)}
          onSendToStory={(prod, text) => {
            setStoryProductId(prod.id);
            setStoryMarketingText(text);
            setStoryReturnPage('tree');
            setActivePage('story');
          }}
          onNotify={notify}
        />
      )}

      {/* Floating AI Warehouse Assistant (accessible from every page) */}
      <WarehouseAssistantWidget
        settings={settings}
        liftForCartBar={cart.totalUnits > 0 && (activePage === 'products' || activePage === 'tree')}
        onOpenProduct={(productId) => {
          setSelectedProductId(productId);
          setActivePage('tree');
        }}
        onNotify={notify}
      />

      {/* Share Available Products (Real PNG Catalog Images, Zero Links) */}
      <ShareAvailableModal
        open={shareAvailableOpen}
        products={products}
        settings={settings}
        onClose={() => setShareAvailableOpen(false)}
        onNotify={notify}
      />

      {/* Price & Specs Card Generator Tool */}
      <PriceSpecsCardModal
        open={priceSpecsOpen}
        products={products}
        initialProductId={priceSpecsProductId}
        settings={settings}
        onClose={() => setPriceSpecsOpen(false)}
        onSendToMessages={(text) => {
          setMessagesDraftText(text);
          setActivePage('messages');
        }}
        onNotify={notify}
      />

      {/* Animated Iraq-Time Welcome Splash (3s auto-dismiss + Skip) */}
      {showWelcome && (
        <WelcomeSplash
          user={currentUser}
          storeName={settings.storeName || 'مخزني'}
          onDismiss={() => setShowWelcome(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold text-white shadow-xl transition no-print max-w-[calc(100vw-2rem)] ${
            cart.totalUnits > 0 && (activePage === 'products' || activePage === 'tree')
              ? 'bottom-[calc(156px+max(8px,env(safe-area-inset-bottom,0px)))] lg:bottom-[108px]'
              : 'bottom-[calc(76px+max(8px,env(safe-area-inset-bottom,0px)))] md:bottom-6'
          } ${
            toast.type === 'success' ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </>
  );
}
