import { ChevronRight, Newspaper } from 'lucide-react';
import { Link } from 'react-router';

import { cn } from '@/lib/cn';
import { mediaUrl } from '@/lib/media';
import type { BlogSummary } from '@/types/api';

import { blogDate, blogPath } from '../format';

/** The category label: yellow on white cards and over photos, or a teal pill on an image. */
export function CategoryTag({
  children,
  tone = 'yellow',
  className,
}: {
  children: string;
  tone?: 'yellow' | 'teal' | 'dark';
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center rounded px-2 py-1 text-[11px] leading-none font-bold tracking-wide uppercase',
        tone === 'yellow' && 'bg-amber-300 text-slate-900',
        tone === 'teal' && 'rounded-full bg-brand-700 px-2.5 text-white shadow-sm',
        tone === 'dark' && 'rounded-full bg-slate-900 px-2.5 text-white',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** The cover picture, or a soft brand panel when the article has none yet. */
export function BlogCover({ blog, className }: { blog: BlogSummary; className?: string }) {
  const src = mediaUrl(blog.coverImageUrl);
  return src ? (
    <img src={src} alt="" loading="lazy" className={cn('object-cover', className)} />
  ) : (
    <div
      aria-hidden="true"
      className={cn(
        'flex items-center justify-center bg-gradient-to-br from-brand-100 via-brand-50 to-amber-50 text-brand-300',
        className,
      )}
    >
      <Newspaper className="size-10" strokeWidth={1.4} />
    </div>
  );
}

/** "By Dr Maria Robinson, MD · Updated on Apr 30, 2026" */
function Byline({ blog, light = false }: { blog: BlogSummary; light?: boolean }) {
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs', light ? 'text-white/85' : 'text-slate-500')}>
      <span className={cn(light && 'font-semibold text-white')}>By {blog.authorName}</span>
      <span aria-hidden="true" className={cn('size-1 rounded-full', light ? 'bg-white/60' : 'bg-slate-400')} />
      <span>{blogDate(blog)}</span>
    </p>
  );
}

const cardFrame =
  'group overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/80 transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none';

/** The tall lead story: the photo fills the card, with the text over a dark fade at the bottom. */
export function FeaturedBlogCard({ blog, className }: { blog: BlogSummary; className?: string }) {
  return (
    <Link
      to={blogPath(blog)}
      className={cn(cardFrame, 'relative flex min-h-[26rem] flex-col justify-end ring-0', className)}
    >
      <BlogCover blog={blog} className="absolute inset-0 size-full transition-transform duration-500 group-hover:scale-105" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
      <div className="relative space-y-3 p-5 sm:p-6">
        <CategoryTag>{blog.category}</CategoryTag>
        <h3 className="text-xl leading-snug font-bold text-white sm:text-2xl">{blog.title}</h3>
        <Byline blog={blog} light />
      </div>
    </Link>
  );
}

/** Picture on the left, text on the right (stacked on phones). */
export function WideBlogCard({ blog, className }: { blog: BlogSummary; className?: string }) {
  return (
    <Link to={blogPath(blog)} className={cn(cardFrame, 'flex flex-col sm:flex-row', className)}>
      <div className="relative aspect-video shrink-0 overflow-hidden sm:aspect-auto sm:w-[45%]">
        <BlogCover blog={blog} className="absolute inset-0 size-full transition-transform duration-500 group-hover:scale-105" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-3 p-5 sm:p-6">
        <CategoryTag>{blog.category}</CategoryTag>
        <h3 className="line-clamp-3 text-lg leading-snug font-semibold text-slate-900 group-hover:text-brand-700 sm:text-xl">
          {blog.title}
        </h3>
        <Byline blog={blog} />
      </div>
    </Link>
  );
}

/** Picture on top (category on it), then date, title, summary and "Read more". */
export function BlogCard({ blog, className }: { blog: BlogSummary; className?: string }) {
  return (
    <Link to={blogPath(blog)} className={cn(cardFrame, 'flex flex-col', className)}>
      <div className="relative aspect-[16/10] overflow-hidden">
        <BlogCover blog={blog} className="absolute inset-0 size-full transition-transform duration-500 group-hover:scale-105" />
        <CategoryTag tone="teal" className="absolute top-3 left-3">
          {blog.category}
        </CategoryTag>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="text-xs font-semibold text-brand-700">{blogDate(blog)}</p>
        <h3 className="mt-1.5 line-clamp-2 text-base leading-snug font-semibold text-slate-900 group-hover:text-brand-700 sm:text-lg">
          {blog.title}
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600">{blog.excerpt}</p>
        <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-brand-700">
          Read more
          <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
