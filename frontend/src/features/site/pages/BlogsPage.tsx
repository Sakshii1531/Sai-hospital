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

  const hasCategories = (categories.data?.length ?? 0) > 1;
  const chip = (active: boolean) =>
    cn(
      'h-10 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors',
      'focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:outline-none',
      active
        ? 'bg-brand-600 text-white shadow-sm'
        : 'bg-slate-100 text-slate-700 hover:bg-brand-50 hover:text-brand-700',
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

      {/* One bar: the search above the categories on phones, at the end of the row on computers. */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:gap-4">
        <SearchInput
          value={search}
          onChange={(v) => set({ search: v })}
          placeholder="Search articles"
          className={cn(
            'h-11 rounded-full bg-slate-50 px-4 shadow-none sm:w-full lg:order-last lg:h-10',
            hasCategories && 'lg:w-80 lg:shrink-0',
          )}
        />
        {hasCategories && (
          <div
            role="group"
            aria-label="Category"
            // Phones: one row that scrolls sideways. The padding keeps the focus ring visible.
            className="-m-1 flex min-w-0 flex-1 gap-2 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              aria-pressed={!category}
              className={chip(!category)}
              onClick={() => set({ category: undefined })}
            >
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
        )}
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
