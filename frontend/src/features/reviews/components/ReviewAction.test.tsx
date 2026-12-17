import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { http } from '@/lib/api-client';
import { renderWithProviders } from '@/test/render';

import type { MyReview } from '../api';
import { ReviewAction } from './ReviewAction';

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString();

const review = (over: Partial<MyReview> = {}): MyReview => ({
  id: 'r1',
  kind: 'lab_order',
  bookingId: 'o1',
  bookingRef: 'LAB-1001',
  service: 'lab_test',
  about: 'Complete blood count',
  rating: 4,
  comment: 'Quick reports',
  showOnWebsite: true,
  status: 'pending',
  editableUntil: new Date(Date.now() + 10 * DAY).toISOString(),
  createdAt: daysAgo(1),
  updatedAt: daysAgo(1),
  ...over,
});

function mine(reviews: MyReview[]) {
  vi.spyOn(http, 'get').mockResolvedValue(reviews as never);
}

const show = (completedAt = daysAgo(2)) =>
  renderWithProviders(
    <ReviewAction kind="lab_order" bookingId="o1" about="Complete blood count" completedAt={completedAt} />,
  );

afterEach(() => vi.restoreAllMocks());

describe('ReviewAction', () => {
  it('offers a review once, tagged with the booking by itself', async () => {
    mine([]);
    const post = vi.spyOn(http, 'post').mockResolvedValue(review() as never);
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Rate your experience' }));
    expect(screen.getByText('Complete blood count')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: '5: Excellent' }));
    await userEvent.type(screen.getByLabelText('Your feedback (optional)'), ' Painless and on time ');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Submit review' }));
    expect(post).toHaveBeenCalledWith('/reviews/mine', {
      kind: 'lab_order',
      bookingId: 'o1',
      rating: 5,
      comment: 'Painless and on time',
      showOnWebsite: false,
    });
  });

  it('shows the review with Edit while it can change, and saves changes to the same review', async () => {
    mine([review()]);
    const patch = vi.spyOn(http, 'patch').mockResolvedValue(review({ rating: 2 }) as never);
    show();
    expect(await screen.findByText('Your review')).toBeInTheDocument();
    expect(screen.getByText(/look at it before it appears/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rate your experience' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit review' }));
    expect(screen.getByLabelText('Your feedback (optional)')).toHaveValue('Quick reports');
    await userEvent.click(screen.getByRole('radio', { name: '2: Fair' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(patch).toHaveBeenCalledWith('/reviews/mine/r1', {
      rating: 2,
      comment: 'Quick reports',
      showOnWebsite: true,
    });
  });

  it('no longer offers changes after the window, nor a review of an old booking', async () => {
    mine([review({ editableUntil: undefined, status: 'published' })]);
    const { unmount } = show(daysAgo(40));
    expect(await screen.findByText('Shown on the hospital website')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit review' })).not.toBeInTheDocument();
    unmount();

    mine([]);
    renderWithProviders(
      <>
        <ReviewAction kind="lab_order" bookingId="o2" about="HbA1c" completedAt={daysAgo(40)} />
        <p>loaded</p>
      </>,
    );
    expect(await screen.findByText('loaded')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: 'Rate your experience' })).not.toBeInTheDocument();
  });
});
