import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Globe,
  MessageSquareText,
  Pencil,
  Plus,
  Star,
  Trash2,
  UserPen,
} from 'lucide-react';
import { useState } from 'react';

import {
  ActiveToggle,
  DataTable,
  FilterSelect,
  Pagination,
  SearchInput,
  type Column,
} from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Alert, Badge, Button, Modal, PageHeader, SegmentedTabs, type BadgeTone } from '@/components/ui';
import { useEditor } from '@/hooks/use-editor';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate, formatMoment } from '@/lib/format';
import type { Review } from '@/types/api';

import { useDeleteReview, useReorderReviews, useReviews, useUpdateReview } from '../api';
import { ReviewForm } from '../components/ReviewForm';

/** The API returns at most 100 per page; the website shows a short list, so one page holds them all. */
const ALL = { page: 1, limit: 100 } as const;

type Tab = 'website' | 'patients' | 'staff';
type Service = NonNullable<Review['service']>;

const SERVICE: Record<Service, string> = {
  hospital_visit: 'Hospital visit',
  video_consultation: 'Video consultation',
  home_visit: 'Doctor home visit',
  lab_test: 'Lab tests',
  home_collection: 'Home sample collection',
};

/** Where a patient's review stands, for staff. */
function stateOf(r: Review): { label: string; tone: BadgeTone } {
  if (r.isActive) return { label: 'On website', tone: 'success' };
  if (r.pending) return { label: 'To review', tone: 'warning' };
  if (!r.showOnWebsite) return { label: 'Private (no consent)', tone: 'neutral' };
  if (!r.text) return { label: 'Stars only', tone: 'neutral' };
  return { label: 'Hidden', tone: 'neutral' };
}

const StarCount = ({ rating }: { rating: number }) => (
  <span className="inline-flex items-center gap-0.5 text-xs text-amber-600">
    <Star className="size-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
    {rating}
    <span className="sr-only"> out of 5</span>
  </span>
);

/**
 * Admin › Patient reviews. Patients review their completed bookings from their account; staff
 * publish them on the website (when the patient agreed), hide them, order the shown ones, and
 * can still add reviews given in person.
 */
