import { buildProductTree, flattenTreeWithMeta, formatPrice, mediaUrl } from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';

export type CatalogTemplateId = 'simple' | 'commercial' | 'kids' | 'luxury';
export type CatalogAspectId = 'square' | 'portrait' | 'story';
export type CatalogLogoPosition = 'right' | 'center' | 'left' | 'hidden';
export type CatalogCardStyle = 'soft' | 'sharp' | 'framed';
export type CatalogImageSize = 'medium' | 'large';
export type CatalogFontId = 'Cairo' | 'Tajawal';

export interface AvailableCatalogConfig {
  template: CatalogTemplateId;
  itemsPerPage: 2 | 4 | 6;
  aspect: CatalogAspectId;
  bgColor: string;
  font: CatalogFontId;
  logoPosition: CatalogLogoPosition;
  imageSize: CatalogImageSize;
  cardStyle: CatalogCardStyle;
  showPrices: boolean;
  includeCover: boolean;
  coverTitle: string;
  tagline: string;
  storeTitle: string;
  showDecorations: boolean;
}

export const CATALOG_PRESET_KEY = 'elia_available_catalog_preset_v1';

export const DEFAULT_CATALOG_CONFIG: AvailableCatalogConfig = {
  template: 'kids',
  itemsPerPage: 4,
  aspect: 'portrait',
  bgColor: '',
  font: 'Cairo',
  logoPosition: 'center',
  imageSize: 'large',
  cardStyle: 'soft',
  showPrices: true,
  includeCover: true,
  coverTitle: 'الموديلات المتوفرة حالياً',
  tagline: 'التوصيل لجميع المحافظات',
  storeTitle: 'ايليا للالبسة التركية',
  showDecorations: true,
};

export interface AvailableProductSummary {
  product: Product;
  availableColors: string[];
  availableSizes: string[];
  availableVariants: string[];
  gender: 'boys' | 'girls' | 'unisex';
}

export interface RenderedCatalogImage {
  id: string;
  index: number;
  title: string;
  blob: Blob;
  url: string;
  fileName: string;
  isCover: boolean;
}

const BOYS_KEYWORDS = ['ولادي', 'اولاد', 'أولاد', 'ولد', 'بنين', 'boy', 'boys'];
const GIRLS_KEYWORDS = ['بناتي', 'بنات', 'بنت', 'فستان', 'فساتين', 'تنورة', 'girl', 'girls'];

const KNOWN_COLORS = [
  'أبيض', 'ابيض', 'أسود', 'اسود', 'بيج', 'بيجي', 'وردي', 'زهري', 'نيلي', 'كحلي', 'أزرق', 'ازرق',
  'سمائي', 'رمادي', 'رصاصي', 'بني', 'قهوائي', 'أحمر', 'احمر', 'ماروني', 'عنابي', 'زيتوني',
  'أخضر', 'اخضر', 'أصفر', 'اصفر', 'برتقالي', 'بنفسجي', 'موف', 'كريمي', 'سكري', 'ذهبي', 'فضي',
  'خردلي', 'كموني', 'تركواز', 'فستقي', 'جوزي', 'عسلي', 'مشمشي', 'سومو', 'ليموني',
];

function inferGender(product: Product): 'boys' | 'girls' | 'unisex' {
  const haystack = `${product.category} ${product.name} ${product.specs.map((s) => `${s.key} ${s.value}`).join(' ')}`.toLowerCase();
  const hasBoys = BOYS_KEYWORDS.some((k) => haystack.includes(k));
  const hasGirls = GIRLS_KEYWORDS.some((k) => haystack.includes(k));
  if (hasBoys && !hasGirls) return 'boys';
  if (hasGirls && !hasBoys) return 'girls';
  return 'unisex';
}

function isLikelySizeSegment(seg: string): boolean {
  const s = seg.trim();
  if (!s) return false;
  if (/^(قياس|مقاس|سايز|size)/i.test(s)) return true;
  if (/^\d{1,2}(\s*[-/إلى]\s*\d{1,2})?(\s*(سنة|سنوات|شهر|أشهر|cm|سم))?$/i.test(s)) return true;
  if (/^(XS|S|M|L|XL|XXL|2XL|3XL|NB)$/i.test(s)) return true;
  return false;
}

