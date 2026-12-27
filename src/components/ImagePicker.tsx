import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { uploadImageFile } from '../lib/imageUpload.ts';
import { mediaUrl } from '../shared/treeUtils.ts';
import { ProductThumbnail } from './StockBadge.tsx';

export const ImagePicker: React.FC<{
  imageId: string | null;
  onChange: (nextId: string | null) => void;
  label?: string;
}> = ({ imageId, onChange, label = 'صورة (اختياري)' }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const id = await uploadImageFile(file);
      onChange(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع الصورة.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-[#14213D]">{label}</label>
      <div className="flex items-center gap-3">
        <ProductThumbnail
          src={mediaUrl(imageId)}
          alt={label}
          className="h-20 w-20 rounded-2xl border border-[#14213D]/10"
          iconClassName="h-7 w-7"
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            onChange={handleFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#14213D]/15 bg-white px-4 py-2 text-sm font-medium text-[#14213D] transition hover:bg-[#EFEAE2] disabled:opacity-60 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#6D28D9]" />
            ) : (
              <ImagePlus className="h-4 w-4 text-[#6D28D9]" />
            )}
            <span>{imageId ? 'تغيير الصورة' : 'رفع صورة'}</span>
          </button>
          {imageId && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-[#B91C1C] transition hover:bg-[#FEF2F2] cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>إزالة</span>
            </button>
          )}
        </div>
      </div>
      {error && <p className="text-xs font-medium text-[#B91C1C]">{error}</p>}
    </div>
  );
};
