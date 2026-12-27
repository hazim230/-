import { buildProductTree, flattenTreeWithMeta, formatPrice } from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import {
  DEFAULT_BRAND_NAME,
  STORY_HEIGHT,
  STORY_WIDTH,
  type StoryBackground,
  type StoryDesignDoc,
  type StoryElement,
  type StoryImageElement,
  type StoryStickerElement,
  type StoryStockItem,
  type StoryStockListElement,
  type StoryTemplateCategory,
  type StoryTextElement,
} from '../shared/storyTypes.ts';

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function getProductStockItems(product: Product | null | undefined): StoryStockItem[] {
  if (!product) {
    return [
      { label: 'عمر 2-3 سنوات', quantity: 4 },
      { label: 'عمر 4-5 سنوات', quantity: 3 },
      { label: 'عمر 6-7 سنوات', quantity: 2 },
    ];
  }
  const tree = buildProductTree(product.nodes);
  if (tree.length === 0) {
    return product.totalStock > 0
      ? [{ label: 'المتوفر بالمخزن', quantity: product.totalStock }]
      : [];
  }
  return flattenTreeWithMeta(tree)
    .filter((n) => n.isLeaf && n.quantity > 0)
    .map((n) => ({ label: n.pathLabel, quantity: n.quantity }));
}

export function extractProductImages(
  product: Product | null | undefined
): Array<{ imageId: string; label: string }> {
  if (!product) return [];
  const seen = new Set<string>();
  const out: Array<{ imageId: string; label: string }> = [];
  if (product.imageId) {
    seen.add(product.imageId);
    out.push({ imageId: product.imageId, label: 'صورة المنتج' });
  }
  for (const node of product.nodes) {
    if (node.imageId && !seen.has(node.imageId)) {
      seen.add(node.imageId);
      out.push({ imageId: node.imageId, label: node.name });
    }
  }
  return out;
}

const defaultBg = (overrides?: Partial<StoryBackground>): StoryBackground => ({
  type: 'gradient',
  color1: '#FDF5F2',
  color2: '#F6DDE3',
  gradientAngle: 165,
  showFrame: true,
  frameInset: 44,
  frameRadius: 48,
  frameColor: '#D9A7B2',
  frameWidth: 3,
  ...overrides,
});

const makeText = (
  overrides: Partial<StoryTextElement> & Pick<StoryTextElement, 'text' | 'y'>
): StoryTextElement => ({
  id: uid('txt'),
  type: 'text',
  label: 'نص',
  x: 540,
  width: 860,
  height: 90,
  rotation: 0,
  opacity: 1,
  visible: true,
  locked: false,
  zIndex: 20,
  fontFamily: 'Cairo',
  fontSize: 44,
  fontWeight: '700',
  color: '#6B4249',
  align: 'center',
  lineHeight: 1.35,
  bgColor: null,
  bgPadding: 24,
  bgRadius: 28,
  borderColor: null,
  borderWidth: 0,
  shadow: false,
  ...overrides,
});

const makeImage = (
  overrides: Partial<StoryImageElement> & Pick<StoryImageElement, 'y' | 'width' | 'height'>
): StoryImageElement => ({
  id: uid('img'),
  type: 'image',
  label: 'صورة المنتج',
  role: 'product_image',
  x: 540,
  rotation: 0,
  opacity: 1,
  visible: true,
  locked: false,
  zIndex: 10,
  imageId: null,
  shape: 'arch',
  borderRadius: 42,
  borderColor: '#FFFFFF',
  borderWidth: 14,
  shadow: true,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  fit: 'cover',
  ...overrides,
});

const makeSticker = (
  overrides: Partial<StoryStickerElement> & Pick<StoryStickerElement, 'kind' | 'x' | 'y'>
): StoryStickerElement => ({
  id: uid('stk'),
  type: 'sticker',
  label: 'زخرفة',
  width: 96,
  height: 96,
  rotation: 0,
  opacity: 0.9,
  visible: true,
  locked: false,
  zIndex: 30,
  color: '#C98A9B',
  secondaryColor: '#F6DDE3',
  ...overrides,
});