function isLikelyColorSegment(seg: string): boolean {
  const s = seg.trim().toLowerCase();
  if (!s) return false;
  if (/^(لون|اللون)/i.test(s)) return true;
  return KNOWN_COLORS.some((c) => s.includes(c.toLowerCase()));
}

export function analyzeProductAvailability(product: Product): AvailableProductSummary | null {
  if (product.totalStock <= 0) return null;
  const tree = buildProductTree(product.nodes);
  const colors = new Set<string>();
  const sizes = new Set<string>();
  const variants: string[] = [];

  if (tree.length > 0) {
    const flat = flattenTreeWithMeta(tree).filter((n) => n.isLeaf && n.quantity > 0);
    if (flat.length === 0) return null;

    for (const leaf of flat) {
      variants.push(leaf.pathLabel);
      const segs = leaf.pathLabel
        .split(/\s*(?:←|\/|–|>)\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const seg of segs) {
        if (isLikelySizeSegment(seg)) {
          sizes.add(seg.replace(/^(قياس|مقاس|سايز)\s*:?\s*/i, '').trim() || seg);
        } else if (isLikelyColorSegment(seg)) {
          colors.add(seg.replace(/^(لون|اللون)\s*:?\s*/i, '').trim() || seg);
        } else if (segs.length >= 2) {
          // Heuristic fallback: first non-size segment is color/model, remaining numeric is size
          if (/\d/.test(seg)) sizes.add(seg);
          else colors.add(seg);
        } else {
          if (/\d/.test(seg)) sizes.add(seg);
          else colors.add(seg);
        }
      }
    }
  }

  return {
    product,
    availableColors: Array.from(colors),
    availableSizes: Array.from(sizes),
    availableVariants: variants,
    gender: inferGender(product),
  };
}

export function collectAvailableProducts(products: Product[]): AvailableProductSummary[] {
  const seen = new Set<string>();
  const result: AvailableProductSummary[] = [];

  for (const product of products) {
    if (seen.has(product.id)) continue;
    const summary = analyzeProductAvailability(product);
    if (!summary) continue;
    seen.add(product.id);
    result.push(summary);
  }

  result.sort((a, b) => {
    const catCmp = (a.product.category || 'متنوع').localeCompare(b.product.category || 'متنوع', 'ar');
    if (catCmp !== 0) return catCmp;
    return a.product.name.localeCompare(b.product.name, 'ar');
  });

  return result;
}

export function loadSavedCatalogPreset(): AvailableCatalogConfig {
  try {
    const raw = localStorage.getItem(CATALOG_PRESET_KEY);
    if (!raw) return DEFAULT_CATALOG_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AvailableCatalogConfig>;
    return { ...DEFAULT_CATALOG_CONFIG, ...parsed };
  } catch {
    return DEFAULT_CATALOG_CONFIG;
  }
}

