import { Pencil, Star } from 'lucide-react';
import { useState } from 'react';

import { Alert, Button, Modal, StarPicker, Stars, TextAreaField } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';

import {
  REVIEW_WINDOW_DAYS,
  useEditReview,
  useMyReviews,
  useWriteReview,
  type MyReview,
  type ReviewKind,
} from '../api';

const DAY_MS = 86_400_000;
const MAX_COMMENT = 500;

const STATUS: Record<MyReview['status'], string> = {
  pending: 'The hospital will look at it before it appears on the website',
  published: 'Shown on the hospital website',
  private: 'Seen by the hospital only',
};

/** A rating given before reviews existed (on the visit page): it can be turned into a review. */
interface Earlier {
  rating: number;
  comment?: string;
}

interface ReviewActionProps {
  kind: ReviewKind;
  bookingId: string;
  /** What is being reviewed, shown in the form: the doctor, or the tests. Taken from the booking. */
  about: string;
  /** When the booking was completed: reviews are taken for REVIEW_WINDOW_DAYS after. */
  completedAt?: string;
  earlier?: Earlier;
  /** inline: the bottom row inside a card. below: its own strip under a card that is a link. */
  variant?: 'inline' | 'below';
  className?: string;
}

/**
 * The bottom of a completed booking's card: "Rate your experience", or the patient's review with
 * Edit while it can still be changed. One review per booking; the doctor, branch and tests are
 * attached by the hospital from the booking.
 */
export function ReviewAction({
  kind,
  bookingId,
  about,
  completedAt,
  earlier,
  variant = 'inline',
  className,
}: ReviewActionProps) {
  const mine = useMyReviews();
  const [open, setOpen] = useState(false);
  // When the page opened: good enough for a window of days.
  const [now] = useState(() => Date.now());
  if (!mine.data) return null;

  const review = mine.data.find((r) => r.kind === kind && r.bookingId === bookingId);
  const inWindow = completedAt === undefined || now - Date.parse(completedAt) < REVIEW_WINDOW_DAYS * DAY_MS;
  const shown = review ?? earlier;
  const canEdit = review ? Boolean(review.editableUntil) : inWindow;

  if (!shown && !inWindow) return null;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 text-sm',
        variant === 'inline'
          ? 'border-t border-slate-100 pt-3'
          : 'mt-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5',
        className,
      )}
    >
      {shown ? (
        <>
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-slate-700">
              <span className="font-medium">Your review</span>
              <Stars rating={shown.rating} />
            </p>
            {review && <p className="text-xs text-slate-500">{STATUS[review.status]}</p>}
          </div>
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
              <Pencil className="size-3.5" aria-hidden="true" />
              Edit review
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="text-slate-600">How was it?</p>
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            <Star className="size-3.5" aria-hidden="true" />
            Rate your experience
          </Button>
        </>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={review || earlier ? 'Edit your review' : 'Rate your experience'}
      >
        {open && (
          <ReviewForm
            kind={kind}
            bookingId={bookingId}
            about={about}
            review={review}
            earlier={earlier}
            onDone={() => setOpen(false)}
          />
        )}
      </Modal>
    </div>
  );
}

function ReviewForm({
  kind,
  bookingId,
  about,
  review,
  earlier,
  onDone,
}: {
  kind: ReviewKind;
  bookingId: string;
  about: string;
  review?: MyReview;
  earlier?: Earlier;
  onDone: () => void;
}) {
  const write = useWriteReview();
  const edit = useEditReview();
  const start = review ?? earlier;
  const [rating, setRating] = useState(start?.rating ?? 0);
  const [comment, setComment] = useState(start?.comment ?? '');
  const [showOnWebsite, setShowOnWebsite] = useState(review?.showOnWebsite ?? true);
  const [problem, setProblem] = useState<string>();
  const saving = write.isPending || edit.isPending;
  const error = write.error ?? edit.error;

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!rating) return setProblem('Choose 1 to 5 stars');
        const text = comment.trim();
        if (review) {
          edit.mutate({ id: review.id, rating, comment: text, showOnWebsite }, { onSuccess: onDone });
        } else {
          write.mutate(
            { kind, bookingId, rating, ...(text && { comment: text }), showOnWebsite },
            { onSuccess: onDone },
          );
        }
      }}
    >
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
        <span className="text-slate-500">About: </span>
        <span className="font-medium">{about}</span>
      </p>
      {error && <Alert tone="error">{getErrorMessage(error)}</Alert>}
      <div>
        <StarPicker
          value={rating}
          onChange={(value) => {
            setRating(value);
            setProblem(undefined);
          }}
        />
        {problem && (
          <p role="alert" className="mt-1 text-sm text-red-600">
            {problem}
          </p>
        )}
      </div>
      <TextAreaField
        label="Your feedback (optional)"
        rows={4}
        maxLength={MAX_COMMENT}
        placeholder="What went well, and what could be better?"
        hint={`${comment.length}/${MAX_COMMENT}`}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-brand-600"
          checked={showOnWebsite}
          onChange={(e) => setShowOnWebsite(e.target.checked)}
        />
        <span>
          The hospital may show it on its website, with my first name and initial only.
          <span className="block text-xs text-slate-500">
            Reviews with feedback are checked by the hospital first. Ratings help the hospital either way.
          </span>
        </span>
      </label>
      {review?.editableUntil && (
        <p className="text-xs text-slate-500">
          You can change it until {formatDate(review.editableUntil)}. A changed review is checked again before
          it shows on the website.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" isLoading={saving}>
          {review ? 'Save changes' : 'Submit review'}
        </Button>
      </div>
    </form>
  );
}
