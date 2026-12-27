export interface CartItem {
  key: string; // `${productId}::${nodeId ?? 'BASE'}`
  productId: string;
  nodeId: string | null;
  productName: string;
  productCode: string;
  branchPath: string;
  unitPrice: number;
  quantity: number;
  imageId: string | null;
}

export interface CustomerInfo {
  name: string;
  phone: string;
  phone2?: string;
  governorate: string;
  area?: string;
  address: string;
  notes: string;
}

export type PaymentMethod = 'cod' | 'zaincash' | 'card' | 'transfer';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: 'الدفع عند الاستلام',
  zaincash: 'زين كاش',
  card: 'بطاقة إلكترونية (كي كارد / ماستر)',
  transfer: 'تحويل بنكي',
};

export const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'cod', label: 'الدفع عند الاستلام' },
  { value: 'zaincash', label: 'زين كاش' },
  { value: 'card', label: 'بطاقة إلكترونية' },
  { value: 'transfer', label: 'تحويل بنكي' },
];

export function normalizePaymentMethod(val: unknown): PaymentMethod {
  if (val === 'zaincash' || val === 'card' || val === 'transfer' || val === 'cod') {
    return val;
  }
  return 'cod';
}

export function formatPaymentMethodLabel(method: PaymentMethod | string | null | undefined): string {
  return PAYMENT_METHOD_LABELS[normalizePaymentMethod(method)];
}

export interface OrderItemSnapshot {
  productId: string;
  nodeId: string | null;
  productName: string;
  productCode: string;
  branchPath: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  imageId: string | null;
}

export type OrderStatus = 'confirmed' | 'cancelled';

export type OrderSource =
  | 'instagram'
  | 'whatsapp'
  | 'facebook'
  | 'website'
  | 'tiktok'
  | 'direct'
  | 'other';

export const ORDER_SOURCE_VALUES: OrderSource[] = [
  'instagram',
  'whatsapp',
  'facebook',
  'website',
  'tiktok',
  'direct',
  'other',
];

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  instagram: 'إنستغرام',
  whatsapp: 'واتساب',
  facebook: 'فيسبوك',
  website: 'الموقع الإلكتروني',
  tiktok: 'تيك توك',
  direct: 'زبون مباشر',
  other: 'مصدر آخر',
};

export const ORDER_SOURCE_OPTIONS: Array<{ value: OrderSource; label: string }> = [
  { value: 'instagram', label: 'إنستغرام' },
  { value: 'whatsapp', label: 'واتساب' },
  { value: 'facebook', label: 'فيسبوك' },
  { value: 'website', label: 'الموقع الإلكتروني' },
  { value: 'tiktok', label: 'تيك توك' },
  { value: 'direct', label: 'زبون مباشر' },
  { value: 'other', label: 'مصدر آخر' },
];

export function normalizeOrderSource(val: unknown): OrderSource {
  if (typeof val === 'string' && (ORDER_SOURCE_VALUES as string[]).includes(val)) {
    return val as OrderSource;
  }
  return 'direct';
}

