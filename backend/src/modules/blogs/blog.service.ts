import { AppError, ErrorCode } from '../../core/errors.js';
import { buildPaginationMeta } from '../../core/http/pagination.js';
import { hospitalDateTime, hospitalDayRange, hospitalToday } from '../../core/time/hospital-time.js';
import { crudRepository, escapeRegex, searchFilter } from '../../infra/crud-repository.js';
import { imageExtension, storage } from '../../infra/storage.js';
import { BlogModel, type Blog } from './blog.model.js';
import type {
  BlogDto,
  BlogSummaryDto,
  CreateBlogInput,
  ListBlogsQuery,
  UpdateBlogInput,
} from './blog.validators.js';

const repository = crudRepository(BlogModel, { sort: { publishedAt: -1, createdAt: -1 } });

/** About 200 words a minute, at least one. */
const WORDS_PER_MINUTE = 200;
const readMinutes = (b: Blog) => {
  const words = [b.excerpt, ...b.sections.flatMap((s) => [s.heading, s.body])]
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
};

const toSummaryDto = (b: Blog): BlogSummaryDto => ({
  id: b._id.toString(),
  slug: b.slug,
  title: b.title,
  category: b.category,
  excerpt: b.excerpt,
  authorName: b.authorName,
  ...(b.coverImage && { coverImageUrl: b.coverImage.url }),
  isPublished: b.isPublished,
  ...(b.publishedAt && { publishedAt: b.publishedAt.toISOString() }),
  readMinutes: readMinutes(b),
  createdAt: b.createdAt.toISOString(),
  updatedAt: b.updatedAt.toISOString(),
});

const toBlogDto = (b: Blog): BlogDto => ({
  ...toSummaryDto(b),
  sections: b.sections.map(({ heading, body }) => ({ heading, body })),
});

/** "Travel Vaccines: How to…" → "travel-vaccines-how-to". */
const slugify = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/, '') || 'article';

/** The slug, or the slug with -2, -3… when another blog already has it. */
async function uniqueSlug(base: string, exceptId?: string) {
  for (let n = 1; ; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = await BlogModel.exists({ slug, ...(exceptId && { _id: { $ne: exceptId } }) });
    if (!taken) return slug;
  }
}

/** The article's date: the admin's choice (noon, hospital time), else now on first publishing. */
const dateOf = (date: string) => hospitalDateTime(date, '12:00');

/**
 * What visitors see: published, and not dated later than today (one with a date to come appears on
 * that day).
 */
const visible = () => ({
  isPublished: true,
  publishedAt: { $not: { $gte: hospitalDayRange(hospitalToday()).end } },
});
const isVisible = (b: Blog) =>
  b.isPublished && !(b.publishedAt && b.publishedAt >= hospitalDayRange(hospitalToday()).end);

/** Checks the upload is a real JPG/PNG/WebP and stores it as a public image. */
async function saveImage(file: { buffer: Buffer } | undefined) {
  if (!file) throw AppError.badRequest('Attach the cover picture');
  const extension = imageExtension(file.buffer);
  if (!extension) throw AppError.badRequest('Upload a JPG, PNG or WebP image');
  return storage.savePublicImage(file.buffer, { folder: 'blogs', extension, fit: 'banner' });
}

export const blogService = {
  /** Newest first. `visibleOnly`: for the website, as visitors see it. */
  async list({ page, limit, search, category, isPublished }: ListBlogsQuery, { visibleOnly = false } = {}) {
    const filter = {
      ...(visibleOnly ? visible() : { isPublished }),
      ...(category && { category: new RegExp(`^${escapeRegex(category)}$`, 'i') }),
      ...searchFilter(search, ['title', 'excerpt', 'category', 'authorName']),
    };
    const { items, total } = await repository.list(filter, { page, limit });
    return { items: items.map(toSummaryDto), meta: buildPaginationMeta({ page, limit }, total) };
  },

  /** Categories in use, A to Z (published blogs only, unless `all`). */
  /** Every published article's address and last change, for the sitemap. */
  async publishedPages() {
    const blogs = await BlogModel.find(visible())
      .select('slug updatedAt')
      .sort({ publishedAt: -1 })
      .lean<Pick<Blog, 'slug' | 'updatedAt'>[]>()
      .exec();
    return blogs.map((b) => ({ path: `/blogs/${b.slug}`, updatedAt: b.updatedAt }));
  },

  async categories({ all = false } = {}) {
    const names = await BlogModel.distinct('category', all ? {} : visible()).exec();
    return (names as string[]).sort((a, b) => a.localeCompare(b));
  },

  /** By id (admin) or slug (the article page). Visitors only find published blogs. */
  async get(ref: string, { publishedOnly = false } = {}) {
    const blog = /^[a-f\d]{24}$/i.test(ref)
      ? await repository.findById(ref)
      : await repository.findOne({ slug: ref.toLowerCase() });
    if (!blog || (publishedOnly && !isVisible(blog))) throw AppError.notFound('Article not found');
    return toBlogDto(blog);
  },

  async create({ slug, publishedAt, ...input }: CreateBlogInput) {
    const blog = await repository.create({
      ...input,
      slug: await uniqueSlug(slug ?? slugify(input.title)),
      ...(publishedAt
        ? { publishedAt: dateOf(publishedAt) }
        : input.isPublished && { publishedAt: new Date() }),
    } as Partial<Blog>);
    return toBlogDto(blog);
  },

  async update(id: string, { slug, publishedAt, ...input }: UpdateBlogInput) {
    const existing = await repository.findById(id);
    if (!existing) throw AppError.notFound('Article not found');
    if (slug && slug !== existing.slug && (await BlogModel.exists({ slug, _id: { $ne: id } }))) {
      throw new AppError(409, ErrorCode.CONFLICT, 'Another article already uses this address', [
        { path: 'slug', message: 'Another article already uses this address' },
      ]);
    }
    const firstPublish = input.isPublished && !existing.publishedAt && !publishedAt;
    const blog = await repository.updateById(id, {
      ...input,
      ...(slug && { slug }),
      ...(publishedAt ? { publishedAt: dateOf(publishedAt) } : firstPublish && { publishedAt: new Date() }),
    } as Partial<Blog>);
    if (!blog) throw AppError.notFound('Article not found');
    return toBlogDto(blog);
  },

  /** Replaces the cover picture; the old file is deleted once the new one is saved. */
  async setImage(id: string, file: { buffer: Buffer } | undefined) {
    const existing = await repository.findById(id);
    if (!existing) throw AppError.notFound('Article not found');
    const coverImage = await saveImage(file);
    const blog = await repository.updateById(id, { coverImage } as Partial<Blog>);
    if (!blog) {
      await storage.removePublicImage(coverImage).catch(() => undefined);
      throw AppError.notFound('Article not found');
    }
    if (existing.coverImage) await storage.removePublicImage(existing.coverImage).catch(() => undefined);
    return toBlogDto(blog);
  },

  async remove(id: string) {
    const blog = await BlogModel.findByIdAndDelete(id).lean<Blog>().exec();
    if (!blog) throw AppError.notFound('Article not found');
    if (blog.coverImage) await storage.removePublicImage(blog.coverImage).catch(() => undefined);
  },
};
