import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';

import { HOME_BLOG_COUNT, usePublishedBlogs } from '../api';
import { BlogCard, FeaturedBlogCard, WideBlogCard } from './BlogCards';

/**
 * The home page's "Latest blogs & health insights": the five newest published articles in a
 * magazine layout, with "View all" beside the heading. Hidden until an article is published.
 *
 *   ┌──────────┬─────────────────────┐
 *   │          │  wide (2nd)         │
 *   │ featured ├──────────┬──────────┤
 *   │  (1st)   │ card 3rd │ card 4th │
 *   ├──────────┴──────────┴──────────┤
 *   │  wide (5th)                    │
 *   └────────────────────────────────┘
 *
 * With fewer than four articles they are shown as plain cards in a row.
 */
export function LatestBlogs() {
  const blogs = usePublishedBlogs({ page: 1, limit: HOME_BLOG_COUNT });
  const items = blogs.data?.items ?? [];
  if (items.length === 0) return null;
  const [first, second, third, fourth, fifth] = items;

  return (
    <section aria-labelledby="latest-blogs-heading" className="py-8 sm:py-20">
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 sm:space-y-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2
            id="latest-blogs-heading"
            className="text-xl font-bold tracking-[0.12em] text-slate-900 uppercase sm:text-3xl"
          >
            Latest blogs &amp; health insights
          </h2>
          <Link
            to="/blogs"
            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800"
          >
            View all
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        {items.length >= 4 && first && second && third && fourth ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-7">
            <FeaturedBlogCard blog={first} className="md:col-span-2 lg:col-span-1 lg:row-span-2" />
            <WideBlogCard blog={second} className="md:col-span-2" />
            <BlogCard blog={third} />
            <BlogCard blog={fourth} />
            {fifth && <WideBlogCard blog={fifth} className="md:col-span-2 lg:col-span-3" />}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-7">
            {items.map((b) => (
              <BlogCard key={b.id} blog={b} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