export function ReviewsPage() {
  const { get, set } = useListParams();
  const tab = (['website', 'patients', 'staff'] as const).find((t) => t === get('tab')) ?? 'patients';
  const editor = useEditor<Review>();
  const [deleting, setDeleting] = useState<Review | null>(null);
  const waiting = useReviews({ page: 1, limit: 1, source: 'patient', pending: 'true' });
  const toReview = waiting.data?.meta.total ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Patient reviews"
        description="Patients rate their completed visits, consultations and lab tests from their account. Publish the ones to show in “What our patients say” on the home page."
        actions={
          <Button variant="secondary" onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add review
          </Button>
        }
      />
      <SegmentedTabs<Tab>
        label="Reviews"
        tabs={[
          {
            value: 'patients',
            label: toReview ? `From patients (${toReview} new)` : 'From patients',
            icon: MessageSquareText,
          },
          { value: 'website', label: 'On the website', icon: Globe },
          { value: 'staff', label: 'Added by staff', icon: UserPen },
        ]}
        value={tab}
        onChange={(value) =>
          set({ tab: value === 'patients' ? undefined : value, status: undefined, page: 1 })
        }
      />
      {tab === 'patients' && <PatientReviews onDelete={setDeleting} />}
      {tab === 'website' && <WebsiteReviews onEdit={editor.openEdit} onDelete={setDeleting} />}
      {tab === 'staff' && <StaffReviews onEdit={editor.openEdit} onDelete={setDeleting} />}

      <Modal open={editor.isOpen} onClose={editor.close} title={editor.item ? 'Edit review' : 'Add review'}>
        <ReviewForm review={editor.item} onDone={editor.close} />
      </Modal>
      <DeleteReviewDialog review={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

const STATUS_FILTERS = [
  { value: 'pending', label: 'To review' },
  { value: 'published', label: 'On website' },
  { value: 'hidden', label: 'Hidden or private' },
];

/** Patients' reviews, newest first: publish (with consent and a comment) or hide. */
function PatientReviews({ onDelete }: { onDelete: (r: Review) => void }) {
  const { page, get, set } = useListParams();
  const status = get('status');
  const rating = Number(get('rating')) || undefined;
  const query = useReviews({
    page,
    limit: 20,
    source: 'patient',
    search: orUndefined(get('search')),
    service: orUndefined(get('service')) as Service | undefined,
    rating,
    ...(status === 'pending' && { pending: 'true' }),
    ...(status === 'published' && { isActive: 'true' }),
    ...(status === 'hidden' && { isActive: 'false', pending: 'false' }),
  });
  const update = useUpdateReview();

  const columns: Column<Review>[] = [
    {
      header: 'Review',
      cell: (r) => (
        <div className="max-w-md">
          <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
            {r.name}
            <StarCount rating={r.rating} />
          </p>
          {r.text ? (
            <p className="mt-0.5 text-sm whitespace-pre-wrap text-slate-600">{r.text}</p>
          ) : (
            <p className="mt-0.5 text-xs text-slate-400">No comment, stars only.</p>
          )}
          <p className="mt-1 text-xs text-slate-400">{formatMoment(r.createdAt)}</p>
        </div>
      ),
    },
    {
      header: 'About',
      cell: (r) => (
        <div className="max-w-xs text-xs text-slate-600">
          <p className="font-medium text-slate-800">{r.service ? SERVICE[r.service] : '—'}</p>
          {r.doctor && (
            <p>
              {r.doctor.name}
              {r.department && ` · ${r.department}`}
            </p>
          )}
          {r.tests && <p className="line-clamp-2">{r.tests.join(', ')}</p>}
          {r.branch && <p>{r.branch.name}</p>}
          {r.booking && (
            <p className="font-mono text-slate-500">
              {r.booking.ref} · done {formatDate(r.booking.completedAt)}
            </p>
          )}
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (r) => {
        const s = stateOf(r);
        return <Badge tone={s.tone}>{s.label}</Badge>;
      },
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (r) => {
        const canPublish = Boolean(r.showOnWebsite && r.text);
        const busy = update.isPending && update.variables?.id === r.id;
        return (
          <div className="flex justify-end gap-1">
            {r.isActive ? (
              <Button
                size="sm"
                variant="ghost"
                isLoading={busy}
                onClick={() => update.mutate({ id: r.id, data: { isActive: false } })}
              >
                <EyeOff className="size-3.5" aria-hidden="true" />
                Hide
              </Button>
            ) : (
              <>
                {canPublish && (
                  <Button
                    size="sm"
                    isLoading={busy}
                    onClick={() => update.mutate({ id: r.id, data: { isActive: true } })}
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    Publish
                  </Button>
                )}
                {r.pending && (
                  <Button
                    size="sm"
                    variant="ghost"
                    isLoading={busy}
                    onClick={() => update.mutate({ id: r.id, data: { isActive: false } })}
                  >
                    Keep hidden
                  </Button>
                )}
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Delete the review by ${r.name}`}
              onClick={() => onDelete(r)}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-3">
      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      <div className="filter-bar flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Name, doctor, booking no."
        />
        <FilterSelect
          label="Any status"
          value={status}
          onChange={(value) => set({ status: value })}
          options={STATUS_FILTERS}
        />
        <FilterSelect
          label="Every service"
          value={get('service')}
          onChange={(service) => set({ service })}
          options={(Object.keys(SERVICE) as Service[]).map((s) => ({ value: s, label: SERVICE[s] }))}
        />
        <FilterSelect
          label="Any rating"
          value={get('rating')}
          onChange={(value) => set({ rating: value })}
          options={[5, 4, 3, 2, 1].map((n) => ({
            value: String(n),
            label: `${n} star${n === 1 ? '' : 's'}`,
          }))}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="No patient reviews here"
            description="Patients can rate a visit, video consultation, home visit or lab booking from their account once it is completed."
          />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Review']}
            rowKey={(r) => r.id}
            minWidth={820}
            dimmed={query.isPlaceholderData}
            footer={
              meta.totalPages > 1 ? (
                <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="reviews" />
              ) : undefined
            }
          />
        )}
      </QueryState>
      <p className="text-xs text-slate-500">
        Only reviews whose patient agreed, and that have a comment, can be published; the website shows the
        first name and initial. A patient who edits a published review takes it off the website until it is
        published again.
      </p>
    </div>
  );
}

/** What the home page shows, in this order. */
function WebsiteReviews({
  onEdit,
  onDelete,
}: {
  onEdit: (r: Review) => void;
  onDelete: (r: Review) => void;
}) {
  const query = useReviews({ ...ALL, isActive: 'true' });
  const update = useUpdateReview();
  const reorder = useReorderReviews();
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
    { header: 'Review', cell: (r) => <ReviewText review={r} /> },
    {
      header: 'From',
      cell: (r) => (
        <span className="text-xs text-slate-600">{r.source === 'patient' ? 'Patient' : 'Staff'}</span>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (r) => (
        <div className="flex justify-end gap-1">
          {r.source !== 'patient' && (
            <Button size="sm" variant="ghost" onClick={() => onEdit(r)}>
              <Pencil className="size-3.5" aria-hidden="true" />
              Edit
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => update.mutate({ id: r.id, data: { isActive: false } })}
          >
            <EyeOff className="size-3.5" aria-hidden="true" />
            Hide
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Delete the review by ${r.name}`}
            onClick={() => onDelete(r)}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      {(reorder.isError || update.isError) && (
        <Alert tone="error">{getErrorMessage(reorder.error ?? update.error)}</Alert>
      )}
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState
            title="Nothing on the website yet"
            description="Publish patients' reviews, or add one. The reviews section appears on the home page once there is one."
          />
        }
      >
        {() => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Review']}
            rowKey={(r) => r.id}
            minWidth={720}
            dimmed={query.isPlaceholderData || reorder.isPending}
          />
        )}
      </QueryState>
    </div>
  );
}

/** Reviews staff typed in (given in person or by letter, with the patient's permission). */
function StaffReviews({ onEdit, onDelete }: { onEdit: (r: Review) => void; onDelete: (r: Review) => void }) {
  const query = useReviews({ ...ALL, source: 'admin' });
  const update = useUpdateReview();
  const columns: Column<Review>[] = [
    { header: 'Review', cell: (r) => <ReviewText review={r} /> },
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
          <Button size="sm" variant="ghost" onClick={() => onEdit(r)}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Edit
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onDelete(r)}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </Button>
        </div>
      ),
    },
  ];
  return (
    <QueryState
      query={query}
      isEmpty={(d) => d.items.length === 0}
      empty={
        <EmptyState
          title="No reviews added by staff"
          description="Add real patient feedback given in person, with their permission."
        />
      }
    >
      {({ items }) => (
        <DataTable
          columns={columns}
          rows={items}
          phoneColumns={['Review']}
          rowKey={(r) => r.id}
          minWidth={640}
          dimmed={query.isPlaceholderData}
        />
      )}
    </QueryState>
  );
}

function ReviewText({ review: r }: { review: Review }) {
  return (
    <div className="max-w-xl">
      <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
        {r.name}
        <StarCount rating={r.rating} />
        {r.topic && <span className="text-xs font-normal text-slate-500">· {r.topic}</span>}
      </p>
      <p className="mt-0.5 line-clamp-2 text-slate-500">{r.text}</p>
    </div>
  );
}

function DeleteReviewDialog({ review, onClose }: { review: Review | null; onClose: () => void }) {
  const remove = useDeleteReview();
  return (
    <Modal open={review !== null} onClose={onClose} title="Delete this review?">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          The review by {review?.name} will be removed for good
          {review?.source === 'patient' ? ', and the patient will be able to write a new one' : ''}. To take
          it off the website for now, hide it instead.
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