const makeStockList = (
  overrides: Partial<StoryStockListElement> & Pick<StoryStockListElement, 'y' | 'items'>
): StoryStockListElement => ({
  id: uid('stklist'),
  type: 'stock_list',
  label: 'المتوفر حالياً',
  role: 'stock_list',
  x: 540,
  width: 820,
  height: 310,
  rotation: 0,
  opacity: 1,
  visible: true,
  locked: false,
  zIndex: 22,
  title: 'القياسات والفروع المتوفرة',
  showQuantities: true,
  fontFamily: 'Tajawal',
  fontSize: 32,
  textColor: '#5D3C42',
  qtyColor: '#A65D71',
  bgColor: 'rgba(255, 252, 250, 0.94)',
  borderColor: '#E8BCC8',
  borderRadius: 34,
  maxItems: 6,
  ...overrides,
});

function brandHeader(brandName: string, y = 148, zIndex = 25): StoryTextElement {
  return makeText({
    label: 'اسم الصفحة',
    role: 'brand_title',
    text: brandName,
    y,
    width: 820,
    height: 110,
    fontFamily: 'Aref Ruqaa',
    fontSize: 70,
    fontWeight: '700',
    color: '#6B4249',
    zIndex,
  });
}

function footerNote(y = 1790, text = 'للطلب والاستفسار راسلنا خاص'): StoryTextElement {
  return makeText({
    label: 'رسالة سفلية',
    role: 'footer',
    text,
    y,
    width: 780,
    height: 76,
    fontFamily: 'Tajawal',
    fontSize: 32,
    fontWeight: '700',
    color: '#8C5966',
    zIndex: 25,
  });
}

function resolveProductFields(product?: Product | null, settings?: AppSettings | null) {
  const brandName = DEFAULT_BRAND_NAME;
  const prodName = product?.name || 'فستان تركي ناعم للأطفال';
  const currency = settings?.currencyLabel || '';
  const priceText = product
    ? product.salePrice > 0
      ? formatPrice(product.salePrice, currency)
      : 'السعر عند الاستفسار'
    : '25,000 د.ع';
  const imageId = product?.imageId ?? null;
  const stockItems = getProductStockItems(product);
  return { brandName, prodName, priceText, imageId, stockItems };
}

export interface BuiltinTemplateDef {
  id: string;
  name: string;
  category: StoryTemplateCategory;
  description: string;
  build: (product?: Product | null, settings?: AppSettings | null) => StoryDesignDoc;
}

