import { formatNumber, mediaUrl } from '../shared/treeUtils.ts';
import {
  STORY_HEIGHT,
  STORY_WIDTH,
  type StoryBackground,
  type StoryDesignDoc,
  type StoryElement,
  type StoryFontFamily,
  type StoryImageElement,
  type StoryStickerElement,
  type StoryStickerKind,
  type StoryStockListElement,
  type StoryTextElement,
} from '../shared/storyTypes.ts';

const imageCache = new Map<string, HTMLImageElement>();
const imagePending = new Map<string, Promise<HTMLImageElement | null>>();
const loadedFonts = new Set<string>();

export function getCachedImage(imageId: string | null): HTMLImageElement | null {
  if (!imageId) return null;
  const img = imageCache.get(imageId);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

export function loadStoryImage(imageId: string | null): Promise<HTMLImageElement | null> {
  if (!imageId) return Promise.resolve(null);
  const existing = imageCache.get(imageId);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  const pending = imagePending.get(imageId);
  if (pending) return pending;

  const src = mediaUrl(imageId);
  if (!src) return Promise.resolve(null);

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(imageId, img);
      imagePending.delete(imageId);
      resolve(img);
    };
    img.onerror = () => {
      imagePending.delete(imageId);
      resolve(null);
    };
    img.src = src;
  });
  imagePending.set(imageId, p);
  return p;
}

