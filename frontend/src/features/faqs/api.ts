import { useMutation, useQuery } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { invalidateEverywhere } from '@/lib/content-sync';
import { createResource } from '@/lib/resource';
import type { Faq, QueryOf, Schemas } from '@/types/api';

export const faqsResource = createResource<
  Faq,
  Schemas['CreateFaqRequest'],
  Schemas['UpdateFaqRequest'],
  QueryOf<'/faqs'>
>('/faqs');

/** Admin list: every FAQ, hidden ones included, in display order. */
export const useFaqs = faqsResource.useList;

/** After any change: refresh FAQ lists in this tab and in website tabs open alongside. */
const refreshFaqs = () => invalidateEverywhere(faqsResource.keys.all);

export function useCreateFaq() {
  return useMutation({ mutationFn: faqsResource.api.create, onSuccess: refreshFaqs });
}

export function useUpdateFaq() {
  return useMutation({ mutationFn: faqsResource.api.update, onSuccess: refreshFaqs });
}

/** The website's FAQs (active only, in display order). */
export function usePublicFaqs() {
  return useQuery({
    queryKey: [...faqsResource.keys.all, 'public'],
    queryFn: () =>
      // Ask for active ones explicitly: an admin signed in on this browser would otherwise get hidden ones too.
      http.getPage<Faq>('/faqs', { params: { page: 1, limit: 50, isActive: 'true' } }),
    select: (page) => page.items,
    // Visitors returning to the tab see the latest questions.
    refetchOnWindowFocus: true,
  });
}

export function useDeleteFaq() {
  return useMutation({
    mutationFn: (id: string) => http.delete(`/faqs/${id}`),
    onSuccess: refreshFaqs,
  });
}

/** Saves a new display order: every FAQ id, first to last. */
export function useReorderFaqs() {
  return useMutation({
    mutationFn: (ids: string[]) => http.put<Faq[]>('/faqs/order', { ids }),
    onSettled: refreshFaqs,
  });
}
