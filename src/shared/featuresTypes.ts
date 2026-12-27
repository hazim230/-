import type { CustomSpec } from './types.ts';

export type CatalogOutOfStockMode = 'hide' | 'show_sold_out';

export interface CatalogConfig {
  id: string;
  slug: string;
  name: string;
  description: string;
  storeName: string;
  logoImageId: string | null;
  primaryColor: string;
  accentColor: string;
  whatsappPhone: string;
  isActive: boolean;
  outOfStockMode: CatalogOutOfStockMode;
  lastPiecesThreshold: number;
  includeAllProducts: boolean;
  autoIncludeNewProducts: boolean;
  selectedProductIds: string[];
  hiddenProductIds: string[];
  createdByUserId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCatalogVariant {
  id: string;
  name: string;
  pathLabel: string;
  segments: string[];
  imageId: string | null;
  quantity: number;
}

export interface PublicCatalogProduct {
  id: string;
  code: string;
  name: string;
  category: string;
  imageId: string | null;
  galleryImageIds: string[];
  salePrice: number;
  specs: CustomSpec[];
  totalAvailable: number;
  stockBadge: 'in_stock' | 'last_pieces' | 'sold_out';
  availableVariants: PublicCatalogVariant[];
  availableAttributes: string[];
}

export interface PublicCatalogView {
  slug: string;
  name: string;
  description: string;
  storeName: string;
  logoImageId: string | null;
  primaryColor: string;
  accentColor: string;
  whatsappPhone: string;
  currencyLabel: string;
  outOfStockMode: CatalogOutOfStockMode;
  lastPiecesThreshold: number;
  updatedAt: string;
  categories: string[];
  products: PublicCatalogProduct[];
}

export type MarketingPostType =
  | 'instagram_caption'
  | 'story_text'
  | 'product_specs'
  | 'available_ad'
  | 'last_pieces_ad'
  | 'new_arrival_ad'
  | 'whatsapp_message'
  | 'sponsored_ad';

export type MarketingDialect = 'iraqi' | 'fusha';
export type MarketingLength = 'short' | 'medium' | 'detailed';

export const MARKETING_POST_TYPE_LABELS: Record<MarketingPostType, string> = {
  instagram_caption: 'كابشن إنستغرام',
  story_text: 'نص ستوري',
  product_specs: 'مواصفات المنتج مرتبة',
  available_ad: 'إعلان للمنتجات المتوفرة',
  last_pieces_ad: 'إعلان آخر القطع',
  new_arrival_ad: 'إعلان وصول بضاعة جديدة',
  whatsapp_message: 'رسالة واتساب للزبائن',
  sponsored_ad: 'نص للترويج الممول',
};

export interface MarketingPostRecord {
  id: string;
  productId: string;
  productIds: string[];
  postType: MarketingPostType;
  dialect: MarketingDialect;
  length: MarketingLength;
  useEmoji: boolean;
  content: string;
  createdByUserId: number | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantProductCard {
  id: string;
  code: string;
  name: string;
  category: string;
  imageId: string | null;
  salePrice: number;
  totalStock: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  availableBranches: Array<{ label: string; quantity: number }>;
  locationNote: string;
  soldCount?: number;
  daysSinceLastSale?: number | null;
}

export interface AssistantChatResponse {
  reply: string;
  matchedProducts: AssistantProductCard[];
  needsClarification: boolean;
  intent: string;
  readOnlyWarning?: string;
}

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  matchedProducts?: AssistantProductCard[];
  needsClarification?: boolean;
  readOnlyWarning?: string;
  createdAt: string;
}