export async function preloadStoryFonts(doc: StoryDesignDoc): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const needed = new Set<StoryFontFamily>();
  for (const el of doc.elements) {
    if (el.type === 'text' || el.type === 'stock_list') {
      needed.add(el.fontFamily);
    }
  }
  const tasks: Array<Promise<unknown>> = [];
  for (const fam of needed) {
    const key = fam;
    if (loadedFonts.has(key)) continue;
    tasks.push(
      Promise.allSettled([
        document.fonts.load(`400 40px "${fam}"`),
        document.fonts.load(`600 40px "${fam}"`),
        document.fonts.load(`700 40px "${fam}"`),
        document.fonts.load(`800 40px "${fam}"`),
      ]).then(() => {
        loadedFonts.add(key);
      })
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
  await document.fonts.ready;
}

export async function preloadDocAssets(doc: StoryDesignDoc): Promise<void> {
  const imageIds = new Set<string>();
  for (const el of doc.elements) {
    if ((el.type === 'image' || el.type === 'logo') && el.imageId) {
      imageIds.add(el.imageId);
    }
  }
  await Promise.all([
    preloadStoryFonts(doc),
    ...Array.from(imageIds).map((id) => loadStoryImage(id)),
  ]);
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function archPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const radius = Math.min(w / 2, h * 0.65);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.arc(x + w / 2, y + radius, radius, Math.PI, 0, false);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function drawBackground(ctx: CanvasRenderingContext2D, bg: StoryBackground): void {
  if (bg.type === 'gradient') {
    const rad = ((bg.gradientAngle - 90) * Math.PI) / 180;
    const cx = STORY_WIDTH / 2;
    const cy = STORY_HEIGHT / 2;
    const len = Math.max(STORY_WIDTH, STORY_HEIGHT) * 0.72;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * len,
      cy - Math.sin(rad) * len,
      cx + Math.cos(rad) * len,
      cy + Math.sin(rad) * len
    );
    grad.addColorStop(0, bg.color1);
    grad.addColorStop(1, bg.color2);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = bg.color1;
  }
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  // Subtle soft bokeh dots for warm boutique feel
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.arc(130, 260, 170, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(960, 1620, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (bg.showFrame && bg.frameWidth > 0) {
    const inset = bg.frameInset;
    ctx.save();
    roundedRectPath(
      ctx,
      inset,
      inset,
      STORY_WIDTH - inset * 2,
      STORY_HEIGHT - inset * 2,
      bg.frameRadius
    );
    ctx.strokeStyle = bg.frameColor;
    ctx.lineWidth = bg.frameWidth;
    ctx.stroke();
    ctx.restore();
  }
}

function wrapArabicLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawTextElement(ctx: CanvasRenderingContext2D, el: StoryTextElement): void {
  const halfW = el.width / 2;
  const halfH = el.height / 2;

  ctx.save();
  if (el.bgColor) {
    if (el.shadow) {
      ctx.shadowColor = 'rgba(107, 66, 73, 0.14)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
    }
    roundedRectPath(ctx, -halfW, -halfH, el.width, el.height, el.bgRadius);
    ctx.fillStyle = el.bgColor;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    if (el.borderColor && el.borderWidth > 0) {
      ctx.strokeStyle = el.borderColor;
      ctx.lineWidth = el.borderWidth;
      ctx.stroke();
    }
  }

  ctx.font = `${el.fontWeight} ${el.fontSize}px "${el.fontFamily}", "Cairo", sans-serif`;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';
  ctx.textAlign = el.align;
  ctx.fillStyle = el.color;

  if (!el.bgColor && el.shadow) {
    ctx.shadowColor = 'rgba(107, 66, 73, 0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
  }

  const maxTextW = Math.max(40, el.width - (el.bgColor ? el.bgPadding * 2 : 16));
  const lines = wrapArabicLines(ctx, el.text, maxTextW);
  const lineH = el.fontSize * el.lineHeight;
  const totalH = lines.length * lineH;
  const startY = -totalH / 2 + lineH / 2;

  const xOffset =
    el.align === 'center'
      ? 0
      : el.align === 'right'
        ? halfW - (el.bgColor ? el.bgPadding : 8)
        : -halfW + (el.bgColor ? el.bgPadding : 8);

  lines.forEach((line, idx) => {
    ctx.fillText(line, xOffset, startY + idx * lineH, maxTextW);
  });
  ctx.restore();
}

function drawStockListElement(ctx: CanvasRenderingContext2D, el: StoryStockListElement): void {
  const halfW = el.width / 2;
  const halfH = el.height / 2;

  ctx.save();
  ctx.shadowColor = 'rgba(107, 66, 73, 0.10)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  roundedRectPath(ctx, -halfW, -halfH, el.width, el.height, el.borderRadius);
  ctx.fillStyle = el.bgColor;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = el.borderColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  const padX = 34;
  const padTop = 30;
  let cursorY = -halfH + padTop;

  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';

  // Header
  if (el.title.trim()) {
    ctx.font = `700 ${Math.round(el.fontSize * 1.1)}px "${el.fontFamily}", "Cairo", sans-serif`;
    ctx.fillStyle = el.qtyColor;
    ctx.textAlign = 'center';
    ctx.fillText(el.title, 0, cursorY + el.fontSize * 0.6, el.width - padX * 2);
    cursorY += el.fontSize * 1.55;

    ctx.strokeStyle = el.borderColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-halfW + padX, cursorY);
    ctx.lineTo(halfW - padX, cursorY);
    ctx.stroke();
    cursorY += 16;
  }

  const visibleItems = el.items.slice(0, el.maxItems);
  if (visibleItems.length === 0) {
    ctx.font = `600 ${el.fontSize}px "${el.fontFamily}", "Cairo", sans-serif`;
    ctx.fillStyle = el.textColor;
    ctx.globalAlpha = 0.65;
    ctx.textAlign = 'center';
    ctx.fillText('لا توجد فروع متوفرة حالياً', 0, Math.max(cursorY + 30, 0));
    ctx.restore();
    return;
  }

  const availableH = Math.max(40, halfH - 24 - cursorY);
  const rowH = Math.min(el.fontSize * 1.85, availableH / visibleItems.length);
  const fontSize = Math.max(18, Math.min(el.fontSize, Math.floor(rowH * 0.62)));

  visibleItems.forEach((item, idx) => {
    const rowY = cursorY + idx * rowH + rowH / 2;

    if (idx > 0) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = el.borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-halfW + padX, rowY - rowH / 2);
      ctx.lineTo(halfW - padX, rowY - rowH / 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.font = `600 ${fontSize}px "${el.fontFamily}", "Cairo", sans-serif`;
    ctx.fillStyle = el.textColor;
    ctx.textAlign = 'right';
    const labelMaxW = el.showQuantities ? el.width - padX * 2 - 120 : el.width - padX * 2;
    ctx.fillText(item.label, halfW - padX, rowY, labelMaxW);

    if (el.showQuantities) {
      ctx.font = `800 ${fontSize}px "${el.fontFamily}", "Cairo", sans-serif`;
      ctx.fillStyle = el.qtyColor;
      ctx.textAlign = 'left';
      ctx.fillText(`${formatNumber(item.quantity)} ق`, -halfW + padX, rowY);
    }
  });

  if (el.items.length > el.maxItems) {
    ctx.font = `600 ${Math.max(18, fontSize - 6)}px "${el.fontFamily}", "Cairo", sans-serif`;
    ctx.fillStyle = el.qtyColor;
    ctx.textAlign = 'center';
    ctx.fillText(`+ ${el.items.length - el.maxItems} فروع أخرى`, 0, halfH - 22);
  }

  ctx.restore();
}

function drawImageElement(ctx: CanvasRenderingContext2D, el: StoryImageElement): void {
  const halfW = el.width / 2;
  const halfH = el.height / 2;
  const isPolaroid = el.shape === 'polaroid';
  const framePad = isPolaroid ? 22 : 0;
  const bottomExtra = isPolaroid ? 66 : 0;

  ctx.save();

  const applyClip = (x: number, y: number, w: number, h: number, r: number) => {
    if (el.shape === 'circle') {
      const rad = Math.min(w, h) / 2;
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, rad, 0, Math.PI * 2);
      ctx.closePath();
    } else if (el.shape === 'arch') {
      archPath(ctx, x, y, w, h);
    } else if (el.shape === 'rect') {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
    } else {
      roundedRectPath(ctx, x, y, w, h, r);
    }
  };

  if (el.shadow) {
    ctx.save();
    ctx.shadowColor = 'rgba(107, 66, 73, 0.22)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 14;
    if (isPolaroid) {
      roundedRectPath(ctx, -halfW, -halfH, el.width, el.height, 18);
    } else {
      applyClip(-halfW, -halfH, el.width, el.height, el.borderRadius);
    }
    ctx.fillStyle = isPolaroid ? '#FFFFFF' : el.borderColor || '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }

  if (isPolaroid) {
    roundedRectPath(ctx, -halfW, -halfH, el.width, el.height, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    if (el.borderWidth > 0) {
      ctx.strokeStyle = el.borderColor;
      ctx.lineWidth = el.borderWidth;
      ctx.stroke();
    }
  }

  const imgX = -halfW + framePad;
  const imgY = -halfH + framePad;
  const imgW = Math.max(20, el.width - framePad * 2);
  const imgH = Math.max(20, el.height - framePad - bottomExtra);

  ctx.save();
  if (isPolaroid) {
    roundedRectPath(ctx, imgX, imgY, imgW, imgH, 10);
  } else {
    applyClip(imgX, imgY, imgW, imgH, el.borderRadius);
  }
  ctx.clip();

  const img = getCachedImage(el.imageId);
  if (img) {
    const cx = Math.max(0, Math.min(0.95, el.crop?.x ?? 0));
    const cy = Math.max(0, Math.min(0.95, el.crop?.y ?? 0));
    const cw = Math.max(0.05, Math.min(1 - cx, el.crop?.w ?? 1));
    const ch = Math.max(0.05, Math.min(1 - cy, el.crop?.h ?? 1));
    const sx = img.naturalWidth * cx;
    const sy = img.naturalHeight * cy;
    const sw = img.naturalWidth * cw;
    const sh = img.naturalHeight * ch;

    const srcRatio = sw / sh;
    const dstRatio = imgW / imgH;

    let drawW = imgW;
    let drawH = imgH;
    let drawX = imgX;
    let drawY = imgY;

    if (el.fit === 'cover') {
      if (srcRatio > dstRatio) {
        drawW = imgH * srcRatio;
        drawX = imgX - (drawW - imgW) / 2;
      } else {
        drawH = imgW / srcRatio;
        drawY = imgY - (drawH - imgH) / 2;
      }
    } else {
      ctx.fillStyle = '#FDF5F2';
      ctx.fillRect(imgX, imgY, imgW, imgH);
      if (srcRatio > dstRatio) {
        drawH = imgW / srcRatio;
        drawY = imgY + (imgH - drawH) / 2;
      } else {
        drawW = imgH * srcRatio;
        drawX = imgX + (imgW - drawW) / 2;
      }
    }

    ctx.drawImage(img, sx, sy, sw, sh, drawX, drawY, drawW, drawH);
  } else {
    // Elegant placeholder when no photo uploaded yet
    ctx.fillStyle = '#F7E7EC';
    ctx.fillRect(imgX, imgY, imgW, imgH);
    ctx.strokeStyle = '#C98A9B';
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 10]);
    ctx.strokeRect(imgX + 18, imgY + 18, imgW - 36, imgH - 36);
    ctx.setLineDash([]);
    ctx.fillStyle = '#8F5867';
    ctx.font = '700 30px "Cairo", sans-serif';
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(el.type === 'logo' ? 'أضيفي الشعار' : 'أضيفي صورة المنتج', imgX + imgW / 2, imgY + imgH / 2);
  }
  ctx.restore();

  if (!isPolaroid && el.borderWidth > 0) {
    applyClip(-halfW, -halfH, el.width, el.height, el.borderRadius);
    ctx.strokeStyle = el.borderColor;
    ctx.lineWidth = el.borderWidth;
    ctx.stroke();
  }

  ctx.restore();
}

export function drawStickerVector(
  ctx: CanvasRenderingContext2D,
  kind: StoryStickerKind,
  w: number,
  h: number,
  color: string,
  secondary: string,
  flipX = false
): void {
  ctx.save();
  if (flipX) ctx.scale(-1, 1);
  // Normalize drawing space to -50..50
  const sx = w / 100;
  const sy = h / 100;
  ctx.scale(sx, sy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (kind) {
    case 'hanger': {
      // Cute wooden/rose kids clothes hanger
      ctx.strokeStyle = color;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.arc(0, -24, 11, Math.PI * 0.9, -Math.PI * 0.15, false);
      ctx.quadraticCurveTo(6, -12, 0, -8);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.quadraticCurveTo(-24, 8, -44, 24);
      ctx.quadraticCurveTo(-48, 30, -40, 32);
      ctx.lineTo(40, 32);
      ctx.quadraticCurveTo(48, 30, 44, 24);
      ctx.quadraticCurveTo(24, 8, 0, -8);
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();
      ctx.stroke();

      // Tiny bow at hanger neck
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(-6, -4, 6, 3.5, -0.35, 0, Math.PI * 2);
      ctx.ellipse(6, -4, 6, 3.5, 0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'dress': {
      // Adorable kids party dress silhouette
      ctx.fillStyle = color;
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 4;

      ctx.beginPath();
      ctx.moveTo(-18, -40);
      ctx.quadraticCurveTo(0, -28, 18, -40);
      ctx.lineTo(24, -34);
      ctx.lineTo(14, -8);
      ctx.quadraticCurveTo(38, 16, 42, 42);
      ctx.quadraticCurveTo(0, 50, -42, 42);
      ctx.quadraticCurveTo(-38, 16, -14, -8);
      ctx.lineTo(-24, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Waist ribbon
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-15, -7);
      ctx.quadraticCurveTo(0, -3, 15, -7);
      ctx.stroke();

      // Small bow
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.ellipse(-5, -6, 5, 3, -0.3, 0, Math.PI * 2);
      ctx.ellipse(5, -6, 5, 3, 0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'onesie': {
      // Cute baby romper / onesie
      ctx.fillStyle = color;
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-16, -40);
      ctx.quadraticCurveTo(0, -28, 16, -40);
      ctx.lineTo(42, -26);
      ctx.lineTo(34, -4);
      ctx.lineTo(22, -10);
      ctx.lineTo(22, 16);
      ctx.quadraticCurveTo(22, 34, 8, 42);
      ctx.lineTo(-8, 42);
      ctx.quadraticCurveTo(-22, 34, -22, 16);
      ctx.lineTo(-22, -10);
      ctx.lineTo(-34, -4);
      ctx.lineTo(-42, -26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Little heart pocket
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.bezierCurveTo(-12, -6, -12, -18, 0, -10);
      ctx.bezierCurveTo(12, -18, 12, -6, 0, 6);
      ctx.fill();
      break;
    }

    case 'shirt': {
      ctx.fillStyle = color;
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-16, -34);
      ctx.quadraticCurveTo(0, -22, 16, -34);
      ctx.lineTo(44, -18);
      ctx.lineTo(34, 4);
      ctx.lineTo(22, -4);
      ctx.lineTo(22, 36);
      ctx.lineTo(-22, 36);
      ctx.lineTo(-22, -4);
      ctx.lineTo(-34, 4);
      ctx.lineTo(-44, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Neckline detail
      ctx.beginPath();
      ctx.arc(0, -34, 10, 0, Math.PI, false);
      ctx.stroke();
      break;
    }

    case 'bow': {
      ctx.fillStyle = color;
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 3.5;

      // Ribbons hanging down
      ctx.beginPath();
      ctx.moveTo(-4, 6);
      ctx.quadraticCurveTo(-16, 26, -24, 40);
      ctx.lineTo(-10, 34);
      ctx.lineTo(-2, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(4, 6);
      ctx.quadraticCurveTo(16, 26, 24, 40);
      ctx.lineTo(10, 34);
      ctx.lineTo(2, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Loops
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-14, -30, -48, -26, -42, 0);
      ctx.bezierCurveTo(-36, 20, -10, 14, 0, 0);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(14, -30, 48, -26, 42, 0);
      ctx.bezierCurveTo(36, 20, 10, 14, 0, 0);
      ctx.fill();
      ctx.stroke();

      // Knot
      ctx.fillStyle = secondary;
      roundedRectPath(ctx, -9, -10, 18, 20, 7);
      ctx.fill();
      break;
    }

    case 'heart': {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 36);
      ctx.bezierCurveTo(-50, 2, -46, -40, 0, -16);
      ctx.bezierCurveTo(46, -40, 50, 2, 0, 36);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'hearts_cluster': {
      const drawMiniHeart = (hx: number, hy: number, r: number, col: string, rot: number) => {
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(rot);
        ctx.scale(r / 30, r / 30);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, 24);
        ctx.bezierCurveTo(-34, 0, -32, -28, 0, -10);
        ctx.bezierCurveTo(32, -28, 34, 0, 0, 24);
        ctx.fill();
        ctx.restore();
      };
      drawMiniHeart(-18, -10, 22, color, -0.25);
      drawMiniHeart(22, -22, 14, secondary, 0.3);
      drawMiniHeart(12, 18, 18, color, 0.15);
      break;
    }

    case 'star': {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const ang = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? 44 : 19;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'sparkle_star': {
      const drawFourPoint = (sx0: number, sy0: number, r: number, col: string) => {
        ctx.save();
        ctx.translate(sx0, sy0);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.quadraticCurveTo(0, 0, 0, r);
        ctx.quadraticCurveTo(0, 0, -r, 0);
        ctx.quadraticCurveTo(0, 0, 0, -r);
        ctx.fill();
        ctx.restore();
      };
      drawFourPoint(-4, 0, 34, color);
      drawFourPoint(26, -24, 15, secondary);
      drawFourPoint(22, 26, 10, secondary);
      break;
    }

    case 'cloud': {
      ctx.fillStyle = color;
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-20, 10, 18, Math.PI * 0.5, Math.PI * 1.45, false);
      ctx.arc(0, -6, 22, Math.PI * 0.9, Math.PI * 1.95, false);
      ctx.arc(22, 10, 18, Math.PI * 1.5, Math.PI * 0.5, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'crown': {
      ctx.fillStyle = color;
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-38, 28);
      ctx.lineTo(-42, -16);
      ctx.lineTo(-16, 4);
      ctx.lineTo(0, -28);
      ctx.lineTo(16, 4);
      ctx.lineTo(42, -16);
      ctx.lineTo(38, 28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(-42, -18, 4.5, 0, Math.PI * 2);
      ctx.arc(0, -30, 5.5, 0, Math.PI * 2);
      ctx.arc(42, -18, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'flower': {
      ctx.fillStyle = color;
      for (let i = 0; i < 6; i += 1) {
        const ang = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * 20, Math.sin(ang) * 20, 16, 12, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'ribbon': {
      ctx.strokeStyle = color;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-46, 8);
      ctx.bezierCurveTo(-24, -18, 24, 24, 46, -8);
      ctx.stroke();
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(-46, 8, 5, 0, Math.PI * 2);
      ctx.arc(46, -8, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'frame_arch': {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.5;
      archPath(ctx, -44, -46, 88, 92);
      ctx.stroke();
      break;
    }

    case 'dots_pattern': {
      const pts = [
        [-30, -24, 6],
        [4, -32, 4.5],
        [32, -12, 6.5],
        [-10, 4, 5],
        [18, 18, 4.5],
        [-28, 26, 6],
      ];
      pts.forEach(([px, py, pr], i) => {
        ctx.fillStyle = i % 2 === 0 ? color : secondary;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
  }

  ctx.restore();
}

function drawStickerElement(ctx: CanvasRenderingContext2D, el: StoryStickerElement): void {
  drawStickerVector(ctx, el.kind, el.width, el.height, el.color, el.secondaryColor, el.flipX);
}

export function renderStoryElement(ctx: CanvasRenderingContext2D, el: StoryElement): void {
  if (!el.visible) return;
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate((el.rotation * Math.PI) / 180);
  ctx.globalAlpha = Math.max(0, Math.min(1, el.opacity));

  switch (el.type) {
    case 'text':
      drawTextElement(ctx, el);
      break;
    case 'stock_list':
      drawStockListElement(ctx, el);
      break;
    case 'image':
    case 'logo':
      drawImageElement(ctx, el);
      break;
    case 'sticker':
      drawStickerElement(ctx, el);
      break;
  }

  ctx.restore();
}

export function renderStorySync(ctx: CanvasRenderingContext2D, doc: StoryDesignDoc): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBackground(ctx, doc.background);
  const sorted = [...doc.elements].sort((a, b) => a.zIndex - b.zIndex);
  for (const el of sorted) {
    renderStoryElement(ctx, el);
  }
  ctx.restore();
}

export async function renderStoryToCanvas(
  canvas: HTMLCanvasElement,
  doc: StoryDesignDoc
): Promise<void> {
  if (canvas.width !== STORY_WIDTH) canvas.width = STORY_WIDTH;
  if (canvas.height !== STORY_HEIGHT) canvas.height = STORY_HEIGHT;
  await preloadDocAssets(doc);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  renderStorySync(ctx, doc);
}

export async function exportStoryBlob(
  doc: StoryDesignDoc,
  format: 'png' | 'jpeg',
  quality = 0.95
): Promise<Blob | null> {
  const off = document.createElement('canvas');
  off.width = STORY_WIDTH;
  off.height = STORY_HEIGHT;
  await renderStoryToCanvas(off, doc);
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  return new Promise((resolve) => {
    off.toBlob((blob) => resolve(blob), mime, quality);
  });
}

export async function exportThumbnailBlob(doc: StoryDesignDoc): Promise<Blob | null> {
  const full = document.createElement('canvas');
  full.width = STORY_WIDTH;
  full.height = STORY_HEIGHT;
  await renderStoryToCanvas(full, doc);

  const thumb = document.createElement('canvas');
  thumb.width = 270;
  thumb.height = 480;
  const ctx = thumb.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(full, 0, 0, 270, 480);
  return new Promise((resolve) => {
    thumb.toBlob((blob) => resolve(blob), 'image/jpeg', 0.78);
  });
}

const stickerPreviewCache = new Map<string, string>();
export function renderStickerPreviewDataUrl(
  kind: StoryStickerKind,
  color = '#C98A9B',
  secondary = '#F6DDE3'
): string {
  const key = `${kind}:${color}:${secondary}`;
  const hit = stickerPreviewCache.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return '';
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.translate(48, 48);
  drawStickerVector(ctx, kind, 74, 74, color, secondary, false);
  const url = c.toDataURL('image/png');
  stickerPreviewCache.set(key, url);
  return url;
}
