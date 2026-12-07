import { useMutation, useQuery } from '@tanstack/react-query';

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
