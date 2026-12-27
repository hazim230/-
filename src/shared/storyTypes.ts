export type StoryFontFamily =
  | 'Cairo'
  | 'Tajawal'
  | 'Aref Ruqaa'
  | 'Amiri'
  | 'Almarai'
  | 'Changa'
  | 'Reem Kufi';

export const STORY_FONTS: Array<{ id: StoryFontFamily; label: string; sample: string }> = [
  { id: 'Aref Ruqaa', label: 'رقعة أنيق', sample: 'ايليا للالبسة' },
  { id: 'Amiri', label: 'أميري فاخر', sample: 'ايليا للالبسة' },
  { id: 'Cairo', label: 'كايرو عصري', sample: 'ايليا للالبسة' },
  { id: 'Tajawal', label: 'تجوال ناعم', sample: 'ايليا للالبسة' },
  { id: 'Almarai', label: 'المراعي مرتب', sample: 'ايليا للالبسة' },
  { id: 'Reem Kufi', label: 'كوفي ريم', sample: 'ايليا للالبسة' },
  { id: 'Changa', label: 'شانغا عريض', sample: 'ايليا للالبسة' },
];

export type StoryTemplateCategory =
  | 'new_arrival'
  | 'price'
  | 'last_pieces'
  | 'available'
  | 'sold_out'
  | 'reviews'
  | 'general'
  | 'custom';

export const STORY_TEMPLATE_CATEGORY_LABELS: Record<StoryTemplateCategory, string> = {
  new_arrival: 'إعلان منتج جديد',
  price: 'قالب السعر',
  last_pieces: 'آخر القطع',
  available: 'المتوفر حالياً',
  sold_out: 'نفاد البضاعة',
  reviews: 'آراء الزبائن',
  general: 'إعلان عام',
  custom: 'قالب مخصص',
};

export type StoryStickerKind =
  | 'hanger'
  | 'dress'
  | 'shirt'
  | 'onesie'
  | 'bow'
  | 'heart'
  | 'hearts_cluster'
  | 'star'
  | 'sparkle_star'
  | 'cloud'
  | 'crown'
  | 'flower'
  | 'ribbon'
  | 'frame_arch'
  | 'dots_pattern';

export const STORY_STICKERS: Array<{ id: StoryStickerKind; label: string }> = [
  { id: 'hanger', label: 'علاقة ملابس' },
  { id: 'dress', label: 'فستان أطفال' },
  { id: 'onesie', label: 'أوفرول بيبي' },
  { id: 'shirt', label: 'بلوزة طفل' },
  { id: 'bow', label: 'فيونكة' },
  { id: 'heart', label: 'قلب' },
  { id: 'hearts_cluster', label: 'قلوب صغيرة' },
  { id: 'star', label: 'نجمة' },
  { id: 'sparkle_star', label: 'بريق نجمة' },
  { id: 'cloud', label: 'غيمة' },
  { id: 'crown', label: 'تاج' },
  { id: 'flower', label: 'زهرة' },
  { id: 'ribbon', label: 'شريط' },
  { id: 'frame_arch', label: 'إطار مقوس' },
  { id: 'dots_pattern', label: 'نقاط ناعمة' },
];

export type StoryElementRole =
  | 'brand_title'
  | 'product_name'
  | 'product_price'
  | 'product_image'
  | 'stock_list'
  | 'badge'
  | 'subtitle'
  | 'footer'
  | 'review_text'
  | 'logo'
  | 'custom';

export interface StoryBackground {
  type: 'solid' | 'gradient';
  color1: string;
  color2: string;
  gradientAngle: number;
  showFrame: boolean;
  frameInset: number;
  frameRadius: number;
  frameColor: string;
  frameWidth: number;
}

export interface StoryImageCrop {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0.1..1
  h: number; // 0.1..1
}

export interface StoryElementBase {
  id: string;
  type: 'text' | 'image' | 'logo' | 'sticker' | 'stock_list';
  label: string;
  x: number; // center X in 1080 space
  y: number; // center Y in 1920 space
  width: number;
  height: number;
  rotation: number; // degrees
  opacity: number; // 0..1
  visible: boolean;
  locked: boolean;
  zIndex: number;
  role?: StoryElementRole;
}

