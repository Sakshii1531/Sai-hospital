import { Minus, Plus, RotateCcw } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  centredOffset,
  clampOffset,
  coverScale,
  sourceRect,
  zoomAroundCentre,
  type Point,
  type Size,
} from '@/lib/crop';

const MAX_ZOOM = 4;

/** Rule-of-thirds lines over the frame, to help place the subject. */
const line = (at: string) =>
  `transparent calc(${at} - 0.5px), rgb(255 255 255 / 0.4) calc(${at} - 0.5px), rgb(255 255 255 / 0.4) calc(${at} + 0.5px), transparent calc(${at} + 0.5px)`;
const THIRDS = {
  backgroundImage: ['to right', 'to bottom']
    .map((dir) => `linear-gradient(${dir}, ${line('33.333%')}, ${line('66.666%')})`)
    .join(', '),
};
const KEY_STEP = 10;

export interface CroppedImage {
  file: File;
  /** Data URL of the cropped image, for the preview. */
  preview: string;
}

interface Layout extends Size {
  zoom: number;
  offset: Point;
}

interface ImageCropperProps {
  /** Data URL of the original image. */
  src: string;
  fileName: string;
  /** The crop frame on screen, in px. Its shape is the shape of the result. */
  view: Size;
  /** Size of the saved image, in px (same shape as `view`). */
  output: Size;
  /** A round guide for avatars; otherwise the whole frame is kept. */
  guide?: 'circle' | 'frame';
  /**
   * Keep transparent areas (saved as PNG, or WebP if the PNG is too large); otherwise the
   * image is flattened onto white and saved as JPEG.
   */
  keepTransparency?: boolean;
  /** Largest file the server accepts, in bytes. */
  maxBytes?: number;
  /** Background behind the image inside the frame, e.g. the colour it will be shown on. */
  viewportClassName?: string;
  title: string;
  hint: ReactNode;
  applyLabel?: string;
  busy?: boolean;
  /** Controls under the frame instead of beside it, for wide frames (e.g. banners). */
  stacked?: boolean;
  onCancel: () => void;
  onApply: (image: CroppedImage) => void;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Drag (or arrow keys) to move the image, slider (or +/-) to zoom; the image always fills the
 * frame. Apply draws the framed part at `output` size and hands back a file ready to upload.
 */
export function ImageCropper({
  src,
  fileName,
  view,
  output,
  guide = 'frame',
  keepTransparency = false,
  maxBytes,
  viewportClassName = 'bg-slate-200',
  title,
  hint,
  applyLabel = 'Apply crop',
  busy = false,
  onCancel,
  onApply,
  stacked = false,
}: ImageCropperProps) {
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ pointer: Point; offset: Point } | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const scaleOf = (l: Layout) => coverScale(l, view) * l.zoom;

  const reset = (width: number, height: number) => {
    const scale = coverScale({ width, height }, view);
    setLayout({ width, height, zoom: 1, offset: centredOffset({ width, height }, scale, view) });
  };

  const move = (to: Point) => setLayout((l) => l && { ...l, offset: clampOffset(to, l, scaleOf(l), view) });

  const zoomTo = (zoom: number) =>
    setLayout((l) => {
      if (!l) return l;
      const next = { ...l, zoom: Math.min(MAX_ZOOM, Math.max(1, zoom)) };
      const offset = zoomAroundCentre(l.offset, scaleOf(l), scaleOf(next), view);
      return { ...next, offset: clampOffset(offset, l, scaleOf(next), view) };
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

  const apply = async () => {
    if (!layout || !image.current) return;
    const rect = sourceRect(layout.offset, scaleOf(layout), view);
    const canvas = document.createElement('canvas');
    canvas.width = output.width;
    canvas.height = output.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return setError('Your browser could not crop this image.');
    if (!keepTransparency) {
      ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background
      ctx.fillRect(0, 0, output.width, output.height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.current, rect.x, rect.y, rect.width, rect.height, 0, 0, output.width, output.height);

    setWorking(true);
    try {
      // PNG keeps transparency losslessly; WebP keeps it too, much smaller, if PNG is over the limit.
      const formats: Array<[string, string, number?]> = keepTransparency
        ? [
            ['image/png', 'png'],
            ['image/webp', 'webp', 0.92],
          ]
        : [['image/jpeg', 'jpg', 0.9]];
      for (const [type, extension, quality] of formats) {
        const blob = await toBlob(canvas, type, quality);
        // Some browsers silently fall back to PNG for formats they can't write.
        if (!blob || blob.type !== type) continue;
        if (maxBytes && blob.size > maxBytes) continue;
        const name = `${fileName.replace(/\.[^.]+$/, '') || 'image'}.${extension}`;
        onApply({ file: new File([blob], name, { type }), preview: canvas.toDataURL(type, quality) });
        return;
      }
      setError(
        maxBytes
          ? 'The cropped image is still too large. Try a smaller picture.'
          : 'Your browser could not crop this image.',
      );
    } finally {
      setWorking(false);
    }
  };

  const scale = layout ? scaleOf(layout) : 1;
  const pending = working || busy;
  return (
    <div
      className={cn(
        'flex flex-col gap-4 rounded-md border border-slate-200 bg-slate-50 p-3',
        !stacked && 'sm:flex-row',
      )}
    >
      <div
        role="application"
        aria-label="Crop area. Drag or use the arrow keys to move the image, plus and minus to zoom."
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKeyDown}
        className={cn(
          'relative shrink-0 cursor-grab touch-none overflow-hidden rounded-md select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:cursor-grabbing',
          stacked ? 'self-center' : 'self-start',
          viewportClassName,
        )}
        style={{ width: view.width, height: view.height }}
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
        {guide === 'circle' ? (
          // What shows in circular photos; the corners are dimmed.
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(15,23,42,0.5)] ring-2 ring-white/90"
          />
        ) : (
          // Rule-of-thirds lines help place the subject.
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-md ring-2 ring-white/80 ring-inset"
            style={THIRDS}
          />
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <p className="text-sm font-medium text-slate-900">{title}</p>
          <div className="mt-0.5 text-xs text-slate-500">{hint}</div>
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
          <Button type="button" size="sm" onClick={() => void apply()} disabled={!layout} isLoading={pending}>
            {applyLabel}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!layout || pending}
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
