import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { invalidateEverywhere } from '@/lib/content-sync';
import type { AboutPage, Schemas } from '@/types/api';

const aboutKey = ['about'] as const;

/** Largest picture the server accepts. */
export const ABOUT_IMAGE_MAX_MB = 5;
/** Most gallery photos the server keeps. */
export const ABOUT_GALLERY_MAX = 12;
export const ABOUT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** The website's About us page (public). */
export function useAboutPage() {
  return useQuery({
    queryKey: aboutKey,
    queryFn: () => http.get<AboutPage>('/about'),
    staleTime: 5 * 60 * 1000,
  });
}

/** Every About us change returns the whole page: store it here and refresh other open tabs. */
function useAboutMutation<TInput>(mutationFn: (input: TInput) => Promise<AboutPage>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (page) => {
      queryClient.setQueryData(aboutKey, page);
      void invalidateEverywhere(aboutKey);
    },
  });
}

/** Admin: save the text and lists. "" clears a text; lists are replaced whole. */
export const useUpdateAbout = () =>
  useAboutMutation((body: Schemas['UpdateAboutRequest']) => http.patch<AboutPage>('/about', body));

/** Admin: upload or replace (file) or remove (null) the picture beside the story. */
export const useSetStoryImage = () =>
  useAboutMutation((file: File | null) => {
    if (!file) return http.delete<AboutPage>('/about/story-image');
    const form = new FormData();
    form.append('image', file);
    return http.put<AboutPage>('/about/story-image', form);
  });

export const useAddAboutPhoto = () =>
  useAboutMutation(({ file, caption }: { file: File; caption?: string }) => {
    const form = new FormData();
    form.append('image', file);
    if (caption) form.append('caption', caption);
    return http.post<AboutPage>('/about/gallery', form);
  });

export const useUpdateAboutPhoto = () =>
  useAboutMutation(({ id, caption }: { id: string; caption: string }) =>
    http.patch<AboutPage>(`/about/gallery/${id}`, { caption }),
  );

export const useReorderAboutPhotos = () =>
  useAboutMutation((ids: string[]) => http.put<AboutPage>('/about/gallery/order', { ids }));

export const useRemoveAboutPhoto = () =>
  useAboutMutation((id: string) => http.delete<AboutPage>(`/about/gallery/${id}`));
