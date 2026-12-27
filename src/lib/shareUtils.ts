import {
  buildProductTree,
  flattenTreeWithMeta,
  formatNumber,
  formatPrice,
  mediaUrl,
} from '../shared/treeUtils.ts';
import type { AppSettings, Product } from '../shared/types.ts';

export type StoryTheme = 'beige' | 'navy' | 'purple';

export interface StoryOptions {
  theme: StoryTheme;
  showPrice: boolean;
  showQuantities: boolean;
  showSpecs: boolean;
  showCode: boolean;
  footerNote: string;
}

export function getAvailableLeaves(product: Product) {
  const tree = buildProductTree(product.nodes);
  return flattenTreeWithMeta(tree).filter((n) => n.isLeaf && n.quantity > 0);
}

/**
 * Customer-ready text containing ONLY available branches & quantities (no out-of-stock, no purchase price).
 */
export function buildAvailableText(product: Product, settings: AppSettings): string {
  const lines: string[] = [];
  lines.push(`*${product.name}*`);
  if (product.salePrice > 0) {
    lines.push(`السعر: ${formatPrice(product.salePrice, settings.currencyLabel)}`);
  }

  if (product.nodes.length === 0) {
    if (product.totalStock > 0) {
      lines.push('');
      lines.push(`المتوفر: ${formatNumber(product.totalStock)}`);
    } else {
      lines.push('');
      lines.push('غير متوفر حالياً');
    }
    return lines.join('\n');
  }

  const available = getAvailableLeaves(product);
  lines.push('');
  if (available.length === 0) {
    lines.push('غير متوفر حالياً');
    return lines.join('\n');
  }

  lines.push('المتوفر حالياً:');
  for (const leaf of available) {
    lines.push(`- ${leaf.pathLabel}: ${formatNumber(leaf.quantity)}`);
  }
  return lines.join('\n');
}

/**
 * Customer-ready text with product name, price, and custom specs (never exposes purchase price).
 */
export function buildProductDetailsText(product: Product, settings: AppSettings): string {
  const lines: string[] = [];
  lines.push(`*${product.name}*`);
  if (product.category.trim()) {
    lines.push(`التصنيف: ${product.category.trim()}`);
  }
  if (product.salePrice > 0) {
    lines.push(`السعر: ${formatPrice(product.salePrice, settings.currencyLabel)}`);
  }

  const validSpecs = product.specs.filter((s) => s.key.trim() || s.value.trim());
  if (validSpecs.length > 0) {
    lines.push('');
    lines.push('المواصفات:');
    for (const s of validSpecs) {
      lines.push(s.key && s.value ? `- ${s.key}: ${s.value}` : `- ${s.key || s.value}`);
    }
  }

  if (product.notes.trim()) {
    lines.push('');
    lines.push(product.notes.trim());
  }

  return lines.join('\n');
}