export interface StoryTextElement extends StoryElementBase {
  type: 'text';
  text: string;
  fontFamily: StoryFontFamily;
  fontSize: number;
  fontWeight: '400' | '600' | '700' | '800';
  color: string;
  align: 'center' | 'right' | 'left';
  lineHeight: number;
  bgColor: string | null;
  bgPadding: number;
  bgRadius: number;
  borderColor: string | null;
  borderWidth: number;
  shadow: boolean;
}

export interface StoryStockItem {
  label: string;
  quantity: number;
}

export interface StoryStockListElement extends StoryElementBase {
  type: 'stock_list';
  title: string;
  items: StoryStockItem[];
  showQuantities: boolean;
  fontFamily: StoryFontFamily;
  fontSize: number;
  textColor: string;
  qtyColor: string;
  bgColor: string;
  borderColor: string;
  borderRadius: number;
  maxItems: number;
}

export interface StoryImageElement extends StoryElementBase {
  type: 'image' | 'logo';
  imageId: string | null;
  shape: 'rect' | 'rounded' | 'arch' | 'circle' | 'polaroid';
  borderRadius: number;
  borderColor: string;
  borderWidth: number;
  shadow: boolean;
  crop: StoryImageCrop;
  fit: 'cover' | 'contain';
}

export interface StoryStickerElement extends StoryElementBase {
  type: 'sticker';
  kind: StoryStickerKind;
  color: string;
  secondaryColor: string;
  flipX?: boolean;
}

export type StoryElement =
  | StoryTextElement
  | StoryStockListElement
  | StoryImageElement
  | StoryStickerElement;

export interface StoryDesignDoc {
  version: 1;
  width: 1080;
  height: 1920;
  brandName: string;
  background: StoryBackground;
  elements: StoryElement[];
}

export interface StoryTemplateRecord {
  id: string;
  name: string;
  category: StoryTemplateCategory;
  isBuiltin?: boolean;
  previewImageId: string | null;
  doc: StoryDesignDoc;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoryDesignRecord {
  id: string;
  name: string;
  productId: string | null;
  templateKey: string;
  previewImageId: string | null;
  doc: StoryDesignDoc;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
export const DEFAULT_BRAND_NAME = 'ايليا للالبسة التركية';

export const ILIA_PALETTES: Array<{
  id: string;
  label: string;
  color1: string;
  color2: string;
  frameColor: string;
}> = [
  { id: 'blush_cream', label: 'وردي وكريمي', color1: '#FDF5F2', color2: '#F6DDE3', frameColor: '#D9A7B2' },
  { id: 'warm_beige', label: 'بيج دافئ', color1: '#FCF7F1', color2: '#EDE0D4', frameColor: '#C8A98E' },
  { id: 'soft_rose', label: 'وردي هادئ', color1: '#FCEEF2', color2: '#F2CED8', frameColor: '#C98A9B' },
  { id: 'peach_milk', label: 'خوخي فاتح', color1: '#FFF6EF', color2: '#F5DCD0', frameColor: '#D4A592' },
  { id: 'ivory_gold', label: 'عاجي ناعم', color1: '#FFFDF8', color2: '#F2E7D8', frameColor: '#C9B193' },
  { id: 'mauve_linen', label: 'موف فاتح', color1: '#FAF3F6', color2: '#E9D6DF', frameColor: '#B891A3' },
];

export const ILIA_SWATCHES = [
  '#6B4249', // Deep dusty plum-brown text
  '#4A3336', // Espresso rose text
  '#A65D71', // Elegant rose accent
  '#C98A9B', // Soft dusty pink
  '#E8BCC8', // Baby pink
  '#F6DDE3', // Blush tint
  '#C8A98E', // Warm beige gold
  '#E9D9C9', // Soft sand
  '#FDF5F2', // Warm cream
  '#FFFFFF', // Pure white
  '#3A4A3F', // Soft sage green
  '#14213D', // Classic navy
];
