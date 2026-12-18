import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { FormActions } from '@/components/data';
import { ImageCropper } from '@/components/media';
import {
  Alert,
  Button,
  DateField,
  SegmentedTabs,
  SelectField,
  Switch,
  TextAreaField,
  TextField,
} from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useDiagnosticTests } from '@/features/diagnostics';
import { useDoctors } from '@/features/doctors';
import { usePlans } from '@/features/memberships';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { readAsDataUrl } from '@/lib/crop';
import { applyServerErrors } from '@/lib/form';
import { mediaUrl } from '@/lib/media';
import type { Announcement } from '@/types/api';

import {
  ANNOUNCEMENT_IMAGE_MAX_MB,
  ANNOUNCEMENT_IMAGE_OUTPUT,
  ANNOUNCEMENT_IMAGE_TYPES,
  ANNOUNCEMENT_SOURCE_MAX_MB,
  useCreateAnnouncement,
  useRemoveAnnouncementImage,
  useSetAnnouncementImage,
  useUpdateAnnouncement,
  type AnnouncementKind,
} from '../api';

const CROP_VIEW_WIDE = { width: 640, height: 320 };
const CROP_VIEW_NARROW = { width: 280, height: 140 };

const BADGES: Record<AnnouncementKind, string[]> = {
  announcement: ['New', 'Urgent', 'Important', 'Update'],
  offer: ['Limited offer', 'Free camp', 'New', 'Save 20%'],
};

/** Site pages an item can point at without picking a record. */
const PAGES = [
  { value: '/book-appointment', label: 'Book appointment' },
  { value: '/doctors', label: 'Find a doctor' },
  { value: '/tests', label: 'Lab tests' },
  { value: '/home-collection/book', label: 'Home sample collection' },
  { value: '/membership', label: 'Membership plans' },
  { value: '/about', label: 'About us' },
  { value: '/contact', label: 'Contact' },
];

type LinkKind = 'none' | 'test' | 'plan' | 'doctor' | 'page' | 'external';
const LINK_KINDS: Array<{ value: LinkKind; label: string }> = [
  { value: 'none', label: 'No button' },
  { value: 'test', label: 'A lab test' },
  { value: 'plan', label: 'A membership plan' },
  { value: 'doctor', label: 'A doctor (booking page)' },
  { value: 'page', label: 'A page of this site' },
  { value: 'external', label: 'An external website' },
];

const testLink = (name: string) => `/tests?search=${encodeURIComponent(name)}`;
const planLink = (id: string) => `/membership/join/${id}`;
const doctorLink = (d: { id: string; branch: { id: string }; department: { id: string } }) =>
  `/book-appointment?${new URLSearchParams({ branchId: d.branch.id, departmentId: d.department.id, doctorId: d.id })}`;

