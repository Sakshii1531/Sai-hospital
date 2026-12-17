import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, RefreshCw } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { ImageCropper } from '@/components/media';
import { Alert, TextField, buttonStyles } from '@/components/ui';
import { useMediaQuery } from '@/hooks/use-media-query';
import { applyServerErrors } from '@/lib/form';
import { cn } from '@/lib/cn';
import { readAsDataUrl } from '@/lib/crop';
import { mediaUrl } from '@/lib/media';
import type { Banner } from '@/types/api';

import {
  BANNER_IMAGE_MAX_MB,
  BANNER_IMAGE_TYPES,
  BANNER_OUTPUT,
  BANNER_SOURCE_MAX_MB,
  useCreateBanner,
  useSetBannerImage,
  useUpdateBanner,
} from '../api';

/** The crop frame on screen, in the banner's 2:1 shape: large in the wide dialog, smaller on phones. */
const CROP_VIEW_WIDE = { width: 640, height: 320 };
const CROP_VIEW_NARROW = { width: 280, height: 140 };

/** Pages admins most often point a banner at. */
const QUICK_LINKS = [
  { label: 'Book appointment', to: '/book-appointment' },
  { label: 'Find a doctor', to: '/doctors' },
  { label: 'Lab tests', to: '/tests' },
  { label: 'Membership', to: '/membership' },
  { label: 'About us', to: '/about' },
  { label: 'Contact', to: '/contact' },
];

const schema = z.object({
  title: z.string().trim().max(80, 'At most 80 characters'),
  subtitle: z.string().trim().max(140, 'At most 140 characters'),
  link: z
    .string()
    .trim()
    .max(300)
    .refine(
      (v) => v === '' || /^\/(?!\/)\S*$/.test(v) || /^https?:\/\/\S+$/i.test(v),
      'Use a page of this site (starting with /) or a full address starting with https://',
    ),
});

type Picture =
  | { kind: 'current' }
  | {
      kind: 'cropping';
      src: string;
      name: string;
      type: string;
      before: Exclude<Picture, { kind: 'cropping' }>;
    }
  | { kind: 'new'; file: File; preview: string };

