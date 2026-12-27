import { analyzeProductAvailability } from './availableCatalogRenderer.ts';
import type { AppSettings, Product } from '../shared/types.ts';

export interface PriceSpecsTemplate {
  deliveryFee: number;
  inspectionPolicy: string;
  useEmoji: boolean;
  headerPrefix: string;
  footerLine: string;
}

export const PRICE_SPECS_TEMPLATE_KEY = 'elia_price_specs_template_v1';

export const DEFAULT_PRICE_SPECS_TEMPLATE: PriceSpecsTemplate = {
  deliveryFee: 5000,
  inspectionPolicy: 'فحص الطلب أمام المندوب، وفي حال وجود اختلاف بالطلب يرجع مع المندوب بدون دفع أجور.',
  useEmoji: true,
  headerPrefix: 'مميز',
  footerLine: '',
};

export function loadPriceSpecsTemplate(): PriceSpecsTemplate {
  try {
    const raw = localStorage.getItem(PRICE_SPECS_TEMPLATE_KEY);
    if (!raw) return DEFAULT_PRICE_SPECS_TEMPLATE;
    return { ...DEFAULT_PRICE_SPECS_TEMPLATE, ...(JSON.parse(raw) as Partial<PriceSpecsTemplate>) };
  } catch {
    return DEFAULT_PRICE_SPECS_TEMPLATE;
  }
}

export function savePriceSpecsTemplate(tpl: PriceSpecsTemplate): void {
  try {
    localStorage.setItem(PRICE_SPECS_TEMPLATE_KEY, JSON.stringify(tpl));
  } catch {
    // ignore
  }
}

export function formatIraqiShortPrice(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safe <= 0) return '';
  if (safe >= 1000 && safe % 1000 === 0) {
    const k = safe / 1000;
    if (k === 1) return 'ألف دينار';
    if (k === 2) return 'ألفين دينار';
    if (k >= 3 && k <= 10) return `${k} آلاف دينار`;
    return `${k} ألف دينار`;
  }
  return `${safe.toLocaleString('en-US')} دينار`;
}

export function extractProductSpecValues(product: Product): {
  fabric: string;
  components: string;
  extra: string;
} {
  let fabric = '';
  let components = '';
  const extraParts: string[] = [];

  for (const s of product.specs) {
    const k = s.key.trim();
    const v = s.value.trim();
    if (!k && !v) continue;
    if (/قماش|خام|مادة|fabric|material/i.test(k)) {
      fabric = v || k;
    } else if (/مكون|قطع|تتكو|طقم|component/i.test(k)) {
      components = v || k;
    } else {
      extraParts.push(k && v ? `${k}: ${v}` : k || v);
    }
  }

  return {
    fabric,
    components,
    extra: extraParts.join(' · '),
  };
}

export function buildPriceSpecsCaption(params: {
  product: Product;
  settings: AppSettings;
  template: PriceSpecsTemplate;
  salePrice: number;
  colorsText: string;
  sizesText: string;
  fabric: string;
  components: string;
  extraSpecs: string;
}): string {
  const { product, template, salePrice, colorsText, sizesText, fabric, components, extraSpecs } = params;
  const e = (emoji: string) => (template.useEmoji ? `${emoji} ` : '');
  const lines: string[] = [];

  const titleSuffix = template.headerPrefix.trim();
  const title = titleSuffix && !product.name.includes(titleSuffix)
    ? `${product.name.trim()} ${titleSuffix}`
    : product.name.trim();
  lines.push(`${e('✨')}${title}`);

  if (salePrice > 0) {
    lines.push(`${e('💰')}السعر: ${formatIraqiShortPrice(salePrice)}.`);
  }

  if (colorsText.trim()) {
    lines.push(`${e('🎨')}الألوان المتوفرة: ${colorsText.trim()}.`);
  }

  if (sizesText.trim()) {
    lines.push(`${e('📏')}القياسات: ${sizesText.trim()}.`);
  }

  if (fabric.trim()) {
    lines.push(`${e('🧵')}القماش: ${fabric.trim()}.`);
  }

  if (components.trim()) {
    lines.push(`${e('📦')}المكونات: ${components.trim()}.`);
  }

  if (extraSpecs.trim()) {
    lines.push(`${e('📌')}${extraSpecs.trim()}.`);
  }

  if (template.deliveryFee > 0) {
    lines.push(`${e('🚚')}التوصيل لجميع المحافظات: ${formatIraqiShortPrice(template.deliveryFee)}.`);
  }

  if (template.inspectionPolicy.trim()) {
    lines.push(template.inspectionPolicy.trim());
  }

  if (template.footerLine.trim()) {
    lines.push(template.footerLine.trim());
  }

  return lines.join('\n');
}

export function getLiveColorsAndSizes(product: Product): {
  isSoldOut: boolean;
  colorsText: string;
  sizesText: string;
} {
  if (product.totalStock <= 0) {
    return { isSoldOut: true, colorsText: '', sizesText: '' };
  }
  const summary = analyzeProductAvailability(product);
  if (!summary) {
    return { isSoldOut: true, colorsText: '', sizesText: '' };
  }
  return {
    isSoldOut: false,
    colorsText: summary.availableColors.join('، '),
    sizesText: summary.availableSizes.join('، '),
  };
}
