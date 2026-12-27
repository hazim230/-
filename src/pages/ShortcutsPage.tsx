import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Pin,
  PinOff,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  applyShortcutPrefs,
  getAccessibleShortcuts,
  getToneClasses,
  normalizeShortcutPrefs,
  SHORTCUT_CATEGORIES,
  type ShortcutDefinition,
  type ShortcutId,
} from '../shared/shortcutsConfig.ts';
import type { AppUser, ShortcutPrefs } from '../shared/types.ts';
import { ShortcutIcon } from '../components/ShortcutIcon.tsx';

export const ShortcutsPage: React.FC<{
  user: AppUser;
  prefs: ShortcutPrefs;
  onSavePrefs: (next: ShortcutPrefs) => void;
  onRunShortcut: (id: ShortcutId) => void;
  cartCount?: number;
  unreadMessagesCount?: number;
  adminUnreadCount?: number;
}> = ({
  user,
  prefs,
  onSavePrefs,
  onRunShortcut,
  cartCount = 0,
  unreadMessagesCount = 0,
  adminUnreadCount = 0,
}) => {
  const [query, setQuery] = useState('');
  const [editOrder, setEditOrder] = useState(false);

  const normalizedPrefs = useMemo(() => normalizeShortcutPrefs(prefs), [prefs]);
  const accessible = useMemo(() => getAccessibleShortcuts(user), [user]);
  const ordered = useMemo(
    () => applyShortcutPrefs(accessible, normalizedPrefs),
    [accessible, normalizedPrefs]
  );

  const pinnedSet = useMemo(
    () => new Set(normalizedPrefs.pinned),
    [normalizedPrefs]
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!normalizedQuery) return ordered;
    return ordered.filter(
      (s) =>
        s.label.toLowerCase().includes(normalizedQuery) ||
        s.description.toLowerCase().includes(normalizedQuery)
    );
  }, [ordered, normalizedQuery]);

  const pinnedItems = useMemo(
    () => filtered.filter((s) => pinnedSet.has(s.id)),
    [filtered, pinnedSet]
  );

  const togglePin = (id: ShortcutId) => {
    const nextPinned = pinnedSet.has(id)
      ? normalizedPrefs.pinned.filter((x) => x !== id)
      : [...normalizedPrefs.pinned, id];
    onSavePrefs({
      pinned: nextPinned,
      order: normalizedPrefs.order.length ? normalizedPrefs.order : ordered.map((s) => s.id),
    });
  };

  const moveShortcut = (id: ShortcutId, direction: 'up' | 'down') => {
    const currentIds = ordered.map((s) => s.id);
    const idx = currentIds.indexOf(id);
    if (idx < 0) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentIds.length) return;
    const nextOrder = [...currentIds];
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved);
    onSavePrefs({
      pinned: normalizedPrefs.pinned,
      order: nextOrder,
    });
  };

  const renderBadge = (id: ShortcutId) => {
    if (id === 'cart' && cartCount > 0) {
      return (
        <span className="absolute -top-1.5 -left-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#8F485E] px-1 font-mono text-[10px] font-extrabold text-white shadow-sm">
          {cartCount > 99 ? '99+' : cartCount}
        </span>
      );
    }
    if (id === 'customers_messages' && unreadMessagesCount > 0) {
      return (
        <span className="absolute -top-1.5 -left-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#B91C1C] px-1 font-mono text-[10px] font-extrabold text-white shadow-sm">
          {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
        </span>
      );
    }
    if (id === 'notifications' && adminUnreadCount > 0) {
      return (
        <span className="absolute -top-1.5 -left-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#E11D48] px-1 font-mono text-[10px] font-extrabold text-white shadow-sm">
          {adminUnreadCount > 99 ? '99+' : adminUnreadCount}
        </span>
      );
    }
    return null;
  };

  const renderCard = (s: ShortcutDefinition, globalIndex: number) => {
    const tone = getToneClasses(s.tone);
    const isPinned = pinnedSet.has(s.id);
    return (
      <div
        key={s.id}
        className="group relative flex flex-col justify-between rounded-2xl border border-[#14213D]/10 bg-white p-3.5 shadow-sm transition hover:border-[#6D28D9]/35 hover:shadow-md"
      >
        <button
          type="button"
          onClick={() => onRunShortcut(s.id)}
          className="flex flex-col items-start text-right cursor-pointer min-w-0 w-full"
        >
          <div className="relative flex h-11 w-11 items-center justify-center rounded-xl transition group-hover:scale-[1.03] shrink-0">
            <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone.iconBg} ${tone.iconText}`}>
              <ShortcutIcon id={s.id} className="h-5 w-5" />
            </div>
            {renderBadge(s.id)}
          </div>
          <span className="mt-3 font-display text-sm font-extrabold text-[#14213D] line-clamp-1">
            {s.label}
          </span>
          <span className="mt-0.5 text-[11px] leading-relaxed text-[#14213D]/60 line-clamp-2">
            {s.description}
          </span>
        </button>

        <div className="mt-3 flex items-center justify-between gap-1 border-t border-[#14213D]/8 pt-2">
          <button
            type="button"
            onClick={() => togglePin(s.id)}
            title={isPinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'}
            className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[11px] font-bold transition cursor-pointer ${
              isPinned
                ? 'bg-[#F3EEFF] text-[#6D28D9]'
                : 'text-[#14213D]/55 hover:bg-[#F6F3EE] hover:text-[#14213D]'
            }`}
          >
            {isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
            <span>{isPinned ? 'مثبّت' : 'تثبيت'}</span>
          </button>

          {editOrder && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={globalIndex <= 0}
                onClick={() => moveShortcut(s.id, 'up')}
                aria-label="تقديم الاختصار"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F6F3EE] text-[#14213D] disabled:opacity-35 hover:bg-[#EFEAE2] cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={globalIndex >= ordered.length - 1}
                onClick={() => moveShortcut(s.id, 'down')}
                aria-label="تأخير الاختصار"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F6F3EE] text-[#14213D] disabled:opacity-35 hover:bg-[#EFEAE2] cursor-pointer"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const orderedIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    ordered.forEach((s, i) => map.set(s.id, i));
    return map;
  }, [ordered]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header & Search */}
      <div className="rounded-3xl bg-white p-5 shadow-sm sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#14213D]">
              الاختصارات
            </h1>
            <p className="mt-1 text-sm text-[#14213D]/65">
              جميع وظائف النظام منظمة حسب الفئات — ثبّت المفضلة ورتّبها كما يناسبك.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditOrder((v) => !v)}
            className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition shrink-0 cursor-pointer ${
              editOrder
                ? 'bg-[#6D28D9] text-white'
                : 'bg-[#F6F3EE] text-[#14213D] hover:bg-[#EFEAE2]'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>{editOrder ? 'إنهاء إعادة الترتيب' : 'ترتيب الاختصارات'}</span>
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#14213D]/40" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن أي وظيفة (مثال: السلة، المرتجعات، الأرباح، الموظفين...)"
            className="min-h-[48px] w-full rounded-2xl border border-[#14213D]/12 bg-[#F6F3EE] pr-12 pl-4 text-sm text-[#14213D] placeholder:text-[#14213D]/45 focus:border-[#6D28D9] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Pinned Favorites Section */}
      {pinnedItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 px-1">
            <Pin className="h-4 w-4 text-[#6D28D9]" />
            <h2 className="font-display text-base font-extrabold text-[#14213D]">
              المثبّتة في الأعلى ({pinnedItems.length})
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pinnedItems.map((s) => renderCard(s, orderedIndexMap.get(s.id) ?? 0))}
          </div>
        </section>
      )}

      {/* Categorized Sections */}
      {SHORTCUT_CATEGORIES.map((cat) => {
        const items = filtered.filter((s) => s.category === cat.id);
        if (items.length === 0) return null;
        return (
          <section key={cat.id} className="space-y-3">
            <div className="px-1">
              <h2 className="font-display text-base font-extrabold text-[#14213D]">
                {cat.title}
              </h2>
              <p className="text-xs text-[#14213D]/55">{cat.description}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {items.map((s) => renderCard(s, orderedIndexMap.get(s.id) ?? 0))}
            </div>
          </section>
        );
      })}

      {filtered.length === 0 && (
        <div className="rounded-3xl bg-white p-10 text-center shadow-sm">
          <p className="font-display text-base font-bold text-[#14213D]">
            لا توجد وظيفة مطابقة لـ «{query}»
          </p>
        </div>
      )}
    </div>
  );
};