export function saveCatalogPreset(cfg: AvailableCatalogConfig): void {
  try {
    localStorage.setItem(CATALOG_PRESET_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

interface ThemeStyle {
  bgTop: string;
  bgBottom: string;
  cardBg: string;
  cardBorder: string;
  titleColor: string;
  textColor: string;
  mutedColor: string;
  accentColor: string;
  priceBg: string;
  priceText: string;
  chipBg: string;
  chipText: string;
  decorColor: string;
}

const TEMPLATE_STYLES: Record<CatalogTemplateId, ThemeStyle> = {
  simple: {
    bgTop: '#FAF9F7',
    bgBottom: '#F1EFEA',
    cardBg: '#FFFFFF',
    cardBorder: 'rgba(20, 33, 61, 0.10)',
    titleColor: '#14213D',
    textColor: '#14213D',
    mutedColor: 'rgba(20, 33, 61, 0.62)',
    accentColor: '#14213D',
    priceBg: '#14213D',
    priceText: '#FFFFFF',
    chipBg: '#F4F3F0',
    chipText: '#14213D',
    decorColor: 'rgba(20, 33, 61, 0.10)',
  },
  commercial: {
    bgTop: '#FFFDFB',
    bgBottom: '#F3ECE4',
    cardBg: '#FFFFFF',
    cardBorder: 'rgba(143, 72, 94, 0.18)',
    titleColor: '#6D283E',
    textColor: '#2B1F24',
    mutedColor: '#6E5A62',
    accentColor: '#8F485E',
    priceBg: '#8F485E',
    priceText: '#FFFFFF',
    chipBg: '#FCEEF2',
    chipText: '#8F485E',
    decorColor: 'rgba(143, 72, 94, 0.15)',
  },
  kids: {
    bgTop: '#FDF4F6',
    bgBottom: '#F7ECE1',
    cardBg: '#FFFFFF',
    cardBorder: 'rgba(184, 111, 130, 0.24)',
    titleColor: '#8F485E',
    textColor: '#3D262E',
    mutedColor: '#7D5C66',
    accentColor: '#B86F82',
    priceBg: '#FCEEF2',
    priceText: '#8F485E',
    chipBg: '#FAF1EC',
    chipText: '#6F4955',
    decorColor: 'rgba(217, 136, 156, 0.32)',
  },
  luxury: {
    bgTop: '#161B2A',
    bgBottom: '#0E121D',
    cardBg: '#1F2638',
    cardBorder: 'rgba(217, 179, 108, 0.36)',
    titleColor: '#EBD09B',
    textColor: '#F8F5EE',
    mutedColor: 'rgba(248, 245, 238, 0.68)',
    accentColor: '#D9B36C',
    priceBg: '#D9B36C',
    priceText: '#161B2A',
    chipBg: 'rgba(217, 179, 108, 0.14)',
    chipText: '#EBD09B',
    decorColor: 'rgba(217, 179, 108, 0.24)',
  },
};

const ASPECT_DIMS: Record<CatalogAspectId, { w: number; h: number }> = {
  square: { w: 1080, h: 1080 },
  portrait: { w: 1080, h: 1350 },
  story: { w: 1080, h: 1920 },
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxW) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + size * 0.35);
  ctx.bezierCurveTo(cx - size * 0.9, cy - size * 0.35, cx - size * 0.55, cy - size * 1.05, cx, cy - size * 0.4);
  ctx.bezierCurveTo(cx + size * 0.55, cy - size * 1.05, cx + size * 0.9, cy - size * 0.35, cx, cy + size * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.38;
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * rad;
    const y = cy + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, theme: ThemeStyle, cfg: AvailableCatalogConfig) {
  if (cfg.bgColor.trim()) {
    ctx.fillStyle = cfg.bgColor.trim();
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  if (cfg.showDecorations) {
    ctx.save();
    ctx.globalAlpha = cfg.template === 'kids' ? 0.55 : 0.25;
    drawHeart(ctx, 52, 54, 15, theme.decorColor);
    drawHeart(ctx, w - 52, 54, 15, theme.decorColor);
    drawStar(ctx, 98, 42, 10, theme.decorColor);
    drawStar(ctx, w - 98, 42, 10, theme.decorColor);
    drawStar(ctx, 64, h - 54, 11, theme.decorColor);
    drawHeart(ctx, w - 64, h - 54, 12, theme.decorColor);
    ctx.restore();
  }

  if (cfg.cardStyle === 'framed' || cfg.template === 'luxury') {
    ctx.save();
    roundRect(ctx, 22, 22, w - 44, h - 44, 28);
    ctx.strokeStyle = theme.cardBorder;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }
}

async function loadImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('تعذر تصدير الصورة.'))),
      'image/png',
      0.95
    );
  });
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 12));
}

