import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { invalidateEverywhere } from '@/lib/content-sync';
import { createResource } from '@/lib/resource';
import type { QueryOf, Review, Schemas } from '@/types/api';

export const reviewsResource = createResource<
  Review,
  Schemas['CreateReviewRequest'],
  Schemas['UpdateReviewRequest'],
  QueryOf<'/reviews'>
>('/reviews');

/** Admin list: every review, hidden ones included, in display order. */
export const useReviews = reviewsResource.useList;

/** After any change: refresh review lists in this tab and in website tabs open alongside. */
const refreshReviews = () => invalidateEverywhere(reviewsResource.keys.all);

export function useCreateReview() {
  return useMutation({ mutationFn: reviewsResource.api.create, onSuccess: refreshReviews });
}

export function useUpdateReview() {
  return useMutation({ mutationFn: reviewsResource.api.update, onSuccess: refreshReviews });
}

/** The website's reviews (active only, in display order). */
export function usePublicReviews() {
  return useQuery({
    queryKey: [...reviewsResource.keys.all, 'public'],
    queryFn: () =>
      // Ask for active ones explicitly: an admin signed in on this browser would otherwise get hidden ones too.
      http.getPage<Review>('/reviews', { params: { page: 1, limit: 20, isActive: 'true' } }),
    select: (page) => page.items,
  });
}

export function useDeleteReview() {
  return useMutation({
    mutationFn: (id: string) => http.delete(`/reviews/${id}`),
    onSuccess: refreshReviews,
  });
}

/** Saves a new display order: every review id, first to last. */
export function useReorderReviews() {
  return useMutation({
    mutationFn: (ids: string[]) => http.put<Review[]>('/reviews/order', { ids }),
    onSettled: refreshReviews,
  });
}

// ── Patients reviewing their own completed bookings ──────────────────────────

export type MyReview = Schemas['MyReview'];
export type ReviewKind = MyReview['kind'];

/** How long after a booking is completed it can be reviewed, and the review changed (as the API). */
export const REVIEW_WINDOW_DAYS = 30;

const mineKey = [...reviewsResource.keys.all, 'mine'] as const;

/** Every review the signed-in patient wrote: the cards look theirs up by booking. */
export function useMyReviews({ enabled = true } = {}) {
  return useQuery({
    queryKey: mineKey,
    queryFn: () => http.get<MyReview[]>('/reviews/mine'),
    enabled,
    staleTime: 60_000,
  });
}

/** A visit's review is also its rating, shown on the visit: refresh those too. */
function useAfterReview() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: mineKey });
    void queryClient.invalidateQueries({ queryKey: ['appointments'] });
    refreshReviews();
  };
}

export function useWriteReview() {
  const after = useAfterReview();
  return useMutation({
    mutationFn: (body: Schemas['WriteReviewRequest']) => http.post<MyReview>('/reviews/mine', body),
    onSuccess: after,
  });
}

export function useEditReview() {
  const after = useAfterReview();
  return useMutation({
    mutationFn: ({ id, ...body }: Schemas['EditReviewRequest'] & { id: string }) =>
      http.patch<MyReview>(`/reviews/mine/${id}`, body),
    onSuccess: after,
  });
}
