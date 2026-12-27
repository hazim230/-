import { GoogleGenAI } from '@google/genai';
import type { AiParsedOrderResult, ParsedAiItem } from '../shared/orderTypes.ts';
import type { Product } from '../shared/types.ts';
import { buildProductTree, flattenTreeWithMeta } from '../shared/treeUtils.ts';

const AI_PARSE_TIMEOUT_MS = 15000;

const IRAQI_GOVERNORATES: Array<{ name: string; aliases: string[] }> = [
  { name: 'بغداد', aliases: ['بغداد', 'الكرخ', 'الرصافة', 'الرصافه'] },
  { name: 'البصرة', aliases: ['البصرة', 'البصره', 'بصرة', 'بصره'] },
  { name: 'نينوى', aliases: ['نينوى', 'الموصل', 'موصل'] },
  { name: 'أربيل', aliases: ['اربيل', 'أربيل', 'اربل'] },
  { name: 'السليمانية', aliases: ['السليمانية', 'السليمانيه', 'سليمانية', 'سليمانيه'] },
  { name: 'دهوك', aliases: ['دهوك'] },
  { name: 'كركوك', aliases: ['كركوك'] },
  { name: 'الأنبار', aliases: ['الانبار', 'الأنبار', 'الرمادي', 'رمادي', 'الفلوجة', 'الفل وجه', 'فلوجة'] },
  { name: 'بابل', aliases: ['بابل', 'الحلة', 'الحله', 'حلة', 'حله'] },
  { name: 'كربلاء', aliases: ['كربلاء', 'كربلا'] },
  { name: 'النجف', aliases: ['النجف', 'نجف', 'الكوفة', 'الكوفه'] },
  { name: 'ديالى', aliases: ['ديالى', 'ديالي', 'بعقوبة', 'بعقوبه'] },
  { name: 'واسط', aliases: ['واسط', 'الكوت', 'كوت'] },
  { name: 'ميسان', aliases: ['ميسان', 'العمارة', 'العماره', 'عمارة', 'عماره'] },
  { name: 'ذي قار', aliases: ['ذي قار', 'الناصرية', 'الناصريه', 'ناصرية', 'ناصريه'] },
  { name: 'المثنى', aliases: ['المثنى', 'السماوة', 'السماوه', 'سماوة', 'سماوه'] },
  { name: 'القادسية', aliases: ['القادسية', 'القادسيه', 'الديوانية', 'الديوانيه', 'ديوانية', 'ديوانيه'] },
  { name: 'صلاح الدين', aliases: ['صلاح الدين', 'تكريت', 'سامراء'] },
];

const KNOWN_COLORS = [
  'اسود', 'أسود', 'ابيض', 'أبيض', 'احمر', 'أحمر', 'ازرق', 'أزرق', 'سمائي', 'كحلي', 'نيلي',
  'اخضر', 'أخضر', 'زيتوني', 'فستقي', 'اصفر', 'أصفر', 'خردلي', 'ذهبي', 'فضي',
  'وردي', 'فوشي', 'بصلي', 'بنفسجي', 'موف', 'ليلكي', 'بني', 'جوزي', 'بيج', 'بيجي',
  'سكري', 'كريمي', 'رمادي', 'رصاصي', 'سيلفر', 'عنابي', 'ماروني', 'برتقالي', 'مشمشي', 'نبيتي',
  'تركوازي', 'نحاسي', 'كموني', 'طوبي',
];

const SIZE_REGEX = /\b(XXXL|XXL|XL|XS|2XL|3XL|4XL|5XL|L|M|S|فري سايز|قياس خاص|\d{2})\b/gi;

export function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toAsciiDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export interface NormalizedLeafEntry {
  id: string;
  name: string;
  pathLabel: string;
  nameNorm: string;
  pathNorm: string;
  imageId: string | null;
  quantity: number;
}

export interface NormalizedCatalogEntry {
  product: Product;
  nameNorm: string;
  codeNorm: string;
  leaves: NormalizedLeafEntry[];
}