export function formatOrderSourceLabel(
  source: OrderSource | string | null | undefined,
  otherText?: string | null
): string {
  const normalized = normalizeOrderSource(source);
  if (normalized === 'other') {
    const trimmed = (otherText || '').trim();
    return trimmed ? trimmed : 'مصدر آخر';
  }
  return ORDER_SOURCE_LABELS[normalized];
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  orderSource: OrderSource;
  orderSourceOther: string;
  customerName: string;
  customerPhone: string;
  customerPhone2: string;
  governorate: string;
  area: string;
  address: string;
  notes: string;
  items: OrderItemSnapshot[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  stockDeducted: boolean;
  stockRestoredAt: string | null;
  createdByUserId: number | null;
  createdByName: string;
  createdByEmail: string;
  cancelledByName: string | null;
  cancelledAt: string | null;
  conversationId?: string | null;
  createdAt: string;
}

export interface CustomerLookupResult {
  customerName: string;
  customerPhone: string;
  customerPhone2: string;
  governorate: string;
  area: string;
  address: string;
  orderSource: OrderSource;
  orderSourceOther: string;
  orderCount: number;
  lastOrderNumber: string;
  lastOrderAt: string;
}

export interface ParsedAiItem {
  productName: string;
  branchName: string;
  quantity: number;
  matchedProductId: string | null;
  matchedNodeId: string | null;
  matchedProductName: string | null;
  matchedBranchPath: string | null;
  matchedUnitPrice: number | null;
  matchedImageId: string | null;
  matchedAvailableQty: number | null;
}

export interface AiParsedOrderResult {
  customerName: string;
  phone: string;
  phone2: string;
  governorate: string;
  area: string;
  address: string;
  requestedColor: string;
  requestedSize: string;
  notes: string;
  warnings: string[];
  items: ParsedAiItem[];
}

export const DEFAULT_DELIVERY_FEE_IQD = 5000;

export function makeCartKey(productId: string, nodeId: string | null): string {
  return `${productId}::${nodeId ?? 'BASE'}`;
}

export function formatIqd(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${safe.toLocaleString('en-US')} دينار`;
}

export function formatNumberIqd(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toLocaleString('en-US');
}

function formatArabicPieceCount(qty: number): string {
  if (qty <= 1) return '';
  if (qty === 2) return 'قطعتين';
  if (qty >= 3 && qty <= 10) return `${qty} قطع`;
  return `${qty} قطعة`;
}

export function buildCustomerInfoText(customer: CustomerInfo): string {
  const lines: string[] = [];
  const name = (customer.name || '').trim();
  const phone = (customer.phone || '').trim();
  const phone2 = (customer.phone2 || '').trim();
  const gov = (customer.governorate || '').trim();
  const area = (customer.area || '').trim();
  const addr = (customer.address || '').trim();
  const addressParts: string[] = [];
  if (gov) addressParts.push(gov);
  if (area && !addressParts.some((p) => p.includes(area))) addressParts.push(area);
  if (addr && !addressParts.some((p) => p.includes(addr))) addressParts.push(addr);

  if (name) lines.push(`الاسم: ${name}`);
  if (phone) lines.push(`الرقم: ${phone}`);
  if (phone2) lines.push(`رقم إضافي: ${phone2}`);
  if (addressParts.length > 0) lines.push(`العنوان: ${addressParts.join(' - ')}`);
  return lines.join('\n');
}

export function buildOrderMessageText(params: {
  orderNumber?: string | null;
  orderSource?: OrderSource | string | null;
  orderSourceOther?: string | null;
  discount?: number;
  paymentMethod?: PaymentMethod | string | null;
  items: Array<{
    productName: string;
    branchPath: string;
    quantity: number;
    unitPrice: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  customer: CustomerInfo;
}): string {
  const orderNo = (params.orderNumber || '').trim();
  const lines: string[] = [
    orderNo ? `طلب جديد — رقم الطلب: ${orderNo}` : 'طلب جديد',
  ];

  if (params.items.length === 0) {
    lines.push('—');
  } else {
    for (const item of params.items) {
      const parts: string[] = [item.productName.trim()];
      const rawBranch = item.branchPath.trim();
      if (rawBranch && rawBranch !== 'المنتج الرئيسي') {
        const segments = rawBranch
          .split(/\s*(?:←|\/|–|>)\s*/)
          .map((s) => s.trim())
          .filter(Boolean);
        parts.push(...segments);
      }
      const qtyLabel = formatArabicPieceCount(Math.floor(Number(item.quantity) || 1));
      if (qtyLabel) parts.push(qtyLabel);
      lines.push(parts.join(' | '));
    }
  }

  const discountVal = Math.max(0, Math.round(Number(params.discount) || 0));
  if (discountVal > 0) {
    lines.push(`الخصم: ${formatIqd(discountVal)}`);
  }
  lines.push(`المبلغ النهائي مع التوصيل: ${formatIqd(params.totalAmount)}`);

  const name = (params.customer.name || '').trim();
  const phone = (params.customer.phone || '').trim();
  const phone2 = (params.customer.phone2 || '').trim();
  const gov = (params.customer.governorate || '').trim();
  const area = (params.customer.area || '').trim();
  const addr = (params.customer.address || '').trim();
  const addressParts: string[] = [];
  if (gov) addressParts.push(gov);
  if (area && !addr.includes(area)) addressParts.push(area);
  if (addr) {
    if (addressParts.length > 0 && addr.includes(gov)) {
      addressParts.length = 0;
      if (area && !addr.includes(area)) addressParts.push(area);
      addressParts.push(addr);
    } else {
      addressParts.push(addr);
    }
  }
  const fullAddress = addressParts.join(' - ');
  const notes = (params.customer.notes || '').trim();

  if (name) lines.push(`الاسم: ${name}`);
  if (phone) lines.push(`الرقم: ${phone}`);
  if (phone2) lines.push(`رقم إضافي: ${phone2}`);
  if (fullAddress) lines.push(`العنوان: ${fullAddress}`);
  if (params.paymentMethod && params.paymentMethod !== 'cod') {
    lines.push(`طريقة الدفع: ${PAYMENT_METHOD_LABELS[normalizePaymentMethod(params.paymentMethod)]}`);
  }
  if (params.orderSource) {
    lines.push(`مصدر الطلب: ${formatOrderSourceLabel(params.orderSource, params.orderSourceOther)}`);
  }
  if (notes) lines.push(`ملاحظات: ${notes}`);

  return lines.join('\n');
}