export const BUILTIN_STORY_TEMPLATES: BuiltinTemplateDef[] = [
  {
    id: 'builtin-new-arrival',
    name: 'إعلان منتج جديد',
    category: 'new_arrival',
    description: 'صورة مقوسة أنيقة مع شارة وصلنا حديثاً والسعر والمتوفر',
    build: (product, settings) => {
      const f = resolveProductFields(product, settings);
      const elements: StoryElement[] = [
        brandHeader(f.brandName, 145),
        makeSticker({ label: 'علاقة ملابس', kind: 'hanger', x: 180, y: 155, width: 88, height: 88, rotation: -12, color: '#C98A9B', secondaryColor: '#FDEFF3' }),
        makeSticker({ label: 'بريق نجمة', kind: 'sparkle_star', x: 905, y: 150, width: 76, height: 76, color: '#D4A88E', secondaryColor: '#E8BCC8' }),
        makeText({
          label: 'شارة جديد',
          role: 'badge',
          text: 'وصلنا حديثاً ✨',
          y: 258,
          width: 390,
          height: 76,
          fontFamily: 'Cairo',
          fontSize: 34,
          fontWeight: '700',
          color: '#FFFFFF',
          bgColor: '#C98A9B',
          bgRadius: 99,
          shadow: true,
        }),
        makeImage({
          imageId: f.imageId,
          y: 690,
          width: 720,
          height: 760,
          shape: 'arch',
          borderColor: '#FFFFFF',
          borderWidth: 16,
        }),
        makeSticker({ label: 'فيونكة', kind: 'bow', x: 855, y: 395, width: 108, height: 108, rotation: 16, color: '#E2A9B8', secondaryColor: '#B86F82' }),
        makeSticker({ label: 'فستان أطفال', kind: 'dress', x: 145, y: 1040, width: 92, height: 92, rotation: -10, color: '#F2C6D2', secondaryColor: '#B86F82', opacity: 0.78 }),
        makeSticker({ label: 'قلوب صغيرة', kind: 'hearts_cluster', x: 925, y: 980, width: 84, height: 84, color: '#D99BAA', secondaryColor: '#E8C5B0', opacity: 0.8 }),
        makeText({
          label: 'اسم المنتج',
          role: 'product_name',
          text: f.prodName,
          y: 1148,
          width: 880,
          height: 104,
          fontFamily: 'Cairo',
          fontSize: 52,
          fontWeight: '800',
          color: '#5B3940',
        }),
        makeText({
          label: 'السعر',
          role: 'product_price',
          text: f.priceText,
          y: 1265,
          width: 440,
          height: 92,
          fontFamily: 'Cairo',
          fontSize: 48,
          fontWeight: '800',
          color: '#FFFFFF',
          bgColor: '#A65D71',
          bgRadius: 99,
          shadow: true,
        }),
        makeStockList({ y: 1525, height: 300, items: f.stockItems, maxItems: 5 }),
        makeSticker({ label: 'نقاط ناعمة', kind: 'dots_pattern', x: 160, y: 1730, width: 88, height: 88, color: '#D9A7B2', secondaryColor: '#C8A98E', opacity: 0.65 }),
        makeSticker({ label: 'نجمة', kind: 'star', x: 920, y: 1735, width: 52, height: 52, color: '#C8A98E', opacity: 0.7 }),
        footerNote(1785),
      ];
      return {
        version: 1,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        brandName: f.brandName,
        background: defaultBg(),
        elements,
      };
    },
  },
  {
    id: 'builtin-price',
    name: 'قالب السعر',
    category: 'price',
    description: 'إبراز سعر البيع بوضوح وأناقة مع صورة كبيرة للمنتج',
    build: (product, settings) => {
      const f = resolveProductFields(product, settings);
      const elements: StoryElement[] = [
        brandHeader(f.brandName, 148),
        makeSticker({ label: 'تاج', kind: 'crown', x: 540, y: 240, width: 78, height: 64, color: '#D8B496', secondaryColor: '#B86F82', opacity: 0.85 }),
        makeImage({
          imageId: f.imageId,
          y: 785,
          width: 780,
          height: 920,
          shape: 'rounded',
          borderRadius: 56,
          borderColor: '#FFFFFF',
          borderWidth: 16,
        }),
        makeSticker({ label: 'زهرة', kind: 'flower', x: 165, y: 365, width: 92, height: 92, color: '#E8BCC8', secondaryColor: '#D8B496', opacity: 0.88 }),
        makeSticker({ label: 'قلوب صغيرة', kind: 'hearts_cluster', x: 915, y: 380, width: 88, height: 88, color: '#C98A9B', secondaryColor: '#D8B496', opacity: 0.78 }),
        makeText({
          label: 'اسم المنتج',
          role: 'product_name',
          text: f.prodName,
          y: 1335,
          width: 860,
          height: 100,
          fontFamily: 'Cairo',
          fontSize: 54,
          fontWeight: '800',
          color: '#5B3940',
        }),
        makeText({
          label: 'بطاقة السعر',
          role: 'product_price',
          text: f.priceText,
          y: 1515,
          width: 680,
          height: 170,
          fontFamily: 'Cairo',
          fontSize: 72,
          fontWeight: '800',
          color: '#A65D71',
          bgColor: '#FFFFFF',
          bgRadius: 48,
          borderColor: '#E8BCC8',
          borderWidth: 4,
          shadow: true,
        }),
        makeText({
          label: 'وصف قصير',
          role: 'subtitle',
          text: 'خامة تركية ناعمة ومريحة لبشرة طفلك',
          y: 1675,
          width: 760,
          height: 70,
          fontFamily: 'Tajawal',
          fontSize: 34,
          fontWeight: '600',
          color: '#82555F',
        }),
        makeSticker({ label: 'علاقة ملابس', kind: 'hanger', x: 165, y: 1525, width: 84, height: 84, rotation: -15, color: '#C8A98E', secondaryColor: '#FDF5F2', opacity: 0.75 }),
        makeSticker({ label: 'فيونكة', kind: 'bow', x: 905, y: 1605, width: 92, height: 92, rotation: 12, color: '#E8BCC8', secondaryColor: '#B86F82', opacity: 0.85 }),
        footerNote(1785),
      ];
      return {
        version: 1,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        brandName: f.brandName,
        background: defaultBg({ color1: '#FCF7F1', color2: '#F2DCE2', frameColor: '#C8A98E' }),
        elements,
      };
    },
  },
  {
    id: 'builtin-last-pieces',
    name: 'آخر القطع',
    category: 'last_pieces',
    description: 'للموديلات اللي بقى منها قطع محدودة جداً',
    build: (product, settings) => {
      const f = resolveProductFields(product, settings);
      const elements: StoryElement[] = [
        brandHeader(f.brandName, 145),
        makeText({
          label: 'شارة آخر القطع',
          role: 'badge',
          text: 'آخر القطع المتبقية',
          y: 265,
          width: 520,
          height: 86,
          fontFamily: 'Cairo',
          fontSize: 40,
          fontWeight: '800',
          color: '#FFFFFF',
          bgColor: '#B86F82',
          bgRadius: 99,
          shadow: true,
        }),
        makeSticker({ label: 'بريق نجمة', kind: 'sparkle_star', x: 175, y: 265, width: 70, height: 70, color: '#D4A592', secondaryColor: '#E8BCC8' }),
        makeSticker({ label: 'قلب', kind: 'heart', x: 905, y: 265, width: 58, height: 58, rotation: 14, color: '#D99BAA' }),
        makeImage({
          imageId: f.imageId,
          y: 675,
          width: 660,
          height: 690,
          shape: 'polaroid',
          rotation: -2,
          borderColor: '#F3D4DC',
          borderWidth: 2,
        }),
        makeSticker({ label: 'فيونكة', kind: 'bow', x: 245, y: 375, width: 102, height: 102, rotation: -18, color: '#E8BCC8', secondaryColor: '#A65D71' }),
        makeText({
          label: 'اسم المنتج',
          role: 'product_name',
          text: f.prodName,
          y: 1110,
          width: 860,
          height: 100,
          fontFamily: 'Cairo',
          fontSize: 50,
          fontWeight: '800',
          color: '#5B3940',
        }),
        makeText({
          label: 'السعر',
          role: 'product_price',
          text: f.priceText,
          y: 1218,
          width: 420,
          height: 84,
          fontFamily: 'Cairo',
          fontSize: 44,
          fontWeight: '800',
          color: '#A65D71',
          bgColor: '#FFFFFF',
          borderColor: '#E8BCC8',
          borderWidth: 3,
          bgRadius: 99,
        }),
        makeStockList({
          y: 1495,
          height: 310,
          title: 'سارعي بالحجز — المتبقي فقط',
          items: f.stockItems,
          maxItems: 5,
        }),
        makeSticker({ label: 'أوفرول بيبي', kind: 'onesie', x: 145, y: 1730, width: 84, height: 84, rotation: -10, color: '#F5DCD0', secondaryColor: '#B86F82', opacity: 0.78 }),
        footerNote(1785, 'الكمية محدودة جداً — راسلنا فوراً'),
      ];
      return {
        version: 1,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        brandName: f.brandName,
        background: defaultBg({ color1: '#FFF5EF', color2: '#F5D6DF', frameColor: '#D4A592' }),
        elements,
      };
    },
  },
  {
    id: 'builtin-available',
    name: 'المتوفر حالياً',
    category: 'available',
    description: 'بطاقة مرتبة تعرض صورة المنتج وجميع الفروع والكميات المتوفرة',
    build: (product, settings) => {
      const f = resolveProductFields(product, settings);
      const elements: StoryElement[] = [
        brandHeader(f.brandName, 140),
        makeText({
          label: 'عنوان المتوفر',
          role: 'badge',
          text: 'المتوفر حالياً',
          y: 252,
          width: 430,
          height: 78,
          fontFamily: 'Cairo',
          fontSize: 38,
          fontWeight: '800',
          color: '#6B4249',
          bgColor: '#FFFFFF',
          borderColor: '#D9A7B2',
          borderWidth: 3,
          bgRadius: 99,
        }),
        makeImage({
          imageId: f.imageId,
          y: 615,
          width: 580,
          height: 580,
          shape: 'circle',
          borderColor: '#FFFFFF',
          borderWidth: 16,
        }),
        makeSticker({ label: 'علاقة ملابس', kind: 'hanger', x: 185, y: 485, width: 92, height: 92, rotation: -14, color: '#C8A98E', secondaryColor: '#FFFFFF' }),
        makeSticker({ label: 'فستان أطفال', kind: 'dress', x: 895, y: 495, width: 94, height: 94, rotation: 12, color: '#F2C6D2', secondaryColor: '#A65D71' }),
        makeText({
          label: 'اسم المنتج',
          role: 'product_name',
          text: f.prodName,
          y: 995,
          width: 860,
          height: 98,
          fontFamily: 'Cairo',
          fontSize: 52,
          fontWeight: '800',
          color: '#5B3940',
        }),
        makeText({
          label: 'السعر',
          role: 'product_price',
          text: f.priceText,
          y: 1105,
          width: 400,
          height: 82,
          fontFamily: 'Cairo',
          fontSize: 44,
          fontWeight: '800',
          color: '#FFFFFF',
          bgColor: '#C98A9B',
          bgRadius: 99,
          shadow: true,
        }),
        makeStockList({
          y: 1465,
          height: 490,
          title: 'القياسات والألوان المتوفرة',
          items: f.stockItems,
          maxItems: 8,
        }),
        makeSticker({ label: 'غيمة', kind: 'cloud', x: 165, y: 1755, width: 88, height: 64, color: '#FFFFFF', secondaryColor: '#E8BCC8', opacity: 0.85 }),
        makeSticker({ label: 'قلوب صغيرة', kind: 'hearts_cluster', x: 920, y: 1750, width: 78, height: 78, color: '#D99BAA', secondaryColor: '#C8A98E' }),
        footerNote(1790),
      ];
      return {
        version: 1,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        brandName: f.brandName,
        background: defaultBg({ color1: '#FFFDF8', color2: '#F6E2E8', frameColor: '#D9A7B2' }),
        elements,
      };
    },
  },
  {
    id: 'builtin-sold-out',
    name: 'نفاد البضاعة',
    category: 'sold_out',
    description: 'إعلان لطيف لنفاد الموديل مع إمكانية الحجز للوجبة القادمة',
    build: (product, settings) => {
      const f = resolveProductFields(product, settings);
      const elements: StoryElement[] = [
        brandHeader(f.brandName, 155),
        makeImage({
          imageId: f.imageId,
          y: 720,
          width: 680,
          height: 760,
          shape: 'arch',
          borderColor: '#FFFFFF',
          borderWidth: 16,
          opacity: 0.9,
        }),
        makeText({
          label: 'شارة نفدت الكمية',
          role: 'badge',
          text: 'نفدت الكمية بالكامل',
          y: 1180,
          width: 680,
          height: 118,
          fontFamily: 'Cairo',
          fontSize: 48,
          fontWeight: '800',
          color: '#FFFFFF',
          bgColor: '#8F626E',
          bgRadius: 99,
          shadow: true,
        }),
        makeText({
          label: 'اسم المنتج',
          role: 'product_name',
          text: f.prodName,
          y: 1345,
          width: 840,
          height: 98,
          fontFamily: 'Cairo',
          fontSize: 50,
          fontWeight: '800',
          color: '#5B3940',
        }),
        makeText({
          label: 'رسالة للزبائن',
          role: 'subtitle',
          text: 'شكراً لثقتكم وحبكم لمنتجاتنا\nللحجز عند توفر الوجبة القادمة راسلنا خاص',
          y: 1520,
          width: 820,
          height: 170,
          fontFamily: 'Tajawal',
          fontSize: 36,
          fontWeight: '600',
          color: '#6B4249',
          bgColor: 'rgba(255, 255, 255, 0.85)',
          borderColor: '#E5CAD1',
          borderWidth: 3,
          bgRadius: 36,
        }),
        makeSticker({ label: 'قلوب صغيرة', kind: 'hearts_cluster', x: 185, y: 390, width: 92, height: 92, color: '#D9A7B2', secondaryColor: '#C8A98E', opacity: 0.78 }),
        makeSticker({ label: 'غيمة', kind: 'cloud', x: 895, y: 375, width: 112, height: 78, color: '#FFFFFF', secondaryColor: '#D9A7B2', opacity: 0.8 }),
        makeSticker({ label: 'فيونكة', kind: 'bow', x: 540, y: 1700, width: 108, height: 108, color: '#E8BCC8', secondaryColor: '#B86F82' }),
        footerNote(1805, 'ايليا للالبسة التركية — نختار الأفضل لأطفالكم'),
      ];
      return {
        version: 1,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        brandName: f.brandName,
        background: defaultBg({ color1: '#FAF2F4', color2: '#EBDCD4', frameColor: '#C9B193' }),
        elements,
      };
    },
  },
  {
    id: 'builtin-reviews',
    name: 'آراء الزبائن',
    category: 'reviews',
    description: 'بطاقة أنيقة لعرض تعليقات وثقة زبائن الصفحة',
    build: (product, settings) => {
      const f = resolveProductFields(product, settings);
      const elements: StoryElement[] = [
        brandHeader(f.brandName, 155),
        makeText({
          label: 'عنوان آراء الزبائن',
          role: 'badge',
          text: 'آراء زبائننا الحلوين',
          y: 278,
          width: 520,
          height: 84,
          fontFamily: 'Cairo',
          fontSize: 38,
          fontWeight: '700',
          color: '#FFFFFF',
          bgColor: '#C98A9B',
          bgRadius: 99,
          shadow: true,
        }),
        makeSticker({ label: 'نجمة 1', kind: 'star', x: 390, y: 400, width: 46, height: 46, color: '#D8B496' }),
        makeSticker({ label: 'نجمة 2', kind: 'star', x: 465, y: 390, width: 52, height: 52, color: '#D8B496' }),
        makeSticker({ label: 'نجمة 3', kind: 'star', x: 540, y: 382, width: 58, height: 58, color: '#C98A9B' }),
        makeSticker({ label: 'نجمة 4', kind: 'star', x: 615, y: 390, width: 52, height: 52, color: '#D8B496' }),
        makeSticker({ label: 'نجمة 5', kind: 'star', x: 690, y: 400, width: 46, height: 46, color: '#D8B496' }),
        makeText({
          label: 'نص رأي الزبون',
          role: 'review_text',
          text: '«ما شاء الله الخامة تجنن والتفاصيل مرتبة جداً، وأجمل من الصور بالواقع! كل الشكر لكم»',
          y: 785,
          width: 840,
          height: 540,
          fontFamily: 'Amiri',
          fontSize: 52,
          fontWeight: '700',
          color: '#5B3940',
          lineHeight: 1.65,
          bgColor: '#FFFFFF',
          bgPadding: 54,
          bgRadius: 52,
          borderColor: '#E8BCC8',
          borderWidth: 4,
          shadow: true,
        }),
        makeSticker({ label: 'فيونكة', kind: 'bow', x: 540, y: 505, width: 118, height: 118, color: '#F2C6D2', secondaryColor: '#B86F82' }),
        makeImage({
          imageId: f.imageId,
          y: 1320,
          width: 390,
          height: 390,
          shape: 'circle',
          borderColor: '#FFFFFF',
          borderWidth: 14,
        }),
        makeText({
          label: 'اسم المنتج',
          role: 'product_name',
          text: f.prodName,
          y: 1595,
          width: 780,
          height: 86,
          fontFamily: 'Cairo',
          fontSize: 42,
          fontWeight: '700',
          color: '#6B4249',
        }),
        makeSticker({ label: 'قلوب صغيرة', kind: 'hearts_cluster', x: 185, y: 1295, width: 88, height: 88, color: '#D99BAA', secondaryColor: '#E8BCC8' }),
        makeSticker({ label: 'زهرة', kind: 'flower', x: 895, y: 1280, width: 92, height: 92, color: '#F6DDE3', secondaryColor: '#C8A98E' }),
        footerNote(1785, 'رأيكم يسعدنا دائماً'),
      ];
      return {
        version: 1,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        brandName: f.brandName,
        background: defaultBg({ color1: '#FFFDF8', color2: '#F5E4E8', frameColor: '#C8A98E' }),
        elements,
      };
    },
  },
  {
    id: 'builtin-general',
    name: 'إعلان عام',
    category: 'general',
    description: 'قالب مرن لأي عرض أو تنويه أو إعلان توصيل',
    build: (product, settings) => {
      const f = resolveProductFields(product, settings);
      const elements: StoryElement[] = [
        brandHeader(f.brandName, 175),
        makeSticker({ label: 'إطار مقوس', kind: 'frame_arch', x: 540, y: 950, width: 860, height: 1180, color: '#DFC2CB', secondaryColor: '#DFC2CB', opacity: 0.65, zIndex: 5 }),
        makeSticker({ label: 'غيمة', kind: 'cloud', x: 205, y: 365, width: 122, height: 84, color: '#FFFFFF', secondaryColor: '#E8BCC8', opacity: 0.9 }),
        makeSticker({ label: 'بريق نجمة', kind: 'sparkle_star', x: 885, y: 355, width: 82, height: 82, color: '#D8B496', secondaryColor: '#C98A9B' }),
        makeText({
          label: 'عنوان الإعلان',
          role: 'badge',
          text: 'إعلان خاص لمتابعينا',
          y: 590,
          width: 740,
          height: 150,
          fontFamily: 'Reem Kufi',
          fontSize: 64,
          fontWeight: '700',
          color: '#A65D71',
        }),
        makeText({
          label: 'نص الإعلان',
          role: 'subtitle',
          text: 'تشكيلة جديدة من أرقى ملابس الأطفال التركية\nتتوفر لدينا خدمة التوصيل لجميع المحافظات',
          y: 860,
          width: 760,
          height: 240,
          fontFamily: 'Tajawal',
          fontSize: 42,
          fontWeight: '700',
          color: '#5B3940',
          lineHeight: 1.65,
        }),
        makeImage({
          imageId: f.imageId,
          y: 1270,
          width: 460,
          height: 460,
          shape: 'rounded',
          borderRadius: 48,
          borderColor: '#FFFFFF',
          borderWidth: 14,
          visible: Boolean(f.imageId),
        }),
        makeSticker({ label: 'علاقة ملابس', kind: 'hanger', x: 225, y: 1270, width: 92, height: 92, rotation: -14, color: '#C8A98E', secondaryColor: '#FFFFFF' }),
        makeSticker({ label: 'فستان أطفال', kind: 'dress', x: 860, y: 1270, width: 96, height: 96, rotation: 10, color: '#F2C6D2', secondaryColor: '#A65D71' }),
        makeSticker({ label: 'شريط زخرفي', kind: 'ribbon', x: 540, y: 1620, width: 320, height: 60, color: '#E8BCC8', secondaryColor: '#C8A98E' }),
        footerNote(1785, 'للطلب والاستفسار تواصلوا معنا'),
      ];
      return {
        version: 1,
        width: STORY_WIDTH,
        height: STORY_HEIGHT,
        brandName: f.brandName,
        background: defaultBg({ color1: '#FDF5F2', color2: '#F2E4DC', frameColor: '#D9A7B2' }),
        elements,
      };
    },
  },
];

