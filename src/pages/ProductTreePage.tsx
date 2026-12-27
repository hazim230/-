import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  Copy,
  CopyPlus,
  FileText,
  GitFork,
  Home,
  Image as ImageIcon,
  ListTree,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildProductTree,
  formatNumber,
  formatPrice,
  mediaUrl,
} from '../shared/treeUtils.ts';
import type {
  AppSettings,
  Product,
  ProductNode,
  ProductNodeWithMeta,
} from '../shared/types.ts';
import { ProductThumbnail, StockStatusText } from '../components/StockBadge.tsx';

const InlineQtyControl: React.FC<{
  quantity: number;
  threshold: number;
  disabled?: boolean;
  onAdjust: (mode: 'delta' | 'set', value: number) => void;
}> = ({ quantity, threshold, disabled = false, onAdjust }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(quantity));

  const commit = () => {
    setEditing(false);
    const parsed = Math.floor(Number(draft));
    if (Number.isFinite(parsed) && parsed >= 0 && parsed !== quantity) {
      onAdjust('set', parsed);
    } else {
      setDraft(String(quantity));
    }
  };

  const isOut = quantity <= 0;
  const isLow = !isOut && quantity <= threshold;

  return (
    <div
      className="flex items-center justify-between gap-2 pt-2 border-t border-[#14213D]/8"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        disabled={disabled || quantity <= 0}
        onClick={() => onAdjust('delta', -1)}
        aria-label="تقليل الكمية"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C] transition hover:bg-[#FEE2E2] active:scale-95 disabled:opacity-35 cursor-pointer"
      >
        <Minus className="h-5 w-5" />
      </button>

      {editing ? (
        <input
          type="number"
          min="0"
          step="1"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') {
              setDraft(String(quantity));
              setEditing(false);
            }
          }}
          className="h-11 w-20 rounded-xl border-2 border-[#6D28D9] bg-white text-center font-mono text-base font-bold tabular-nums text-[#14213D] focus:outline-none"
        />
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setDraft(String(quantity));
            setEditing(true);
          }}
          title="اضغط لإدخال الكمية يدوياً"
          className={`flex min-h-[44px] flex-1 flex-col items-center justify-center rounded-xl px-2 transition cursor-pointer disabled:cursor-default ${
            isOut
              ? 'bg-[#FEF2F2] text-[#B91C1C]'
              : isLow
                ? 'bg-[#FFFBEB] text-[#B45309]'
                : 'bg-[#ECFDF5] text-[#15803D]'
          }`}
        >
          <span className="font-mono text-lg font-extrabold leading-none tabular-nums">
            {formatNumber(quantity)}
          </span>
          <span className="mt-0.5 text-[11px] font-bold leading-none">
            {isOut ? 'نفد' : isLow ? 'منخفض' : 'متوفر'}
          </span>
        </button>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => onAdjust('delta', 1)}
        aria-label="زيادة الكمية"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#15803D] transition hover:bg-[#D1FAE5] active:scale-95 disabled:opacity-35 cursor-pointer"
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  );
};

