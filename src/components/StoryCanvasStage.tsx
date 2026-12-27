import React, { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import {
  preloadDocAssets,
  renderStorySync,
} from '../lib/storyRenderer.ts';
import {
  STORY_HEIGHT,
  STORY_WIDTH,
  type StoryDesignDoc,
  type StoryElement,
} from '../shared/storyTypes.ts';

function hitTestElement(el: StoryElement, cx: number, cy: number): boolean {
  if (!el.visible) return false;
  const dx = cx - el.x;
  const dy = cy - el.y;
  const rad = (-el.rotation * Math.PI) / 180;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  const pad = 18;
  return (
    Math.abs(lx) <= el.width / 2 + pad &&
    Math.abs(ly) <= el.height / 2 + pad
  );
}

interface DragState {
  mode: 'move' | 'resize' | 'rotate';
  elementId: string;
  startDoc: StoryDesignDoc;
  startEl: StoryElement;
  startX: number;
  startY: number;
  startAngle?: number;
  startDist?: number;
}

interface PinchState {
  elementId: string;
  startDoc: StoryDesignDoc;
  startEl: StoryElement;
  startDist: number;
  startAngle: number;
  startMidX: number;
  startMidY: number;
}

export const StoryCanvasStage: React.FC<{
  doc: StoryDesignDoc;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChangeLive: (nextDoc: StoryDesignDoc) => void;
  onCommitHistory: (beforeDoc: StoryDesignDoc, afterDoc: StoryDesignDoc) => void;
}> = ({ doc, selectedId, onSelect, onChangeLive, onCommitHistory }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;

  const [scale, setScale] = useState(0.32);
  const [snapV, setSnapV] = useState(false);
  const [snapH, setSnapH] = useState(false);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<DragState | null>(null);
  const pinchRef = useRef<PinchState | null>(null);

  // Measure available stage size for crisp CSS scaling of 1080x1920 logical space
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const sx = rect.width / STORY_WIDTH;
      const sy = rect.height / STORY_HEIGHT;
      setScale(Math.min(sx, sy));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Draw immediately whenever doc updates, plus re-draw once fonts/images finish loading
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== STORY_WIDTH) canvas.width = STORY_WIDTH;
    if (canvas.height !== STORY_HEIGHT) canvas.height = STORY_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      renderStorySync(ctx, doc);
    }
    let cancelled = false;
    preloadDocAssets(doc).then(() => {
      if (cancelled) return;
      const c = canvasRef.current;
      const ctx2 = c?.getContext('2d');
      if (ctx2) renderStorySync(ctx2, docRef.current);
    });
    return () => {
      cancelled = true;
    };
  }, [doc]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * STORY_WIDTH,
      y: ((clientY - rect.top) / rect.height) * STORY_HEIGHT,
    };
  };

  const updateElement = (baseDoc: StoryDesignDoc, id: string, patch: Partial<StoryElement>): StoryDesignDoc => {
    return {
      ...baseDoc,
      elements: baseDoc.elements.map((el) =>
        el.id === id ? ({ ...el, ...patch } as StoryElement) : el
      ),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Allow handles to call their own handlers first
    if ((e.target as HTMLElement).dataset.handle) return;

    const pt = toCanvasCoords(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, pt);
    e.currentTarget.setPointerCapture(e.pointerId);

    // 2-finger pinch/rotate gesture
    if (pointersRef.current.size === 2) {
      const targetId = selectedId;
      const targetEl = docRef.current.elements.find((el) => el.id === targetId && !el.locked);
      if (targetEl) {
        const pts = Array.from(pointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const angle = (Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * 180) / Math.PI;
        dragRef.current = null;
        pinchRef.current = {
          elementId: targetEl.id,
          startDoc: docRef.current,
          startEl: targetEl,
          startDist: Math.max(10, dist),
          startAngle: angle,
          startMidX: (pts[0].x + pts[1].x) / 2,
          startMidY: (pts[0].y + pts[1].y) / 2,
        };
        return;
      }
    }

    // 1-finger hit test (top-most first)
    const sorted = [...docRef.current.elements].sort((a, b) => b.zIndex - a.zIndex);
    const hit = sorted.find((el) => hitTestElement(el, pt.x, pt.y));
    if (hit) {
      onSelect(hit.id);
      if (!hit.locked) {
        dragRef.current = {
          mode: 'move',
          elementId: hit.id,
          startDoc: docRef.current,
          startEl: hit,
          startX: pt.x,
          startY: pt.y,
        };
      }
    } else {
      onSelect(null);
      dragRef.current = null;
    }
  };

  const handleHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    mode: 'resize' | 'rotate',
    el: StoryElement
  ) => {
    e.stopPropagation();
    if (el.locked) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
    const startAngle = (Math.atan2(pt.y - el.y, pt.x - el.x) * 180) / Math.PI;
    const startDist = Math.hypot(pt.x - el.x, pt.y - el.y);
    dragRef.current = {
      mode,
      elementId: el.id,
      startDoc: docRef.current,
      startEl: el,
      startX: pt.x,
      startY: pt.y,
      startAngle,
      startDist: Math.max(12, startDist),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, pt);
    }

    // Active 2-finger pinch & rotate
    if (pinchRef.current && pointersRef.current.size >= 2) {
      const p = pinchRef.current;
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const angle = (Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * 180) / Math.PI;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const ratio = dist / p.startDist;
      const nextW = Math.max(40, Math.min(2000, p.startEl.width * ratio));
      const nextH = Math.max(40, Math.min(2200, p.startEl.height * ratio));
      const nextRot = ((p.startEl.rotation + (angle - p.startAngle)) + 360) % 360;
      const patch: Partial<StoryElement> = {
        x: p.startEl.x + (midX - p.startMidX),
        y: p.startEl.y + (midY - p.startMidY),
        width: Math.round(nextW),
        height: Math.round(nextH),
        rotation: Math.round(nextRot > 180 ? nextRot - 360 : nextRot),
      };
      if (p.startEl.type === 'text') {
        (patch as Partial<StoryElement> & { fontSize?: number }).fontSize = Math.max(
          16,
          Math.min(200, Math.round(p.startEl.fontSize * ratio))
        );
      }
      onChangeLive(updateElement(p.startDoc, p.elementId, patch));
      return;
    }

    const d = dragRef.current;
    if (!d) return;

    if (d.mode === 'move') {
      let nextX = d.startEl.x + (pt.x - d.startX);
      let nextY = d.startEl.y + (pt.y - d.startY);
      const snapThreshold = 14;
      const hitV = Math.abs(nextX - STORY_WIDTH / 2) < snapThreshold;
      const hitH = Math.abs(nextY - STORY_HEIGHT / 2) < snapThreshold;
      if (hitV) nextX = STORY_WIDTH / 2;
      if (hitH) nextY = STORY_HEIGHT / 2;
      setSnapV(hitV);
      setSnapH(hitH);
      onChangeLive(
        updateElement(d.startDoc, d.elementId, {
          x: Math.round(nextX),
          y: Math.round(nextY),
        })
      );
    } else if (d.mode === 'resize') {
      const dist = Math.max(18, Math.hypot(pt.x - d.startEl.x, pt.y - d.startEl.y));
      const ratio = dist / (d.startDist || 1);
      const nextW = Math.max(40, Math.min(2000, Math.round(d.startEl.width * ratio)));
      const nextH = Math.max(40, Math.min(2200, Math.round(d.startEl.height * ratio)));
      const patch: Partial<StoryElement> = { width: nextW, height: nextH };
      if (d.startEl.type === 'text') {
        (patch as Partial<StoryElement> & { fontSize?: number }).fontSize = Math.max(
          16,
          Math.min(200, Math.round(d.startEl.fontSize * ratio))
        );
      }
      onChangeLive(updateElement(d.startDoc, d.elementId, patch));
    } else if (d.mode === 'rotate') {
      const angle = (Math.atan2(pt.y - d.startEl.y, pt.x - d.startEl.x) * 180) / Math.PI;
      let nextRot = Math.round(d.startEl.rotation + (angle - (d.startAngle ?? 0)));
      if (nextRot > 180) nextRot -= 360;
      if (nextRot < -180) nextRot += 360;
      // Gentle snap to 0, 90, -90, 180
      for (const snap of [0, 90, -90, 180, -180]) {
        if (Math.abs(nextRot - snap) < 4) {
          nextRot = snap === -180 ? 180 : snap;
        }
      }
      onChangeLive(updateElement(d.startDoc, d.elementId, { rotation: nextRot }));
    }
  };

  const endInteraction = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    setSnapV(false);
    setSnapH(false);
    if (pinchRef.current && pointersRef.current.size < 2) {
      onCommitHistory(pinchRef.current.startDoc, docRef.current);
      pinchRef.current = null;
    }
    if (dragRef.current) {
      const before = dragRef.current.startDoc;
      dragRef.current = null;
      if (before !== docRef.current) {
        onCommitHistory(before, docRef.current);
      }
    }
  };

  const selectedEl = doc.elements.find((el) => el.id === selectedId && el.visible) ?? null;
  const displayW = Math.round(STORY_WIDTH * scale);
  const displayH = Math.round(STORY_HEIGHT * scale);

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full items-center justify-center overflow-hidden select-none touch-none"
    >
      <div
        className="relative shadow-2xl rounded-2xl overflow-visible"
        style={{ width: displayW, height: displayH }}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endInteraction}
        onPointerCancel={endInteraction}
      >
        <canvas
          ref={canvasRef}
          className="h-full w-full rounded-2xl block bg-[#FDF5F2]"
        />

        {/* Center snapping guides */}
        {snapV && (
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-[#C98A9B]/80" />
        )}
        {snapH && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[#C98A9B]/80" />
        )}

        {/* Active element interactive overlay */}
        {selectedEl && (
          <div
            className="pointer-events-none absolute border-2 border-[#B86F82] rounded-md"
            style={{
              left: `${(selectedEl.x / STORY_WIDTH) * 100}%`,
              top: `${(selectedEl.y / STORY_HEIGHT) * 100}%`,
              width: `${(selectedEl.width / STORY_WIDTH) * 100}%`,
              height: `${(selectedEl.height / STORY_HEIGHT) * 100}%`,
              transform: `translate(-50%, -50%) rotate(${selectedEl.rotation}deg)`,
            }}
          >
            {!selectedEl.locked && (
              <>
                {/* Rotate handle (top center) */}
                <button
                  type="button"
                  data-handle="rotate"
                  aria-label="تدوير العنصر"
                  onPointerDown={(e) => handleHandlePointerDown(e, 'rotate', selectedEl)}
                  className="pointer-events-auto absolute -top-9 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full border-2 border-[#B86F82] bg-white text-[#B86F82] shadow-md cursor-grab active:cursor-grabbing"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <div className="pointer-events-none absolute -top-2.5 left-1/2 h-2.5 w-[2px] -translate-x-1/2 bg-[#B86F82]" />

                {/* Corner resize handles */}
                <button
                  type="button"
                  data-handle="resize"
                  aria-label="تغيير الحجم"
                  onPointerDown={(e) => handleHandlePointerDown(e, 'resize', selectedEl)}
                  className="pointer-events-auto absolute -bottom-2.5 -left-2.5 h-5 w-5 rounded-full border-2 border-[#B86F82] bg-white shadow-md cursor-nwse-resize"
                />
                <button
                  type="button"
                  data-handle="resize"
                  aria-label="تغيير الحجم"
                  onPointerDown={(e) => handleHandlePointerDown(e, 'resize', selectedEl)}
                  className="pointer-events-auto absolute -bottom-2.5 -right-2.5 h-5 w-5 rounded-full border-2 border-[#B86F82] bg-white shadow-md cursor-nesw-resize"
                />
                <button
                  type="button"
                  data-handle="resize"
                  aria-label="تغيير الحجم"
                  onPointerDown={(e) => handleHandlePointerDown(e, 'resize', selectedEl)}
                  className="pointer-events-auto absolute -top-2.5 -left-2.5 h-5 w-5 rounded-full border-2 border-[#B86F82] bg-white shadow-md cursor-nesw-resize"
                />
                <button
                  type="button"
                  data-handle="resize"
                  aria-label="تغيير الحجم"
                  onPointerDown={(e) => handleHandlePointerDown(e, 'resize', selectedEl)}
                  className="pointer-events-auto absolute -top-2.5 -right-2.5 h-5 w-5 rounded-full border-2 border-[#B86F82] bg-white shadow-md cursor-nwse-resize"
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