/**
 * Reliable clipboard copy across desktop, mobile browsers, and iframes.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 1080 x 1920 Vertical Story Image Generator (HTML5 Canvas)
// ---------------------------------------------------------------------------

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  // Handle ellipsis if truncated
  const usedWords = lines.join(' ').split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1]}…`;
  }
  return lines;
}

async function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const STORY_THEMES: Record<
  StoryTheme,
  {
    bgTop: string;
    bgBottom: string;
    card: string;
    cardBorder: string;
    textPrimary: string;
    textMuted: string;
    accent: string;
    accentSoft: string;
    accentText: string;
    qtyBg: string;
    qtyText: string;
  }
> = {
  beige: {
    bgTop: '#F8F5F0',
    bgBottom: '#EDE6DB',
    card: '#FFFFFF',
    cardBorder: 'rgba(20, 33, 61, 0.09)',
    textPrimary: '#14213D',
    textMuted: 'rgba(20, 33, 61, 0.62)',
    accent: '#6D28D9',
    accentSoft: '#F3EEFF',
    accentText: '#6D28D9',
    qtyBg: '#ECFDF5',
    qtyText: '#15803D',
  },
  navy: {
    bgTop: '#14213D',
    bgBottom: '#0B1325',
    card: 'rgba(255, 255, 255, 0.08)',
    cardBorder: 'rgba(255, 255, 255, 0.14)',
    textPrimary: '#FFFFFF',
    textMuted: 'rgba(255, 255, 255, 0.72)',
    accent: '#A78BFA',
    accentSoft: 'rgba(167, 139, 250, 0.2)',
    accentText: '#DDD6FE',
    qtyBg: 'rgba(16, 185, 129, 0.2)',
    qtyText: '#6EE7B7',
  },
  purple: {
    bgTop: '#4C1D95',
    bgBottom: '#1E1B4B',
    card: 'rgba(255, 255, 255, 0.1)',
    cardBorder: 'rgba(255, 255, 255, 0.16)',
    textPrimary: '#FFFFFF',
    textMuted: 'rgba(255, 255, 255, 0.78)',
    accent: '#C4B5FD',
    accentSoft: 'rgba(255, 255, 255, 0.16)',
    accentText: '#FFFFFF',
    qtyBg: 'rgba(52, 211, 153, 0.22)',
    qtyText: '#A7F3D0',
  },
};

export async function renderStoryCanvas(
  canvas: HTMLCanvasElement,
  product: Product,
  settings: AppSettings,
  options: StoryOptions
): Promise<void> {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const t = STORY_THEMES[options.theme];
  ctx.direction = 'rtl';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, t.bgTop);
  grad.addColorStop(1, t.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative ambient circles (very clean, non-cluttered)
  ctx.save();
  ctx.fillStyle = t.accentSoft;
  ctx.globalAlpha = options.theme === 'beige' ? 0.5 : 0.22;
  ctx.beginPath();
  ctx.arc(W - 90, 140, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(110, H - 150, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const padX = 76;
  const contentW = W - padX * 2;
  let y = 78;

  // Store Name Header
  ctx.textAlign = 'center';
  ctx.fillStyle = t.accentText;
  ctx.font = '700 40px "Cairo", "Tajawal", sans-serif';
  ctx.fillText(settings.storeName || 'مخزني', W / 2, y + 36);
  y += 66;

  // Subtle divider line
  ctx.fillStyle = t.cardBorder;
  ctx.fillRect(W / 2 - 90, y, 180, 3);
  y += 38;

  // Product Image Frame
  const imgUrl = mediaUrl(product.imageId);
  const imgEl = imgUrl ? await loadImage(imgUrl) : null;
  const imgH = imgEl ? 640 : 280;
  const imgX = padX;
  const imgY = y;

  ctx.save();
  roundRectPath(ctx, imgX, imgY, contentW, imgH, 40);
  ctx.fillStyle = t.card;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.cardBorder;
  ctx.stroke();
  ctx.clip();

  if (imgEl) {
    // Cover-fit image cleanly inside rounded container
    const scale = Math.max(contentW / imgEl.width, imgH / imgEl.height);
    const dw = imgEl.width * scale;
    const dh = imgEl.height * scale;
    ctx.drawImage(imgEl, imgX + (contentW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
  } else {
    // Clean minimal box glyph fallback
    ctx.fillStyle = t.accentSoft;
    ctx.fillRect(imgX, imgY, contentW, imgH);
    ctx.fillStyle = t.accentText;
    ctx.font = '700 54px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(product.category || product.name, W / 2, imgY + imgH / 2 + 18);
  }
  ctx.restore();
  y += imgH + 46;

  // Product Name
  ctx.textAlign = 'center';
  ctx.fillStyle = t.textPrimary;
  ctx.font = '800 58px "Cairo", "Tajawal", sans-serif';
  const nameLines = wrapTextLines(ctx, product.name, contentW - 20, 2);
  for (const line of nameLines) {
    ctx.fillText(line, W / 2, y + 48);
    y += 72;
  }

  // Optional Code / Category line
  const metaParts: string[] = [];
  if (product.category.trim()) metaParts.push(product.category.trim());
  if (options.showCode && product.code.trim()) metaParts.push(product.code.trim());
  if (metaParts.length > 0) {
    ctx.fillStyle = t.textMuted;
    ctx.font = '600 28px "Tajawal", "Cairo", sans-serif';
    ctx.fillText(metaParts.join('  ·  '), W / 2, y + 22);
    y += 46;
  }

  // Price Badge
  if (options.showPrice && product.salePrice > 0) {
    y += 14;
    const priceText = formatPrice(product.salePrice, settings.currencyLabel);
    ctx.font = '800 46px "Cairo", "IBM Plex Mono", sans-serif';
    const textW = ctx.measureText(priceText).width;
    const pillW = Math.min(contentW, textW + 96);
    const pillH = 82;
    const pillX = (W - pillW) / 2;

    roundRectPath(ctx, pillX, y, pillW, pillH, 26);
    ctx.fillStyle = t.accent;
    ctx.fill();
    ctx.fillStyle = options.theme === 'beige' ? '#FFFFFF' : '#0F172A';
    ctx.textAlign = 'center';
    ctx.fillText(priceText, W / 2, y + 56);
    y += pillH + 34;
  } else {
    y += 22;
  }

  // Custom Specs (if toggled and exist)
  const validSpecs = options.showSpecs
    ? product.specs.filter((s) => s.key.trim() || s.value.trim()).slice(0, 4)
    : [];
  if (validSpecs.length > 0) {
    ctx.fillStyle = t.textMuted;
    ctx.font = '600 28px "Tajawal", "Cairo", sans-serif';
    const specLine = validSpecs
      .map((s) => (s.key && s.value ? `${s.key}: ${s.value}` : s.key || s.value))
      .join('   ·   ');
    const wrappedSpecs = wrapTextLines(ctx, specLine, contentW - 20, 2);
    for (const line of wrappedSpecs) {
      ctx.fillText(line, W / 2, y + 24);
      y += 40;
    }
    y += 18;
  }

  // Available Branches Card
  const available = getAvailableLeaves(product);
  const footerReserve = 120;
  const availHeight = H - y - footerReserve;

  if (availHeight > 140) {
    roundRectPath(ctx, padX, y, contentW, availHeight, 36);
    ctx.fillStyle = t.card;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = t.cardBorder;
    ctx.stroke();

    const innerPad = 40;
    let cy = y + innerPad;

    ctx.textAlign = 'right';
    ctx.fillStyle = t.textPrimary;
    ctx.font = '700 34px "Cairo", "Tajawal", sans-serif';
    ctx.fillText('المتوفر حالياً', W - padX - innerPad, cy + 28);

    if (product.nodes.length === 0) {
      cy += 76;
      const qtyText = product.totalStock > 0 ? formatNumber(product.totalStock) : 'غير متوفر حالياً';
      ctx.textAlign = 'center';
      ctx.fillStyle = product.totalStock > 0 ? t.qtyText : '#EF4444';
      ctx.font = '800 54px "Cairo", "Tajawal", sans-serif';
      ctx.fillText(qtyText, W / 2, y + availHeight / 2 + 24);
    } else if (available.length === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = t.textMuted;
      ctx.font = '700 38px "Cairo", "Tajawal", sans-serif';
      ctx.fillText('نفدت الكمية حالياً', W / 2, y + availHeight / 2 + 24);
    } else {
      cy += 58;
      // Thin divider
      ctx.fillStyle = t.cardBorder;
      ctx.fillRect(padX + innerPad, cy, contentW - innerPad * 2, 2);
      cy += 24;

      const listAreaH = y + availHeight - innerPad - cy;
      const rowH = available.length > 8 ? 58 : 74;
      const maxRows = Math.max(1, Math.floor(listAreaH / rowH));
      const visible = available.slice(0, maxRows);
      const remaining = available.length - visible.length;

      for (let i = 0; i < visible.length; i += 1) {
        const leaf = visible[i];
        const rowY = cy + i * rowH;

        // Subtle zebra row tint
        if (i % 2 === 0) {
          roundRectPath(ctx, padX + innerPad - 10, rowY, contentW - (innerPad - 10) * 2, rowH - 8, 16);
          ctx.fillStyle = options.theme === 'beige' ? '#FAF8F5' : 'rgba(255,255,255,0.05)';
          ctx.fill();
        }

        // Branch Name (right-aligned)
        const maxLabelW = options.showQuantities ? contentW - innerPad * 2 - 140 : contentW - innerPad * 2 - 20;
        ctx.textAlign = 'right';
        ctx.fillStyle = t.textPrimary;
        ctx.font = `700 ${available.length > 8 ? 27 : 31}px "Tajawal", "Cairo", sans-serif`;
        const label = wrapTextLines(ctx, leaf.pathLabel, maxLabelW, 1)[0] || leaf.name;
        ctx.fillText(label, W - padX - innerPad - 6, rowY + rowH / 2 + 6);

        // Quantity Pill (left-aligned)
        if (options.showQuantities) {
          const qStr = formatNumber(leaf.quantity);
          ctx.font = `800 ${available.length > 8 ? 26 : 30}px "IBM Plex Mono", "Cairo", sans-serif`;
          const qw = Math.max(76, ctx.measureText(qStr).width + 36);
          const qh = rowH - 24;
          const qx = padX + innerPad;
          const qy = rowY + (rowH - 8 - qh) / 2;

          roundRectPath(ctx, qx, qy, qw, qh, 14);
          ctx.fillStyle = t.qtyBg;
          ctx.fill();
          ctx.fillStyle = t.qtyText;
          ctx.textAlign = 'center';
          ctx.fillText(qStr, qx + qw / 2, qy + qh / 2 + 9);
        }
      }

      if (remaining > 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = t.accentText;
        ctx.font = '700 26px "Tajawal", "Cairo", sans-serif';
        ctx.fillText(`+ ${remaining} خيارات أخرى متوفرة`, W / 2, y + availHeight - 24);
      }
    }
  }

  // Bottom Footer Note
  ctx.textAlign = 'center';
  ctx.fillStyle = t.textMuted;
  ctx.font = '600 28px "Tajawal", "Cairo", sans-serif';
  const footText = options.footerNote.trim() || 'للطلب والاستفسار تواصل معنا';
  ctx.fillText(footText, W / 2, H - 56);
}
