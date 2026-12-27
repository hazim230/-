import React, { useMemo, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  Package,
  Search,
  Send,
  ShoppingCart,
  X,
} from 'lucide-react';
import { analyzeProductAvailability } from '../lib/availableCatalogRenderer.ts';
import {
  buildPriceSpecsCaption,
  extractProductSpecValues,
  loadPriceSpecsTemplate,
} from '../lib/priceSpecsHelper.ts';
import { buildProductTree, flattenTreeWithMeta, mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings, Product, ProductNodeWithMeta } from '../shared/types.ts';

export const ChatProductPickerModal: React.FC<{
  open: boolean;
  products: Product[];
  settings: AppSettings;
  canReply: boolean;
  sending: boolean;
  onClose: () => void;
  onSendProductToChat: (payload: {
    caption: string;
    imageAssetId: string | null;
  }) => Promise<void>;
  onInsertCaptionToDraft: (caption: string, imageAssetId: string | null) => void;
  onAddProductToCart: (product: Product, branch: ProductNodeWithMeta | null) => void;
}> = ({
  open,
  products,
  settings,
  canReply,
  sending,
  onClose,
  onSendProductToChat,
  onInsertCaptionToDraft,
  onAddProductToCart,
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attachImage, setAttachImage] = useState(true);
  const [customCaption, setCustomCaption] = useState('');
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...products].sort((a, b) => b.totalStock - a.totalStock);
    if (!q) return sorted.slice(0, 80);
    return sorted
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.notes || '').toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [products, search]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedId) ?? null,
    [products, selectedId]
  );

  const selectedBranches = useMemo(() => {
    if (!selectedProduct) return [] as ProductNodeWithMeta[];
    const flat = flattenTreeWithMeta(buildProductTree(selectedProduct.nodes));
    return flat.filter((n) => n.isLeaf && n.quantity > 0);
  }, [selectedProduct]);

  if (!open) return null;

  const chooseProduct = (product: Product) => {
    setSelectedId(product.id);
    setSelectedBranchId('');
    const avail = analyzeProductAvailability(product);
    const specs = extractProductSpecValues(product);
    const tpl = loadPriceSpecsTemplate();
    const caption = buildPriceSpecsCaption({
      product,
      settings,
      template: tpl,
      salePrice: product.salePrice,
      colorsText: avail ? avail.availableColors.join(' - ') : '',
      sizesText: avail ? avail.availableSizes.join(' - ') : '',
      fabric: specs.fabric,
      components: specs.components,
      extraSpecs: specs.extra,
    });
    setCustomCaption(caption);
    const defaultImg = product.imageId || null;
    setSelectedImageId(defaultImg);
    setAttachImage(Boolean(defaultImg));
  };

  const productImages = selectedProduct
    ? Array.from(
        new Set(
          [
            selectedProduct.imageId,
            ...flattenTreeWithMeta(buildProductTree(selectedProduct.nodes)).map((n) => n.imageId),
          ].filter((id): id is string => Boolean(id))
        )
      )
    : [];

  const handleAddSelectedToCart = () => {
    if (!selectedProduct) return;
    const branch = selectedBranchId
      ? selectedBranches.find((b) => b.id === selectedBranchId) ?? null
      : null;
    onAddProductToCart(selectedProduct, branch);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#14213D]/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF8F5] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#14213D]/10 bg-white px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <Package className="h-5 w-5 text-[#8F485E]" />
            <div>
              <h2 className="font-display text-base font-extrabold text-[#14213D]">
                إرسال منتج / كليشة السعر والمواصفات
              </h2>
              <p className="text-[11px] text-[#14213D]/60">
                اختر منتجاً لإرسال صورته وكليشته مباشرة في المحادثة أو إضافته إلى السلة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#14213D] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 gap-4 overflow-hidden p-4 md:grid-cols-12">
          {/* Left: Product search list */}
          <div className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm md:col-span-5">
            <div className="border-b border-[#14213D]/8 p-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#14213D]/40" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث باسم المنتج أو الكود..."
                  className="min-h-[40px] w-full rounded-xl border border-[#14213D]/12 bg-[#F6F3EE] pr-9 pl-3 text-xs focus:border-[#8F485E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 divide-y divide-[#14213D]/6 overflow-y-auto max-h-[40dvh] md:max-h-[58dvh]">
              {filteredProducts.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#14213D]/55">
                  لا توجد منتجات مطابقة للبحث.
                </p>
              ) : (
                filteredProducts.map((p) => {
                  const active = p.id === selectedId;
                  const thumb = p.imageId ? mediaUrl(p.imageId) : null;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => chooseProduct(p)}
                      className={`flex w-full items-center gap-2.5 p-2.5 text-right transition cursor-pointer ${
                        active ? 'bg-[#FCEEF2]/80' : 'hover:bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F6F3EE]">
                        {thumb ? (
                          <img src={thumb} alt={p.name} className="h-full w-full object-cover" />
                        ) : (
                          <Package className="h-5 w-5 text-[#14213D]/30" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-[#14213D]">{p.name}</p>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-[#14213D]/60">
                          <span className="font-mono tabular-nums">
                            {p.salePrice > 0
                              ? `${p.salePrice.toLocaleString('en-US')} د.ع`
                              : 'بدون سعر'}
                          </span>
                          <span
                            className={`font-bold ${
                              p.totalStock > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {p.totalStock > 0 ? `متوفر: ${p.totalStock}` : 'نافد'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Caption preview, image toggle, cart & send */}
          <div className="flex flex-col overflow-y-auto rounded-2xl bg-white p-4 shadow-sm md:col-span-7 space-y-3">
            {!selectedProduct ? (
              <div className="flex flex-1 flex-col items-center justify-center py-12 text-center text-[#14213D]/50">
                <Package className="h-10 w-10 opacity-25" />
                <p className="mt-2 text-xs font-bold">اختر منتجاً من القائمة لعرض كليشته وصورته</p>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-[#14213D]">
                      {selectedProduct.name}
                    </h3>
                    <p className="text-[11px] text-[#14213D]/60 font-mono">
                      كود: {selectedProduct.code || '—'} · الكمية الكلية: {selectedProduct.totalStock}
                    </p>
                  </div>
                </div>

                {/* Image selection */}
                {productImages.length > 0 && (
                  <div className="space-y-2 rounded-xl bg-[#FAF8F5] p-3">
                    <label className="flex items-center gap-2 text-xs font-bold text-[#14213D] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={attachImage}
                        onChange={(e) => setAttachImage(e.target.checked)}
                        className="h-4 w-4 accent-[#8F485E]"
                      />
                      <ImageIcon className="h-4 w-4 text-[#8F485E]" />
                      <span>إرسال صورة المنتج مع الكليشة</span>
                    </label>
                    {attachImage && (
                      <div className="flex flex-wrap gap-2">
                        {productImages.map((imgId) => {
                          const isChosen = selectedImageId === imgId;
                          return (
                            <button
                              key={imgId}
                              type="button"
                              onClick={() => setSelectedImageId(imgId)}
                              className={`relative h-14 w-14 overflow-hidden rounded-xl border-2 cursor-pointer ${
                                isChosen ? 'border-[#8F485E]' : 'border-transparent'
                              }`}
                            >
                              <img
                                src={mediaUrl(imgId) || ''}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                              {isChosen && (
                                <span className="absolute bottom-1 left-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#8F485E] text-white">
                                  <Check className="h-3 w-3" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Caption editor */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#14213D]">
                    كليشة السعر والمواصفات (قابلة للتعديل قبل الإرسال):
                  </label>
                  <textarea
                    rows={7}
                    value={customCaption}
                    onChange={(e) => setCustomCaption(e.target.value)}
                    className="w-full rounded-xl border border-[#14213D]/15 bg-[#FAF8F5] p-3 text-xs leading-relaxed text-[#14213D] focus:border-[#8F485E] focus:bg-white focus:outline-none"
                  />
                </div>

                {/* Add to Cart quick control */}
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#F6F3EE] p-2.5">
                  {selectedBranches.length > 0 && (
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="min-h-[36px] flex-1 rounded-lg border border-[#14213D]/12 bg-white px-2.5 text-[11px] font-semibold"
                    >
                      <option value="">المنتج الرئيسي</option>
                      {selectedBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.pathLabel || b.name} ({b.quantity})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={handleAddSelectedToCart}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#8F485E] px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    إضافة للسلة
                  </button>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onInsertCaptionToDraft(
                        customCaption.trim(),
                        attachImage ? selectedImageId : null
                      );
                      onClose();
                    }}
                    className="min-h-[42px] rounded-xl bg-[#F6F3EE] px-4 text-xs font-bold text-[#14213D] cursor-pointer"
                  >
                    وضع في خانة الكتابة
                  </button>
                  <button
                    type="button"
                    disabled={!canReply || sending || (!customCaption.trim() && !(attachImage && selectedImageId))}
                    onClick={async () => {
                      await onSendProductToChat({
                        caption: customCaption.trim(),
                        imageAssetId: attachImage ? selectedImageId : null,
                      });
                      onClose();
                    }}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#14213D] px-5 text-xs font-bold text-white hover:bg-[#1E2F54] disabled:opacity-45 cursor-pointer"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    إرسال مباشر في المحادثة
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