/** What kind of target a stored link is, to show the right picker when editing. */
function linkKindOf(link?: string): LinkKind {
  if (!link) return 'none';
  if (/^https?:\/\//i.test(link)) return 'external';
  if (link.startsWith('/tests?search=')) return 'test';
  if (link.startsWith('/membership/join/')) return 'plan';
  if (link.startsWith('/book-appointment?') && link.includes('doctorId=')) return 'doctor';
  return 'page';
}

const DEFAULT_LABEL: Record<LinkKind, string> = {
  none: '',
  test: 'Book this test',
  plan: 'Join now',
  doctor: 'Book a visit',
  page: 'Learn more',
  external: 'Learn more',
};

const date = z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date')]);
const schema = z
  .object({
    kind: z.enum(['announcement', 'offer']),
    title: z.string().trim().min(2, 'Give it a title').max(100, 'At most 100 characters'),
    description: z.string().trim().max(300, 'At most 300 characters'),
    badge: z.string().trim().max(24, 'At most 24 characters'),
    ctaLink: z
      .string()
      .trim()
      .max(300)
      .refine(
        (v) => v === '' || /^\/(?!\/)\S*$/.test(v) || /^https?:\/\/\S+$/i.test(v),
        'Use a page of this site (starting with /) or a full address starting with https://',
      ),
    ctaLabel: z.string().trim().max(30, 'At most 30 characters'),
    branchId: z.string(),
    startDate: date,
    endDate: date,
    isActive: z.boolean(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
    path: ['endDate'],
    message: 'The last day must be on or after the first day',
  });
type Values = z.infer<typeof schema>;

type Picture =
  | { kind: 'current' }
  | { kind: 'removed' }
  | {
      kind: 'cropping';
      src: string;
      name: string;
      type: string;
      before: Exclude<Picture, { kind: 'cropping' }>;
    }
  | { kind: 'new'; file: File; preview: string };

export function AnnouncementForm({
  item,
  kind: initialKind,
  onDone,
}: {
  item?: Announcement;
  kind: AnnouncementKind;
  onDone: () => void;
}) {
  const inputId = useId();
  const create = useCreateAnnouncement();
  const update = useUpdateAnnouncement();
  const setImage = useSetAnnouncementImage();
  const removeImage = useRemoveAnnouncementImage();
  const branches = useBranchOptions();
  const [linkKind, setLinkKind] = useState<LinkKind>(linkKindOf(item?.ctaLink));
  const tests = useDiagnosticTests(
    { page: 1, limit: 100, isActive: 'true' },
    { enabled: linkKind === 'test' },
  );
  const plans = usePlans({ page: 1, limit: 100, isActive: 'true' }, { enabled: linkKind === 'plan' });
  const doctors = useDoctors({ page: 1, limit: 100, isActive: 'true' }, { enabled: linkKind === 'doctor' });
  const [picture, setPicture] = useState<Picture>({ kind: 'current' });
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const cropView = useMediaQuery('(min-width: 48rem)') ? CROP_VIEW_WIDE : CROP_VIEW_NARROW;

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      kind: item?.kind ?? initialKind,
      title: item?.title ?? '',
      description: item?.description ?? '',
      badge: item?.badge ?? '',
      ctaLink: item?.ctaLink ?? '',
      ctaLabel: item?.ctaLabel ?? '',
      branchId: item?.branch?.id ?? '',
      startDate: item?.startDate ?? '',
      endDate: item?.endDate ?? '',
      isActive: item?.isActive ?? true,
    },
  });
  const [kind, badge, ctaLink, ctaLabel, isActive] = useWatch({
    control,
    name: ['kind', 'badge', 'ctaLink', 'ctaLabel', 'isActive'],
  });

  const currentUrl = item?.imageUrl ? mediaUrl(item.imageUrl) : undefined;
  const shown =
    picture.kind === 'new' ? picture.preview : picture.kind === 'current' ? currentUrl : undefined;

  const chooseLinkKind = (next: LinkKind) => {
    setLinkKind(next);
    setValue('ctaLink', '', { shouldValidate: false, shouldDirty: true });
    // A label that was one of ours follows the new target; one the admin wrote stays.
    if (!ctaLabel || Object.values(DEFAULT_LABEL).includes(ctaLabel))
      setValue('ctaLabel', DEFAULT_LABEL[next], { shouldDirty: true });
  };
  const setLink = (link: string) => setValue('ctaLink', link, { shouldValidate: true, shouldDirty: true });

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!ANNOUNCEMENT_IMAGE_TYPES.includes(file.type))
      return setPictureError('Choose a JPG, PNG or WebP image.');
    if (file.size > ANNOUNCEMENT_SOURCE_MAX_MB * 1024 * 1024)
      return setPictureError(`Choose an image of ${ANNOUNCEMENT_SOURCE_MAX_MB} MB or smaller.`);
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
    if (picture.kind === 'cropping') return setPictureError('Apply or cancel the crop first.');
    if (linkKind !== 'none' && !values.ctaLink) {
      setError('ctaLink', { message: 'Choose where the button goes, or pick “No button”' });
      return;
    }
    const data = {
      ...values,
      ...(linkKind === 'none' && { ctaLink: '', ctaLabel: '' }),
    };
    try {
      let id = item?.id;
      if (id) await update.mutateAsync({ id, data });
      else {
        const { isActive: active, ...rest } = data;
        // "" means none: a new item simply leaves those out.
        const created = await create.mutateAsync({
          ...(Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== '')) as typeof rest),
          isActive: active,
        });
        id = created.id;
      }
      if (picture.kind === 'new') await setImage.mutateAsync({ id, image: picture.file });
      if (picture.kind === 'removed' && item?.imageUrl) await removeImage.mutateAsync(id);
      onDone();
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  const isPending = create.isPending || update.isPending || setImage.isPending || removeImage.isPending;
  const chip = (active: boolean) =>
    cn(
      'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
      active
        ? 'border-brand-600 bg-brand-600 text-white'
        : 'border-slate-200 text-slate-600 hover:border-brand-300 hover:text-brand-700',
    );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {formError && <Alert tone="error">{formError}</Alert>}

      <section className="space-y-4">
        <SegmentedTabs
          label="Type"
          tabs={[
            { value: 'announcement', label: 'Announcement' },
            { value: 'offer', label: 'Offer / camp' },
          ]}
          value={kind}
          onChange={(v) => setValue('kind', v, { shouldDirty: true })}
        />
        <p className="-mt-2 text-xs text-slate-500">
          {kind === 'announcement'
            ? 'Notices and alerts: shown one at a time in the slim strip under the header of the home page.'
            : 'Promotions and health camps: shown as cards in the “Offers & camps” section of the home page.'}
        </p>
        <TextField
          label="Title"
          placeholder={
            kind === 'announcement' ? 'e.g. OPD closed on 25 December' : 'e.g. Free diabetes check-up camp'
          }
          maxLength={100}
          error={errors.title?.message}
          {...register('title')}
        />
        <TextAreaField
          label="Short description (optional)"
          placeholder={
            kind === 'announcement'
              ? 'e.g. Emergency services remain open 24×7.'
              : 'e.g. Free blood sugar and HbA1c tests, Sunday 9 am to 1 pm.'
          }
          rows={2}
          maxLength={300}
          error={errors.description?.message}
          {...register('description')}
        />
        <div className="space-y-2">
          <TextField
            label="Badge (optional)"
            placeholder="e.g. New"
            maxLength={24}
            error={errors.badge?.message}
            {...register('badge')}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-slate-500">Quick pick:</span>
            {BADGES[kind].map((b) => (
              <button
                key={b}
                type="button"
                className={chip(badge === b)}
                onClick={() => setValue('badge', badge === b ? '' : b, { shouldDirty: true })}
              >
                {b}
              </button>
            ))}
          </div>
          {kind === 'announcement' && (
            <p className="text-xs text-slate-500">“Urgent” or “Important” shows the strip in red.</p>
          )}
        </div>
      </section>

      <section className="space-y-2 border-t border-slate-100 pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">Picture (optional)</p>
          <p className="text-xs text-slate-500">
            {ANNOUNCEMENT_IMAGE_OUTPUT.width} × {ANNOUNCEMENT_IMAGE_OUTPUT.height} px · shown on offer cards
          </p>
        </div>
        {picture.kind === 'cropping' ? (
          <ImageCropper
            key={cropView.width}
            src={picture.src}
            fileName={picture.name}
            view={cropView}
            output={ANNOUNCEMENT_IMAGE_OUTPUT}
            stacked
            keepTransparency={picture.type !== 'image/jpeg'}
            maxBytes={ANNOUNCEMENT_IMAGE_MAX_MB * 1024 * 1024}
            title="Crop picture"
            hint="Drag and zoom to frame it."
            applyLabel="Use this crop"
            onCancel={() => setPicture(picture.before)}
            onApply={({ file, preview }) => setPicture({ kind: 'new', file, preview })}
          />
        ) : shown ? (
          <div className="relative aspect-[2/1] max-w-md overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
            <img src={shown} alt="Preview" className="size-full object-cover" />
            <div className="absolute top-3 right-3 flex gap-2">
              <label htmlFor={inputId} className="cursor-pointer">
                <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-200">
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Change
                </span>
              </label>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setPicture({ kind: item?.imageUrl ? 'removed' : 'current' })}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </Button>
            </div>
          </div>
        ) : (
          <label
            htmlFor={inputId}
            className="flex aspect-[4/1] max-w-md cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-sm font-medium text-slate-700 transition-colors hover:border-brand-400 hover:bg-brand-50/40"
          >
            <ImagePlus className="size-5 text-brand-600" aria-hidden="true" />
            Choose a picture
          </label>
        )}
        <input
          id={inputId}
          type="file"
          accept={ANNOUNCEMENT_IMAGE_TYPES.join(',')}
          className="sr-only"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {pictureError && <p className="text-xs text-red-600">{pictureError}</p>}
      </section>

      <section className="space-y-4 border-t border-slate-100 pt-5">
        <p className="text-sm font-semibold text-slate-900">Button</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Goes to"
            value={linkKind}
            onChange={(e) => chooseLinkKind(e.target.value as LinkKind)}
            options={LINK_KINDS}
          />
          {linkKind === 'test' && (
            <SelectField
              label="Lab test"
              placeholder={tests.isPending ? 'Loading…' : 'Choose a test'}
              value={(tests.data?.items ?? []).find((t) => testLink(t.name) === ctaLink)?.id ?? ''}
              onChange={(e) => {
                const t = tests.data?.items.find((x) => x.id === e.target.value);
                setLink(t ? testLink(t.name) : '');
              }}
              options={(tests.data?.items ?? []).map((t) => ({ value: t.id, label: t.name }))}
              error={errors.ctaLink?.message}
            />
          )}
          {linkKind === 'plan' && (
            <SelectField
              label="Membership plan"
              placeholder={plans.isPending ? 'Loading…' : 'Choose a plan'}
              value={ctaLink.startsWith('/membership/join/') ? ctaLink.slice('/membership/join/'.length) : ''}
              onChange={(e) => setLink(e.target.value ? planLink(e.target.value) : '')}
              options={(plans.data?.items ?? []).map((p) => ({ value: p.id, label: p.name }))}
              error={errors.ctaLink?.message}
            />
          )}
          {linkKind === 'doctor' && (
            <SelectField
              label="Doctor"
              placeholder={doctors.isPending ? 'Loading…' : 'Choose a doctor'}
              value={new URLSearchParams(ctaLink.split('?')[1] ?? '').get('doctorId') ?? ''}
              onChange={(e) => {
                const d = doctors.data?.items.find((x) => x.id === e.target.value);
                setLink(d ? doctorLink(d) : '');
              }}
              options={(doctors.data?.items ?? []).map((d) => ({
                value: d.id,
                label: `${d.name} · ${d.department.name}`,
              }))}
              error={errors.ctaLink?.message}
            />
          )}
          {linkKind === 'page' && (
            <SelectField
              label="Page"
              placeholder="Choose a page"
              value={PAGES.some((p) => p.value === ctaLink) ? ctaLink : ''}
              onChange={(e) => setLink(e.target.value)}
              options={PAGES}
              error={errors.ctaLink?.message}
            />
          )}
          {linkKind === 'external' && (
            <TextField
              label="Web address"
              placeholder="https://…"
              maxLength={300}
              error={errors.ctaLink?.message}
              {...register('ctaLink')}
            />
          )}
        </div>
        {linkKind !== 'none' && (
          <TextField
            label="Button text"
            placeholder={DEFAULT_LABEL[linkKind]}
            maxLength={30}
            error={errors.ctaLabel?.message}
            {...register('ctaLabel')}
          />
        )}
      </section>

      <section className="space-y-4 border-t border-slate-100 pt-5">
        <p className="text-sm font-semibold text-slate-900">Where and when</p>
        <SelectField
          label="Shown at"
          options={[{ value: '', label: 'All branches' }, ...branches]}
          {...register('branchId')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Controller
            control={control}
            name="startDate"
            render={({ field }) => (
              <DateField
                label="First day (optional)"
                clearable
                error={errors.startDate?.message}
                {...field}
                value={field.value ?? ''}
              />
            )}
          />
          <Controller
            control={control}
            name="endDate"
            render={({ field }) => (
              <DateField
                label="Last day (optional)"
                clearable
                error={errors.endDate?.message}
                {...field}
                value={field.value ?? ''}
              />
            )}
          />
        </div>
        <p className="-mt-2 text-xs text-slate-500">
          Leave empty to show it until you switch it off. After the last day it hides by itself.
        </p>
        <div className="flex items-center gap-3">
          <Switch
            checked={isActive}
            onChange={(v) => setValue('isActive', v, { shouldDirty: true })}
            label="Active"
          />
          <span className="text-sm text-slate-700">{isActive ? 'Active' : 'Hidden'}</span>
        </div>
      </section>

      <FormActions
        onCancel={onDone}
        isPending={isPending}
        submitLabel={item ? 'Save changes' : kind === 'offer' ? 'Add offer' : 'Add announcement'}
      />
    </form>
  );
}
