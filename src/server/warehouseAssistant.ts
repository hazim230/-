import { GoogleGenAI } from '@google/genai';
import { buildProductTree, flattenTreeWithMeta } from '../shared/treeUtils.ts';
import type { AppSettings, AppUser, Product } from '../shared/types.ts';
import { hasEffectivePermission } from '../shared/types.ts';
import type {
  AssistantChatResponse,
  AssistantProductCard,
} from '../shared/featuresTypes.ts';
import type { ProductSalesStats } from '../db/featureQueries.ts';

const TIMEOUT_MS = 25000;

function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Fast bounded edit distance for spelling typo tolerance (e.g., "فستنان" -> "فستان", "بيجي" -> "بيج")
function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function tokenFuzzyMatch(queryToken: string, targetText: string): boolean {
  if (!queryToken || !targetText) return false;
  if (targetText.includes(queryToken)) return true;
  if (queryToken.length <= 2) return false;
  // Strip common Iraqi/Arabic prefixes (ال، و، ب)
  const stripped = queryToken.replace(/^(ال|وال|بال|لل|و|ب)/, '');
  if (stripped.length >= 2 && targetText.includes(stripped)) return true;
  const words = targetText.split(' ');
  for (const w of words) {
    if (w.length < 3) continue;
    const dist = editDistance(stripped.length >= 3 ? stripped : queryToken, w);
    if (dist <= 1) return true;
    if (queryToken.length >= 6 && dist <= 2) return true;
  }
  return false;
}

const MUTATION_KEYWORDS = [
  'احذف', 'حذف', 'امسح', 'مسح', 'عدل الكميه', 'غير الكميه', 'نقص', 'زود', 'زيد', 'ضيف للمخزن',
  'صفر', 'تصفير', 'الغاء', 'الغي', 'سجل بيع', 'خصم من المخزن', 'حول', 'عدل السعر',
];

const STOP_WORDS = new Set([
  'شكد', 'كم', 'بقى', 'باقي', 'عندنا', 'عدنا', 'موجود', 'متوفر', 'منتج', 'منتجات',
  'بضاعه', 'البضاعه', 'هذا', 'هاي', 'الي', 'اللي', 'شنو', 'اكو', 'وين', 'مكان',
  'دورلي', 'دور', 'ابحث', 'علي', 'على', 'عن', 'من', 'في', 'بالمخزن', 'المخزن',
  'لون', 'اللون', 'قياس', 'القياس', 'مقاس', 'قرب', 'قربت', 'تنفد', 'تخلص',
  'انباعت', 'انباع', 'راكد', 'راكده', 'فتره', 'بعنا', 'مبيعات', 'باللون', 'بقياس',
  'اريد', 'اعرف', 'اطيني', 'عطني', 'كلي', 'قولي', 'منو', 'كل', 'اكثر', 'اقل',
]);

function extractLocationNote(product: Product): string {
  const locationParts: string[] = [];
  for (const spec of product.specs) {
    const k = normalizeArabic(spec.key);
    if (k.includes('مكان') || k.includes('رف') || k.includes('مخزن') || k.includes('طابق') || k.includes('خانه') || k.includes('قسم')) {
      locationParts.push(`${spec.key}: ${spec.value}`);
    }
  }
  if (product.notes.trim()) {
    locationParts.push(product.notes.trim().slice(0, 120));
  }
  return locationParts.join(' · ');
}

function buildProductCard(
  product: Product,
  statsMap: Map<string, ProductSalesStats>,
  nowMs: number
): AssistantProductCard {
  const tree = buildProductTree(product.nodes);
  const leaves = tree.length > 0 ? flattenTreeWithMeta(tree).filter((n) => n.isLeaf) : [];
  const availableBranches = leaves
    .filter((l) => l.quantity > 0)
    .slice(0, 20)
    .map((l) => ({ label: l.pathLabel, quantity: l.quantity }));
  const stats = statsMap.get(product.id);
  const daysSinceLastSale = stats?.lastSoldAt
    ? Math.floor((nowMs - stats.lastSoldAt.getTime()) / (1000 * 60 * 60 * 24))
    : null;

  return {
    id: product.id,
    code: product.code,
    name: product.name,
    category: product.category,
    imageId: product.imageId,
    salePrice: product.salePrice,
    totalStock: product.totalStock,
    stockStatus: product.stockStatus,
    availableBranches,
    locationNote: extractLocationNote(product),
    soldCount: stats?.soldCount ?? 0,
    daysSinceLastSale,
  };
}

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

