import { Newspaper } from 'lucide-react';

import { Pagination, SearchInput } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { BlogCard, useBlogCategories, usePublishedBlogs } from '@/features/blogs';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { cn } from '@/lib/cn';

import { BannerChip, PageBanner } from '../components/PageBanner';

const PAGE_SIZE = 12;

/** Public: every published article, newest first, with search and category filters. */
export function BlogsPage() {
  const { page, get, set } = useListParams();
  const search = get('search');
  const category = get('category');
  const categories = useBlogCategories();
  const blogs = usePublishedBlogs({
    page,
    limit: PAGE_SIZE,
    search: orUndefined(search),
    category: orUndefined(category),
  });

  const chip = (active: boolean) =>
    cn(
      'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
      active
        ? 'border-brand-600 bg-brand-600 text-white'
        : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700',
    );

  return (
    <div className="space-y-6 sm:space-y-10">
      <PageBanner
        icon={Newspaper}
        title="Blogs & health insights"
        text="Practical advice from our doctors to help you and your family stay healthy."
      >
        {blogs.data && (
          <BannerChip icon={Newspaper}>
            {blogs.data.meta.total} {blogs.data.meta.total === 1 ? 'article' : 'articles'}
          </BannerChip>
        )}
      </PageBanner>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {(categories.data?.length ?? 0) > 1 ? (
          <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
            <button type="button" className={chip(!category)} onClick={() => set({ category: undefined })}>
              All
            </button>
            {categories.data!.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                className={chip(category === c)}
                onClick={() => set({ category: c })}
              >
                {c}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        <SearchInput value={search} onChange={(v) => set({ search: v })} placeholder="Search articles" />
      </div>

      <QueryState
        query={blogs}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title={search || category ? 'No articles match' : 'No articles yet'}
            description={
              search || category
                ? 'Try another word or category.'
                : 'Our health articles will appear here soon.'
            }
          />
        }
      >
        {({ items, meta }) => (
          <div className="space-y-8">
            <div
              className={cn(
                'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7',
                blogs.isPlaceholderData && 'opacity-60',
              )}
            >
              {items.map((b) => (
                <BlogCard key={b.id} blog={b} />
              ))}
            </div>
            <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="articles" />
          </div>
        )}
      </QueryState>
    </div>
  );
}