const TreeNodeBranch: React.FC<{
  node: ProductNodeWithMeta;
  siblingIndex: number;
  siblingCount: number;
  threshold: number;
  canManageTree: boolean;
  canAdjustStock: boolean;
  onAdjustStock: (node: ProductNode, mode: 'delta' | 'set', value: number) => void;
  onAddChild: (parentId: string) => void;
  onAddSpec: (node: ProductNode) => void;
  onEdit: (node: ProductNode) => void;
  onDelete: (node: ProductNode) => void;
  onReorder: (node: ProductNode, direction: 'up' | 'down') => void;
  onAddToCart: (node: ProductNodeWithMeta, qty: number) => void;
  getInCartQty: (nodeId: string | null) => number;
}> = ({
  node,
  siblingIndex,
  siblingCount,
  threshold,
  canManageTree,
  canAdjustStock,
  onAdjustStock,
  onAddChild,
  onAddSpec,
  onEdit,
  onDelete,
  onReorder,
  onAddToCart,
  getInCartQty,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex flex-col items-center">
      {/* Node Card */}
      <div
        className={`relative w-[240px] rounded-2xl bg-white p-3.5 shadow-sm transition border-2 ${
          node.isLeaf
            ? node.quantity <= 0
              ? 'border-[#B91C1C]/35'
              : node.quantity <= threshold
                ? 'border-[#B45309]/35'
                : 'border-[#15803D]/30'
            : 'border-[#6D28D9]/35'
        }`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header: Image + Name + Collapse toggle */}
        <div className="flex items-start gap-2.5">
          {node.imageId && (
            <ProductThumbnail
              src={mediaUrl(node.imageId)}
              alt={node.name}
              className="h-12 w-12 rounded-xl"
            />
          )}
          <div className="min-w-0 flex-1">
            <h4 className="font-display text-sm font-bold text-[#14213D] leading-snug break-words">
              {node.name}
            </h4>
            {!node.isLeaf && (
              <p className="mt-0.5 text-xs font-semibold text-[#6D28D9] tabular-nums">
                مجموع الفروع: {formatNumber(node.totalQuantity)}
              </p>
            )}
          </div>
          {!node.isLeaf && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'توسيع الفروع' : 'طي الفروع'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F3EEFF] text-[#6D28D9] cursor-pointer"
            >
              {collapsed ? <ChevronLeft className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
        </div>

        {/* Custom Specs */}
        {node.specs.length > 0 && (
          <div className="mt-2.5 space-y-1 border-t border-[#14213D]/8 pt-2">
            {node.specs.map((spec) => (
              <div key={spec.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#14213D]/55 truncate">{spec.key}</span>
                <span className="font-semibold text-[#14213D] truncate">{spec.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Leaf Stock Controls & Fast Cart Add */}
        {node.isLeaf && (
          <div className="mt-2.5 space-y-2">
            <InlineQtyControl
              quantity={node.quantity}
              threshold={threshold}
              disabled={!canAdjustStock}
              onAdjust={(mode, val) => onAdjustStock(node, mode, val)}
            />
            <QuickAddControl
              availableQty={node.quantity}
              inCartQty={getInCartQty(node.id)}
              onAdd={(qty) => onAddToCart(node, qty)}
              compact
            />
          </div>
        )}

        {/* Actions */}
        {canManageTree && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 border-t border-[#14213D]/8 pt-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onAddChild(node.id)}
                title="إضافة فرع فرعي"
                className="flex h-8 items-center gap-1 rounded-lg bg-[#F3EEFF] px-2 text-[11px] font-bold text-[#6D28D9] hover:bg-[#E7DCFF] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>فرع</span>
              </button>
              <button
                type="button"
                onClick={() => onAddSpec(node)}
                title="إضافة مواصفة"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F6F3EE] text-[#14213D]/80 hover:bg-[#EFEAE2] cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-0.5">
              {siblingCount > 1 && (
                <>
                  <button
                    type="button"
                    disabled={siblingIndex === 0}
                    onClick={() => onReorder(node, 'up')}
                    title="تقديم الترتيب"
                    aria-label="تقديم الترتيب"
                    className="flex h-8 w-7 items-center justify-center rounded-lg text-[#14213D]/60 hover:bg-[#F6F3EE] disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={siblingIndex === siblingCount - 1}
                    onClick={() => onReorder(node, 'down')}
                    title="تأخير الترتيب"
                    aria-label="تأخير الترتيب"
                    className="flex h-8 w-7 items-center justify-center rounded-lg text-[#14213D]/60 hover:bg-[#F6F3EE] disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onEdit(node)}
                title="تعديل أو نقل الفرع"
                aria-label="تعديل الفرع"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#14213D]/70 hover:bg-[#F6F3EE] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(node)}
                title="حذف الفرع"
                aria-label="حذف الفرع"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B91C1C]/80 hover:bg-[#FEF2F2] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Children with Purple Tree Connectors */}
      {!collapsed && node.children.length > 0 && (
        <div className="flex flex-col items-center">
          {/* Vertical line down from parent */}
          <div className="h-7 w-0.5 bg-[#6D28D9]/45" />
          <div className="flex items-start gap-6">
            {node.children.map((child, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === node.children.length - 1;
              const isOnly = node.children.length === 1;
              return (
                <div key={child.id} className="relative flex flex-col items-center pt-7">
                  {/* Horizontal connector bridge across siblings (RTL-aware) */}
                  {!isOnly && (
                    <div
                      className="absolute top-0 h-0.5 bg-[#6D28D9]/45"
                      style={{
                        right: isFirst ? '50%' : '-12px',
                        left: isLast ? '50%' : '-12px',
                      }}
                    />
                  )}
                  {/* Vertical stub down to child */}
                  <div className="absolute top-0 left-1/2 h-7 w-0.5 -translate-x-1/2 bg-[#6D28D9]/45" />
                  <TreeNodeBranch
                    node={child}
                    siblingIndex={idx}
                    siblingCount={node.children.length}
                    threshold={threshold}
                    canManageTree={canManageTree}
                    canAdjustStock={canAdjustStock}
                    onAdjustStock={onAdjustStock}
                    onAddChild={onAddChild}
                    onAddSpec={onAddSpec}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onReorder={onReorder}
                    onAddToCart={onAddToCart}
                    getInCartQty={getInCartQty}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const QuickAddControl: React.FC<{
  availableQty: number;
  inCartQty: number;
  onAdd: (qty: number) => void;
  compact?: boolean;
}> = ({ availableQty, inCartQty, onAdd, compact = false }) => {
  const remaining = Math.max(0, availableQty - inCartQty);
  const [qty, setQty] = useState(1);

  const safeQty = remaining > 0 ? Math.min(Math.max(1, qty), remaining) : 1;

  return (
    <div className="space-y-1.5">
      {inCartQty > 0 && (
        <div className="flex items-center justify-between text-[11px] font-bold px-1">
          <span className="text-[#8F485E]">في السلة: {inCartQty}</span>
          <span className={remaining > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
            المتبقي للإضافة: {remaining}
          </span>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <div className={`flex items-center rounded-xl border border-[#8F485E]/25 bg-white shrink-0 ${compact ? 'h-9' : 'h-10'}`}>
          <button
            type="button"
            disabled={remaining <= 0 || safeQty <= 1}
            onClick={() => setQty(Math.max(1, safeQty - 1))}
            aria-label="إنقاص الكمية المضافة"
            className="flex h-full w-8 items-center justify-center text-[#8F485E] hover:bg-[#FCEEF2] rounded-r-xl disabled:opacity-35 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[1.8rem] text-center font-mono text-xs font-extrabold tabular-nums text-[#14213D]">
            {safeQty}
          </span>
          <button
            type="button"
            disabled={remaining <= 0 || safeQty >= remaining}
            onClick={() => setQty(Math.min(remaining, safeQty + 1))}
            aria-label="زيادة الكمية المضافة"
            className="flex h-full w-8 items-center justify-center text-[#8F485E] hover:bg-[#FCEEF2] rounded-l-xl disabled:opacity-35 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <button
          type="button"
          disabled={remaining <= 0}
          onClick={() => {
            if (remaining <= 0) return;
            onAdd(safeQty);
            setQty(1);
          }}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            compact ? 'h-9 text-xs' : 'h-10 text-xs sm:text-sm'
          } ${
            remaining > 0
              ? 'bg-[#8F485E] text-white hover:bg-[#7A3B4F]'
              : 'bg-stone-200 text-stone-600'
          }`}
        >
          <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
          <span>{availableQty <= 0 ? 'نفد' : remaining <= 0 ? 'اكتملت الكمية' : 'إضافة'}</span>
        </button>
      </div>
    </div>
  );
};

export const ProductTreePage: React.FC<{
  product: Product;
  settings: AppSettings;
  canManageTree: boolean;
  canAdjustStock: boolean;
  canEditProduct: boolean;
  canAddProduct: boolean;
  canResetStock: boolean;
  onBack: () => void;
  onEditProduct: () => void;
  onAddRootBranch: () => void;
  onAddChildBranch: (parentId: string) => void;
  onAddSpecToNode: (node: ProductNode) => void;
  onEditNode: (node: ProductNode) => void;
  onDeleteNode: (node: ProductNode) => void;
  onReorderNode: (node: ProductNode, direction: 'up' | 'down') => void;
  onAdjustNodeStock: (node: ProductNode, mode: 'delta' | 'set', value: number) => void;
  onAdjustBaseStock: (product: Product, mode: 'delta' | 'set', value: number) => void;
  onCopyAvailable: () => void;
  onCopyDetails: () => void;
  onOpenStory: () => void;
  onOpenMarketing?: () => void;
  onOpenPriceSpecs?: () => void;
  onCloneProduct: () => void;
  onResetProductStock: () => void;
  onResetBranchStock: (node: ProductNode) => void;
  onAddBranchToCart: (node: ProductNodeWithMeta | null, quantity?: number) => void;
  inCartQtyMap?: Record<string, number>;
}> = ({
  product,
  settings,
  canManageTree,
  canAdjustStock,
  canEditProduct,
  canAddProduct,
  canResetStock,
  onBack,
  onEditProduct,
  onAddRootBranch,
  onAddChildBranch,
  onAddSpecToNode,
  onEditNode,
  onDeleteNode,
  onReorderNode,
  onAdjustNodeStock,
  onAdjustBaseStock,
  onCopyAvailable,
  onCopyDetails,
  onOpenStory,
  onOpenMarketing,
  onOpenPriceSpecs,
  onCloneProduct,
  onResetProductStock,
  onResetBranchStock,
  onAddBranchToCart,
  inCartQtyMap = {},
}) => {
  const getInCartQty = useCallback(
    (nodeId: string | null) => inCartQtyMap[`${product.id}::${nodeId ?? 'BASE'}`] ?? 0,
    [inCartQtyMap, product.id]
  );
  // Default directly to fast branch drill-down list (no extra step, no zoom needed)
  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('list');
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const scrollMemoryRef = useRef<Map<string, number>>(new Map());
  const rootWrapperRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // Reset drill-down state when opening a different product
  useEffect(() => {
    setCurrentParentId(null);
    scrollMemoryRef.current.clear();
  }, [product.id]);

  // Prevent accidental 2-finger pinch zoom inside inventory tree UI while preserving vertical scroll
  useEffect(() => {
    const el = rootWrapperRef.current;
    if (!el) return;
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        e.preventDefault();
      }
    };
    const onGestureStart = (e: Event) => {
      e.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    return () => {
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('gesturestart', onGestureStart);
    };
  }, []);

  const tree = useMemo(() => buildProductTree(product.nodes), [product.nodes]);

  // Index nodes by id for instant breadcrumb & drill-down lookup
  const nodeMap = useMemo(() => {
    const map = new Map<string, ProductNodeWithMeta>();
    const walk = (nodes: ProductNodeWithMeta[]) => {
      for (const n of nodes) {
        map.set(n.id, n);
        if (n.children.length > 0) walk(n.children);
      }
    };
    walk(tree);
    return map;
  }, [tree]);

  // Ensure currentParentId stays valid if a branch gets deleted by another user in real time
  const activeParentNode = currentParentId ? (nodeMap.get(currentParentId) ?? null) : null;
  const effectiveParentId = activeParentNode ? activeParentNode.id : null;

  const breadcrumbs = useMemo(() => {
    const chain: ProductNodeWithMeta[] = [];
    let cursor = activeParentNode;
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      chain.unshift(cursor);
      cursor = cursor.parentId ? (nodeMap.get(cursor.parentId) ?? null) : null;
    }
    return chain;
  }, [activeParentNode, nodeMap]);

  const currentLevelNodes = useMemo(
    () => (activeParentNode ? activeParentNode.children : tree),
    [activeParentNode, tree]
  );

  const navigateToParent = (nextParentId: string | null, restoreScroll: boolean) => {
    const currentKey = effectiveParentId ?? 'root';
    scrollMemoryRef.current.set(currentKey, window.scrollY);
    setCurrentParentId(nextParentId);
    const targetKey = nextParentId ?? 'root';
    requestAnimationFrame(() => {
      const savedY = restoreScroll ? (scrollMemoryRef.current.get(targetKey) ?? 0) : 0;
      window.scrollTo({ top: savedY, behavior: 'auto' });
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div
      ref={rootWrapperRef}
      className="mx-auto max-w-[1400px] space-y-4 inventory-stable-scroll"
    >
      {/* Top Product Summary Bar */}
      <div className="rounded-3xl bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="العودة للمنتجات"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
            <ProductThumbnail
              src={mediaUrl(product.imageId)}
              alt={product.name}
              className="h-14 w-14 rounded-2xl"
            />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold text-[#14213D] truncate sm:text-xl">
                {product.name}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#14213D]/60">
                <span className="font-mono">{product.code}</span>
                {product.category && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{product.category}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-[#14213D]">
                  {formatPrice(product.salePrice, settings.currencyLabel)}
                </span>
                <span aria-hidden="true">·</span>
                <StockStatusText
                  quantity={product.totalStock}
                  threshold={product.effectiveThreshold}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="flex items-center gap-1 rounded-xl bg-[#F6F3EE] p-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  viewMode === 'list' ? 'bg-[#6D28D9] text-white' : 'text-[#14213D]/65 hover:text-[#14213D]'
                }`}
              >
                <ListTree className="h-4 w-4" />
                <span>قائمة الفروع</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('canvas')}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  viewMode === 'canvas' ? 'bg-[#6D28D9] text-white' : 'text-[#14213D]/65 hover:text-[#14213D]'
                }`}
              >
                <GitFork className="h-4 w-4" />
                <span>شجرة مرئية</span>
              </button>
            </div>

            {canEditProduct && (
              <button
                type="button"
                onClick={onEditProduct}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3.5 text-xs font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
              >
                <Pencil className="h-4 w-4" />
                <span>تعديل المنتج</span>
              </button>
            )}

            {canManageTree && (
              <button
                type="button"
                onClick={() =>
                  effectiveParentId ? onAddChildBranch(effectiveParentId) : onAddRootBranch()
                }
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#6D28D9] px-3.5 text-xs font-semibold text-white hover:bg-[#5B21B6] cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{effectiveParentId ? 'إضافة فرع هنا' : 'إضافة فرع رئيسي'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Customer Share & Clone Tree Row */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#14213D]/8 pt-3.5">
          <button
            type="button"
            onClick={onCopyAvailable}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3.5 text-xs font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
          >
            <Copy className="h-4 w-4 text-[#15803D]" />
            <span>نسخ المتوفر</span>
          </button>
          <button
            type="button"
            onClick={onCopyDetails}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3.5 text-xs font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
          >
            <FileText className="h-4 w-4 text-[#14213D]/75" />
            <span>نسخ التفاصيل</span>
          </button>
          <button
            type="button"
            onClick={onOpenStory}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FCEEF2] px-3.5 text-xs font-bold text-[#A65D71] hover:bg-[#F6DDE3] cursor-pointer whitespace-nowrap"
          >
            <ImageIcon className="h-4 w-4 text-[#B86F82]" />
            <span>إنشاء ستوري</span>
          </button>
          {onOpenMarketing && (
            <button
              type="button"
              onClick={onOpenMarketing}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FFF7ED] px-3.5 text-xs font-bold text-[#9A3412] hover:bg-[#FFEDD5] cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-[#EA580C]" />
              <span>إنشاء محتوى تسويقي</span>
            </button>
          )}
          {onOpenPriceSpecs && (
            <button
              type="button"
              onClick={onOpenPriceSpecs}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3.5 text-xs font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
            >
              <FileText className="h-4 w-4 text-[#8F485E]" />
              <span>كليشة السعر والمواصفات</span>
            </button>
          )}
          {canAddProduct && (
            <button
              type="button"
              onClick={onCloneProduct}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F3EEFF] px-3.5 text-xs font-semibold text-[#6D28D9] hover:bg-[#E7DCFF] cursor-pointer whitespace-nowrap"
            >
              <CopyPlus className="h-4 w-4" />
              <span>نسخ الشجرة لمنتج جديد</span>
            </button>
          )}
        </div>

        {/* Separated Danger-Safe Product Stock Reset Zone */}
        {canResetStock && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#B91C1C]/15 pt-3">
            <span className="text-xs text-[#14213D]/60">
              تصفير الكميات يحتفظ بالمنتج وجميع الفروع والصور والمواصفات كما هي.
            </span>
            <button
              type="button"
              onClick={onResetProductStock}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#B91C1C]/35 bg-[#FEF2F2] px-4 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>تصفير مخزون المنتج بالكامل</span>
            </button>
          </div>
        )}
      </div>

      {/* Tree Canvas or Fast Drill-Down List */}
      {viewMode === 'canvas' ? (
        <div className="relative overflow-hidden rounded-3xl border border-[#6D28D9]/15 tree-grid-bg shadow-sm">
          {/* Floating Zoom Controls (explicit buttons only — no accidental pinch zoom) */}
          <div className="absolute left-3 top-3 z-20 flex items-center gap-1 rounded-2xl bg-white/95 p-1.5 shadow-md backdrop-blur-sm">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              aria-label="تكبير"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#14213D] hover:bg-[#F3EEFF] hover:text-[#6D28D9] cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <span className="min-w-[3rem] text-center font-mono text-xs font-bold tabular-nums text-[#14213D]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
              aria-label="تصغير"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#14213D] hover:bg-[#F3EEFF] hover:text-[#6D28D9] cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              title="إعادة ضبط العرض"
              aria-label="إعادة ضبط العرض"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#14213D] hover:bg-[#F3EEFF] hover:text-[#6D28D9] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          <div className="pointer-events-none absolute right-3 top-3 z-20 hidden rounded-xl bg-white/90 px-3 py-1.5 text-[11px] font-medium text-[#14213D]/60 shadow-sm sm:block">
            اسحب لتحريك الشجرة · استخدم أزرار (+) و(−) للتكبير والتصغير
          </div>

          {/* Interactive Pannable / Zoomable Stage */}
          <div
            className="min-h-[540px] w-full cursor-grab overflow-auto p-10 active:cursor-grabbing touch-none sm:min-h-[620px]"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <div
              className="flex min-w-max flex-col items-center justify-start pt-8 pb-16 transition-transform duration-75"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'top center',
              }}
            >
              {/* Root Product Node */}
              <div
                className="w-[290px] rounded-3xl border-2 border-[#6D28D9] bg-white p-5 shadow-md"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-3.5">
                  <ProductThumbnail
                    src={mediaUrl(product.imageId)}
                    alt={product.name}
                    className="h-16 w-16 rounded-2xl"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-[#6D28D9]">المنتج الرئيسي</p>
                    <h2 className="font-display text-lg font-extrabold text-[#14213D] leading-snug break-words">
                      {product.name}
                    </h2>
                    <p className="font-mono text-xs text-[#14213D]/55">{product.code}</p>
                  </div>
                </div>

                {product.specs.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-[#14213D]/8 pt-2.5">
                    {product.specs.map((spec) => (
                      <div key={spec.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#14213D]/55">{spec.key}</span>
                        <span className="font-semibold text-[#14213D]">{spec.value}</span>
                      </div>
                    ))}
                  </div>
                )}

                {tree.length > 0 ? (
                  <div className="mt-3.5 flex items-center justify-between rounded-2xl bg-[#F3EEFF] px-4 py-2.5">
                    <span className="text-xs font-semibold text-[#6D28D9]">إجمالي المخزون</span>
                    <span className="font-mono text-xl font-extrabold tabular-nums text-[#6D28D9]">
                      {formatNumber(product.totalStock)}
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    <InlineQtyControl
                      quantity={product.totalStock}
                      threshold={product.effectiveThreshold}
                      disabled={!canAdjustStock}
                      onAdjust={(mode, val) => onAdjustBaseStock(product, mode, val)}
                    />
                    <QuickAddControl
                      availableQty={product.totalStock}
                      inCartQty={getInCartQty(null)}
                      onAdd={(qty) => onAddBranchToCart(null, qty)}
                      compact
                    />
                  </div>
                )}

                {canManageTree && (
                  <button
                    type="button"
                    onClick={onAddRootBranch}
                    className="mt-3 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#6D28D9] text-sm font-semibold text-white transition hover:bg-[#5B21B6] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>إضافة فرع رئيسي</span>
                  </button>
                )}
              </div>

              {/* Branches */}
              {tree.length > 0 ? (
                <div className="flex flex-col items-center">
                  <div className="h-8 w-0.5 bg-[#6D28D9]/55" />
                  <div className="flex items-start gap-7">
                    {tree.map((node, idx) => {
                      const isFirst = idx === 0;
                      const isLast = idx === tree.length - 1;
                      const isOnly = tree.length === 1;
                      return (
                        <div key={node.id} className="relative flex flex-col items-center pt-7">
                          {!isOnly && (
                            <div
                              className="absolute top-0 h-0.5 bg-[#6D28D9]/55"
                              style={{
                                right: isFirst ? '50%' : '-14px',
                                left: isLast ? '50%' : '-14px',
                              }}
                            />
                          )}
                          <div className="absolute top-0 left-1/2 h-7 w-0.5 -translate-x-1/2 bg-[#6D28D9]/55" />
                          <TreeNodeBranch
                            node={node}
                            siblingIndex={idx}
                            siblingCount={tree.length}
                            threshold={product.effectiveThreshold}
                            canManageTree={canManageTree}
                            canAdjustStock={canAdjustStock}
                            onAdjustStock={onAdjustNodeStock}
                            onAddChild={onAddChildBranch}
                            onAddSpec={onAddSpecToNode}
                            onEdit={onEditNode}
                            onDelete={onDeleteNode}
                            onReorder={onReorderNode}
                            onAddToCart={onAddBranchToCart}
                            getInCartQty={getInCartQty}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="mt-8 max-w-sm rounded-2xl bg-white/90 px-6 py-5 text-center shadow-sm">
                  <p className="text-sm font-semibold text-[#14213D]">
                    لا توجد فروع في شجرة هذا المنتج بعد
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#14213D]/60">
                    يمكنك إضافة أي عدد من الفروع الرئيسية والفرعية والمواصفات والصور بحرية كاملة،
                    أو الاكتفاء بالمخزون المباشر أعلاه.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Fast Mobile-Friendly Drill-Down Branch Navigator */
        <div className="space-y-3">
          {/* Instant Breadcrumb & Back Navigation Strip */}
          {tree.length > 0 && (
            <div className="rounded-2xl bg-white p-3.5 shadow-sm space-y-2.5">
              {/* Breadcrumb path */}
              <nav
                aria-label="مسار الفروع"
                className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm"
              >
                <button
                  type="button"
                  onClick={() => navigateToParent(null, true)}
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 font-semibold cursor-pointer ${
                    !activeParentNode
                      ? 'bg-[#F3EEFF] text-[#6D28D9]'
                      : 'text-[#14213D]/70 hover:bg-[#F6F3EE] hover:text-[#14213D]'
                  }`}
                >
                  <Home className="h-3.5 w-3.5 shrink-0" />
                  <span>أصل الشجرة</span>
                </button>
                {breadcrumbs.map((crumb, idx) => {
                  const isCurrent = idx === breadcrumbs.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <ChevronLeft className="h-4 w-4 shrink-0 text-[#14213D]/35" />
                      <button
                        type="button"
                        onClick={() => {
                          if (!isCurrent) navigateToParent(crumb.id, true);
                        }}
                        className={`min-h-[34px] rounded-lg px-2.5 font-semibold break-words text-right cursor-pointer ${
                          isCurrent
                            ? 'bg-[#F3EEFF] text-[#6D28D9] cursor-default'
                            : 'text-[#14213D]/75 hover:bg-[#F6F3EE] hover:text-[#14213D]'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  );
                })}
              </nav>

              {/* Back / Root Quick Buttons & Active Branch Total */}
              {activeParentNode && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#14213D]/8 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigateToParent(activeParentNode.parentId, true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3.5 text-xs font-bold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                    >
                      <ArrowRight className="h-4 w-4" />
                      <span>رجوع للفرع السابق</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToParent(null, true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F3EEFF] px-3.5 text-xs font-bold text-[#6D28D9] hover:bg-[#E7DCFF] cursor-pointer"
                    >
                      <Home className="h-4 w-4" />
                      <span>العودة إلى أصل الشجرة</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#6D28D9]">
                    <span>إجمالي «{activeParentNode.name}»:</span>
                    <span className="font-mono text-base font-extrabold tabular-nums">
                      {formatNumber(activeParentNode.totalQuantity)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {tree.length === 0 ? (
            <div className="rounded-3xl bg-white p-6 text-center shadow-sm space-y-4 sm:p-8">
              <p className="font-display text-lg font-bold text-[#14213D]">
                مخزون مباشر بدون فروع
              </p>
              <div className="mx-auto max-w-xs space-y-2.5">
                <InlineQtyControl
                  quantity={product.totalStock}
                  threshold={product.effectiveThreshold}
                  disabled={!canAdjustStock}
                  onAdjust={(mode, val) => onAdjustBaseStock(product, mode, val)}
                />
                <QuickAddControl
                  availableQty={product.totalStock}
                  inCartQty={getInCartQty(null)}
                  onAdd={(qty) => onAddBranchToCart(null, qty)}
                />
              </div>
              {canManageTree && (
                <button
                  type="button"
                  onClick={onAddRootBranch}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6D28D9] px-5 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة أول فرع للشجرة</span>
                </button>
              )}
            </div>
          ) : currentLevelNodes.length === 0 && activeParentNode ? (
            <div className="rounded-3xl bg-white p-6 text-center shadow-sm space-y-4">
              <p className="font-display text-base font-bold text-[#14213D]">
                لا توجد فروع فرعية داخل «{activeParentNode.name}» بعد
              </p>
              <div className="mx-auto max-w-xs space-y-2.5">
                <InlineQtyControl
                  quantity={activeParentNode.quantity}
                  threshold={product.effectiveThreshold}
                  disabled={!canAdjustStock}
                  onAdjust={(mode, val) => onAdjustNodeStock(activeParentNode, mode, val)}
                />
                <QuickAddControl
                  availableQty={activeParentNode.quantity}
                  inCartQty={getInCartQty(activeParentNode.id)}
                  onAdd={(qty) => onAddBranchToCart(activeParentNode, qty)}
                />
              </div>
              {canManageTree && (
                <button
                  type="button"
                  onClick={() => onAddChildBranch(activeParentNode.id)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#6D28D9] px-5 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة فرع هنا</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {currentLevelNodes.map((node, idx) => {
                const isLeafOut = node.isLeaf && node.quantity <= 0;
                const isLeafLow =
                  node.isLeaf && !isLeafOut && node.quantity <= product.effectiveThreshold;
                return (
                  <div
                    key={node.id}
                    className={`rounded-2xl bg-white p-4 shadow-sm border ${
                      node.isLeaf
                        ? isLeafOut
                          ? 'border-[#B91C1C]/20'
                          : isLeafLow
                            ? 'border-[#B45309]/25'
                            : 'border-[#15803D]/20'
                        : 'border-[#6D28D9]/20'
                    }`}
                  >
                    {/* Top Row: Instant drill-down for parent branches, info header for leaf branches */}
                    {!node.isLeaf ? (
                      <button
                        type="button"
                        onClick={() => navigateToParent(node.id, false)}
                        className="flex w-full items-center justify-between gap-3 text-right cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {node.imageId && (
                            <ProductThumbnail
                              src={mediaUrl(node.imageId)}
                              alt={node.name}
                              className="h-12 w-12 shrink-0 rounded-xl"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-display text-base font-extrabold text-[#14213D] break-words">
                              {node.name}
                            </p>
                            {node.specs.length > 0 && (
                              <p className="mt-0.5 text-xs text-[#14213D]/60 break-words">
                                {node.specs.map((s) => `${s.key}: ${s.value}`).join(' · ')}
                              </p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-semibold">
                              <span
                                className={`tabular-nums ${
                                  node.totalQuantity <= 0
                                    ? 'text-[#B91C1C]'
                                    : node.totalQuantity <= product.effectiveThreshold
                                      ? 'text-[#B45309]'
                                      : 'text-[#15803D]'
                                }`}
                              >
                                الكمية: {formatNumber(node.totalQuantity)}
                                {node.totalQuantity <= 0 ? ' (نفد)' : ''}
                              </span>
                              <span className="text-[#6D28D9] tabular-nums">
                                {node.children.length} فرع فرعي
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1 rounded-xl bg-[#F3EEFF] px-3 py-2 text-xs font-bold text-[#6D28D9]">
                          <span>فتح</span>
                          <ChevronLeft className="h-4 w-4" />
                        </div>
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-start gap-3">
                          {node.imageId && (
                            <ProductThumbnail
                              src={mediaUrl(node.imageId)}
                              alt={node.name}
                              className="h-12 w-12 shrink-0 rounded-xl"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-display text-base font-extrabold text-[#14213D] break-words">
                              {node.name}
                            </p>
                            {node.specs.length > 0 && (
                              <p className="mt-0.5 text-xs text-[#14213D]/60 break-words">
                                {node.specs.map((s) => `${s.key}: ${s.value}`).join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                        <InlineQtyControl
                          quantity={node.quantity}
                          threshold={product.effectiveThreshold}
                          disabled={!canAdjustStock}
                          onAdjust={(mode, val) => onAdjustNodeStock(node, mode, val)}
                        />
                        <QuickAddControl
                          availableQty={node.quantity}
                          inCartQty={getInCartQty(node.id)}
                          onAdd={(qty) => onAddBranchToCart(node, qty)}
                        />
                      </div>
                    )}

                    {/* Branch Management Controls */}
                    {canManageTree && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#14213D]/8 pt-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAddChildBranch(node.id)}
                            className="flex min-h-[38px] items-center gap-1 rounded-xl bg-[#F3EEFF] px-3 text-xs font-semibold text-[#6D28D9] hover:bg-[#E7DCFF] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>فرع فرعي</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddSpecToNode(node)}
                            className="flex min-h-[38px] items-center gap-1 rounded-xl bg-[#F6F3EE] px-3 text-xs font-semibold text-[#14213D] hover:bg-[#EFEAE2] cursor-pointer"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>مواصفة</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          {currentLevelNodes.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => onReorderNode(node, 'up')}
                                aria-label="تقديم الترتيب"
                                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#14213D]/65 hover:bg-[#F6F3EE] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === currentLevelNodes.length - 1}
                                onClick={() => onReorderNode(node, 'down')}
                                aria-label="تأخير الترتيب"
                                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#14213D]/65 hover:bg-[#F6F3EE] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="h-4 w-4" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditNode(node)}
                            aria-label="تعديل الفرع"
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-[#14213D] hover:bg-[#F6F3EE] cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteNode(node)}
                            aria-label="حذف الفرع"
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Separated Subtree Reset Button */}
                    {canResetStock && (
                      <div className="mt-2.5 flex justify-end border-t border-[#B91C1C]/12 pt-2">
                        <button
                          type="button"
                          onClick={() => onResetBranchStock(node)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>
                            {node.isLeaf
                              ? 'تصفير هذا الفرع'
                              : 'تصفير هذا الفرع وجميع فروعه الفرعية'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Active parent branch reset option when viewing inside a branch */}
          {activeParentNode && canResetStock && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#B91C1C]/20 bg-[#FEF2F2]/60 px-4 py-3">
              <span className="text-xs font-semibold text-[#14213D]/75">
                تصفير كميات «{activeParentNode.name}» وجميع الفروع التابعة له فقط:
              </span>
              <button
                type="button"
                onClick={() => onResetBranchStock(activeParentNode)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#B91C1C]/35 bg-white px-3.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>تصفير هذا الفرع وجميع فروعه الفرعية</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