export function BannerForm({ banner, onDone }: { banner?: Banner; onDone: () => void }) {
  const inputId = useId();
  const create = useCreateBanner();
  const update = useUpdateBanner();
  const setImage = useSetBannerImage();
  const [picture, setPicture] = useState<Picture>({ kind: 'current' });
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { title: banner?.title ?? '', subtitle: banner?.subtitle ?? '', link: banner?.link ?? '' },
  });
  const [title, subtitle, link] = useWatch({ control, name: ['title', 'subtitle', 'link'] });
  const cropView = useMediaQuery('(min-width: 48rem)') ? CROP_VIEW_WIDE : CROP_VIEW_NARROW;
  const currentUrl = banner ? mediaUrl(banner.imageUrl) : undefined;
  const shown = picture.kind === 'new' ? picture.preview : currentUrl;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!BANNER_IMAGE_TYPES.includes(file.type)) return setPictureError('Choose a JPG, PNG or WebP image.');
    if (file.size > BANNER_SOURCE_MAX_MB * 1024 * 1024) {
      return setPictureError(`Choose an image of ${BANNER_SOURCE_MAX_MB} MB or smaller.`);
    }
    try {
      const src = await readAsDataUrl(file);
      setPictureError(null);
      setPicture((before) => ({
        kind: 'cropping',
        src,
        name: file.name,
        type: file.type,
        before: before.kind === 'cropping' ? before.before : before,
      }));
    } catch {
      setPictureError('This file could not be read. Try another one.');
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (picture.kind === 'cropping') return setPictureError('Apply or cancel the crop first.');

    if (!banner) {
      if (picture.kind !== 'new') return setPictureError('Add the banner picture.');
      create.mutate({ ...values, image: picture.file }, { onSuccess: onDone, onError });
      return;
    }
    try {
      // "" clears a field, so send every one.
      await update.mutateAsync({ id: banner.id, data: values });
      if (picture.kind === 'new') await setImage.mutateAsync({ id: banner.id, image: picture.file });
      onDone();
    } catch (error) {
      onError(error);
    }
  });

  const isPending = create.isPending || update.isPending || setImage.isPending;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {formError && <Alert tone="error">{formError}</Alert>}

      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">Picture</p>
          <p className="text-xs text-slate-500">
            {BANNER_OUTPUT.width} × {BANNER_OUTPUT.height} px · JPG, PNG or WebP
          </p>
        </div>
        {picture.kind === 'cropping' ? (
          <ImageCropper
            // A new frame size needs a fresh layout.
            key={cropView.width}
            src={picture.src}
            fileName={picture.name}
            view={cropView}
            output={BANNER_OUTPUT}
            stacked
            // Nothing of the picture is cut unless the admin zooms in: the space around it is filled.
            allowPad
            keepTransparency={picture.type !== 'image/jpeg'}
            maxBytes={BANNER_IMAGE_MAX_MB * 1024 * 1024}
            title="Crop banner"
            hint="The whole picture fits by default. Zoom in to fill the frame instead (the edges are then cut). Keep text away from the edges."
            applyLabel="Use this crop"
            onCancel={() => setPicture(picture.before)}
            onApply={({ file, preview }) => setPicture({ kind: 'new', file, preview })}
          />
        ) : shown ? (
          <div className="group relative aspect-[2/1] overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
            <img src={shown} alt="Banner preview" className="size-full object-cover" />
            {(title || subtitle) && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent px-5 pt-12 pb-4 text-white">
                {title && <p className="line-clamp-1 text-lg font-semibold drop-shadow-sm">{title}</p>}
                {subtitle && <p className="line-clamp-1 text-sm text-white/85">{subtitle}</p>}
              </div>
            )}
            <label
              htmlFor={inputId}
              className={cn(
                buttonStyles({ variant: 'secondary', size: 'sm' }),
                'absolute top-3 right-3 cursor-pointer shadow-sm',
              )}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Change picture
            </label>
          </div>
        ) : (
          <label
            htmlFor={inputId}
            className="flex aspect-[2/1] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand-600 shadow-sm ring-1 ring-slate-200">
              <ImagePlus className="size-6" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-slate-800">Choose a picture</span>
              <span className="block text-xs text-slate-500">
                Wide 2:1 image, up to {BANNER_SOURCE_MAX_MB} MB. You can crop it next.
              </span>
            </span>
          </label>
        )}
        <input
          id={inputId}
          type="file"
          accept={BANNER_IMAGE_TYPES.join(',')}
          className="sr-only"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = ''; // allow picking the same file again
          }}
        />
        {pictureError && <p className="text-xs text-red-600">{pictureError}</p>}
      </section>

      <section className="space-y-4 border-t border-slate-100 pt-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Title (optional)"
            placeholder="e.g. Free heart check-up camp"
            maxLength={80}
            error={errors.title?.message}
            {...register('title')}
          />
          <TextField
            label="Subtitle (optional)"
            placeholder="e.g. Every Sunday, 9 am to 1 pm"
            maxLength={140}
            error={errors.subtitle?.message}
            {...register('subtitle')}
          />
        </div>
        <p className="-mt-2 text-xs text-slate-500">
          Shown over the bottom of the picture. Leave empty if the picture already has its text.
        </p>
        <div className="space-y-2">
          <TextField
            label="Opens when tapped (optional)"
            placeholder="/doctors or https://…"
            maxLength={300}
            error={errors.link?.message}
            {...register('link')}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-slate-500">Quick pick:</span>
            {QUICK_LINKS.map((q) => (
              <button
                key={q.to}
                type="button"
                onClick={() => setValue('link', q.to, { shouldValidate: true, shouldDirty: true })}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                  link === q.to
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-200 text-slate-600 hover:border-brand-300 hover:text-brand-700',
                )}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <FormActions
        onCancel={onDone}
        isPending={isPending}
        submitLabel={banner ? 'Save changes' : 'Add banner'}
      />
    </form>
  );
}