export function buildNormalizedCatalogIndex(products: Product[]): NormalizedCatalogEntry[] {
  return products.map((product) => {
    const tree = buildProductTree(product.nodes);
    const leaves = flattenTreeWithMeta(tree)
      .filter((n) => n.isLeaf)
      .map((leaf) => ({
        id: leaf.id,
        name: leaf.name,
        pathLabel: leaf.pathLabel,
        nameNorm: normalizeArabic(leaf.name),
        pathNorm: normalizeArabic(leaf.pathLabel),
        imageId: leaf.imageId,
        quantity: leaf.quantity,
      }));
    return {
      product,
      nameNorm: normalizeArabic(product.name),
      codeNorm: normalizeArabic(product.code),
      leaves,
    };
  });
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function matchItemWithIndex(
  rawItem: { productName: string; branchName: string; quantity: number },
  index: NormalizedCatalogEntry[]
): ParsedAiItem {
  const qty = Math.max(1, Math.floor(Number(rawItem.quantity) || 1));
  const prodNorm = normalizeArabic(rawItem.productName || '');
  const branchNorm = normalizeArabic(rawItem.branchName || '');
  const prodTokens = prodNorm ? prodNorm.split(' ').filter((t) => t.length >= 2) : [];

  let bestEntry: NormalizedCatalogEntry | null = null;
  let bestProductScore = 0;

  for (let i = 0; i < index.length; i += 1) {
    const entry = index[i];
    let score = 0;
    if (prodNorm && (entry.nameNorm === prodNorm || entry.codeNorm === prodNorm)) {
      score = 100;
    } else if (
      prodNorm &&
      entry.nameNorm &&
      (entry.nameNorm.includes(prodNorm) || prodNorm.includes(entry.nameNorm))
    ) {
      score = 70;
    } else if (prodTokens.length > 0 && entry.nameNorm) {
      let hits = 0;
      for (let t = 0; t < prodTokens.length; t += 1) {
        if (entry.nameNorm.includes(prodTokens[t])) hits += 1;
      }
      if (hits > 0) score = Math.round((hits / prodTokens.length) * 60);
    }
    if (score > bestProductScore) {
      bestProductScore = score;
      bestEntry = entry;
      if (score === 100) break;
    }
  }

  // Fallback: match by pre-normalized branch path across indexed products
  if ((!bestEntry || bestProductScore < 40) && branchNorm) {
    for (let i = 0; i < index.length; i += 1) {
      const entry = index[i];
      for (let j = 0; j < entry.leaves.length; j += 1) {
        const leaf = entry.leaves[j];
        if (leaf.nameNorm === branchNorm || leaf.pathNorm.includes(branchNorm)) {
          bestEntry = entry;
          bestProductScore = 50;
          break;
        }
      }
      if (bestEntry && bestProductScore >= 50) break;
    }
  }

  if (!bestEntry || bestProductScore < 40) {
    return {
      productName: rawItem.productName || '',
      branchName: rawItem.branchName || '',
      quantity: qty,
      matchedProductId: null,
      matchedNodeId: null,
      matchedProductName: null,
      matchedBranchPath: null,
      matchedUnitPrice: null,
      matchedImageId: null,
      matchedAvailableQty: null,
    };
  }

  const bestProduct = bestEntry.product;
  const leaves = bestEntry.leaves;

  if (leaves.length === 0) {
    return {
      productName: rawItem.productName || bestProduct.name,
      branchName: rawItem.branchName || '',
      quantity: qty,
      matchedProductId: bestProduct.id,
      matchedNodeId: null,
      matchedProductName: bestProduct.name,
      matchedBranchPath: 'المنتج الرئيسي',
      matchedUnitPrice: bestProduct.salePrice,
      matchedImageId: bestProduct.imageId,
      matchedAvailableQty: bestProduct.totalStock,
    };
  }

  let bestLeaf: NormalizedLeafEntry | null = null;
  let bestLeafScore = 0;
  const branchTokens = branchNorm ? branchNorm.split(' ').filter((t) => t.length >= 1) : [];

  for (let j = 0; j < leaves.length; j += 1) {
    const leaf = leaves[j];
    let score = 0;
    if (branchNorm && (leaf.nameNorm === branchNorm || leaf.pathNorm === branchNorm)) {
      score = 100;
    } else if (
      branchNorm &&
      (leaf.pathNorm.includes(branchNorm) || (leaf.nameNorm && branchNorm.includes(leaf.nameNorm)))
    ) {
      score = 80;
    } else if (branchTokens.length > 0) {
      let hits = 0;
      for (let t = 0; t < branchTokens.length; t += 1) {
        if (leaf.pathNorm.includes(branchTokens[t])) hits += 1;
      }
      if (hits > 0) score = Math.round((hits / branchTokens.length) * 70);
    }
    if (score > bestLeafScore) {
      bestLeafScore = score;
      bestLeaf = leaf;
      if (score === 100) break;
    }
  }

  if (bestLeaf && bestLeafScore >= 40) {
    return {
      productName: rawItem.productName || bestProduct.name,
      branchName: rawItem.branchName || bestLeaf.pathLabel,
      quantity: qty,
      matchedProductId: bestProduct.id,
      matchedNodeId: bestLeaf.id,
      matchedProductName: bestProduct.name,
      matchedBranchPath: bestLeaf.pathLabel,
      matchedUnitPrice: bestProduct.salePrice,
      matchedImageId: bestLeaf.imageId || bestProduct.imageId,
      matchedAvailableQty: bestLeaf.quantity,
    };
  }

  return {
    productName: rawItem.productName || bestProduct.name,
    branchName: rawItem.branchName || '',
    quantity: qty,
    matchedProductId: bestProduct.id,
    matchedNodeId: null,
    matchedProductName: bestProduct.name,
    matchedBranchPath: null,
    matchedUnitPrice: bestProduct.salePrice,
    matchedImageId: bestProduct.imageId,
    matchedAvailableQty: null,
  };
}

/**
 * Deterministic fallback extractor for Iraqi Arabic order messages.
 * Never invents missing fields; extracts only what is visibly present.
 */
export function fallbackHeuristicParse(
  rawMessage: string,
  catalogIndex: NormalizedCatalogEntry[]
): AiParsedOrderResult {
  const cleaned = toAsciiDigits(rawMessage || '').trim();
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract phone numbers (Iraqi 07XXXXXXXXX or 10-12 digit numbers)
  const phoneMatches = Array.from(
    cleaned.matchAll(/(?:\+?964[\s-]?)?0?7\d{1}[\s-]?\d{3}[\s-]?\d{4}|\b\d{10,12}\b/g)
  ).map((m) => m[0].replace(/[\s-]/g, ''));
  const uniquePhones = Array.from(new Set(phoneMatches));
  const phone = uniquePhones[0] ?? '';
  const phone2 = uniquePhones[1] ?? '';

  // Extract labeled fields when present
  let customerName = '';
  let governorate = '';
  let area = '';
  let address = '';
  let notes = '';

  const remainingLines: string[] = [];
  for (const line of lines) {
    const colonMatch = line.match(/^([^:：]+)[:：]\s*(.+)$/);
    if (colonMatch) {
      const key = normalizeArabic(colonMatch[1]);
      const val = colonMatch[2].trim();
      if (!val) continue;
      if (['الاسم', 'اسم', 'اسم الزبون', 'الزبون', 'المستلم'].includes(key)) {
        customerName = val;
        continue;
      }
      if (['المحافظه', 'محافظه', 'المدينه', 'مدينه'].includes(key)) {
        governorate = val;
        continue;
      }
      if (['المنطقه', 'منطقه', 'الحي', 'القضاء', 'الناحيه'].includes(key)) {
        area = val;
        continue;
      }
      if (['العنوان', 'عنوان', 'اقرب نقطه داله', 'نقطه داله', 'الدلاله', 'العنوان التفصيلي'].includes(key)) {
        address = address ? `${address} - ${val}` : val;
        continue;
      }
      if (['ملاحظه', 'ملاحظات', 'ملاحظات الطلب'].includes(key)) {
        notes = notes ? `${notes} | ${val}` : val;
        continue;
      }
      if (['الرقم', 'رقم', 'رقم الهاتف', 'الهاتف', 'موبايل', 'تليفون', 'رقم اول', 'رقم الثاني', 'رقم اضافي'].includes(key)) {
        continue; // Already extracted above by regex
      }
    }
    remainingLines.push(line);
  }

  // Detect governorate from full text if not explicitly labeled
  const normAll = normalizeArabic(cleaned);
  if (!governorate) {
    for (const gov of IRAQI_GOVERNORATES) {
      if (gov.aliases.some((alias) => normAll.includes(normalizeArabic(alias)))) {
        governorate = gov.name;
        break;
      }
    }
  }

  // Detect colors mentioned in the message
  const foundColors: string[] = [];
  for (const color of KNOWN_COLORS) {
    const cNorm = normalizeArabic(color);
    if (new RegExp(`(^|\\s)${cNorm}(\\s|$)`).test(normAll)) {
      if (!foundColors.includes(color)) foundColors.push(color);
    }
  }
  const requestedColor = foundColors.slice(0, 3).join('، ');

  // Detect sizes mentioned in the message (ignore phone digits)
  const textWithoutPhones = cleaned.replace(/(?:\+?964[\s-]?)?0?7\d{1}[\s-]?\d{3}[\s-]?\d{4}|\b\d{10,12}\b/g, ' ');
  const sizeMatches = Array.from(textWithoutPhones.matchAll(SIZE_REGEX))
    .map((m) => m[0].toUpperCase())
    .filter((s) => {
      if (/^\d{2}$/.test(s)) {
        const n = Number(s);
        return n >= 26 && n <= 62;
      }
      return true;
    });
  const requestedSize = Array.from(new Set(sizeMatches)).slice(0, 3).join('، ');

  // Guess address from unlabeled line containing landmark cues
  if (!address) {
    const addrCue = remainingLines.find((l) =>
      /(قرب|مقابل|فرع|شارع|محلة|محله|زقاق|دار|مجمع|تقاطع|منطقه|منطقة|سوق|جامع|مدرسه|مدرسة|مستشفى)/.test(l)
    );
    if (addrCue) address = addrCue;
  }

  // Match catalog products mentioned directly in the message (only as suggestions)
  const items: ParsedAiItem[] = [];
  for (const entry of catalogIndex) {
    if (entry.nameNorm && entry.nameNorm.length >= 3 && normAll.includes(entry.nameNorm)) {
      const branchHint = [requestedColor, requestedSize].filter(Boolean).join(' ').trim();
      items.push(
        matchItemWithIndex(
          { productName: entry.product.name, branchName: branchHint, quantity: 1 },
          catalogIndex
        )
      );
      if (items.length >= 5) break;
    }
  }

  const warnings: string[] = [];
  if (!customerName) warnings.push('لم يتم التعرف على اسم الزبون بشكل مؤكد، يرجى كتابته يدوياً.');
  if (!phone) warnings.push('لم يتم العثور على رقم هاتف واضح في الرسالة.');
  if (!governorate) warnings.push('لم تُذكر المحافظة بوضوح في الرسالة.');
  if (!address) warnings.push('لم يتم استخراج العنوان التفصيلي، يرجى مراجعته.');

  return {
    customerName,
    phone,
    phone2,
    governorate,
    area,
    address,
    requestedColor,
    requestedSize,
    notes,
    warnings,
    items,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function parseCustomerOrderMessage(
  rawMessage: string,
  catalogProducts: Product[]
): Promise<AiParsedOrderResult> {
  const catalogIndex = buildNormalizedCatalogIndex(catalogProducts);
  const ai = getGeminiClient();

  if (!ai) {
    const fallback = fallbackHeuristicParse(rawMessage, catalogIndex);
    fallback.warnings = [
      ...(fallback.warnings ?? []),
      'تم الترتيب تلقائياً بالوضع السريع (خدمة الذكاء الاصطناعي غير متاحة حالياً). يرجى مراجعة الحقول.',
    ];
    return fallback;
  }

  const catalogHint = catalogIndex
    .slice(0, 80)
    .map((entry) => {
      const leafLabels = entry.leaves.slice(0, 20).map((l) => l.pathLabel);
      return leafLabels.length > 0
        ? `- ${entry.product.name} (الفروع: ${leafLabels.join(' | ')})`
        : `- ${entry.product.name}`;
    })
    .join('\n');

  const systemInstruction = [
    'أنت مساعد ذكي لاستخراج بيانات الطلبات من رسائل الزبائن غير المرتبة أو باللهجة العراقية لمتجر «ايليا للالبسة التركية».',
    'استخرج فقط المعلومات المذكورة فعلاً داخل الرسالة.',
    'قاعدة صارمة جداً: لا تخترع أو تخمن أو تضف أي معلومة غير موجودة نصياً في الرسالة. إذا لم يُذكر حقل معيّن، اتركه نصاً فارغاً "".',
    'إذا كان هناك أي غموض أو نقص في معلومات الزبون أو القياس أو اللون أو العنوان، أضف تنبيهاً مختصراً في مصفوفة warnings.',
    'بالنسبة للأرقام باللهجة العراقية مثل: قطعتين أو ثنين = 2، قطعة واحدة أو وحده = 1، ثلاثة/3 = 3.',
    'إذا ورد رقما هاتف، ضع الأول في phone والثاني في phone2.',
    'حافظ على رقم الهاتف كما ورد (مع تحويل الأرقام العربية إلى إنجليزية وإزالة المسافات الزائدة فقط).',
    'المحافظة قد تكون مثل: بغداد، البصرة، نينوى/الموصل، أربيل، السليمانية، دهوك، كركوك، الأنبار، بابل/الحلة، كربلاء، النجف، ديالى، واسط، ميسان، ذي قار/الناصرية، المثنى، القادسية/الديوانية، صلاح الدين.',
    'أعد الإخراج بصيغة JSON مطابقة للمخطط فقط.',
  ].join('\n');

  const prompt = [
    catalogHint ? `قائمة بعض منتجات المتجر للمساعدة في المطابقة فقط (لا تضف منتجاً لم يطلبه الزبون):\n${catalogHint}\n` : '',
    `رسالة الزبون:\n"""\n${rawMessage.trim()}\n"""`,
  ].join('\n');

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: prompt,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              customerName: { type: 'string', description: 'اسم الزبون إن وجد في الرسالة وإلا فارغ' },
              phone: { type: 'string', description: 'رقم الهاتف الأول إن وجد وإلا فارغ' },
              phone2: { type: 'string', description: 'رقم الهاتف الثاني إن وجد وإلا فارغ' },
              governorate: { type: 'string', description: 'المحافظة العراقية إن وجدت وإلا فارغ' },
              area: { type: 'string', description: 'المنطقة أو الحي أو القضاء إن وجد وإلا فارغ' },
              address: { type: 'string', description: 'العنوان التفصيلي وأقرب نقطة دالة إن وجدت وإلا فارغ' },
              requestedColor: { type: 'string', description: 'الألوان المطلوبة المذكورة نصياً وإلا فارغ' },
              requestedSize: { type: 'string', description: 'القياسات المطلوبة المذكورة نصياً وإلا فارغ' },
              notes: { type: 'string', description: 'أي ملاحظات إضافية من الرسالة وإلا فارغ' },
              warnings: {
                type: 'array',
                description: 'تنبيهات قصيرة بالعربية عن أي معلومة غير واضحة أو ناقصة',
                items: { type: 'string' },
              },
              items: {
                type: 'array',
                description: 'قائمة المنتجات المطلوبة المذكورة صراحة في الرسالة فقط',
                items: {
                  type: 'object',
                  properties: {
                    productName: { type: 'string', description: 'اسم المنتج المذكور' },
                    branchName: { type: 'string', description: 'اللون أو القياس أو الفرع إن وجد وإلا فارغ' },
                    quantity: { type: 'integer', description: 'الكمية المطلوبة (الافتراضي 1 إذا لم تُحدد)' },
                  },
                  required: ['productName', 'branchName', 'quantity'],
                },
              },
            },
            required: [
              'customerName',
              'phone',
              'phone2',
              'governorate',
              'area',
              'address',
              'requestedColor',
              'requestedSize',
              'notes',
              'warnings',
              'items',
            ],
          },
        },
      }),
      AI_PARSE_TIMEOUT_MS,
      'timeout'
    );

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('empty');
    }

    const parsedRaw = JSON.parse(text) as {
      customerName?: string;
      phone?: string;
      phone2?: string;
      governorate?: string;
      area?: string;
      address?: string;
      requestedColor?: string;
      requestedSize?: string;
      notes?: string;
      warnings?: string[];
      items?: Array<{ productName?: string; branchName?: string; quantity?: number }>;
    };

    const rawItems = Array.isArray(parsedRaw.items) ? parsedRaw.items : [];
    const matchedItems: ParsedAiItem[] = rawItems
      .filter((it) => it && (it.productName?.trim() || it.branchName?.trim()))
      .map((it) =>
        matchItemWithIndex(
          {
            productName: String(it.productName || '').trim(),
            branchName: String(it.branchName || '').trim(),
            quantity: Number(it.quantity) || 1,
          },
          catalogIndex
        )
      );

    const warnings = Array.isArray(parsedRaw.warnings)
      ? parsedRaw.warnings.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 6)
      : [];

    return {
      customerName: String(parsedRaw.customerName || '').trim(),
      phone: toAsciiDigits(String(parsedRaw.phone || '')).trim(),
      phone2: toAsciiDigits(String(parsedRaw.phone2 || '')).trim(),
      governorate: String(parsedRaw.governorate || '').trim(),
      area: String(parsedRaw.area || '').trim(),
      address: String(parsedRaw.address || '').trim(),
      requestedColor: String(parsedRaw.requestedColor || '').trim(),
      requestedSize: String(parsedRaw.requestedSize || '').trim(),
      notes: String(parsedRaw.notes || '').trim(),
      warnings,
      items: matchedItems,
    };
  } catch (err) {
    console.warn('AI parse failed, falling back to heuristic parser:', err instanceof Error ? err.message : err);
    const fallback = fallbackHeuristicParse(rawMessage, catalogIndex);
    fallback.warnings = [
      ...(fallback.warnings ?? []),
      'تم استخدام الترتيب السريع الاحتياطي لتجنب تعليق الخدمة. يرجى مراجعة الحقول قبل التأكيد.',
    ];
    return fallback;
  }
}
