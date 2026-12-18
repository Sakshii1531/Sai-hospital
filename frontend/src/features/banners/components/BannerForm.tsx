import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { Alert, Switch, TextField } from '@/components/ui';
import { applyServerErrors } from '@/lib/form';
import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import type { Banner } from '@/types/api';

import {
  BANNER_PHONE,
  BANNER_SOURCE_MAX_MB,
  BANNER_WIDE,
  useCreateBanner,
  useSetBannerImage,
  useSetBannerMobileImage,
  useUpdateBanner,
} from '../api';
import { BannerPictureField, type PictureState } from './BannerPictureField';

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

export function BannerForm({ banner, onDone }: { banner?: Banner; onDone: () => void }) {
  const create = useCreateBanner();
  const update = useUpdateBanner();
  const setImage = useSetBannerImage();
  const setMobileImage = useSetBannerMobileImage();
  const [picture, setPicture] = useState<PictureState>({ kind: 'current' });
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [phonePicture, setPhonePicture] = useState<PictureState>({ kind: 'current' });
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [showOnDesktop, setShowOnDesktop] = useState(banner?.showOnDesktop ?? true);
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
  const currentUrl = mediaUrl(banner?.imageUrl);
  // While the main picture is being cropped, the phone preview keeps the one before it.
  const settled = picture.kind === 'cropping' ? picture.before : picture;
  const wideUrl = settled.kind === 'new' ? settled.preview : currentUrl;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const onError = (error: unknown) => setFormError(applyServerErrors(error, setError));
    if (picture.kind === 'cropping') return setPictureError('Apply or cancel the crop first.');
    if (phonePicture.kind === 'cropping') return setPhoneError('Apply or cancel the crop first.');

    if (!banner) {
      if (picture.kind !== 'new') return setPictureError('Add the banner picture.');
      const mobileImage = phonePicture.kind === 'new' ? phonePicture.file : undefined;
      create.mutate(
        { ...values, showOnDesktop, image: picture.file, mobileImage },
        { onSuccess: onDone, onError },
      );
      return;
    }
    try {
      // "" clears a field, so send every one.
      await update.mutateAsync({ id: banner.id, data: { ...values, showOnDesktop } });
      if (picture.kind === 'new') await setImage.mutateAsync({ id: banner.id, image: picture.file });
      if (phonePicture.kind === 'new') {
        await setMobileImage.mutateAsync({ id: banner.id, image: phonePicture.file });
      } else if (phonePicture.kind === 'none' && banner.mobileImageUrl) {
        await setMobileImage.mutateAsync({ id: banner.id, image: null });
      }
      onDone();
    } catch (error) {
      onError(error);
    }
  });

  const isPending = create.isPending || update.isPending || setImage.isPending || setMobileImage.isPending;
  const caption = (title || subtitle) && (
    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent px-5 pt-12 pb-4 text-white">
      {title && <p className="line-clamp-1 text-lg font-semibold drop-shadow-sm">{title}</p>}
      {subtitle && <p className="line-clamp-1 text-sm text-white/85">{subtitle}</p>}
    </div>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {formError && <Alert tone="error">{formError}</Alert>}

      <BannerPictureField
        label="Desktop and tablet picture"
        shape={BANNER_WIDE}
        cropWidth={{ wide: 640, narrow: 280 }}
        state={picture}
        onChange={(next) => {
          setPicture(next);
          setPictureError(null);
        }}
        currentUrl={currentUrl}
        emptyHint={`Wide 2:1 image (JPG, PNG or WebP), up to ${BANNER_SOURCE_MAX_MB} MB. You can crop it next.`}
        caption={caption}
        error={pictureError}
        onError={setPictureError}
      />
      <BannerPictureField
        label="Phone picture (optional)"
        shape={BANNER_PHONE}
        cropWidth={{ wide: 420, narrow: 280 }}
        className="max-w-sm"
        state={phonePicture}
        onChange={(next) => {
          setPhonePicture(next);
          setPhoneError(null);
        }}
        currentUrl={mediaUrl(banner?.mobileImageUrl)}
        fallbackUrl={wideUrl}
        fallbackNote="Phones show the picture above with its sides cut, like this. Add a 3:2 picture if something important is missing."
        emptyHint="3:2 image. Without one, phones show the picture above with its sides cut."
        removable
        caption={caption}
        error={phoneError}
        onError={setPhoneError}
      />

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

      <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-5">
        <div>
          <p className="text-sm font-medium text-slate-900">Show on the desktop website</p>
          <p className="text-xs text-slate-500">
            In a slider under the home page&apos;s main banner, where its bottom edge is cut a little. Phones
            and tablets show it either way.
          </p>
        </div>
        <Switch checked={showOnDesktop} onChange={setShowOnDesktop} label="Show on the desktop website" />
      </div>

      <FormActions
        onCancel={onDone}
        isPending={isPending}
        submitLabel={banner ? 'Save changes' : 'Add banner'}
      />
    </form>
  );
}
