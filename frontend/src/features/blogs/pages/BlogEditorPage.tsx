import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ExternalLink,
  ImagePlus,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';

import { QueryState } from '@/components/feedback';
import { ImageCropper } from '@/components/media';
import { Alert, Button, buttonStyles, DateField, Switch, TextAreaField, TextField } from '@/components/ui';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/cn';
import { readAsDataUrl } from '@/lib/crop';
import { applyServerErrors } from '@/lib/form';
import { HOSPITAL_TIME_ZONE } from '@/lib/hospital-date';
import { mediaUrl } from '@/lib/media';
import { dateText, orEmpty } from '@/lib/schemas';
import type { Blog } from '@/types/api';

import {
  BLOG_COVER,
  BLOG_IMAGE_MAX_MB,
  BLOG_IMAGE_TYPES,
  BLOG_SOURCE_MAX_MB,
  useBlog,
  useBlogCategories,
  useCreateBlog,
  useSetBlogImage,
  useUpdateBlog,
} from '../api';

/** Headings most health articles use: one tap adds a section with it. */
const SUGGESTED_SECTIONS = [
  'Introduction',
  'Causes',
  'Symptoms',
  'Diagnosis',
  'Treatment',
  'Prevention',
  'When to see a doctor',
  'Conclusion',
];

/** The crop frame on screen, in the cover's 16:9 shape. */
const CROP_VIEW_WIDE = { width: 640, height: 360 };
const CROP_VIEW_NARROW = { width: 288, height: 162 };

const schema = z.object({
  title: z.string().trim().min(3, 'Enter a title').max(160, 'At most 160 characters'),
  category: z.string().trim().min(2, 'Enter a category').max(40, 'At most 40 characters'),
  excerpt: z
    .string()
    .trim()
    .min(10, 'Write a short summary (at least 10 characters)')
    .max(300, 'At most 300 characters'),
  authorName: z.string().trim().min(2, 'Enter the author').max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .max(120)
    .refine(
      (v) => v === '' || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v),
      'Use lowercase letters, numbers and hyphens',
    ),
  publishedAt: orEmpty(dateText),
  isPublished: z.boolean(),
  sections: z
    .array(
      z.object({
        heading: z.string().trim().min(1, 'Give this section a heading').max(120),
        body: z.string().trim().min(1, 'Write this section').max(20_000),
      }),
    )
    .min(1, 'Add at least one section')
    .max(30, 'At most 30 sections'),
});
type Values = z.infer<typeof schema>;

/** An ISO instant as the hospital's calendar date, "2026-04-30". */
const toDateInput = (iso: string | undefined) =>
  iso ? new Intl.DateTimeFormat('en-CA', { timeZone: HOSPITAL_TIME_ZONE }).format(new Date(iso)) : '';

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

/** Admin › Blogs › New / Edit: the full article editor. */
export function BlogEditorPage() {
  const { id } = useParams();
  const blog = useBlog(id);
  if (!id) return <BlogEditor />;
  return <QueryState query={blog}>{(b) => <BlogEditor key={b.id} blog={b} />}</QueryState>;
}