export function cloneDoc(doc: StoryDesignDoc): StoryDesignDoc {
  return JSON.parse(JSON.stringify(doc)) as StoryDesignDoc;
}

export function applyProductToDoc(
  baseDoc: StoryDesignDoc,
  product: Product,
  settings: AppSettings
): StoryDesignDoc {
  const doc = cloneDoc(baseDoc);
  const f = resolveProductFields(product, settings);
  doc.elements = doc.elements.map((el) => {
    if (el.type === 'image' && el.role === 'product_image' && f.imageId) {
      return { ...el, imageId: f.imageId, visible: true };
    }
    if (el.type === 'text' && el.role === 'product_name') {
      return { ...el, text: f.prodName };
    }
    if (el.type === 'text' && el.role === 'product_price') {
      return { ...el, text: f.priceText };
    }
    if (el.type === 'stock_list') {
      return { ...el, items: f.stockItems };
    }
    return el;
  });
  return doc;
}

export function createNewTextElement(text: string, role: StoryTextElement['role'] = 'custom', zIndex = 40): StoryTextElement {
  return makeText({
    label: role === 'custom' ? 'نص جديد' : role === 'product_price' ? 'السعر' : 'نص',
    role,
    text,
    y: 960,
    width: 620,
    height: 110,
    fontSize: 48,
    zIndex,
  });
}

export function createNewStickerElement(kind: StoryStickerElement['kind'], label: string, zIndex = 45): StoryStickerElement {
  return makeSticker({
    kind,
    label,
    x: 540,
    y: 960,
    width: 120,
    height: 120,
    color: '#C98A9B',
    secondaryColor: '#F6DDE3',
    zIndex,
  });
}

export function createNewImageElement(imageId: string | null, isLogo = false, zIndex = 35): StoryImageElement {
  return makeImage({
    type: isLogo ? 'logo' : 'image',
    label: isLogo ? 'الشعار' : 'صورة إضافية',
    role: isLogo ? 'logo' : 'product_image',
    imageId,
    x: 540,
    y: isLogo ? 220 : 960,
    width: isLogo ? 240 : 480,
    height: isLogo ? 240 : 520,
    shape: isLogo ? 'circle' : 'rounded',
    borderRadius: isLogo ? 120 : 36,
    borderWidth: isLogo ? 8 : 12,
    borderColor: '#FFFFFF',
    shadow: true,
    zIndex,
  });
}
