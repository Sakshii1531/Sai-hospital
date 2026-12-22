import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import {
  ActiveToggle,
  DataTable,
  FilterSelect,
  Pagination,
  SearchInput,
  type Column,
} from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Badge, Button, buttonStyles, Modal, PageHeader } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import type { BlogSummary, QueryOf } from '@/types/api';

import { useBlogs, useDeleteBlog, useUpdateBlog } from '../api';
import { BlogCover } from '../components/BlogCards';
import { blogDate } from '../format';

const STATUS_OPTIONS = [
  { value: '', label: 'All articles' },
  { value: 'true', label: 'Published' },
  { value: 'false', label: 'Drafts' },
];

/** Admin › Blogs: every article, drafts included, newest first. */
export function BlogsAdminPage() {
  const { page, get, set } = useListParams();
  const search = get('search');
  const status = get('status');
  const query = useBlogs({
    page,
    limit: 20,
    search: orUndefined(search),
    isPublished: orUndefined(status),
  } as QueryOf<'/blogs'>);
  const update = useUpdateBlog();
  const [deleting, setDeleting] = useState<BlogSummary | null>(null);

  const columns: Column<BlogSummary>[] = [
    {
      header: 'Article',
      cell: (b) => (
        <div className="flex items-center gap-4">
          <BlogCover
            blog={b}
            className="aspect-video w-20 lg:w-32 shrink-0 rounded-lg ring-1 ring-slate-200"
          />
          <div className="max-w-md min-w-0">
            <Link
              to={`/admin/blogs/${b.id}`}
              className="line-clamp-2 font-medium text-slate-900 hover:text-brand-700"
            >
              {b.title}
            </Link>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <Badge tone="neutral">{b.category}</Badge>
              <span>{b.authorName}</span>
            </p>
          </div>
        </div>
      ),
    },
    {
      header: 'Date',
      cell: (b) => (
        <span className="text-sm whitespace-nowrap text-slate-600">
          {b.publishedAt ? blogDate(b) : <span className="text-slate-400">Not published yet</span>}
        </span>
      ),
    },
    {
      header: 'On website',
      cell: (b) => (
        <ActiveToggle
          active={b.isPublished}
          name={b.title}
          onChange={(isPublished) => update.mutate({ id: b.id, data: { isPublished } })}
        />
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (b) => (
        <div className="flex justify-end gap-1">
          {b.isPublished && (
            <a
              href={`/blogs/${b.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`View “${b.title}” on the website`}
              className={buttonStyles({ variant: 'ghost', size: 'sm' })}
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
          <Link to={`/admin/blogs/${b.id}`} className={buttonStyles({ variant: 'ghost', size: 'sm' })}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit
          </Link>
          <Button size="sm" variant="ghost" onClick={() => setDeleting(b)}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Blogs"
        description="Health articles for the website. The five newest published ones appear on the home page; all of them on the Blogs page."
        actions={
          <Link to="/admin/blogs/new" className={buttonStyles()}>
            <Plus className="size-4" aria-hidden="true" />
            New article
          </Link>
        }
      />
      <div className="filter-bar flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={(v) => set({ search: v })}
          placeholder="Search title, category or author"
        />
        <FilterSelect
          label="Status"
          value={status}
          onChange={(v) => set({ status: v })}
          options={STATUS_OPTIONS}
        />
      </div>
      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title={search || status ? 'No articles match' : 'No articles yet'}
            description={
              search || status
                ? 'Try another search or status.'
                : 'Write your first article. It shows on the website once you publish it.'
            }
          />
        }
      >
        {({ items, meta }) => (
          <div className="space-y-4">
            <DataTable
              columns={columns}
              rows={items}
              phoneColumns={['Article']}
              rowKey={(b) => b.id}
              minWidth={820}
              dimmed={query.isPlaceholderData}
            />
            <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="articles" />
          </div>
        )}
      </QueryState>
      <DeleteBlogDialog blog={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function DeleteBlogDialog({ blog, onClose }: { blog: BlogSummary | null; onClose: () => void }) {
  const remove = useDeleteBlog();
  return (
    <Modal open={blog !== null} onClose={onClose} title="Delete this article?">
      <div className="space-y-4">
        {blog && <p className="font-medium text-slate-900">{blog.title}</p>}
        <p className="text-sm text-slate-600">
          The article and its cover picture will be removed for good, and its link will stop working. To take
          it off the website for now, switch off “On website” instead.
        </p>
        {remove.isError && <Alert tone="error">{getErrorMessage(remove.error)}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            isLoading={remove.isPending}
            onClick={() =>
              blog &&
              remove.mutate(blog.id, {
                onSuccess: () => {
                  remove.reset();
                  onClose();
                },
              })
            }
          >
            Delete
          </Button>
        </div>
      </div>
    </Modal>
  );
}