export async function generateAvailableCatalogImages(params: {
  items: AvailableProductSummary[];
  config: AvailableCatalogConfig;
  settings: AppSettings;
  onProgress?: (current: number, total: number, label: string) => void;
  signal?: AbortSignal;
}): Promise<RenderedCatalogImage[]> {
  const { items, config, settings, onProgress, signal } = params;
  if (items.length === 0) return [];
  if (document.fonts?.ready) await document.fonts.ready;

  const { w, h } = ASPECT_DIMS[config.aspect];
  const theme = TEMPLATE_STYLES[config.template];
  const fontFamily = `"${config.font}", "Cairo", "Tajawal", sans-serif`;
  const storeTitle = config.storeTitle.trim() || settings.storeName || 'ايليا للالبسة التركية';
  const radius = config.cardStyle === 'sharp' ? 10 : config.cardStyle === 'framed' ? 20 : 28;

  // Paginate items
  const pages: AvailableProductSummary[][] = [];
  for (let i = 0; i < items.length; i += config.itemsPerPage) {
    pages.push(items.slice(i, i + config.itemsPerPage));
  }

  const totalImages = pages.length + (config.includeCover ? 1 : 0);
  const results: RenderedCatalogImage[] = [];
  const logoImg = config.logoPosition !== 'hidden' ? await loadImage('/icon.svg') : null;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة أداة رسم الصور.');

  let step = 0;

  // 1. Optional Cover Image
  if (config.includeCover) {
    if (signal?.aborted) throw new Error('تم إلغاء الإنشاء.');
    step += 1;
    onProgress?.(step, totalImages, 'جاري إنشاء صورة الغلاف...');
    drawBackground(ctx, w, h, theme, config);
    ctx.direction = 'rtl';

    if (logoImg) {
      const logoSize = 116;
      ctx.save();
      roundRect(ctx, (w - logoSize) / 2, h * 0.14, logoSize, logoSize, 26);
      ctx.clip();
      ctx.drawImage(logoImg, (w - logoSize) / 2, h * 0.14, logoSize, logoSize);
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = theme.titleColor;
    ctx.font = `800 ${Math.round(w * 0.062)}px ${fontFamily}`;
    ctx.fillText(storeTitle, w / 2, h * 0.34);

    // Accent bar
    ctx.fillStyle = theme.accentColor;
    roundRect(ctx, w / 2 - 90, h * 0.37, 180, 6, 3);
    ctx.fill();

    // Main cover title
    ctx.fillStyle = theme.textColor;
    ctx.font = `800 ${Math.round(w * 0.072)}px ${fontFamily}`;
    const coverLines = wrapText(ctx, config.coverTitle.trim() || 'الموديلات المتوفرة حالياً', w - 160, 3);
    let cy = h * 0.48;
    for (const line of coverLines) {
      ctx.fillText(line, w / 2, cy);
      cy += Math.round(w * 0.095);
    }

    // Mini collage preview strip (up to 3 available product images)
    const previewImgs = await Promise.all(
      items.slice(0, 3).map((it) => loadImage(mediaUrl(it.product.imageId)))
    );
    const validPreviews = previewImgs.filter(Boolean) as HTMLImageElement[];
    if (validPreviews.length > 0) {
      const thumbSize = config.aspect === 'square' ? 160 : 210;
      const gap = 24;
      const totalRowW = validPreviews.length * thumbSize + (validPreviews.length - 1) * gap;
      const startX = (w - totalRowW) / 2;
      const ty = Math.max(cy + 14, h * 0.60);
      validPreviews.forEach((pImg, i) => {
        const tx = startX + i * (thumbSize + gap);
        ctx.save();
        roundRect(ctx, tx, ty, thumbSize, thumbSize, 22);
        ctx.fillStyle = theme.cardBg;
        ctx.fill();
        ctx.strokeStyle = theme.cardBorder;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.clip();
        const scale = Math.max(thumbSize / pImg.width, thumbSize / pImg.height);
        ctx.drawImage(
          pImg,
          tx + (thumbSize - pImg.width * scale) / 2,
          ty + (thumbSize - pImg.height * scale) / 2,
          pImg.width * scale,
          pImg.height * scale
        );
        ctx.restore();
      });
    }

    if (config.tagline.trim()) {
      ctx.fillStyle = theme.mutedColor;
      ctx.font = `700 ${Math.round(w * 0.033)}px ${fontFamily}`;
      ctx.fillText(config.tagline.trim(), w / 2, h - 104);
    }

    ctx.fillStyle = theme.mutedColor;
    ctx.font = `600 24px ${fontFamily}`;
    ctx.fillText(`عدد الموديلات: ${items.length}  ·  ${pages.length} ${pages.length > 1 ? 'صفحات' : 'صفحة'}`, w / 2, h - 56);

    const blob = await canvasToBlob(canvas);
    results.push({
      id: `cover-${Date.now()}`,
      index: 0,
      title: 'غلاف الكتالوج',
      blob,
      url: URL.createObjectURL(blob),
      fileName: 'catalog-cover.png',
      isCover: true,
    });
    await yieldToUi();
  }

  // 2. Product Pages
  const cols = 2;
  const rows = Math.ceil(config.itemsPerPage / cols);
  const padX = 48;
  const headerH = 112;
  const footerH = 68;
  const gap = 22;

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    if (signal?.aborted) throw new Error('تم إلغاء الإنشاء.');
    const pageItems = pages[pIdx];
    step += 1;
    onProgress?.(step, totalImages, `جاري إنشاء الصفحة ${pIdx + 1} من ${pages.length}...`);

    drawBackground(ctx, w, h, theme, config);
    ctx.direction = 'rtl';

    // Header
    if (config.logoPosition !== 'hidden') {
      const logoSize = 46;
      let titleX = w / 2;
      ctx.textAlign = 'center';
      if (config.logoPosition === 'right') {
        if (logoImg) {
          ctx.save();
          roundRect(ctx, w - padX - logoSize, 34, logoSize, logoSize, 12);
          ctx.clip();
          ctx.drawImage(logoImg, w - padX - logoSize, 34, logoSize, logoSize);
          ctx.restore();
        }
        ctx.textAlign = 'right';
        titleX = w - padX - (logoImg ? logoSize + 14 : 0);
      } else if (config.logoPosition === 'left') {
        if (logoImg) {
          ctx.save();
          roundRect(ctx, padX, 34, logoSize, logoSize, 12);
          ctx.clip();
          ctx.drawImage(logoImg, padX, 34, logoSize, logoSize);
          ctx.restore();
        }
        ctx.textAlign = 'left';
        titleX = padX + (logoImg ? logoSize + 14 : 0);
      } else if (logoImg) {
        ctx.save();
        roundRect(ctx, w / 2 - logoSize / 2, 22, logoSize, logoSize, 12);
        ctx.clip();
        ctx.drawImage(logoImg, w / 2 - logoSize / 2, 22, logoSize, logoSize);
        ctx.restore();
        ctx.fillStyle = theme.titleColor;
        ctx.font = `800 28px ${fontFamily}`;
        ctx.fillText(storeTitle, w / 2, 96);
        titleX = -1;
      }
      if (titleX !== -1) {
        ctx.fillStyle = theme.titleColor;
        ctx.font = `800 32px ${fontFamily}`;
        ctx.fillText(storeTitle, titleX, 68);
      }
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = theme.titleColor;
      ctx.font = `800 34px ${fontFamily}`;
      ctx.fillText(storeTitle, w / 2, 68);
    }

    // Subtle header divider
    ctx.fillStyle = theme.cardBorder;
    ctx.fillRect(padX, headerH - 6, w - padX * 2, 2);

    // Load images for this page in parallel
    const imgs = await Promise.all(pageItems.map((it) => loadImage(mediaUrl(it.product.imageId))));

    const gridW = w - padX * 2;
    const gridH = h - headerH - footerH - 12;
    const cardW = (gridW - gap * (cols - 1)) / cols;
    const cardH = (gridH - gap * (rows - 1)) / rows;

    for (let i = 0; i < pageItems.length; i++) {
      const summary = pageItems[i];
      const img = imgs[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      // RTL order: first card on the right
      const x = w - padX - (col + 1) * cardW - col * gap;
      const y = headerH + 8 + row * (cardH + gap);

      // Card surface
      ctx.save();
      roundRect(ctx, x, y, cardW, cardH, radius);
      ctx.fillStyle = theme.cardBg;
      ctx.fill();
      ctx.lineWidth = cfgBorderWidth(config.cardStyle);
      ctx.strokeStyle = theme.cardBorder;
      ctx.stroke();
      ctx.restore();

      const innerPad = 14;
      const imgRatio = config.imageSize === 'large' ? (rows === 1 ? 0.62 : 0.56) : (rows === 1 ? 0.5 : 0.48);
      const imgH = Math.max(120, Math.round((cardH - innerPad * 2) * imgRatio));
      const imgW = cardW - innerPad * 2;
      const ix = x + innerPad;
      const iy = y + innerPad;

      // Image frame
      ctx.save();
      roundRect(ctx, ix, iy, imgW, imgH, Math.max(6, radius - 10));
      ctx.clip();
      if (img) {
        const scale = Math.max(imgW / img.width, imgH / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, ix + (imgW - dw) / 2, iy + (imgH - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = theme.chipBg;
        ctx.fillRect(ix, iy, imgW, imgH);
        ctx.fillStyle = theme.mutedColor;
        ctx.textAlign = 'center';
        ctx.font = `700 26px ${fontFamily}`;
        ctx.fillText(summary.product.category || 'ايليا', ix + imgW / 2, iy + imgH / 2 + 10);
      }
      ctx.restore();

      // Price badge overlay (if enabled)
      if (config.showPrices && summary.product.salePrice > 0) {
        const priceLabel = formatPrice(summary.product.salePrice, settings.currencyLabel || 'دينار');
        ctx.font = `800 ${rows === 3 ? 21 : 24}px ${fontFamily}`;
        const pw = Math.min(imgW - 16, ctx.measureText(priceLabel).width + 30);
        const ph = rows === 3 ? 38 : 44;
        const px = ix + 10;
        const py = iy + imgH - ph - 10;
        ctx.save();
        roundRect(ctx, px, py, pw, ph, 12);
        ctx.fillStyle = theme.priceBg;
        ctx.fill();
        ctx.fillStyle = theme.priceText;
        ctx.textAlign = 'center';
        ctx.fillText(priceLabel, px + pw / 2, py + ph / 2 + 8);
        ctx.restore();
      }

      // Text Info Area
      let ty = iy + imgH + (rows === 3 ? 26 : 34);
      const textRight = x + cardW - innerPad - 4;
      const maxTextW = imgW - 8;

      ctx.textAlign = 'right';
      ctx.fillStyle = theme.textColor;
      ctx.font = `800 ${rows === 3 ? 22 : rows === 1 ? 30 : 25}px ${fontFamily}`;
      const nameLines = wrapText(ctx, summary.product.name, maxTextW, rows === 3 ? 1 : 2);
      for (const line of nameLines) {
        ctx.fillText(line, textRight, ty);
        ty += rows === 3 ? 26 : 32;
      }

      // Colors (available only)
      if (summary.availableColors.length > 0 && ty < y + cardH - 36) {
        ctx.fillStyle = theme.mutedColor;
        ctx.font = `700 ${rows === 3 ? 17 : 20}px ${fontFamily}`;
        const colorLine = `الألوان: ${summary.availableColors.slice(0, 4).join('، ')}${summary.availableColors.length > 4 ? '…' : ''}`;
        const wrapped = wrapText(ctx, colorLine, maxTextW, 1)[0] || '';
        if (wrapped) {
          ctx.fillText(wrapped, textRight, ty + 4);
          ty += rows === 3 ? 24 : 28;
        }
      }

      // Sizes (available only)
      if (summary.availableSizes.length > 0 && ty < y + cardH - 18) {
        ctx.fillStyle = theme.titleColor;
        ctx.font = `700 ${rows === 3 ? 17 : 20}px ${fontFamily}`;
        const sizeLine = `القياسات: ${summary.availableSizes.slice(0, 5).join('، ')}${summary.availableSizes.length > 5 ? '…' : ''}`;
        const wrapped = wrapText(ctx, sizeLine, maxTextW, 2);
        for (const sl of wrapped) {
          if (ty > y + cardH - 12) break;
          ctx.fillText(sl, textRight, ty + 4);
          ty += rows === 3 ? 22 : 26;
        }
      }
    }

    // Footer: tagline & auto page numbering
    ctx.direction = 'rtl';
    if (config.tagline.trim()) {
      ctx.textAlign = 'right';
      ctx.fillStyle = theme.mutedColor;
      ctx.font = `600 22px ${fontFamily}`;
      ctx.fillText(config.tagline.trim(), w - padX, h - 26);
    }

    if (pages.length > 1) {
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.titleColor;
      ctx.font = `800 22px ${fontFamily}`;
      ctx.fillText(`${pIdx + 1} / ${pages.length}`, padX, h - 26);
    }

    const blob = await canvasToBlob(canvas);
    results.push({
      id: `page-${pIdx + 1}-${Date.now()}`,
      index: pIdx + 1,
      title: `صفحة ${pIdx + 1} من ${pages.length}`,
      blob,
      url: URL.createObjectURL(blob),
      fileName: `catalog-page-${pIdx + 1}.png`,
      isCover: false,
    });
    await yieldToUi();
  }

  return results;
}

function cfgBorderWidth(style: CatalogCardStyle): number {
  if (style === 'framed') return 2.5;
  if (style === 'sharp') return 1.5;
  return 1.5;
}
