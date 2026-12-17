import { Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  centredOffset,
  clampOffset,
  containScale,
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
  /** Size of the saved image, in px (same shape as `view`; smaller when zoomed out to fit). */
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
  /**
   * Lets the image be zoomed out until all of it fits inside the frame, e.g. a wide logo in a
   * square. Opens fitted; zoomed out, only the image is saved, not the empty space around it.
   */
  allowFit?: boolean;
  /**
   * Lets the image be zoomed out until all of it fits, keeping the frame's shape: the empty space
   * is filled with a blurred copy of the image or a colour (chosen under the frame) and saved as
   * part of it. Opens fitted, so nothing is cut unless the user zooms in. For banners, whose
   * shape is fixed wherever they are shown.
   */
  allowPad?: boolean;
  /** Controls under the frame instead of beside it, for wide frames (e.g. banners). */
  stacked?: boolean;
  onCancel: () => void;
  onApply: (image: CroppedImage) => void;
}

/** What fills the frame around a picture zoomed out to fit (allowPad). */
type Backdrop = { kind: 'blur' } | { kind: 'colour'; colour: string };

/**
 * A soft, blurred copy of the image covering `width` × `height`: drawn tiny, then stretched back
 * with smoothing (works in every browser, unlike canvas filters).
 */
function drawBlurred(ctx: CanvasRenderingContext2D, img: HTMLImageElement, width: number, height: number) {
  const small = document.createElement('canvas');
  small.width = 32;
  small.height = Math.max(1, Math.round((32 * height) / width));
  const sctx = small.getContext('2d');
  if (!sctx) return;
  const s = coverScale({ width: img.naturalWidth, height: img.naturalHeight }, small);
  sctx.drawImage(
    img,
    (small.width - img.naturalWidth * s) / 2,
    (small.height - img.naturalHeight * s) / 2,
    img.naturalWidth * s,
    img.naturalHeight * s,
  );
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, width, height);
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
  allowFit = false,
  allowPad = false,
}: ImageCropperProps) {
  const [backdrop, setBackdrop] = useState<Backdrop>({ kind: 'blur' });
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<{ pointer: Point; offset: Point } | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const scaleOf = (l: Layout) => coverScale(l, view) * l.zoom;
  /** Zoom 1 fills the frame; with allowFit it can go down to the whole image fitting inside. */
  const minZoomOf = (l: Pick<Layout, 'width' | 'height'>) =>
    allowFit || allowPad ? containScale(l, view) / coverScale(l, view) : 1;
  const minZoom = layout ? minZoomOf(layout) : 1;

  const reset = (width: number, height: number) => {
    const zoom = minZoomOf({ width, height });
    const scale = coverScale({ width, height }, view) * zoom;
    setLayout({ width, height, zoom, offset: centredOffset({ width, height }, scale, view) });
  };

  const move = (to: Point) => setLayout((l) => l && { ...l, offset: clampOffset(to, l, scaleOf(l), view) });

  const zoomTo = (zoom: number) =>
    setLayout((l) => {
      if (!l) return l;
      const next = { ...l, zoom: Math.min(MAX_ZOOM, Math.max(minZoomOf(l), zoom)) };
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
    // Zoomed out to fit (allowFit): only the part of the frame the image covers is saved, so a
    // wide logo comes out wide, without empty space around it. Otherwise the whole frame.
    const scale = scaleOf(layout);
    const k = output.width / view.width;
    const shown =
      layout.zoom >= 1 || allowPad
        ? { x: 0, y: 0, width: view.width, height: view.height }
        : (() => {
            const x = Math.max(0, layout.offset.x);
            const y = Math.max(0, layout.offset.y);
            return {
              x,
              y,
              width: Math.min(view.width, layout.offset.x + layout.width * scale) - x,
              height: Math.min(view.height, layout.offset.y + layout.height * scale) - y,
            };
          })();
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(shown.width * k));
    canvas.height = Math.max(1, Math.round(shown.height * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) return setError('Your browser could not crop this image.');
    if (!keepTransparency) {
      ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingQuality = 'high';
    if (allowPad && layout.zoom < 1) {
      // The whole frame is kept: the space around the picture gets the chosen backdrop.
      if (backdrop.kind === 'blur') drawBlurred(ctx, image.current, canvas.width, canvas.height);
      else {
        ctx.fillStyle = backdrop.colour;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(
        image.current,
        layout.offset.x * k,
        layout.offset.y * k,
        layout.width * scale * k,
        layout.height * scale * k,
      );
    } else if (layout.zoom >= 1) {
      ctx.drawImage(
        image.current,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    } else {
      ctx.drawImage(
        image.current,
        (shown.x - layout.offset.x) / scale,
        (shown.y - layout.offset.y) / scale,
        shown.width / scale,
        shown.height / scale,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    }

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
        style={{
          width: view.width,
          height: view.height,
          ...(allowPad && backdrop.kind === 'colour' && { backgroundColor: backdrop.colour }),
        }}
      >
        {allowPad && backdrop.kind === 'blur' && layout && layout.zoom < 1 && (
          // What fills the space around the picture when it is saved.
          <img
            src={src}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none absolute inset-0 size-full scale-110 object-cover blur-xl"
          />
        )}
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
            disabled={!layout || layout.zoom <= minZoom}
            onClick={() => layout && zoomTo(layout.zoom - 0.2)}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-40"
          >
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <input
            type="range"
            aria-label="Zoom"
            min={minZoom}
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
        {allowPad && layout && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={layout.zoom <= minZoom}
              onClick={() => reset(layout.width, layout.height)}
            >
              <Maximize2 className="size-3.5" aria-hidden="true" />
              Fit whole picture
            </Button>
            {layout.zoom < 1 && (
              <>
                <span className="ml-1 text-slate-500">Fill the space with</span>
                <div
                  className="inline-flex rounded-md border border-slate-200 bg-white p-0.5"
                  role="radiogroup"
                  aria-label="Fill the space with"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={backdrop.kind === 'blur'}
                    onClick={() => setBackdrop({ kind: 'blur' })}
                    className={cn(
                      'rounded px-2 py-1 font-medium',
                      backdrop.kind === 'blur'
                        ? 'bg-brand-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100',
                    )}
                  >
                    Blurred picture
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={backdrop.kind === 'colour'}
                    onClick={() =>
                      setBackdrop((b) => (b.kind === 'colour' ? b : { kind: 'colour', colour: '#ffffff' }))
                    }
                    className={cn(
                      'rounded px-2 py-1 font-medium',
                      backdrop.kind === 'colour'
                        ? 'bg-brand-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100',
                    )}
                  >
                    Colour
                  </button>
                </div>
                {backdrop.kind === 'colour' && (
                  <input
                    type="color"
                    aria-label="Fill colour"
                    value={backdrop.colour}
                    onChange={(e) => setBackdrop({ kind: 'colour', colour: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                  />
                )}
              </>
            )}
          </div>
        )}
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
