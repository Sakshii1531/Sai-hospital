import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';

import { EmptyState, QueryState } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { ApiError } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import { usePageMeta } from '@/lib/page-meta';
import type { Blog } from '@/types/api';

import { useBlog, usePublishedBlogs } from '../api';
import { BlogBody } from '../components/BlogBody';
import { BlogCard, BlogCover, CategoryTag } from '../components/BlogCards';
import { blogDate } from '../format';

const sectionId = (index: number) => `section-${index + 1}`;

/** Public: one article at /blogs/:slug. */
export function BlogArticlePage() {
  const { slug } = useParams();
  const blog = useBlog(slug);

  if (blog.error instanceof ApiError && blog.error.status === 404) {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-16">
        <EmptyState
          title="Article not found"
          description="It may have been moved or taken down. Browse our other articles instead."
        />
        <div className="flex justify-center">
          <Link to="/blogs" className={buttonStyles()}>
            All blogs
          </Link>
        </div>
      </div>
    );
  }
  return <QueryState query={blog}>{(article) => <Article blog={article} />}</QueryState>;
}

function Article({ blog }: { blog: Blog }) {
  usePageMeta({ title: blog.title, description: blog.excerpt });
  const active = useActiveSection(blog.sections.length);
  const cover = mediaUrl(blog.coverImageUrl);

  return (
    <article className="bg-white">
      {/* Hero: category, title, byline; the framed cover sits on the wave at the bottom. */}
      <header className="relative bg-amber-400">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 pt-8 pb-20 sm:px-6 sm:pt-12 sm:pb-28 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-16 lg:px-8 lg:pb-32">
          <div className="space-y-5 self-center">
            <CategoryTag tone="dark">{blog.category}</CategoryTag>
            <h1 className="text-3xl leading-[1.15] font-bold tracking-tight text-slate-900 sm:text-5xl">
              {blog.title}
            </h1>
            <p className="max-w-2xl text-base text-slate-800 sm:text-lg">{blog.excerpt}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-800">
              <span className="flex items-center gap-2 font-medium text-slate-900">
                <span
                  aria-hidden="true"
                  className="flex size-8 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white"
                >
                  {initials(blog.authorName)}
                </span>
                {blog.authorName}
              </span>
              <Dot />
              <span>{blogDate(blog)}</span>
              <Dot />
              <span>{blog.readMinutes} min read</span>
            </div>
          </div>
          {cover && (
            <div className="relative z-10 hidden lg:block">
              <div className="absolute top-0 right-0 w-72 rounded-[1.75rem] bg-white p-3 shadow-xl shadow-slate-900/15">
                <img src={cover} alt="" className="aspect-[4/5] w-full rounded-2xl object-cover" />
              </div>
            </div>
          )}
        </div>
        <Wave />
      </header>

      {/* Phones and tablets: the cover below the hero. */}
      {cover && (
        <div className="mx-auto -mt-10 max-w-3xl px-4 sm:-mt-16 sm:px-6 lg:hidden">
          <BlogCover
            blog={blog}
            className="relative aspect-video w-full rounded-2xl shadow-lg ring-4 ring-white"
          />
        </div>
      )}

      {/* Section tabs: follow the reader and jump to a section. */}
      {blog.sections.length > 1 && (
        <nav
          aria-label="In this article"
          className="sticky top-0 z-20 mt-6 border-b border-slate-200 bg-white/95 backdrop-blur lg:top-[4.25rem] lg:mt-0"
        >
          <ul className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4 py-3 [scrollbar-width:none] sm:px-6 lg:px-8 [&::-webkit-scrollbar]:hidden">
            {blog.sections.map((s, i) => (
              <li key={sectionId(i)} className="shrink-0">
                <a
                  href={`#${sectionId(i)}`}
                  aria-current={active === i ? 'true' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    document
                      .getElementById(sectionId(i))
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className={cn(
                    'inline-flex h-9 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors',
                    active === i
                      ? 'bg-amber-400 text-slate-900 shadow-sm'
                      : 'text-slate-700 hover:bg-amber-50',
                  )}
                >
                  {s.heading}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="mx-auto max-w-4xl space-y-10 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        {blog.sections.map((s, i) => (
          <section
            key={sectionId(i)}
            id={sectionId(i)}
            data-blog-section={i}
            className="scroll-mt-20 lg:scroll-mt-36"
          >
            <h2
              className={cn(
                'mb-4 border-b border-amber-300 pb-2 text-xl font-semibold transition-colors sm:text-2xl',
                active === i ? 'text-amber-600' : 'text-slate-900',
              )}
            >
              {s.heading}
            </h2>
            <BlogBody text={s.body} />
          </section>
        ))}
        <p className="border-t border-slate-100 pt-6 text-xs text-slate-500">
          This article is for general information and does not replace advice from your doctor. In an
          emergency, call our emergency number straight away.
        </p>
      </div>

      <MoreArticles currentId={blog.id} />
    </article>
  );
}

function Dot() {
  return <span aria-hidden="true" className="size-1 rounded-full bg-slate-700/60" />;
}

/** The hero's soft wavy bottom edge. */
function Wave() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 80"
      preserveAspectRatio="none"
      className="absolute inset-x-0 bottom-0 h-10 w-full text-white sm:h-16"
    >
      <path fill="currentColor" d="M0 64C240 30 480 16 760 34s520 38 680 6V80H0Z" />
    </svg>
  );
}

/** The section in view: the last one whose top has passed the upper third of the screen. */
function useActiveSection(count: number) {
  const [active, setActive] = useState(0);
  const frame = useRef(0);
  useEffect(() => {
    const update = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        const line = window.innerHeight * 0.35;
        let current = 0;
        document.querySelectorAll<HTMLElement>('[data-blog-section]').forEach((el, i) => {
          if (el.getBoundingClientRect().top <= line) current = i;
        });
        // At the very bottom, the last section is the one being read.
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4)
          current = count - 1;
        setActive(current);
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame.current);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [count]);
  return active;
}

/** Three more recent articles, then the way back to all of them. */
function MoreArticles({ currentId }: { currentId: string }) {
  const blogs = usePublishedBlogs({ page: 1, limit: 4 });
  const others = (blogs.data?.items ?? []).filter((b) => b.id !== currentId).slice(0, 3);
  return (
    <section aria-labelledby="more-articles" className="bg-brand-50/60 py-12 sm:py-16">
      <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6 lg:px-8">
        {others.length > 0 && (
          <>
            <h2
              id="more-articles"
              className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl"
            >
              More health insights
            </h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {others.map((b) => (
                <BlogCard key={b.id} blog={b} />
              ))}
            </div>
          </>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            to="/blogs"
            className={cn(buttonStyles({ variant: 'secondary', size: 'lg' }), 'rounded-full px-6')}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            All blogs
          </Link>
          <Link to="/book-appointment" className={cn(buttonStyles({ size: 'lg' }), 'rounded-full px-6')}>
            Book a consultation
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
