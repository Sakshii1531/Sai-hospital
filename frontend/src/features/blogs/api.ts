import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { invalidateEverywhere } from '@/lib/content-sync';
import type { Blog, BlogSummary, QueryOf, Schemas } from '@/types/api';

export const blogKeys = {
  all: ['blogs'] as const,
  list: (params: object) => ['blogs', 'list', params] as const,
  categories: (scope: 'public' | 'admin') => ['blogs', 'categories', scope] as const,
  detail: (ref: string) => ['blogs', 'detail', ref] as const,
};

/** Largest picture the server accepts (the admin uploads a cropped 1200×675 picture, well below it). */
export const BLOG_IMAGE_MAX_MB = 5;
/** Largest original the admin may pick; it is cropped in the browser before upload. */
export const BLOG_SOURCE_MAX_MB = 20;
export const BLOG_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** Every cover is 16:9, so cards and the article page line up. */
export const BLOG_COVER = { width: 1200, height: 675 };

/** How many articles the home page shows before "See all". */
export const HOME_BLOG_COUNT = 5;

type ListParams = QueryOf<'/blogs'>;

/** Articles, newest first. Visitors get published ones; staff ask with `isPublished` as needed. */
export function useBlogs(params: ListParams, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: blogKeys.list(params),
    queryFn: () => http.getPage<BlogSummary>('/blogs', { params }),
    placeholderData: keepPreviousData,
    ...options,
  });
}

/**
 * Published articles for the website. `isPublished` is asked for explicitly: a staff member
 * signed in on this browser would otherwise get drafts too.
 */
export function usePublishedBlogs(params: Omit<ListParams, 'isPublished'>) {
  return useBlogs({ ...params, isPublished: 'true' } as ListParams);
}

/** Categories in use, A to Z. The website lists published ones only. */
export function useBlogCategories(scope: 'public' | 'admin' = 'public') {
  return useQuery({
    queryKey: blogKeys.categories(scope),
    queryFn: () => http.get<string[]>('/blogs/categories'),
    staleTime: 5 * 60 * 1000,
  });
}

/** One article by its slug (website) or id (admin editor). */
export function useBlog(ref: string | undefined) {
  return useQuery({
    queryKey: blogKeys.detail(ref ?? ''),
    queryFn: () => http.get<Blog>(`/blogs/${ref}`),
    enabled: Boolean(ref),
  });
}

/** After any change: refresh every blog list and article, here and in other open tabs. */
const refreshBlogs = () => invalidateEverywhere(blogKeys.all);

export function useCreateBlog() {
  return useMutation({
    mutationFn: (body: Schemas['CreateBlogRequest']) => http.post<Blog>('/blogs', body),
    onSuccess: refreshBlogs,
  });
}

export function useUpdateBlog() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Schemas['UpdateBlogRequest'] }) =>
      http.patch<Blog>(`/blogs/${id}`, data),
    onSuccess: refreshBlogs,
  });
}

/** Sets or replaces an article's cover picture. */
export function useSetBlogImage() {
  return useMutation({
    mutationFn: ({ id, image }: { id: string; image: File }) => {
      const form = new FormData();
      form.append('image', image);
      return http.put<Blog>(`/blogs/${id}/image`, form);
    },
    onSuccess: refreshBlogs,
  });
}

export function useDeleteBlog() {
  return useMutation({
    mutationFn: (id: string) => http.delete(`/blogs/${id}`),
    onSuccess: refreshBlogs,
  });
}
