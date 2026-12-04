import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { Button } from '@/components/ui';

import { centredOffset, clampOffset, coverScale, sourceSquare, zoomAroundCentre, type Point } from '../crop';

/** On-screen crop square, in px. */
const VIEW = 240;
/** Size of the saved photo, in px (square). */
const OUTPUT = 512;
const MAX_ZOOM = 4;
const KEY_STEP = 10;

export interface CroppedPhoto {
  file: File;
  /** Data URL of the cropped image, for the preview. */
  preview: string;
}

interface Layout {
  width: number;
  height: number;
  zoom: number;
  offset: Point;
}

/**
 * Square cropper with a round guide (photos show as circles in the app). Drag or use the
 * arrow keys to move, the slider to zoom; the result is a 512×512 JPEG.
 */
export function PhotoCropper({
  src,
  fileName,
  onCancel,
  onApply,
}: {
  /** Data URL of the original image. */
  src: string;
  fileName: string;
  onCancel: () => void;
  onApply: (photo: CroppedPhoto) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ pointer: Point; offset: Point } | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scaleOf = (l: Layout) => coverScale(l.width, l.height, VIEW) * l.zoom;

  const reset = (width: number, height: number) => {
    const scale = coverScale(width, height, VIEW);
    setLayout({ width, height, zoom: 1, offset: centredOffset(width, height, scale, VIEW) });
  };

  const move = (to: Point) =>
    setLayout((l) => l && { ...l, offset: clampOffset(to, l.width, l.height, scaleOf(l), VIEW) });

  const zoomTo = (zoom: number) =>
    setLayout((l) => {
      if (!l) return l;
      const next = { ...l, zoom: Math.min(MAX_ZOOM, Math.max(1, zoom)) };
      const offset = zoomAroundCentre(l.offset, scaleOf(l), scaleOf(next), VIEW);
      return { ...next, offset: clampOffset(offset, l.width, l.height, scaleOf(next), VIEW) };
    });

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!layout) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { pointer: { x: e.clientX, y: e.clientY }, offset: layout.offset };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    move({
      x: start.offset.x + e.clientX - start.pointer.x,
      y: start.offset.y + e.clientY - start.pointer.y,
    });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!layout) return;
    const delta: Record<string, Point> = {
      ArrowLeft: { x: KEY_STEP, y: 0 },
      ArrowRight: { x: -KEY_STEP, y: 0 },
      ArrowUp: { x: 0, y: KEY_STEP },
      ArrowDown: { x: 0, y: -KEY_STEP },
    };
    const step = delta[e.key];
    if (e.key === '+' || e.key === '=') zoomTo(layout.zoom + 0.1);
    else if (e.key === '-') zoomTo(layout.zoom - 0.1);
    else if (step) move({ x: layout.offset.x + step.x, y: layout.offset.y + step.y });
    else return;
    e.preventDefault();
  };

  const apply = () => {
    if (!layout || !image.current) return;
    const { x, y, size } = sourceSquare(layout.offset, scaleOf(layout), VIEW);
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return setError('Your browser could not crop this image.');
    ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.current, x, y, size, size, 0, 0, OUTPUT, OUTPUT);
    const preview = canvas.toDataURL('image/jpeg', 0.9);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setError('Your browser could not crop this image.');
        const name = `${fileName.replace(/\.[^.]+$/, '') || 'photo'}.jpg`;
        onApply({ file: new File([blob], name, { type: 'image/jpeg' }), preview });
      },
      'image/jpeg',
      0.9,
    );
  };

  const scale = layout ? scaleOf(layout) : 1;
  return (
    <div className="flex flex-col gap-4 rounded-md border border-slate-200 bg-slate-50 p-3 sm:flex-row">
      <div
        role="application"
        aria-label="Photo crop area. Drag or use the arrow keys to move the photo, plus and minus to zoom."
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKeyDown}
        className="relative shrink-0 cursor-grab touch-none overflow-hidden rounded-md bg-slate-200 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:cursor-grabbing"
        style={{ width: VIEW, height: VIEW }}
      >
        <img
          ref={image}
          src={src}
          alt=""
          draggable={false}
          onLoad={(e) => reset(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
          onError={() => setError('This image could not be opened. Try another file.')}
          className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
          style={
            layout
              ? {
                  width: layout.width,
                  height: layout.height,
                  transform: `translate(${layout.offset.x}px, ${layout.offset.y}px) scale(${scale})`,
                }
              : { visibility: 'hidden' }
          }
        />
        {/* Round guide: what shows in the app's circular photos; the corners are dimmed. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(15,23,42,0.5)] ring-2 ring-white/90"
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <p className="text-sm font-medium text-slate-900">Crop photo</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Drag the photo so the face sits inside the circle. Zoom in if it looks small.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={!layout || layout.zoom <= 1}
            onClick={() => layout && zoomTo(layout.zoom - 0.2)}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-40"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <input
            type="range"
            aria-label="Zoom"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={layout?.zoom ?? 1}
            disabled={!layout}
            onChange={(e) => zoomTo(Number(e.target.value))}
            className="min-w-0 flex-1 accent-brand-600"
          />
          <button
            type="button"
            aria-label="Zoom in"
            disabled={!layout || layout.zoom >= MAX_ZOOM}
            onClick={() => layout && zoomTo(layout.zoom + 0.2)}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-40"
          >
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="mt-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={apply} disabled={!layout}>
            Apply crop
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!layout}
            onClick={() => layout && reset(layout.width, layout.height)}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset
          </Button>
        </div>
      </div>
    </div>
  );
}
