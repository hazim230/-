import { formatIqd, type CustomerInfo } from '../shared/orderTypes.ts';
import { mediaUrl } from '../shared/treeUtils.ts';

export interface OrderCardData {
  orderNumber: string;
  createdAt?: string;
  items: Array<{
    productName: string;
    branchPath: string;
    quantity: number;
    unitPrice: number;
    imageId: string | null;
  }>;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  customer: CustomerInfo;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }
  return lines;
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + size * 0.35);
  ctx.bezierCurveTo(cx - size * 0.9, cy - size * 0.35, cx - size * 0.55, cy - size * 1.05, cx, cy - size * 0.4);
  ctx.bezierCurveTo(cx + size * 0.55, cy - size * 1.05, cx + size * 0.9, cy - size * 0.35, cx, cy + size * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

async function loadImageSafe(imageId: string | null): Promise<HTMLImageElement | null> {
  const url = mediaUrl(imageId);
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function renderOrderCardBlob(data: OrderCardData): Promise<Blob> {
  if (document.fonts && typeof document.fonts.ready !== 'undefined') {
    await document.fonts.ready;
  }

  const width = 1080;
  const padX = 56;
  const cardW = width - padX * 2;
  const itemRowH = 148;
  const itemGap = 16;
  const itemsCount = Math.max(1, data.items.length);
  const itemsSectionH = itemsCount * itemRowH + (itemsCount - 1) * itemGap + 92;

  const headerH = 250;
  const customerH = 320;
  const totalsH = 250;
  const footerH = 100;
  const height = headerH + itemsSectionH + customerH + totalsH + footerH + 96;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء بطاقة الطلب.');

  // Load all item thumbnails in parallel
  const loadedImages = await Promise.all(data.items.map((it) => loadImageSafe(it.imageId)));

  // Soft blush/beige/cream vertical gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#FDF4F6');
  bg.addColorStop(0.45, '#FBF3EC');
  bg.addColorStop(1, '#F5E7DE');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative outer border frame
  ctx.save();
  roundRect(ctx, 28, 28, width - 56, height - 56, 40);
  ctx.strokeStyle = 'rgba(184, 111, 130, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Gentle corner hearts
  drawHeart(ctx, 88, 92, 16, 'rgba(217, 136, 156, 0.45)');
  drawHeart(ctx, width - 88, 92, 16, 'rgba(217, 136, 156, 0.45)');
  drawHeart(ctx, 116, 122, 9, 'rgba(205, 166, 134, 0.45)');
  drawHeart(ctx, width - 116, 122, 9, 'rgba(205, 166, 134, 0.45)');

  // Header — Brand name & Order number
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8F485E';
  ctx.font = '800 58px "Cairo", "Tajawal", sans-serif';
  ctx.fillText('ايليا للالبسة التركية', width / 2, 118);

  // Soft divider line
  ctx.fillStyle = 'rgba(184, 111, 130, 0.28)';
  roundRect(ctx, width / 2 - 140, 140, 280, 4, 2);
  ctx.fill();

  // Order badge bar
  roundRect(ctx, width / 2 - 220, 162, 440, 58, 29);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = 'rgba(184, 111, 130, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#5C3A45';
  ctx.font = '700 30px "Cairo", sans-serif';
  ctx.fillText(`بطاقة طلب  •  ${data.orderNumber || 'مسودة'}`, width / 2, 202);

  let y = headerH + 16;

  // Section 1: Items Card Container
  roundRect(ctx, padX, y, cardW, itemsSectionH, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(184, 111, 130, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#8F485E';
  ctx.font = '800 32px "Cairo", sans-serif';
  ctx.fillText(`المنتجات المطلوبة (${data.items.length})`, width - padX - 34, y + 54);

  let itemY = y + 76;
  if (data.items.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8A6F76';
    ctx.font = '600 28px "Cairo", sans-serif';
    ctx.fillText('لا توجد منتجات داخل السلة', width / 2, itemY + 60);
  } else {
    data.items.forEach((item, idx) => {
      roundRect(ctx, padX + 24, itemY, cardW - 48, itemRowH, 22);
      ctx.fillStyle = '#FDF8F6';
      ctx.fill();
      ctx.strokeStyle = 'rgba(205, 166, 134, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Thumbnail on the right side (RTL)
      const imgSize = 112;
      const imgX = width - padX - 24 - 18 - imgSize;
      const imgY = itemY + (itemRowH - imgSize) / 2;

      ctx.save();
      roundRect(ctx, imgX, imgY, imgSize, imgSize, 18);
      ctx.clip();
      const loaded = loadedImages[idx];
      if (loaded) {
        // Cover-crop
        const ratio = Math.max(imgSize / loaded.width, imgSize / loaded.height);
        const dw = loaded.width * ratio;
        const dh = loaded.height * ratio;
        ctx.drawImage(loaded, imgX + (imgSize - dw) / 2, imgY + (imgSize - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#F5E4EA';
        ctx.fillRect(imgX, imgY, imgSize, imgSize);
        ctx.fillStyle = '#B86F82';
        ctx.textAlign = 'center';
        ctx.font = '700 22px "Cairo", sans-serif';
        ctx.fillText('ايليا', imgX + imgSize / 2, imgY + imgSize / 2 + 8);
      }
      ctx.restore();

      // Text details
      const textRight = imgX - 22;
      ctx.textAlign = 'right';
      ctx.fillStyle = '#3D262E';
      ctx.font = '800 28px "Cairo", sans-serif';
      const title = item.productName.length > 34 ? `${item.productName.slice(0, 33)}…` : item.productName;
      ctx.fillText(title, textRight, itemY + 46);

      ctx.fillStyle = '#7E5A65';
      ctx.font = '600 22px "Cairo", sans-serif';
      const branch = item.branchPath.trim() || 'المنتج الرئيسي';
      const branchShort = branch.length > 44 ? `${branch.slice(0, 43)}…` : branch;
      ctx.fillText(`الفرع: ${branchShort}`, textRight, itemY + 84);

      ctx.fillStyle = '#8F485E';
      ctx.font = '700 24px "Cairo", sans-serif';
      ctx.fillText(`الكمية: ${item.quantity}   •   سعر القطعة: ${formatIqd(item.unitPrice)}`, textRight, itemY + 122);

      // Line total on the left side
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8F485E';
      ctx.font = '800 28px "Cairo", sans-serif';
      ctx.fillText(formatIqd(item.unitPrice * item.quantity), padX + 46, itemY + 84);

      itemY += itemRowH + itemGap;
    });
  }

  y += itemsSectionH + 26;

  // Section 2: Customer Information Box
  roundRect(ctx, padX, y, cardW, customerH, 32);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(184, 111, 130, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#8F485E';
  ctx.font = '800 32px "Cairo", sans-serif';
  ctx.fillText('بيانات الزبون والتوصيل', width - padX - 34, y + 54);

  const infoRows: Array<{ label: string; value: string }> = [
    { label: 'اسم الزبون:', value: data.customer.name.trim() || '—' },
    { label: 'رقم الهاتف:', value: data.customer.phone.trim() || '—' },
    {
      label: 'المحافظة والعنوان:',
      value:
        [data.customer.governorate.trim(), data.customer.address.trim()].filter(Boolean).join(' – ') || '—',
    },
    { label: 'الملاحظات:', value: data.customer.notes.trim() || '—' },
  ];

  let cy = y + 106;
  for (const row of infoRows) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9B7580';
    ctx.font = '700 25px "Cairo", sans-serif';
    ctx.fillText(row.label, width - padX - 34, cy);

    ctx.fillStyle = '#3D262E';
    ctx.font = '700 26px "Cairo", sans-serif';
    const wrapped = wrapTextLines(ctx, row.value, cardW - 290, 2);
    wrapped.forEach((line, li) => {
      ctx.fillText(line, width - padX - 245, cy + li * 32);
    });
    cy += wrapped.length > 1 ? 66 : 48;
  }

  y += customerH + 26;

  // Section 3: Totals Box
  roundRect(ctx, padX, y, cardW, totalsH, 32);
  const totBg = ctx.createLinearGradient(padX, y, padX + cardW, y + totalsH);
  totBg.addColorStop(0, '#F8E3E9');
  totBg.addColorStop(1, '#F3E5D8');
  ctx.fillStyle = totBg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(184, 111, 130, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const drawTotalRow = (label: string, val: string, rowY: number, isFinal = false) => {
    ctx.textAlign = 'right';
    ctx.fillStyle = isFinal ? '#6B2F43' : '#6A4D56';
    ctx.font = isFinal ? '800 36px "Cairo", sans-serif' : '700 28px "Cairo", sans-serif';
    ctx.fillText(label, width - padX - 36, rowY);

    ctx.textAlign = 'left';
    ctx.fillStyle = isFinal ? '#6B2F43' : '#3D262E';
    ctx.font = isFinal ? '800 42px "Cairo", sans-serif' : '800 30px "Cairo", sans-serif';
    ctx.fillText(val, padX + 36, rowY);
  };

  drawTotalRow('مجموع المنتجات', formatIqd(data.subtotal), y + 66);
  drawTotalRow('أجور التوصيل', formatIqd(data.deliveryFee), y + 118);

  ctx.strokeStyle = 'rgba(143, 72, 94, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX + 34, y + 144);
  ctx.lineTo(width - padX - 34, y + 144);
  ctx.stroke();

  drawTotalRow('السعر النهائي المطلوب استلامه', formatIqd(data.totalAmount), y + 206, true);

  // Footer
  y += totalsH + 46;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9B7580';
  ctx.font = '600 24px "Cairo", sans-serif';
  const dateText = data.createdAt
    ? new Date(data.createdAt).toLocaleString('ar-IQ', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString('ar-IQ', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
  ctx.fillText(`شكراً لتسوقكم من ايليا للالبسة التركية  •  ${dateText}`, width / 2, y + 12);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('تعذر تصدير بطاقة الطلب.'));
      },
      'image/png',
      1
    );
  });
}
