import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Copy,
  Crop,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FolderHeart,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Loader2,
  Lock,
  Palette,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { uploadImageFile } from '../lib/imageUpload.ts';
import {
  exportThumbnailBlob,
  renderStickerPreviewDataUrl,
} from '../lib/storyRenderer.ts';
import {
  BUILTIN_STORY_TEMPLATES,
  applyProductToDoc,
  cloneDoc,
  createNewImageElement,
  createNewStickerElement,
  createNewTextElement,
  extractProductImages,
  getProductStockItems,
} from '../lib/storyTemplates.ts';
import { mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import {
  DEFAULT_BRAND_NAME,
  ILIA_PALETTES,
  ILIA_SWATCHES,
  STORY_FONTS,
  STORY_STICKERS,
  STORY_TEMPLATE_CATEGORY_LABELS,
  type StoryDesignDoc,
  type StoryDesignRecord,
  type StoryElement,
  type StoryFontFamily,
  type StoryImageCrop,
  type StoryImageElement,
  type StoryStickerElement,
  type StoryStockListElement,
  type StoryTemplateCategory,
  type StoryTemplateRecord,
  type StoryTextElement,
} from '../shared/storyTypes.ts';
import { StoryCanvasStage } from '../components/StoryCanvasStage.tsx';
import { StoryCropModal } from '../components/StoryCropModal.tsx';
import { StoryExportModal } from '../components/StoryExportModal.tsx';

type InspectorTab = 'content' | 'edit' | 'add' | 'bg' | 'templates';

async function uploadBlobAsMedia(blob: Blob): Promise<string | null> {
  try {
    const buf = await blob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    const res = await authFetch('/api/media', {
      method: 'POST',
      body: JSON.stringify({ mimeType: 'image/jpeg', dataBase64: base64 }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data.id ?? null;
  } catch {
    return null;
  }
}

export const StoryDesignerPage: React.FC<{
  products: Product[];
  initialProductId: string | null;
  initialMarketingText?: string | null;
  onClearMarketingText?: () => void;
  settings: AppSettings;
  onBack?: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}> = ({ products, initialProductId, initialMarketingText, onClearMarketingText, settings, onBack, onNotify }) => {
  const [activeProductId, setActiveProductId] = useState<string>(
    initialProductId ?? products[0]?.id ?? ''
  );
  const activeProduct = useMemo(
    () => products.find((p) => p.id === activeProductId) ?? null,
    [products, activeProductId]
  );

  const [activeDesignId, setActiveDesignId] = useState<string | null>(null);
  const [designName, setDesignName] = useState<string>(() =>
    activeProduct ? `ستوري ${activeProduct.name}` : 'تصميم ستوري جديد'
  );
  const [activeTemplateKey, setActiveTemplateKey] = useState<string>('builtin-new-arrival');

  const [doc, setDoc] = useState<StoryDesignDoc>(() =>
    BUILTIN_STORY_TEMPLATES[0].build(
      products.find((p) => p.id === initialProductId) ?? products[0] ?? null,
      settings
    )
  );
  const [undoStack, setUndoStack] = useState<StoryDesignDoc[]>([]);
  const [redoStack, setRedoStack] = useState<StoryDesignDoc[]>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<InspectorTab>('content');
  const [exportOpen, setExportOpen] = useState(false);
  const [cropTargetId, setCropTargetId] = useState<string | null>(null);

  const [savingDesign, setSavingDesign] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateCategory, setNewTemplateCategory] = useState<StoryTemplateCategory>('custom');
  const [savingTemplate, setSavingTemplate] = useState(false);

  const [customTemplates, setCustomTemplates] = useState<StoryTemplateRecord[]>([]);
  const [savedDesigns, setSavedDesigns] = useState<StoryDesignRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoUploadMode, setPhotoUploadMode] = useState<'add' | 'swap' | 'logo'>('add');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // When opened from a specific product, sync cleanly
  useEffect(() => {
    if (initialProductId) {
      setActiveProductId(initialProductId);
      const prod = products.find((p) => p.id === initialProductId);
      if (prod) {
        setDesignName(`ستوري ${prod.name}`);
        setDoc(BUILTIN_STORY_TEMPLATES[0].build(prod, settings));
        setActiveDesignId(null);
        setUndoStack([]);
        setRedoStack([]);
        setSelectedId(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProductId]);

  // When sent from Marketing Studio, drop the generated text directly as an editable element
  useEffect(() => {
    if (!initialMarketingText || !initialMarketingText.trim()) return;
    const trimmed = initialMarketingText.trim().slice(0, 900);
    setDoc((prev) => {
      const el = createNewTextElement(trimmed);
      el.y = 1480;
      el.fontSize = 36;
      el.width = 900;
      el.bgColor = '#FFFFFFEE';
      el.bgPadding = 24;
      el.bgRadius = 28;
      el.zIndex = 60;
      return { ...prev, elements: [...prev.elements, el] };
    });
    onNotify('success', 'تمت إضافة النص التسويقي داخل تصميم الستوري — يمكنك تحريكه وتعديله.');
    onClearMarketingText?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMarketingText]);

  const loadLibrary = useCallback(async () => {
    setLoadingLibrary(true);
    try {
      const [tRes, dRes] = await Promise.all([
        authFetch('/api/story-templates'),
        authFetch('/api/story-designs'),
      ]);
      if (tRes.ok) {
        const td = (await tRes.json()) as { templates: StoryTemplateRecord[] };
        setCustomTemplates(td.templates || []);
      }
      if (dRes.ok) {
        const dd = (await dRes.json()) as { designs: StoryDesignRecord[] };
        setSavedDesigns(dd.designs || []);
      }
    } finally {
      setLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const applyDocWithHistory = useCallback(
    (updater: (prev: StoryDesignDoc) => StoryDesignDoc) => {
      setDoc((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setUndoStack((s) => [...s.slice(-40), prev]);
        setRedoStack([]);
        return next;
      });
    },
    []
  );

  const commitHistorySnapshot = useCallback((beforeDoc: StoryDesignDoc, _afterDoc: StoryDesignDoc) => {
    setUndoStack((s) => [...s.slice(-40), beforeDoc]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setRedoStack((r) => [...r.slice(-40), doc]);
      setDoc(previous);
      return stack.slice(0, -1);
    });
  }, [doc]);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((u) => [...u.slice(-40), doc]);
      setDoc(next);
      return stack.slice(0, -1);
    });
  }, [doc]);

  const selectedEl = useMemo(
    () => doc.elements.find((e) => e.id === selectedId) ?? null,
    [doc.elements, selectedId]
  );

  const updateSelected = useCallback(
    (patch: Partial<StoryElement>) => {
      if (!selectedId) return;
      applyDocWithHistory((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          el.id === selectedId ? ({ ...el, ...patch } as StoryElement) : el
        ),
      }));
    },
    [selectedId, applyDocWithHistory]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    applyDocWithHistory((prev) => ({
      ...prev,
      elements: prev.elements.filter((el) => el.id !== selectedId),
    }));
    setSelectedId(null);
  }, [selectedId, applyDocWithHistory]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedEl) return;
    const copy = JSON.parse(JSON.stringify(selectedEl)) as StoryElement;
    copy.id = `${selectedEl.type}-${Math.random().toString(36).slice(2, 8)}`;
    copy.x = Math.min(1000, selectedEl.x + 36);
    copy.y = Math.min(1840, selectedEl.y + 36);
    copy.zIndex = Math.max(...doc.elements.map((e) => e.zIndex), 10) + 1;
    applyDocWithHistory((prev) => ({
      ...prev,
      elements: [...prev.elements, copy],
    }));
    setSelectedId(copy.id);
  }, [selectedEl, doc.elements, applyDocWithHistory]);

  const handleLayerShift = useCallback(
    (direction: 'up' | 'down') => {
      if (!selectedEl) return;
      applyDocWithHistory((prev) => {
        const sorted = [...prev.elements].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((e) => e.id === selectedEl.id);
        const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
        if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return prev;
        const [moved] = sorted.splice(idx, 1);
        sorted.splice(targetIdx, 0, moved);
        return {
          ...prev,
          elements: sorted.map((el, i) => ({ ...el, zIndex: (i + 1) * 5 })),
        };
      });
    },
    [selectedEl, applyDocWithHistory]
  );

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (selectedId && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 15 : 3;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        applyDocWithHistory((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === selectedId && !el.locked ? { ...el, x: el.x + dx, y: el.y + dy } : el
          ),
        }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, handleUndo, handleRedo, handleDeleteSelected, applyDocWithHistory]);

  const handleSelectProduct = (prodId: string) => {
    setActiveProductId(prodId);
    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;
    setDesignName(`ستوري ${prod.name}`);
    applyDocWithHistory((prev) => applyProductToDoc(prev, prod, settings));
    onNotify('success', `تم تحديث التصميم ببيانات «${prod.name}».`);
  };

  const toggleRoleVisibility = (role: 'product_name' | 'product_price' | 'stock_list') => {
    applyDocWithHistory((prev) => {
      const hasRole = prev.elements.some((e) => e.role === role);
      if (!hasRole) {
        // Add element if missing from current template
        const maxZ = Math.max(...prev.elements.map((e) => e.zIndex), 20) + 1;
        if (role === 'product_name') {
          return {
            ...prev,
            elements: [
              ...prev.elements,
              createNewTextElement(activeProduct?.name || 'اسم المنتج', 'product_name', maxZ),
            ],
          };
        }
        if (role === 'product_price') {
          const priceTxt = activeProduct?.salePrice
            ? `${activeProduct.salePrice} ${settings.currencyLabel}`.trim()
            : 'السعر';
          const el = createNewTextElement(priceTxt, 'product_price', maxZ);
          el.bgColor = '#A65D71';
          el.color = '#FFFFFF';
          el.bgRadius = 99;
          el.width = 420;
          el.height = 90;
          return { ...prev, elements: [...prev.elements, el] };
        }
        const items = getProductStockItems(activeProduct);
        const listEl: StoryStockListElement = {
          id: `stklist-${Math.random().toString(36).slice(2, 8)}`,
          type: 'stock_list',
          label: 'المتوفر حالياً',
          role: 'stock_list',
          x: 540,
          y: 1480,
          width: 820,
          height: 310,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          zIndex: maxZ,
          title: 'القياسات والفروع المتوفرة',
          items,
          showQuantities: true,
          fontFamily: 'Tajawal',
          fontSize: 32,
          textColor: '#5D3C42',
          qtyColor: '#A65D71',
          bgColor: 'rgba(255, 252, 250, 0.94)',
          borderColor: '#E8BCC8',
          borderRadius: 34,
          maxItems: 6,
        };
        return { ...prev, elements: [...prev.elements, listEl] };
      }

      const anyVisible = prev.elements.some((e) => e.role === role && e.visible);
      return {
        ...prev,
        elements: prev.elements.map((e) =>
          e.role === role ? { ...e, visible: !anyVisible } : e
        ),
      };
    });
  };

  const isRoleVisible = (role: 'product_name' | 'product_price' | 'stock_list'): boolean =>
    doc.elements.some((e) => e.role === role && e.visible);

  const productImages = useMemo(() => extractProductImages(activeProduct), [activeProduct]);

  const handleInsertOrSwapImage = (imageId: string, swapSelected = false) => {
    const maxZ = Math.max(...doc.elements.map((e) => e.zIndex), 20) + 1;
    if (swapSelected && selectedEl && (selectedEl.type === 'image' || selectedEl.type === 'logo')) {
      updateSelected({ imageId, visible: true });
      return;
    }
    const existingMain = doc.elements.find(
      (e): e is StoryImageElement => e.type === 'image' && e.role === 'product_image' && !e.imageId
    );
    if (existingMain) {
      applyDocWithHistory((prev) => ({
        ...prev,
        elements: prev.elements.map((e) =>
          e.id === existingMain.id ? { ...e, imageId, visible: true } : e
        ),
      }));
      setSelectedId(existingMain.id);
      return;
    }
    const next = createNewImageElement(imageId, false, maxZ);
    applyDocWithHistory((prev) => ({
      ...prev,
      elements: [...prev.elements, next],
    }));
    setSelectedId(next.id);
    setTab('edit');
  };

  const triggerUpload = (mode: 'add' | 'swap' | 'logo') => {
    setPhotoUploadMode(mode);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const id = await uploadImageFile(file);
      const maxZ = Math.max(...doc.elements.map((el) => el.zIndex), 20) + 1;
      if (photoUploadMode === 'logo') {
        const logoEl = createNewImageElement(id, true, maxZ);
        applyDocWithHistory((prev) => ({ ...prev, elements: [...prev.elements, logoEl] }));
        setSelectedId(logoEl.id);
        setTab('edit');
      } else if (photoUploadMode === 'swap' && selectedEl && (selectedEl.type === 'image' || selectedEl.type === 'logo')) {
        updateSelected({ imageId: id, visible: true });
      } else {
        handleInsertOrSwapImage(id, false);
      }
      onNotify('success', 'تمت إضافة الصورة للتصميم.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveDesign = async () => {
    if (!designName.trim()) {
      onNotify('error', 'أدخل اسماً للتصميم قبل الحفظ.');
      return;
    }
    setSavingDesign(true);
    try {
      const thumbBlob = await exportThumbnailBlob(doc);
      const previewImageId = thumbBlob ? await uploadBlobAsMedia(thumbBlob) : null;
      const endpoint = activeDesignId ? `/api/story-designs/${activeDesignId}` : '/api/story-designs';
      const method = activeDesignId ? 'PATCH' : 'POST';
      const res = await authFetch(endpoint, {
        method,
        body: JSON.stringify({
          name: designName.trim(),
          productId: activeProductId || null,
          templateKey: activeTemplateKey,
          previewImageId,
          doc,
        }),
      });
      const data = (await res.json()) as { design?: StoryDesignRecord; error?: string };
      if (!res.ok || !data.design) {
        throw new Error(data.error || 'تعذر حفظ التصميم.');
      }
      setActiveDesignId(data.design.id);
      onNotify('success', 'تم حفظ التصميم داخل البرنامج.');
      void loadLibrary();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ التصميم.');
    } finally {
      setSavingDesign(false);
    }
  };

  const handleSaveAsTemplate = async () => {
    if (!newTemplateName.trim()) {
      onNotify('error', 'أدخل اسماً للقالب الجديد.');
      return;
    }
    setSavingTemplate(true);
    try {
      const thumbBlob = await exportThumbnailBlob(doc);
      const previewImageId = thumbBlob ? await uploadBlobAsMedia(thumbBlob) : null;
      const res = await authFetch('/api/story-templates', {
        method: 'POST',
        body: JSON.stringify({
          name: newTemplateName.trim(),
          category: newTemplateCategory,
          previewImageId,
          doc,
        }),
      });
      const data = (await res.json()) as { template?: StoryTemplateRecord; error?: string };
      if (!res.ok || !data.template) throw new Error(data.error || 'تعذر حفظ القالب.');
      setTemplateModalOpen(false);
      setNewTemplateName('');
      onNotify('success', 'تم حفظ القالب الجديد بنجاح.');
      void loadLibrary();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ القالب.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    const res = await authFetch(`/api/story-templates/${id}`, { method: 'DELETE' });
    if (res.ok) {
      onNotify('success', 'تم حذف القالب.');
      void loadLibrary();
    } else {
      onNotify('error', 'تعذر حذف القالب.');
    }
  };

  const handleDeleteDesign = async (id: string) => {
    const res = await authFetch(`/api/story-designs/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (activeDesignId === id) setActiveDesignId(null);
      onNotify('success', 'تم حذف التصميم المحفوظ.');
      void loadLibrary();
    } else {
      onNotify('error', 'تعذر حذف التصميم.');
    }
  };

  const cropTarget = useMemo(
    () =>
      doc.elements.find(
        (e): e is StoryImageElement =>
          e.id === cropTargetId && (e.type === 'image' || e.type === 'logo')
      ) ?? null,
    [doc.elements, cropTargetId]
  );

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'content', label: 'المحتوى', icon: Sliders },
    { id: 'edit', label: 'تعديل', icon: Type },
    { id: 'add', label: 'إضافة', icon: Plus },
    { id: 'bg', label: 'الخلفية', icon: Palette },
    { id: 'templates', label: 'القوالب', icon: LayoutTemplate },
  ];

  const sortedLayers = useMemo(
    () => [...doc.elements].sort((a, b) => b.zIndex - a.zIndex),
    [doc.elements]
  );

  return (
    <div className="mx-auto max-w-[1440px] space-y-3">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Top Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-3 py-2.5 shadow-sm sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="العودة"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF5F2] text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={designName}
              onChange={(e) => setDesignName(e.target.value)}
              aria-label="اسم التصميم"
              className="w-full min-w-[120px] max-w-xs truncate rounded-xl border border-transparent bg-[#FDF5F2]/80 px-3 py-1.5 text-sm font-bold text-[#4A3336] focus:border-[#C98A9B] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="تراجع"
            aria-label="تراجع"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#4A3336] hover:bg-[#EFEAE2] disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="إعادة"
            aria-label="إعادة"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#4A3336] hover:bg-[#EFEAE2] disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={savingDesign}
            onClick={() => void handleSaveDesign()}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6DDE3] px-3 text-xs font-bold text-[#6B4249] hover:bg-[#EFCFD8] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {savingDesign ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>حفظ</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNewTemplateName(`قالب ${designName}`);
              setTemplateModalOpen(true);
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3EE] px-3 text-xs font-bold text-[#4A3336] hover:bg-[#EFEAE2] cursor-pointer whitespace-nowrap"
          >
            <FolderHeart className="h-4 w-4 text-[#B86F82]" />
            <span className="hidden sm:inline">كقالب</span>
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#B86F82] px-4 text-xs font-bold text-white hover:bg-[#A65D71] cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>تصدير</span>
          </button>
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="grid gap-3 lg:grid-cols-[1fr_390px] items-start">
        {/* Interactive Story Stage */}
        <div className="flex flex-col gap-2">
          <div className="relative h-[58vh] min-h-[400px] w-full rounded-3xl bg-[#EFEAE2] p-3 sm:p-5 lg:h-[calc(100vh-165px)] lg:min-h-[580px]">
            <StoryCanvasStage
              doc={doc}
              selectedId={selectedId}
              onSelect={(id) => {
                setSelectedId(id);
                if (id) setTab('edit');
              }}
              onChangeLive={(next) => setDoc(next)}
              onCommitHistory={commitHistorySnapshot}
            />
          </div>

          {/* Quick Floating Actions for Selected Element */}
          {selectedEl ? (
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-2xl bg-white px-3 py-2 shadow-sm">
              <span className="text-xs font-bold text-[#6B4249] truncate max-w-[140px]">
                {selectedEl.label}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {(selectedEl.type === 'image' || selectedEl.type === 'logo') && selectedEl.imageId && (
                  <button
                    type="button"
                    onClick={() => setCropTargetId(selectedEl.id)}
                    className="flex h-9 items-center gap-1 rounded-xl bg-[#FDF5F2] px-2.5 text-xs font-semibold text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
                  >
                    <Crop className="h-3.5 w-3.5" />
                    <span>قص</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  title="تكرار"
                  aria-label="تكرار"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#4A3336] hover:bg-[#EFEAE2] cursor-pointer"
                >
                  <Copy className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleLayerShift('up')}
                  title="تقديم للأمام"
                  aria-label="تقديم للأمام"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#4A3336] hover:bg-[#EFEAE2] cursor-pointer"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleLayerShift('down')}
                  title="إرجاع للخلف"
                  aria-label="إرجاع للخلف"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#4A3336] hover:bg-[#EFEAE2] cursor-pointer"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => updateSelected({ locked: !selectedEl.locked })}
                  title={selectedEl.locked ? 'إلغاء القفل' : 'قفل العنصر'}
                  aria-label={selectedEl.locked ? 'إلغاء القفل' : 'قفل العنصر'}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F6F3EE] text-[#4A3336] hover:bg-[#EFEAE2] cursor-pointer"
                >
                  {selectedEl.locked ? <Lock className="h-4 w-4 text-[#B86F82]" /> : <Unlock className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  title="حذف العنصر"
                  aria-label="حذف العنصر"
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <p className="text-center text-xs text-[#6B4249]/70">
              اضغط على أي عنصر لتحريكه أو تعديله — يمكنك التكبير والتصغير والتدوير بإصبعين على الهاتف
            </p>
          )}
        </div>

        {/* Inspector Panel (Right on Desktop, Below on Mobile) */}
        <div className="flex flex-col rounded-3xl bg-white shadow-sm overflow-hidden lg:h-[calc(100vh-140px)]">
          {/* 5-Tab Navigation */}
          <div className="grid grid-cols-5 border-b border-[#6B4249]/10 bg-[#FDF5F2]/70 p-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                    active ? 'bg-white text-[#B86F82] shadow-sm' : 'text-[#6B4249]/70 hover:text-[#4A3336]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* TAB 1: CONTENT / INVENTORY */}
            {tab === 'content' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#4A3336]">المنتج المرتبط من المخزن</label>
                  <select
                    value={activeProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[#6B4249]/15 bg-white px-3 text-sm text-[#4A3336] focus:border-[#B86F82] focus:outline-none"
                  >
                    <option value="">بدون منتج محدد</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Visibility Toggles */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#4A3336]">المعلومات الظاهرة في الستوري</p>
                  <div className="space-y-1.5">
                    <label className="flex min-h-[44px] items-center justify-between rounded-xl bg-[#FDF5F2] px-3.5 text-sm cursor-pointer">
                      <span className="font-semibold text-[#4A3336]">إظهار اسم المنتج</span>
                      <input
                        type="checkbox"
                        checked={isRoleVisible('product_name')}
                        onChange={() => toggleRoleVisibility('product_name')}
                        className="h-4 w-4 accent-[#B86F82]"
                      />
                    </label>
                    <label className="flex min-h-[44px] items-center justify-between rounded-xl bg-[#FDF5F2] px-3.5 text-sm cursor-pointer">
                      <span className="font-semibold text-[#4A3336]">إظهار السعر</span>
                      <input
                        type="checkbox"
                        checked={isRoleVisible('product_price')}
                        onChange={() => toggleRoleVisibility('product_price')}
                        className="h-4 w-4 accent-[#B86F82]"
                      />
                    </label>
                    <label className="flex min-h-[44px] items-center justify-between rounded-xl bg-[#FDF5F2] px-3.5 text-sm cursor-pointer">
                      <span className="font-semibold text-[#4A3336]">إظهار الفروع والكميات المتوفرة</span>
                      <input
                        type="checkbox"
                        checked={isRoleVisible('stock_list')}
                        onChange={() => toggleRoleVisibility('stock_list')}
                        className="h-4 w-4 accent-[#B86F82]"
                      />
                    </label>
                  </div>
                  {activeProduct && (
                    <button
                      type="button"
                      onClick={() => applyDocWithHistory((prev) => applyProductToDoc(prev, activeProduct, settings))}
                      className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F6F3EE] text-xs font-bold text-[#6B4249] hover:bg-[#EFEAE2] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>تحديث البيانات والفروع من المخزن</span>
                    </button>
                  )}
                </div>

                {/* Product Photos Gallery */}
                <div className="space-y-2 border-t border-[#6B4249]/10 pt-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#4A3336]">صور المنتج</p>
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => triggerUpload('add')}
                      className="flex min-h-[34px] items-center gap-1 rounded-xl bg-[#B86F82] px-3 text-xs font-bold text-white cursor-pointer"
                    >
                      {uploadingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                      <span>رفع صورة</span>
                    </button>
                  </div>
                  {productImages.length > 0 ? (
                    <div className="grid grid-cols-3 gap-2">
                      {productImages.map((img) => (
                        <button
                          key={img.imageId}
                          type="button"
                          onClick={() => handleInsertOrSwapImage(img.imageId, false)}
                          className="group relative overflow-hidden rounded-xl border border-[#6B4249]/12 aspect-square bg-[#FDF5F2] cursor-pointer"
                        >
                          <img
                            src={mediaUrl(img.imageId) ?? ''}
                            alt={img.label}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-1 py-0.5 text-[10px] font-medium text-white">
                            {img.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-xl bg-[#FDF5F2] p-3 text-xs text-[#6B4249]/75">
                      لا توجد صور مرفوعة لهذا المنتج بعد — اضغط «رفع صورة» لإضافة صورة جديدة.
                    </p>
                  )}
                </div>

                {/* Brand & Logo */}
                <div className="space-y-2 border-t border-[#6B4249]/10 pt-4">
                  <label className="block text-xs font-bold text-[#4A3336]">اسم الصفحة</label>
                  <input
                    type="text"
                    value={doc.brandName}
                    onChange={(e) => {
                      const val = e.target.value;
                      applyDocWithHistory((prev) => ({
                        ...prev,
                        brandName: val,
                        elements: prev.elements.map((el) =>
                          el.type === 'text' && el.role === 'brand_title' ? { ...el, text: val } : el
                        ),
                      }));
                    }}
                    placeholder={DEFAULT_BRAND_NAME}
                    className="min-h-[42px] w-full rounded-xl border border-[#6B4249]/15 px-3 text-sm focus:border-[#B86F82] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => triggerUpload('logo')}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#FDF5F2] text-xs font-bold text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>إدراج صورة شعار الصفحة (Logo)</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 2: EDIT SELECTED ELEMENT + LAYERS */}
            {tab === 'edit' && (
              <div className="space-y-4">
                {selectedEl ? (
                  <>
                    {/* TEXT EDITOR */}
                    {selectedEl.type === 'text' && (
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <label className="text-xs font-bold text-[#4A3336]">النص</label>
                          <textarea
                            rows={2}
                            value={selectedEl.text}
                            onChange={(e) => updateSelected({ text: e.target.value })}
                            className="w-full rounded-xl border border-[#6B4249]/15 p-2.5 text-sm focus:border-[#B86F82] focus:outline-none"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-bold text-[#4A3336]">الخط العربي</label>
                          <select
                            value={selectedEl.fontFamily}
                            onChange={(e) => updateSelected({ fontFamily: e.target.value as StoryFontFamily })}
                            className="min-h-[42px] w-full rounded-xl border border-[#6B4249]/15 px-3 text-sm focus:border-[#B86F82] focus:outline-none"
                          >
                            {STORY_FONTS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label} — {f.sample}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-xs font-bold text-[#4A3336]">
                            <span>حجم الخط</span>
                            <span className="font-mono">{selectedEl.fontSize}</span>
                          </div>
                          <input
                            type="range"
                            min={16}
                            max={150}
                            value={selectedEl.fontSize}
                            onChange={(e) => updateSelected({ fontSize: Number(e.target.value) })}
                            className="w-full accent-[#B86F82]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-[#4A3336]">لون النص</label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ILIA_SWATCHES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateSelected({ color: c })}
                                style={{ backgroundColor: c }}
                                aria-label={c}
                                className={`h-7 w-7 rounded-full border cursor-pointer ${
                                  selectedEl.color === c ? 'ring-2 ring-[#B86F82] border-white' : 'border-black/15'
                                }`}
                              />
                            ))}
                            <input
                              type="color"
                              value={selectedEl.color}
                              onChange={(e) => updateSelected({ color: e.target.value })}
                              className="h-7 w-8 cursor-pointer rounded border-0 bg-transparent"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={selectedEl.align}
                            onChange={(e) => updateSelected({ align: e.target.value as 'center' | 'right' | 'left' })}
                            className="min-h-[38px] rounded-xl border border-[#6B4249]/15 px-2.5 text-xs font-semibold"
                          >
                            <option value="center">توسيط</option>
                            <option value="right">محاذاة يمين</option>
                            <option value="left">محاذاة يسار</option>
                          </select>
                          <select
                            value={selectedEl.fontWeight}
                            onChange={(e) =>
                              updateSelected({ fontWeight: e.target.value as StoryTextElement['fontWeight'] })
                            }
                            className="min-h-[38px] rounded-xl border border-[#6B4249]/15 px-2.5 text-xs font-semibold"
                          >
                            <option value="400">عادي</option>
                            <option value="600">متوسط</option>
                            <option value="700">عريض</option>
                            <option value="800">عريض جداً</option>
                          </select>
                        </div>

                        <div className="space-y-1.5 border-t border-[#6B4249]/8 pt-3">
                          <label className="flex items-center justify-between text-xs font-bold text-[#4A3336] cursor-pointer">
                            <span>خلفية ملونة خلف النص</span>
                            <input
                              type="checkbox"
                              checked={Boolean(selectedEl.bgColor)}
                              onChange={(e) =>
                                updateSelected({ bgColor: e.target.checked ? '#C98A9B' : null })
                              }
                              className="h-4 w-4 accent-[#B86F82]"
                            />
                          </label>
                          {selectedEl.bgColor && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {ILIA_SWATCHES.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => updateSelected({ bgColor: c })}
                                  style={{ backgroundColor: c }}
                                  className={`h-6 w-6 rounded-full border cursor-pointer ${
                                    selectedEl.bgColor === c ? 'ring-2 ring-[#B86F82]' : 'border-black/15'
                                  }`}
                                />
                              ))}
                              <input
                                type="color"
                                value={selectedEl.bgColor.startsWith('#') ? selectedEl.bgColor : '#C98A9B'}
                                onChange={(e) => updateSelected({ bgColor: e.target.value })}
                                className="h-6 w-8 cursor-pointer"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* IMAGE / LOGO EDITOR */}
                    {(selectedEl.type === 'image' || selectedEl.type === 'logo') && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => triggerUpload('swap')}
                            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#FDF5F2] text-xs font-bold text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
                          >
                            <ImagePlus className="h-4 w-4" />
                            <span>تغيير الصورة</span>
                          </button>
                          <button
                            type="button"
                            disabled={!selectedEl.imageId}
                            onClick={() => setCropTargetId(selectedEl.id)}
                            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#B86F82] text-xs font-bold text-white hover:bg-[#A65D71] disabled:opacity-40 cursor-pointer"
                          >
                            <Crop className="h-4 w-4" />
                            <span>قص الصورة</span>
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-[#4A3336]">شكل الإطار</label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ['arch', 'مقوس'],
                                ['rounded', 'ناعم'],
                                ['circle', 'دائري'],
                                ['polaroid', 'بولارويد'],
                                ['rect', 'مستطيل'],
                              ] as Array<[StoryImageElement['shape'], string]>
                            ).map(([id, label]) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => updateSelected({ shape: id })}
                                className={`min-h-[36px] rounded-xl text-xs font-semibold cursor-pointer ${
                                  selectedEl.shape === id
                                    ? 'bg-[#B86F82] text-white'
                                    : 'bg-[#FDF5F2] text-[#6B4249]'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-xs font-bold text-[#4A3336]">
                            <span>سُمك الإطار الأبيض</span>
                            <span className="font-mono">{selectedEl.borderWidth}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={30}
                            value={selectedEl.borderWidth}
                            onChange={(e) => updateSelected({ borderWidth: Number(e.target.value) })}
                            className="w-full accent-[#B86F82]"
                          />
                        </div>

                        <label className="flex items-center justify-between text-xs font-bold text-[#4A3336] cursor-pointer">
                          <span>ظل ناعم خلف الصورة</span>
                          <input
                            type="checkbox"
                            checked={selectedEl.shadow}
                            onChange={(e) => updateSelected({ shadow: e.target.checked })}
                            className="h-4 w-4 accent-[#B86F82]"
                          />
                        </label>
                      </div>
                    )}

                    {/* STICKER EDITOR */}
                    {selectedEl.type === 'sticker' && (
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-[#4A3336]">اللون الأساسي</label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ILIA_SWATCHES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateSelected({ color: c })}
                                style={{ backgroundColor: c }}
                                className={`h-7 w-7 rounded-full border cursor-pointer ${
                                  selectedEl.color === c ? 'ring-2 ring-[#B86F82]' : 'border-black/15'
                                }`}
                              />
                            ))}
                            <input
                              type="color"
                              value={selectedEl.color}
                              onChange={(e) => updateSelected({ color: e.target.value })}
                              className="h-7 w-8 cursor-pointer"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-[#4A3336]">اللون الثانوي</label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ILIA_SWATCHES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateSelected({ secondaryColor: c })}
                                style={{ backgroundColor: c }}
                                className={`h-7 w-7 rounded-full border cursor-pointer ${
                                  selectedEl.secondaryColor === c ? 'ring-2 ring-[#B86F82]' : 'border-black/15'
                                }`}
                              />
                            ))}
                            <input
                              type="color"
                              value={selectedEl.secondaryColor}
                              onChange={(e) => updateSelected({ secondaryColor: e.target.value })}
                              className="h-7 w-8 cursor-pointer"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => updateSelected({ flipX: !selectedEl.flipX })}
                          className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-[#FDF5F2] text-xs font-bold text-[#6B4249] cursor-pointer"
                        >
                          <FlipHorizontal2 className="h-4 w-4" />
                          <span>عكس الاتجاه أفقياً</span>
                        </button>
                      </div>
                    )}

                    {/* STOCK LIST EDITOR */}
                    {selectedEl.type === 'stock_list' && (
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <label className="text-xs font-bold text-[#4A3336]">عنوان القائمة</label>
                          <input
                            type="text"
                            value={selectedEl.title}
                            onChange={(e) => updateSelected({ title: e.target.value })}
                            className="min-h-[40px] w-full rounded-xl border border-[#6B4249]/15 px-3 text-sm"
                          />
                        </div>
                        <label className="flex items-center justify-between text-xs font-bold text-[#4A3336] cursor-pointer">
                          <span>إظهار أرقام الكميات</span>
                          <input
                            type="checkbox"
                            checked={selectedEl.showQuantities}
                            onChange={(e) => updateSelected({ showQuantities: e.target.checked })}
                            className="h-4 w-4 accent-[#B86F82]"
                          />
                        </label>
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs font-bold text-[#4A3336]">
                            <span>حجم الخط</span>
                            <span className="font-mono">{selectedEl.fontSize}</span>
                          </div>
                          <input
                            type="range"
                            min={20}
                            max={50}
                            value={selectedEl.fontSize}
                            onChange={(e) => updateSelected({ fontSize: Number(e.target.value) })}
                            className="w-full accent-[#B86F82]"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs font-bold text-[#4A3336]">
                            <span>أقصى عدد فروع</span>
                            <span className="font-mono">{selectedEl.maxItems}</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={14}
                            value={selectedEl.maxItems}
                            onChange={(e) => updateSelected({ maxItems: Number(e.target.value) })}
                            className="w-full accent-[#B86F82]"
                          />
                        </div>
                      </div>
                    )}

                    {/* Common Transform Controls */}
                    <div className="space-y-2.5 border-t border-[#6B4249]/10 pt-3">
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-bold text-[#4A3336]">
                          <span>تدوير</span>
                          <span className="font-mono">{selectedEl.rotation}°</span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          value={selectedEl.rotation}
                          onChange={(e) => updateSelected({ rotation: Number(e.target.value) })}
                          className="w-full accent-[#B86F82]"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-bold text-[#4A3336]">
                          <span>الشفافية</span>
                          <span className="font-mono">{Math.round(selectedEl.opacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={Math.round(selectedEl.opacity * 100)}
                          onChange={(e) => updateSelected({ opacity: Number(e.target.value) / 100 })}
                          className="w-full accent-[#B86F82]"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="rounded-xl bg-[#FDF5F2] p-3 text-center text-xs text-[#6B4249]/80">
                    اختر عنصراً من التصميم أو من قائمة الطبقات بالأسفل لتعديله.
                  </p>
                )}

                {/* Layers List */}
                <div className="space-y-2 border-t border-[#6B4249]/10 pt-3">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#4A3336]">
                    <Layers className="h-3.5 w-3.5 text-[#B86F82]" />
                    <span>جميع العناصر ({sortedLayers.length})</span>
                  </p>
                  <div className="space-y-1 max-h-56 overflow-y-auto">
                    {sortedLayers.map((el) => (
                      <div
                        key={el.id}
                        className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                          selectedId === el.id
                            ? 'bg-[#F6DDE3] text-[#4A3336] font-bold'
                            : 'bg-[#FDF5F2]/70 text-[#6B4249] hover:bg-[#FDF5F2]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedId(el.id)}
                          className="min-w-0 flex-1 truncate text-right cursor-pointer"
                        >
                          {el.type === 'text' ? el.text || el.label : el.label}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applyDocWithHistory((prev) => ({
                              ...prev,
                              elements: prev.elements.map((item) =>
                                item.id === el.id ? { ...item, visible: !item.visible } : item
                              ),
                            }))
                          }
                          aria-label={el.visible ? 'إخفاء' : 'إظهار'}
                          className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/70 cursor-pointer"
                        >
                          {el.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 opacity-50" />}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: ADD ELEMENTS & STICKERS */}
            {tab === 'add' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const maxZ = Math.max(...doc.elements.map((e) => e.zIndex), 20) + 1;
                      const el = createNewTextElement('نص جديد', 'custom', maxZ);
                      applyDocWithHistory((prev) => ({ ...prev, elements: [...prev.elements, el] }));
                      setSelectedId(el.id);
                      setTab('edit');
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#FDF5F2] text-xs font-bold text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
                  >
                    <Type className="h-4 w-4" />
                    <span>إضافة نص</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const maxZ = Math.max(...doc.elements.map((e) => e.zIndex), 20) + 1;
                      const el = createNewTextElement('عرض خاص', 'badge', maxZ);
                      el.bgColor = '#C98A9B';
                      el.color = '#FFFFFF';
                      el.bgRadius = 99;
                      el.width = 400;
                      el.height = 84;
                      el.shadow = true;
                      applyDocWithHistory((prev) => ({ ...prev, elements: [...prev.elements, el] }));
                      setSelectedId(el.id);
                      setTab('edit');
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#FDF5F2] text-xs font-bold text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>شارة مميزة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerUpload('add')}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#FDF5F2] text-xs font-bold text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>إضافة صورة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerUpload('logo')}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-[#FDF5F2] text-xs font-bold text-[#6B4249] hover:bg-[#F6DDE3] cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>إضافة شعار</span>
                  </button>
                </div>

                <div className="space-y-2 border-t border-[#6B4249]/10 pt-3">
                  <p className="text-xs font-bold text-[#4A3336]">زخارف ملابس أطفال</p>
                  <div className="grid grid-cols-3 gap-2">
                    {STORY_STICKERS.map((stk) => {
                      const preview = renderStickerPreviewDataUrl(stk.id, '#C98A9B', '#F6DDE3');
                      return (
                        <button
                          key={stk.id}
                          type="button"
                          onClick={() => {
                            const maxZ = Math.max(...doc.elements.map((e) => e.zIndex), 30) + 1;
                            const el: StoryStickerElement = createNewStickerElement(stk.id, stk.label, maxZ);
                            applyDocWithHistory((prev) => ({
                              ...prev,
                              elements: [...prev.elements, el],
                            }));
                            setSelectedId(el.id);
                            setTab('edit');
                          }}
                          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-[#6B4249]/10 bg-[#FDF5F2]/70 p-2.5 hover:bg-[#F6DDE3]/70 cursor-pointer"
                        >
                          {preview && <img src={preview} alt={stk.label} className="h-11 w-11 object-contain" />}
                          <span className="text-[11px] font-semibold text-[#6B4249] truncate max-w-full">
                            {stk.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: BACKGROUND & FRAME */}
            {tab === 'bg' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#4A3336]">لوحات ألوان إيليا</p>
                  <div className="grid grid-cols-2 gap-2">
                    {ILIA_PALETTES.map((pal) => (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() =>
                          applyDocWithHistory((prev) => ({
                            ...prev,
                            background: {
                              ...prev.background,
                              type: 'gradient',
                              color1: pal.color1,
                              color2: pal.color2,
                              frameColor: pal.frameColor,
                            },
                          }))
                        }
                        className="flex items-center gap-2 rounded-xl border border-[#6B4249]/12 bg-white p-2 text-xs font-bold text-[#4A3336] hover:border-[#B86F82] cursor-pointer"
                      >
                        <span
                          className="h-8 w-8 shrink-0 rounded-lg border border-black/10"
                          style={{
                            background: `linear-gradient(155deg, ${pal.color1}, ${pal.color2})`,
                          }}
                        />
                        <span className="truncate">{pal.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#6B4249]/10 pt-3">
                  <div className="flex gap-1.5 rounded-xl bg-[#FDF5F2] p-1">
                    <button
                      type="button"
                      onClick={() =>
                        applyDocWithHistory((p) => ({
                          ...p,
                          background: { ...p.background, type: 'gradient' },
                        }))
                      }
                      className={`min-h-[36px] flex-1 rounded-lg text-xs font-bold cursor-pointer ${
                        doc.background.type === 'gradient' ? 'bg-white text-[#B86F82] shadow-sm' : 'text-[#6B4249]'
                      }`}
                    >
                      تدرج لوني
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyDocWithHistory((p) => ({
                          ...p,
                          background: { ...p.background, type: 'solid' },
                        }))
                      }
                      className={`min-h-[36px] flex-1 rounded-lg text-xs font-bold cursor-pointer ${
                        doc.background.type === 'solid' ? 'bg-white text-[#B86F82] shadow-sm' : 'text-[#6B4249]'
                      }`}
                    >
                      لون واحد
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs font-bold text-[#4A3336]">
                      <span>اللون الأول</span>
                      <input
                        type="color"
                        value={doc.background.color1}
                        onChange={(e) =>
                          applyDocWithHistory((p) => ({
                            ...p,
                            background: { ...p.background, color1: e.target.value },
                          }))
                        }
                        className="h-10 w-full cursor-pointer rounded-xl border border-[#6B4249]/15"
                      />
                    </label>
                    {doc.background.type === 'gradient' && (
                      <label className="space-y-1 text-xs font-bold text-[#4A3336]">
                        <span>اللون الثاني</span>
                        <input
                          type="color"
                          value={doc.background.color2}
                          onChange={(e) =>
                            applyDocWithHistory((p) => ({
                              ...p,
                              background: { ...p.background, color2: e.target.value },
                            }))
                          }
                          className="h-10 w-full cursor-pointer rounded-xl border border-[#6B4249]/15"
                        />
                      </label>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-[#6B4249]/10 pt-3">
                  <label className="flex items-center justify-between text-xs font-bold text-[#4A3336] cursor-pointer">
                    <span>إظهار الإطار الداخلي الأنيق</span>
                    <input
                      type="checkbox"
                      checked={doc.background.showFrame}
                      onChange={(e) =>
                        applyDocWithHistory((p) => ({
                          ...p,
                          background: { ...p.background, showFrame: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-[#B86F82]"
                    />
                  </label>
                  {doc.background.showFrame && (
                    <div className="grid grid-cols-2 gap-3 items-center">
                      <label className="space-y-1 text-xs font-bold text-[#4A3336]">
                        <span>لون الإطار</span>
                        <input
                          type="color"
                          value={doc.background.frameColor}
                          onChange={(e) =>
                            applyDocWithHistory((p) => ({
                              ...p,
                              background: { ...p.background, frameColor: e.target.value },
                            }))
                          }
                          className="h-9 w-full cursor-pointer rounded-xl border border-[#6B4249]/15"
                        />
                      </label>
                      <label className="space-y-1 text-xs font-bold text-[#4A3336]">
                        <span>السُمك</span>
                        <input
                          type="range"
                          min={1}
                          max={12}
                          value={doc.background.frameWidth}
                          onChange={(e) =>
                            applyDocWithHistory((p) => ({
                              ...p,
                              background: { ...p.background, frameWidth: Number(e.target.value) },
                            }))
                          }
                          className="w-full accent-[#B86F82]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 5: TEMPLATES & SAVED DESIGNS */}
            {tab === 'templates' && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#4A3336]">قوالب ايليا الجاهزة (7 قوالب)</p>
                  <div className="space-y-2">
                    {BUILTIN_STORY_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setActiveTemplateKey(tpl.id);
                          setActiveDesignId(null);
                          applyDocWithHistory(() => tpl.build(activeProduct, settings));
                          setSelectedId(null);
                          onNotify('success', `تم تطبيق قالب «${tpl.name}».`);
                        }}
                        className={`flex w-full flex-col items-start gap-0.5 rounded-2xl border p-3 text-right transition cursor-pointer ${
                          activeTemplateKey === tpl.id
                            ? 'border-[#B86F82] bg-[#FCEEF2]'
                            : 'border-[#6B4249]/10 bg-[#FDF5F2]/70 hover:bg-[#FDF5F2]'
                        }`}
                      >
                        <span className="text-sm font-bold text-[#4A3336]">{tpl.name}</span>
                        <span className="text-[11px] text-[#6B4249]/75">{tpl.description}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Saved Templates */}
                <div className="space-y-2 border-t border-[#6B4249]/10 pt-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#4A3336]">القوالب المخصصة المحفوظة</p>
                    {loadingLibrary && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B86F82]" />}
                  </div>
                  {customTemplates.length === 0 ? (
                    <p className="text-xs text-[#6B4249]/65">
                      يمكنك حفظ أي تصميم تعدّله كقالب جديد من زر «كقالب» بالأعلى.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {customTemplates.map((tpl) => (
                        <div
                          key={tpl.id}
                          className="flex items-center gap-2 rounded-2xl border border-[#6B4249]/10 bg-[#FDF5F2]/70 p-2"
                        >
                          {tpl.previewImageId && (
                            <img
                              src={mediaUrl(tpl.previewImageId) ?? ''}
                              alt={tpl.name}
                              className="h-14 w-9 rounded-lg object-cover shrink-0 border border-black/5"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const loaded = activeProduct
                                ? applyProductToDoc(tpl.doc, activeProduct, settings)
                                : cloneDoc(tpl.doc);
                              setActiveTemplateKey(tpl.id);
                              setActiveDesignId(null);
                              applyDocWithHistory(() => loaded);
                              setSelectedId(null);
                              onNotify('success', `تم تحميل قالب «${tpl.name}».`);
                            }}
                            className="min-w-0 flex-1 text-right cursor-pointer"
                          >
                            <p className="truncate text-xs font-bold text-[#4A3336]">{tpl.name}</p>
                            <p className="text-[11px] text-[#6B4249]/65">
                              {STORY_TEMPLATE_CATEGORY_LABELS[tpl.category] || 'قالب مخصص'}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTemplate(tpl.id)}
                            aria-label="حذف القالب"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Saved Designs */}
                <div className="space-y-2 border-t border-[#6B4249]/10 pt-4">
                  <p className="text-xs font-bold text-[#4A3336]">التصاميم المحفوظة</p>
                  {savedDesigns.length === 0 ? (
                    <p className="text-xs text-[#6B4249]/65">لا توجد تصاميم محفوظة بعد.</p>
                  ) : (
                    <div className="space-y-2">
                      {savedDesigns.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center gap-2 rounded-2xl border border-[#6B4249]/10 bg-white p-2"
                        >
                          {d.previewImageId && (
                            <img
                              src={mediaUrl(d.previewImageId) ?? ''}
                              alt={d.name}
                              className="h-14 w-9 rounded-lg object-cover shrink-0 border border-black/5"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDesignId(d.id);
                              setDesignName(d.name);
                              if (d.productId) setActiveProductId(d.productId);
                              applyDocWithHistory(() => cloneDoc(d.doc));
                              setSelectedId(null);
                              onNotify('success', `تم فتح تصميم «${d.name}» للتعديل.`);
                            }}
                            className="min-w-0 flex-1 text-right cursor-pointer"
                          >
                            <p className="truncate text-xs font-bold text-[#4A3336]">{d.name}</p>
                            <p className="text-[11px] text-[#6B4249]/65">{d.createdByName}</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteDesign(d.id)}
                            aria-label="حذف التصميم"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Save as Custom Template Modal */}
      {templateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#4A3336]">حفظ كقالب جديد</h3>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#FDF5F2] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                value={newTemplateName}
                onChange={(e) => setNewTemplateName(e.target.value)}
                placeholder="اسم القالب"
                className="min-h-[44px] w-full rounded-xl border border-[#6B4249]/15 px-3 text-sm"
              />
              <select
                value={newTemplateCategory}
                onChange={(e) => setNewTemplateCategory(e.target.value as StoryTemplateCategory)}
                className="min-h-[44px] w-full rounded-xl border border-[#6B4249]/15 px-3 text-sm"
              >
                {(Object.entries(STORY_TEMPLATE_CATEGORY_LABELS) as Array<[StoryTemplateCategory, string]>).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="min-h-[42px] rounded-xl bg-[#EFEAE2] px-4 text-sm font-semibold text-[#4A3336] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => void handleSaveAsTemplate()}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#B86F82] px-5 text-sm font-bold text-white cursor-pointer"
              >
                {savingTemplate && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>حفظ القالب</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Crop Modal */}
      <StoryCropModal
        open={Boolean(cropTarget)}
        imageId={cropTarget?.imageId ?? null}
        initialCrop={cropTarget?.crop ?? { x: 0, y: 0, w: 1, h: 1 }}
        onCancel={() => setCropTargetId(null)}
        onApply={(nextCrop: StoryImageCrop) => {
          if (cropTarget) {
            applyDocWithHistory((prev) => ({
              ...prev,
              elements: prev.elements.map((el) =>
                el.id === cropTarget.id ? { ...el, crop: nextCrop } : el
              ),
            }));
          }
          setCropTargetId(null);
        }}
      />

      {/* Export & Preview Modal */}
      <StoryExportModal
        open={exportOpen}
        doc={doc}
        designName={designName}
        product={activeProduct}
        settings={settings}
        onClose={() => setExportOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
};
