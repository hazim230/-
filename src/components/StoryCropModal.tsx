import React, { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { mediaUrl } from '../shared/treeUtils.ts';
import type { StoryImageCrop } from '../shared/storyTypes.ts';

export const StoryCropModal: React.FC<{
  open: boolean;
  imageId: string | null;
  initialCrop: StoryImageCrop;
  onCancel: () => void;
  onApply: (nextCrop: StoryImageCrop) => void;
}> = ({ open, imageId, initialCrop, onCancel, onApply }) => {
  const [crop, setCrop] = useState<StoryImageCrop>(initialCrop);
  const [natural, setNatural] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    mode: 'move' | 'br' | 'tl';
    startX: number;
    startY: number;
    orig: StoryImageCrop;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setCrop(initialCrop || { x: 0, y: 0, w: 1, h: 1 });
    }
  }, [open, initialCrop]);

  if (!open || !imageId) return null;

  const startDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: 'move' | 'br' | 'tl'
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig: crop,
    };
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    const box = stageRef.current?.getBoundingClientRect();
    if (!d || !box || box.width <= 0 || box.height <= 0) return;

    const dx = (e.clientX - d.startX) / box.width;
    const dy = (e.clientY - d.startY) / box.height;

    if (d.mode === 'move') {
      const nextX = Math.max(0, Math.min(1 - d.orig.w, d.orig.x + dx));
      const nextY = Math.max(0, Math.min(1 - d.orig.h, d.orig.y + dy));
      setCrop({ ...d.orig, x: nextX, y: nextY });
    } else if (d.mode === 'br') {
      const nextW = Math.max(0.15, Math.min(1 - d.orig.x, d.orig.w + dx));
      const nextH = Math.max(0.15, Math.min(1 - d.orig.y, d.orig.h + dy));
      setCrop({ ...d.orig, w: nextW, h: nextH });
    } else if (d.mode === 'tl') {
      const maxDx = d.orig.w - 0.15;
      const maxDy = d.orig.h - 0.15;
      const cDx = Math.max(-d.orig.x, Math.min(maxDx, dx));
      const cDy = Math.max(-d.orig.y, Math.min(maxDy, dy));
      setCrop({
        x: d.orig.x + cDx,
        y: d.orig.y + cDy,
        w: d.orig.w - cDx,
        h: d.orig.h - cDy,
      });
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const applyPreset = (ratioW: number, ratioH: number) => {
    const imgRatio = natural.w / Math.max(1, natural.h);
    const targetRatio = ratioW / ratioH;
    let w = 1;
    let h = 1;
    if (imgRatio > targetRatio) {
      w = targetRatio / imgRatio;
      h = 1;
    } else {
      w = 1;
      h = imgRatio / targetRatio;
    }
    setCrop({
      x: (1 - w) / 2,
      y: (1 - h) / 2,
      w,
      h,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm no-print">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-3xl bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#6B4249]/10 px-5 py-3.5">
          <h3 className="font-display text-base font-bold text-[#4A3336]">قص الصورة</h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="إغلاق"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[#6B4249]/70 hover:bg-[#FDF5F2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex justify-center">
            <div
              ref={stageRef}
              onPointerMove={handleMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className="relative inline-block overflow-hidden rounded-xl bg-[#EFEAE2] touch-none select-none"
            >
              <img
                src={mediaUrl(imageId) ?? ''}
                alt="معاينة القص"
                draggable={false}
                onLoad={(e) => {
                  const im = e.currentTarget;
                  setNatural({ w: im.naturalWidth, h: im.naturalHeight });
                }}
                className="block max-h-[52vh] max-w-full object-contain"
              />
              {/* Dark overlay outside crop */}
              <div className="pointer-events-none absolute inset-0 bg-black/45" />
              {/* Active crop rectangle */}
              <div
                onPointerDown={(e) => startDrag(e, 'move')}
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${crop.y * 100}%`,
                  width: `${crop.w * 100}%`,
                  height: `${crop.h * 100}%`,
                }}
                className="absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] bg-transparent cursor-move"
              >
                <div
                  onPointerDown={(e) => startDrag(e, 'tl')}
                  className="absolute -top-3 -left-3 h-6 w-6 rounded-full border-2 border-[#B86F82] bg-white shadow cursor-nwse-resize"
                />
                <div
                  onPointerDown={(e) => startDrag(e, 'br')}
                  className="absolute -bottom-3 -right-3 h-6 w-6 rounded-full border-2 border-[#B86F82] bg-white shadow cursor-nwse-resize"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })}
              className="flex min-h-[36px] items-center gap-1 rounded-xl bg-[#FDF5F2] px-3 text-xs font-semibold text-[#6B4249] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>الصورة كاملة</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset(1, 1)}
              className="min-h-[36px] rounded-xl bg-[#FDF5F2] px-3 text-xs font-semibold text-[#6B4249] cursor-pointer"
            >
              مربع 1:1
            </button>
            <button
              type="button"
              onClick={() => applyPreset(4, 5)}
              className="min-h-[36px] rounded-xl bg-[#FDF5F2] px-3 text-xs font-semibold text-[#6B4249] cursor-pointer"
            >
              4:5
            </button>
            <button
              type="button"
              onClick={() => applyPreset(3, 4)}
              className="min-h-[36px] rounded-xl bg-[#FDF5F2] px-3 text-xs font-semibold text-[#6B4249] cursor-pointer"
            >
              3:4
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#6B4249]/10 px-5 py-3.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] rounded-xl bg-[#EFEAE2] px-4 text-sm font-semibold text-[#4A3336] cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => onApply(crop)}
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#B86F82] px-5 text-sm font-semibold text-white hover:bg-[#A65D71] cursor-pointer"
          >
            <Check className="h-4 w-4" />
            <span>تطبيق القص</span>
          </button>
        </div>
      </div>
    </div>
  );
};
