import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

import { ImageCropper } from '@/components/media';
import { Button, buttonStyles } from '@/components/ui';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { readAsDataUrl } from '@/lib/crop';

import { BANNER_IMAGE_MAX_MB, BANNER_IMAGE_TYPES, BANNER_SOURCE_MAX_MB, type BannerShape } from '../api';
import { BannerPicture } from './BannerPicture';

type Settled = { kind: 'current' } | { kind: 'none' } | { kind: 'new'; file: File; preview: string };
/** What the admin has done with one of the banner's pictures. */
export type PictureState =
  Settled | { kind: 'cropping'; src: string; name: string; type: string; before: Settled };

interface BannerPictureFieldProps {
  label: string;
  shape: BannerShape;
  /** The crop frame's width on screen, in px: in the wide dialog, and on phones. */
  cropWidth: { wide: number; narrow: number };
  state: PictureState;
  onChange: (next: PictureState) => void;
  /** The saved picture, shown while the state is "current". */
  currentUrl?: string;
  /** Shown while there is no picture of its own. */
  fallbackUrl?: string;
  fallbackNote?: ReactNode;
  emptyHint: string;
  removable?: boolean;
  caption?: ReactNode;
  className?: string;
  error?: string | null;
  onError: (message: string | null) => void;
}

/** One of a banner's pictures: choose, crop to shape, and see it as the app will show it. */
export function BannerPictureField({
  label,
  shape,
  cropWidth,
  state,
  onChange,
  currentUrl,
  fallbackUrl,
  fallbackNote,
  emptyHint,
  removable = false,
  caption,
  className,
  error,
  onError,
}: BannerPictureFieldProps) {
  const inputId = useId();
  const [reading, setReading] = useState(false);
  const ratio = shape.width / shape.height;
  const viewWidth = useMediaQuery('(min-width: 48rem)') ? cropWidth.wide : cropWidth.narrow;
  const own = state.kind === 'new' ? state.preview : state.kind === 'current' ? currentUrl : undefined;
  const shown = own ?? fallbackUrl;

  const pick = async (file: File | undefined) => {
    if (!file || state.kind === 'cropping') return;
    if (!BANNER_IMAGE_TYPES.includes(file.type)) return onError('Choose a JPG, PNG or WebP image.');
    if (file.size > BANNER_SOURCE_MAX_MB * 1024 * 1024) {
      return onError(`Choose an image of ${BANNER_SOURCE_MAX_MB} MB or smaller.`);
    }
    setReading(true);
    try {
      const src = await readAsDataUrl(file);
      onError(null);
      onChange({ kind: 'cropping', src, name: file.name, type: file.type, before: state });
    } catch {
      onError('This file could not be read. Try another one.');
    } finally {
      setReading(false);
    }
  };

  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        <p className="text-xs text-slate-500">
          {shape.width} × {shape.height} px
        </p>
      </div>
      {state.kind === 'cropping' ? (
        <ImageCropper
          // A new frame size needs a fresh layout.
          key={viewWidth}
          src={state.src}
          fileName={state.name}
          view={{ width: viewWidth, height: viewWidth / ratio }}
          output={shape}
          stacked
          allowPad
          keepTransparency={state.type !== 'image/jpeg'}
          maxBytes={BANNER_IMAGE_MAX_MB * 1024 * 1024}
          title="Crop banner"
          hint="The picture fills the frame. Drag it to choose what shows, and keep faces and text inside. “Fit whole picture” cuts nothing and blurs the space around it."
          applyLabel="Use this crop"
          onCancel={() => onChange(state.before)}
          onApply={({ file, preview }) => onChange({ kind: 'new', file, preview })}
        />
      ) : (
        <div className={className}>
          {shown ? (
            <div
              className="relative overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200"
              style={{ aspectRatio: ratio }}
            >
              <BannerPicture src={shown} frameRatio={ratio} alt={`${label} preview`} />
              {caption}
              <div className="absolute top-3 right-3 flex gap-2">
                {removable && own && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="shadow-sm"
                    aria-label={`Remove ${label.toLowerCase()}`}
                    onClick={() => onChange({ kind: 'none' })}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                )}
                <label
                  htmlFor={inputId}
                  className={cn(
                    buttonStyles({ variant: 'secondary', size: 'sm' }),
                    'cursor-pointer shadow-sm',
                  )}
                >
                  {own ? (
                    <RefreshCw className="size-4" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="size-4" aria-hidden="true" />
                  )}
                  {own ? 'Change picture' : 'Add picture'}
                </label>
              </div>
            </div>
          ) : (
            <label
              htmlFor={inputId}
              style={{ aspectRatio: ratio }}
              className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand-600 shadow-sm ring-1 ring-slate-200">
                <ImagePlus className="size-6" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-800">Choose a picture</span>
                <span className="block text-xs text-slate-500">{emptyHint}</span>
              </span>
            </label>
          )}
          {!own && shown && fallbackNote && <p className="mt-2 text-xs text-slate-500">{fallbackNote}</p>}
        </div>
      )}
      <input
        id={inputId}
        type="file"
        aria-label={label}
        disabled={reading || state.kind === 'cropping'}
        accept={BANNER_IMAGE_TYPES.join(',')}
        className="sr-only"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = ''; // allow picking the same file again
        }}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </section>
  );
}
