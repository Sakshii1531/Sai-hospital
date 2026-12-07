import { ArrowDown, ArrowUp, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { ActiveToggle, DataTable, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Button, Modal, PageHeader } from '@/components/ui';
import { useEditor } from '@/hooks/use-editor';
import { getErrorMessage } from '@/lib/api-error';
import type { Review } from '@/types/api';

import { useDeleteReview, useReorderReviews, useReviews, useUpdateReview } from '../api';
import { ReviewForm } from '../components/ReviewForm';

/** The API returns at most 100 per page; reviews are a short list, so one page holds them all. */
const ALL = { page: 1, limit: 100 } as const;

export function ReviewsPage() {
  const query = useReviews(ALL);
  const update = useUpdateReview();
  const reorder = useReorderReviews();
  const editor = useEditor<Review>();
  const [deleting, setDeleting] = useState<Review | null>(null);
  const items = query.data?.items ?? [];

  const move = (index: number, by: -1 | 1) => {
    const ids = items.map((r) => r.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate(ids);
  };

  const columns: Column<Review>[] = [
    {
      header: 'Order',
      className: 'w-24',
      cell: (r) => {
        const index = items.indexOf(r);
        return (
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move the review by ${r.name} up`}
              disabled={index === 0 || reorder.isPending}
              onClick={() => move(index, -1)}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move the review by ${r.name} down`}
              disabled={index === items.length - 1 || reorder.isPending}
              onClick={() => move(index, 1)}
            >
              <ArrowDown className="size-4" aria-hidden="true" />
            </Button>
          </div>
        );
      },
    },
    {
      header: 'Review',
      cell: (r) => (
        <div className="max-w-xl">
          <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
            {r.name}
            <span className="inline-flex items-center gap-0.5 text-xs text-amber-600">
              <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
              {r.rating}
              <span className="sr-only"> out of 5</span>
            </span>
            {r.topic && <span className="text-xs font-normal text-slate-500">· {r.topic}</span>}
          </p>
          <p className="mt-0.5 line-clamp-2 text-slate-500">{r.text}</p>
        </div>
      ),
    },
    {
      header: 'On website',
      cell: (r) => (
        <ActiveToggle
          active={r.isActive}
          name={`review by ${r.name}`}
          onChange={(isActive) => update.mutate({ id: r.id, data: { isActive } })}
        />
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (r) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" onClick={() => editor.openEdit(r)}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDeleting(r)}>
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
        title="Patient reviews"
        description="Feedback shown in “What our patients say” on the website’s home page, in this order."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add review
          </Button>
        }
      />
      {reorder.isError && <Alert tone="error">{getErrorMessage(reorder.error)}</Alert>}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No reviews yet"
            description="Add real patient feedback, with their permission. The reviews section appears on the website once there is one."
          />
        }
      >
        {() => (
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(r) => r.id}
            minWidth={720}
            dimmed={query.isPlaceholderData || reorder.isPending}
          />
        )}
      </QueryState>

      <Modal open={editor.isOpen} onClose={editor.close} title={editor.item ? 'Edit review' : 'Add review'}>
        <ReviewForm review={editor.item} onDone={editor.close} />
      </Modal>
      <DeleteReviewDialog review={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function DeleteReviewDialog({ review, onClose }: { review: Review | null; onClose: () => void }) {
  const remove = useDeleteReview();
  return (
    <Modal open={review !== null} onClose={onClose} title="Delete this review?">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          The review by {review?.name} will be removed from the website for good. To take it down for now,
          switch off “On website” instead.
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
              review &&
              remove.mutate(review.id, {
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