function BlogEditor({ blog }: { blog?: Blog }) {
  const navigate = useNavigate();
  const inputId = useId();
  const create = useCreateBlog();
  const update = useUpdateBlog();
  const setImage = useSetBlogImage();
  const categories = useBlogCategories('admin');
  const [picture, setPicture] = useState<Picture>({ kind: 'current' });
  const [pictureError, setPictureError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const cropView = useMediaQuery('(min-width: 48rem)') ? CROP_VIEW_WIDE : CROP_VIEW_NARROW;

  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: blog?.title ?? '',
      category: blog?.category ?? '',
      excerpt: blog?.excerpt ?? '',
      authorName: blog?.authorName ?? '',
      slug: blog?.slug ?? '',
      publishedAt: toDateInput(blog?.publishedAt),
      isPublished: blog?.isPublished ?? false,
      sections: blog?.sections ?? [{ heading: 'Introduction', body: '' }],
    },
  });
  const sections = useFieldArray({ control, name: 'sections' });
  const [excerpt, slug, isPublished] = useWatch({ control, name: ['excerpt', 'slug', 'isPublished'] });

  const currentUrl = mediaUrl(blog?.coverImageUrl);
  const shown = picture.kind === 'new' ? picture.preview : currentUrl;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!BLOG_IMAGE_TYPES.includes(file.type)) return setPictureError('Choose a JPG, PNG or WebP image.');
    if (file.size > BLOG_SOURCE_MAX_MB * 1024 * 1024) {
      return setPictureError(`Choose an image of ${BLOG_SOURCE_MAX_MB} MB or smaller.`);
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

  const onSubmit = handleSubmit(async ({ slug: newSlug, publishedAt, ...values }) => {
    setFormError(null);
    if (picture.kind === 'cropping') return setPictureError('Apply or cancel the crop first.');
    try {
      const data = {
        ...values,
        ...(publishedAt && { publishedAt }),
        ...(newSlug && newSlug !== blog?.slug && { slug: newSlug }),
      };
      const saved = blog ? await update.mutateAsync({ id: blog.id, data }) : await create.mutateAsync(data);
      if (picture.kind === 'new') await setImage.mutateAsync({ id: saved.id, image: picture.file });
      navigate('/admin/blogs');
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });

  const isPending = create.isPending || update.isPending || setImage.isPending;
  const addSection = (heading = '') => sections.append({ heading, body: '' }, { shouldFocus: !heading });

  return (
    <form onSubmit={onSubmit} noValidate className="mx-auto max-w-4xl space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            to="/admin/blogs"
            aria-label="Back to blogs"
            className={buttonStyles({ variant: 'ghost', size: 'sm' })}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">{blog ? 'Edit article' : 'New article'}</h1>
            <p className="text-sm text-slate-500">
              Shown under “Latest blogs &amp; health insights” on the website once published.
            </p>
          </div>
        </div>
        {blog?.isPublished && (
          <a
            href={`/blogs/${blog.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonStyles({ variant: 'secondary', size: 'sm' })}
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            View on website
          </a>
        )}
      </div>

      {formError && <Alert tone="error">{formError}</Alert>}

      {/* Cover */}
      <Card title="Cover picture" aside={`${BLOG_COVER.width} × ${BLOG_COVER.height} px · JPG, PNG or WebP`}>
        {picture.kind === 'cropping' ? (
          <ImageCropper
            key={cropView.width}
            src={picture.src}
            fileName={picture.name}
            view={cropView}
            output={BLOG_COVER}
            stacked
            keepTransparency={picture.type !== 'image/jpeg'}
            maxBytes={BLOG_IMAGE_MAX_MB * 1024 * 1024}
            title="Crop cover"
            hint="Drag and zoom to frame it. Cards may trim the edges, so keep the subject near the middle."
            applyLabel="Use this crop"
            onCancel={() => setPicture(picture.before)}
            onApply={({ file, preview }) => setPicture({ kind: 'new', file, preview })}
          />
        ) : shown ? (
          <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
            <img src={shown} alt="Cover preview" className="size-full object-cover" />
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
            className="flex aspect-video cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand-600 shadow-sm ring-1 ring-slate-200">
              <ImagePlus className="size-6" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-slate-800">Choose a cover picture</span>
              <span className="block text-xs text-slate-500">
                Wide 16:9 image, up to {BLOG_SOURCE_MAX_MB} MB. You can crop it next.
              </span>
            </span>
          </label>
        )}
        <input
          id={inputId}
          type="file"
          accept={BLOG_IMAGE_TYPES.join(',')}
          className="sr-only"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {pictureError && <p className="text-xs text-red-600">{pictureError}</p>}
      </Card>

      {/* Details */}
      <Card title="Details">
        <TextField
          label="Title"
          placeholder="e.g. Travel vaccines: what to get before you go"
          maxLength={160}
          error={errors.title?.message}
          {...register('title')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Category"
            placeholder="e.g. Women's health"
            list={`${inputId}-categories`}
            maxLength={40}
            hint="Pick one you used before or type a new one."
            error={errors.category?.message}
            {...register('category')}
          />
          <datalist id={`${inputId}-categories`}>
            {categories.data?.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <TextField
            label="Author"
            placeholder="e.g. Dr Maria Robinson, MD"
            maxLength={100}
            error={errors.authorName?.message}
            {...register('authorName')}
          />
        </div>
        <TextAreaField
          label="Short summary"
          rows={2}
          maxLength={300}
          hint={`Shown on cards and under the title. ${excerpt.length}/300`}
          error={errors.excerpt?.message}
          {...register('excerpt')}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Web address (optional)"
            placeholder="made from the title"
            maxLength={120}
            hint={`/blogs/${slug || '…'}`}
            error={errors.slug?.message}
            {...register('slug')}
          />
          <Controller
            control={control}
            name="publishedAt"
            render={({ field }) => (
              <DateField
                label="Date shown (optional)"
                clearable
                hint="Leave empty to use the day it is first published."
                error={errors.publishedAt?.message}
                {...field}
                value={field.value ?? ''}
              />
            )}
          />
        </div>
      </Card>

      {/* Sections */}
      <Card
        title="Article"
        aside="A blank line starts a new paragraph. Start a line with “- ” for a bullet point."
      >
        {errors.sections?.root?.message && <Alert tone="error">{errors.sections.root.message}</Alert>}
        {errors.sections?.message && <Alert tone="error">{errors.sections.message}</Alert>}
        <ol className="space-y-4">
          {sections.fields.map((field, i) => (
            <li key={field.id} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex items-start gap-2 max-sm:flex-wrap">
                <span className="mt-8 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <TextField
                    label="Section heading"
                    placeholder="e.g. Symptoms"
                    maxLength={120}
                    error={errors.sections?.[i]?.heading?.message}
                    {...register(`sections.${i}.heading`)}
                  />
                </div>
                <div className="mt-6 flex shrink-0 gap-0.5 max-sm:mt-0 max-sm:w-full max-sm:justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Move section ${i + 1} up`}
                    disabled={i === 0}
                    onClick={() => sections.move(i, i - 1)}
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Move section ${i + 1} down`}
                    disabled={i === sections.fields.length - 1}
                    onClick={() => sections.move(i, i + 1)}
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove section ${i + 1}`}
                    disabled={sections.fields.length === 1}
                    onClick={() => sections.remove(i)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <TextAreaField
                label="Text"
                rows={7}
                maxLength={20_000}
                error={errors.sections?.[i]?.body?.message}
                {...register(`sections.${i}.body`)}
              />
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={sections.fields.length >= 30}
            onClick={() => addSection()}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add section
          </Button>
          <span className="ml-1 text-xs text-slate-500">or add:</span>
          {SUGGESTED_SECTIONS.map((heading) => (
            <button
              key={heading}
              type="button"
              disabled={sections.fields.length >= 30}
              onClick={() => addSection(heading)}
              className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-brand-300 hover:text-brand-700"
            >
              {heading}
            </button>
          ))}
        </div>
      </Card>

      {/* Publish bar */}
      <div className="sticky bottom-(--tabbar-h) z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:shadow-lg">
        <Controller
          control={control}
          name="isPublished"
          render={({ field }) => (
            <div className="flex items-center gap-3 text-sm">
              <Switch checked={field.value} onChange={field.onChange} label="Published on the website" />
              <span>
                <span className="block font-medium text-slate-900">
                  {isPublished ? 'Published on the website' : 'Draft: only staff can see it'}
                </span>
                {isPublished && !shown && (
                  <span className="block text-xs text-amber-700">
                    Tip: add a cover picture before publishing.
                  </span>
                )}
              </span>
            </div>
          )}
        />
        <div className="flex gap-2">
          <Link to="/admin/blogs" className={buttonStyles({ variant: 'secondary' })}>
            Cancel
          </Link>
          <Button type="submit" isLoading={isPending}>
            {blog ? 'Save changes' : isPublished ? 'Publish article' : 'Save draft'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Card({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {aside && <p className="text-xs text-slate-500">{aside}</p>}
      </div>
      {children}
    </section>
  );
}
