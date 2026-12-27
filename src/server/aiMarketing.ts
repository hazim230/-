import { GoogleGenAI } from '@google/genai';
import { buildProductTree, flattenTreeWithMeta, formatPrice } from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';
import {
  MARKETING_POST_TYPE_LABELS,
  type MarketingDialect,
  type MarketingLength,
  type MarketingPostType,
} from '../shared/featuresTypes.ts';

const TIMEOUT_MS = 30000;

function withTimeout<T>(promise: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(msg)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('مفتاح خدمة الذكاء الاصطناعي غير مضبوط على الخادم.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function serializeProductFacts(product: Product, currencyLabel: string): string {
  const tree = buildProductTree(product.nodes);
  const availableLeaves = tree.length > 0
    ? flattenTreeWithMeta(tree).filter((n) => n.isLeaf && n.quantity > 0)
    : [];

  const specsText = product.specs.length > 0
    ? product.specs.map((s) => `- ${s.key}: ${s.value}`).join('\n')
    : 'لا توجد مواصفات إضافية مسجلة';

  const availabilityText = tree.length > 0
    ? availableLeaves.length > 0
      ? availableLeaves.map((l) => `- ${l.pathLabel} (المتوفر: ${l.quantity} قطعة)`).join('\n')
      : 'المنتج نافد حالياً (0 قطعة متوفرة في الفروع)'
    : `الكمية المتوفرة: ${product.totalStock} قطعة`;

  return [
    `المنتج: ${product.name}`,
    product.category ? `الفئة: ${product.category}` : '',
    `سعر البيع الحالي: ${formatPrice(product.salePrice, currencyLabel || 'د.ع')}`,
    `إجمالي المتوفر فعلياً: ${product.totalStock} قطعة`,
    `المواصفات المسجلة:\n${specsText}`,
    `الألوان والقياسات والفروع المتوفرة فعلياً فقط (يُمنع ذكر أي فرع أو قياس أو لون غير موجود هنا):\n${availabilityText}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function generateMarketingPosts(params: {
  products: Product[];
  settings: AppSettings;
  postType: MarketingPostType;
  dialect: MarketingDialect;
  length: MarketingLength;
  useEmoji: boolean;
  variationsCount: number;
  customHint?: string;
}): Promise<string[]> {
  const { products, settings, postType, dialect, length, useEmoji, variationsCount, customHint } = params;
  const count = Math.max(1, Math.min(3, Math.floor(variationsCount || 1)));
  const storeName = settings.storeName || 'ايليا للالبسة التركية';
  const currency = settings.currencyLabel || 'د.ع';

  const lengthRule =
    length === 'short'
      ? 'نص قصير وجذاب جداً (2 إلى 4 أسطر).'
      : length === 'detailed'
        ? 'نص مفصل ومنظم بنقاط واضحة ومريحة للقراءة.'
        : 'نص متوسط الطول ومنظم وجذاب (5 إلى 8 أسطر).';

  const dialectRule =
    dialect === 'iraqi'
      ? 'اكتب باللهجة العراقية الأنيقة والقريبة للزبائن (مثل: يجنن، متوفر هسه، توصيل لكل المحافظات، فحص قبل الاستلام).'
      : 'اكتب باللغة العربية الفصحى الأنيقة والواضحة والمناسبة للعلامات التجارية الراقية.';

  const emojiRule = useEmoji
    ? 'استخدم إيموجي راقية ومناسبة بشكل متوازن غير مبالغ فيه.'
    : 'ممنوع استخدام أي إيموجي نهائياً.';

  const factsBlock = products
    .map((p, idx) => `--- منتج ${idx + 1} ---\n${serializeProductFacts(p, currency)}`)
    .join('\n\n');

  const systemInstruction = [
    `أنت كاتب محتوى تسويقي محترف لمتجر «${storeName}».`,
    `المطلوب كتابة: ${MARKETING_POST_TYPE_LABELS[postType]}.`,
    dialectRule,
    lengthRule,
    emojiRule,
    'قواعد صارمة جداً لمنع أي معلومة غير صحيحة:',
    '1. استخدم فقط سعر البيع الحالي المذكور بالبيانات (لا تذكر سعر التكلفة أبداً ولا تخترع خصماً).',
    '2. يُمنع منعاً باتاً ذكر أي قياس أو لون أو نوع قماش أو مكونات غير مذكورة حرفياً في بيانات المنتج.',
    '3. إذا كانت إحدى الفروع نافدة فلا تذكرها ضمن المتوفر.',
    '4. اذكر سياسة التوصيل والفحص الموجودة ضمن بيانات المتجر بشكل طبيعي عند ملاءمتها لنوع المنشور.',
    `5. أنشئ ${count} صيغة مختلفة ومتميزة بصيغة JSON مطابقة للمخطط فقط.`,
  ].join('\n');

  const prompt = [
    `اسم المتجر: ${storeName}`,
    `سياسة التوصيل والفحص والإرجاع: ${settings.deliveryPolicyText || 'توصيل متوفر لجميع محافظات العراق.'}`,
    factsBlock,
    customHint?.trim() ? `توجيه إضافي من الموظف: ${customHint.trim().slice(0, 300)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const ai = getGeminiClient();
  const interaction = await withTimeout(
    ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            variations: {
              type: 'array',
              items: { type: 'string' },
              description: 'قائمة النصوص التسويقية الجاهزة للنشر',
            },
          },
          required: ['variations'],
        },
      },
    }),
    TIMEOUT_MS,
    'استغرق توليد المحتوى التسويقي وقتاً طويلاً، يرجى المحاولة مرة أخرى.'
  );

  const text = interaction.output_text?.trim();
  if (!text) throw new Error('لم يُرجع الذكاء الاصطناعي محتوى، يرجى المحاولة مجدداً.');
  const parsed = JSON.parse(text) as { variations?: unknown[] };
  const variations = Array.isArray(parsed.variations)
    ? parsed.variations.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  if (variations.length === 0) throw new Error('تعذر توليد صيغ تسويقية، يرجى المحاولة مجدداً.');
  return variations.slice(0, count);
}
