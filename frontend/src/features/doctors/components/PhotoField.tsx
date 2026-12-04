import { Crop, ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

import { Avatar, Button, buttonStyles } from '@/components/ui';
import { cn } from '@/lib/cn';

import { PHOTO_SOURCE_MAX_MB, PHOTO_TYPES } from '../api';
import { PhotoCropper } from './PhotoCropper';

/** The photo as picked, kept so the crop can be adjusted again. */
interface Original {
  name: string;
  /** Data URL. */
  src: string;
}

/** What the form will do with the photo on save. */
export type PhotoChange =
  | { kind: 'keep' }
  | { kind: 'remove' }
  /** Chosen and cropped: uploaded on save. */
  | { kind: 'new'; file: File; preview: string; original: Original }
  /** Cropper open; `before` is restored on Cancel. The form must not save in this state. */
  | { kind: 'cropping'; original: Original; before: Exclude<PhotoChange, { kind: 'cropping' }> };

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** Profile photo picker with a crop step; the form uploads the cropped photo on save. */
export function PhotoField({
  name,
  currentUrl,
  value,
  onChange,
}: {
  name: string;
  currentUrl?: string;
  value: PhotoChange;
  onChange: (change: PhotoChange) => void;
}) {
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);

  if (value.kind === 'cropping') {
    return (
      <div className="space-y-1.5">
        <p className="text-[13px] font-medium text-slate-700">Profile photo (optional)</p>
        <PhotoCropper
          src={value.original.src}
          fileName={value.original.name}
          onCancel={() => onChange(value.before)}
          onApply={({ file, preview }) => onChange({ kind: 'new', file, preview, original: value.original })}
        />
      </div>
    );
  }

  const shown = value.kind === 'new' ? value.preview : value.kind === 'remove' ? undefined : currentUrl;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setError('Choose a JPG, PNG or WebP image.');
    if (file.size > PHOTO_SOURCE_MAX_MB * 1024 * 1024) {
      return setError(`Choose an image of ${PHOTO_SOURCE_MAX_MB} MB or smaller.`);
    }
    try {
      const src = await readAsDataUrl(file);
      setError(null);
      onChange({ kind: 'cropping', original: { name: file.name, src }, before: value });
    } catch {
      setError('This file could not be read. Try another one.');
    }
  };

  return (
    <div className="flex items-center gap-4">
      <Avatar name={name || '?'} src={shown} size="xl" />
      <div className="space-y-1.5">
        <p className="text-[13px] font-medium text-slate-700">Profile photo (optional)</p>
        <div className="flex flex-wrap gap-2">
          <label
            htmlFor={inputId}
            className={cn(buttonStyles({ variant: 'secondary', size: 'sm' }), 'cursor-pointer')}
          >
            <ImagePlus className="size-4" aria-hidden="true" />
            {shown ? 'Change photo' : 'Upload photo'}
          </label>
          <input
            id={inputId}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            className="sr-only"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = ''; // allow picking the same file again
            }}
          />
          {value.kind === 'new' && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onChange({ kind: 'cropping', original: value.original, before: value })}
            >
              <Crop className="size-4" aria-hidden="true" />
              Adjust crop
            </Button>
          )}
          {shown && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() =>
                onChange(value.kind === 'new' && !currentUrl ? { kind: 'keep' } : { kind: 'remove' })
              }
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Remove
            </Button>
          )}
          {value.kind !== 'keep' && currentUrl && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ kind: 'keep' })}>
              Undo
            </Button>
          )}
        </div>
        <p className={error ? 'text-xs text-red-600' : 'text-xs text-slate-500'}>
          {error ?? `JPG, PNG or WebP, up to ${PHOTO_SOURCE_MAX_MB} MB. You can crop it after choosing.`}
        </p>
      </div>
    </div>
  );
}
