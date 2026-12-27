import { authFetch } from './firebase.ts';

async function compressImageToBase64(file: File): Promise<{ mimeType: 'image/webp' | 'image/jpeg'; dataBase64: string }> {
  const maxDim = 1100;
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
      el.src = imgUrl;
    });

    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('المتصفح لا يدعم معالجة الصور.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let dataUrl = canvas.toDataURL('image/webp', 0.82);
    let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      mimeType = 'image/jpeg';
    }
    const base64 = dataUrl.split(',')[1] || '';
    return { mimeType, dataBase64: base64 };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export async function uploadImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح.');
  }
  const { mimeType, dataBase64 } = await compressImageToBase64(file);
  const res = await authFetch('/api/media', {
    method: 'POST',
    body: JSON.stringify({ mimeType, dataBase64 }),
  });
  const data = (await res.json()) as { id?: string; error?: string };
  if (!res.ok || !data.id) {
    throw new Error(data.error || 'تعذر رفع الصورة.');
  }
  return data.id;
}