export async function runWarehouseAssistant(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  products: Product[];
  salesStats: Map<string, ProductSalesStats>;
  settings: AppSettings;
  user: AppUser;
}): Promise<AssistantChatResponse> {
  const { question, history, products, salesStats, settings, user } = params;

  if (!hasEffectivePermission(user, 'canViewProducts')) {
    return {
      reply: 'عذراً، حسابك لا يملك صلاحية مشاهدة بيانات المنتجات والمخزون حالياً. راجع مدير النظام.',
      matchedProducts: [],
      needsClarification: false,
      intent: 'permission_denied',
    };
  }

  const qNorm = normalizeArabic(question);
  const nowMs = Date.now();
  const staleDays = Math.max(1, settings.staleDaysThreshold || 30);
  const lowThreshold = Math.max(0, settings.defaultLowStockThreshold || 5);

  // Detect any attempt to modify/delete stock — AI is strictly read-only!
  const requestsMutation = MUTATION_KEYWORDS.some((kw) => qNorm.includes(normalizeArabic(kw)));
  const readOnlyWarning = requestsMutation
    ? 'تنبيه أمان: المساعد مخصص للبحث والاستعلام فقط ولا يمكنه تعديل أو حذف المخزون تلقائياً. يمكنك فتح المنتج أدناه لتنفيذ التعديل يدوياً بتأكيدك.'
    : undefined;

  // Detect intent heuristics
  const isLowStockQuery =
    qNorm.includes('قرب') || qNorm.includes('قربت') || qNorm.includes('تنفد') || qNorm.includes('تخلص') ||
    qNorm.includes('منخفض') || qNorm.includes('ناقص') || qNorm.includes('نفد') || qNorm.includes('خلص');
  const isStaleQuery =
    qNorm.includes('ما انباع') || qNorm.includes('ما انباعت') || qNorm.includes('راكد') ||
    qNorm.includes('بطي') || qNorm.includes('فتره') || qNorm.includes('قديم') || qNorm.includes('متوقف');
  const isSalesQuery =
    qNorm.includes('بعنا') || qNorm.includes('مبيعات') || qNorm.includes('انباع') || qNorm.includes('الاكثر مبيع');
  const isLocationQuery =
    qNorm.includes('وين') || qNorm.includes('مكان') || qNorm.includes('رف') || qNorm.includes('قسم');
  const isColorSizeQuery =
    qNorm.includes('لون') || qNorm.includes('قياس') || qNorm.includes('مقاس') || qNorm.includes('عمر') ||
    qNorm.includes('بيج') || qNorm.includes('وردي') || qNorm.includes('اسود') || qNorm.includes('ابيض') ||
    qNorm.includes('ازرق') || qNorm.includes('احمر') || qNorm.includes('اخضر') || qNorm.includes('بني') ||
    qNorm.includes('كريمي') || qNorm.includes('سمائي');

  const rawTokens = qNorm
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  // Score every product directly against the database catalog (fuzzy + branch + specs)
  const scored: Array<{ product: Product; score: number; matchingBranches: Array<{ label: string; quantity: number }> }> = [];

  for (const product of products) {
    const nameNorm = normalizeArabic(product.name);
    const codeNorm = normalizeArabic(product.code);
    const catNorm = normalizeArabic(product.category);
    const specsNorm = normalizeArabic(product.specs.map((s) => `${s.key} ${s.value}`).join(' '));
    const notesNorm = normalizeArabic(product.notes);
    const tree = buildProductTree(product.nodes);
    const leaves = tree.length > 0 ? flattenTreeWithMeta(tree).filter((n) => n.isLeaf) : [];

    let score = 0;
    const matchingBranches: Array<{ label: string; quantity: number }> = [];

    if (rawTokens.length > 0) {
      for (const tok of rawTokens) {
        if (codeNorm === tok) score += 100;
        else if (tokenFuzzyMatch(tok, nameNorm)) score += 35;
        else if (tokenFuzzyMatch(tok, catNorm)) score += 20;
        else if (tokenFuzzyMatch(tok, specsNorm) || tokenFuzzyMatch(tok, notesNorm)) score += 15;
      }

      for (const leaf of leaves) {
        const pathNorm = normalizeArabic(leaf.pathLabel);
        let leafHits = 0;
        for (const tok of rawTokens) {
          if (tokenFuzzyMatch(tok, pathNorm)) leafHits += 1;
        }
        if (leafHits > 0 && leaf.quantity > 0) {
          score += leafHits * 18;
          matchingBranches.push({ label: leaf.pathLabel, quantity: leaf.quantity });
        }
      }
    }

    if (score > 0) {
      scored.push({ product, score, matchingBranches });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  // Build targeted context lists from REAL database records
  let selectedProducts: Product[] = [];
  let intent = 'search';
  let needsClarification = false;

  if (isStaleQuery) {
    intent = 'stale_stock';
    selectedProducts = products
      .filter((p) => {
        if (p.totalStock <= 0) return false;
        const st = salesStats.get(p.id);
        if (!st || !st.lastSoldAt) {
          const ageDays = (nowMs - new Date(p.createdAt).getTime()) / (1000 * 60 * 60 * 24);
          return ageDays >= staleDays || st === undefined;
        }
        const days = (nowMs - st.lastSoldAt.getTime()) / (1000 * 60 * 60 * 24);
        return days >= staleDays;
      })
      .slice(0, 12);
  } else if (isLowStockQuery) {
    intent = 'low_stock';
    selectedProducts = products
      .filter((p) => p.stockStatus === 'low_stock' || p.stockStatus === 'out_of_stock' || p.totalStock <= lowThreshold)
      .sort((a, b) => a.totalStock - b.totalStock)
      .slice(0, 12);
  } else if (isSalesQuery && scored.length === 0) {
    intent = 'sales_summary';
    selectedProducts = [...products]
      .sort((a, b) => (salesStats.get(b.id)?.soldCount ?? 0) - (salesStats.get(a.id)?.soldCount ?? 0))
      .slice(0, 10);
  } else if (scored.length > 0) {
    intent = isLocationQuery ? 'location' : isColorSizeQuery ? 'variant_filter' : isSalesQuery ? 'product_sales' : 'product_lookup';
    selectedProducts = scored.slice(0, 8).map((s) => s.product);
    if (scored.length >= 2 && scored[0].score - scored[1].score < 15 && !isColorSizeQuery) {
      needsClarification = true;
    }
  } else {
    intent = 'general_overview';
    selectedProducts = products.slice(0, 8);
    if (rawTokens.length > 0) needsClarification = true;
  }

  const cards = selectedProducts.map((p) => buildProductCard(p, salesStats, nowMs));

  // Build concise, factual database snapshot for Gemini (ZERO hallucination!)
  const catalogContext = cards
    .map((c) => {
      const branches = c.availableBranches.length > 0
        ? c.availableBranches.slice(0, 10).map((b) => `${b.label} (${b.quantity})`).join(' | ')
        : 'لا توجد فروع متوفرة';
      const salesInfo = user.role === 'admin' || hasEffectivePermission(user, 'canViewLogs')
        ? ` | المبيعات المسجلة: ${c.soldCount ?? 0} قطعة${c.daysSinceLastSale !== null ? ` (آخر بيع قبل ${c.daysSinceLastSale} يوم)` : ' (لا توجد مبيعات مسجلة بعد)'}`
        : '';
      const locInfo = c.locationNote ? ` | الموقع/الملاحظات: ${c.locationNote}` : '';
      return `- ${c.name} [${c.code}] | الفئة: ${c.category || 'غير محدد'} | السعر: ${c.salePrice} | المتوفر الكلي: ${c.totalStock} | الحالة: ${c.stockStatus === 'out_of_stock' ? 'نفد' : c.stockStatus === 'low_stock' ? 'قريب النفاد' : 'متوفر'} | الفروع المتوفرة: ${branches}${salesInfo}${locInfo}`;
    })
    .join('\n');

  const globalSummary = [
    `إجمالي المنتجات في المخزن: ${products.length}`,
    `حد التنبيه لقرب النفاد: ${lowThreshold} قطعة`,
    `عدد أيام اعتبار البضاعة راكدة: ${staleDays} يوم`,
    `إجمالي المنتجات القريبة من النفاد أو النافدة: ${products.filter((p) => p.stockStatus !== 'in_stock').length}`,
  ].join('\n');

  const systemInstruction = [
    `أنت «مساعد المخزن الذكي» لمتجر «${settings.storeName || 'ايليا للالبسة التركية'}».`,
    'تتحدث بلطف واختصار ووضوح وتفهم اللهجة العراقية (شكد، وين، اكو، قرب يخلص، ما انباع، بيجي...) والعربية الفصحى.',
    'قاعدة صارمة جداً: اعتمد فقط على بيانات قاعدة البيانات المرفقة أدناه. لا تختلق أي كمية أو سعر أو لون أو قياس أو موقع غير مذكور نصياً.',
    'إذا لم تجد المنتج أو كان هناك أكثر من منتج محتمل، اذكر ذلك بوضوح واطلب من الموظف اختيار المنتج من البطاقات الظاهرة.',
    'لا تقم بتعديل أو حذف أي مخزون ولا تعد المستخدم بأنك نفذت تعديلاً — أخبره فقط إذا طلب التعديل أن يفتح المنتج وينفذ التعديل يدوياً.',
    'لا تعرض أسعار التكلفة أو الأرباح للموظفين.',
  ].join('\n');

  const recentChat = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'الموظف' : 'المساعد'}: ${m.text.slice(0, 300)}`)
    .join('\n');

  const prompt = [
    `ملخص المخزن الحالي:\n${globalSummary}`,
    `بيانات المنتجات المطابقة من قاعدة البيانات:\n${catalogContext || 'لا توجد نتائج مطابقة.'}`,
    recentChat ? `آخر رسائل المحادثة:\n${recentChat}` : '',
    `سؤال الموظف: ${question.trim()}`,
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
    }),
    TIMEOUT_MS,
    'استغرق المساعد وقتاً طويلاً للرد، يرجى المحاولة مرة أخرى.'
  );

  const reply = interaction.output_text?.trim() ||
    (cards.length > 0
      ? `وجدت ${cards.length} منتجاً مطابقاً في قاعدة البيانات — يمكنك مراجعة التفاصيل من البطاقات أدناه.`
      : 'لم أجد منتجات مطابقة تماماً في قاعدة البيانات حالياً.');

  return {
    reply: readOnlyWarning ? `${readOnlyWarning}\n\n${reply}` : reply,
    matchedProducts: cards,
    needsClarification,
    intent,
    readOnlyWarning,
  };
}
