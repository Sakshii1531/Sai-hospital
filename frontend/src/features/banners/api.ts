import { useMutation, useQuery } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { invalidateEverywhere } from '@/lib/content-sync';
import { createResource } from '@/lib/resource';
import type { Banner, QueryOf, Schemas } from '@/types/api';

export const bannersResource = createResource<
  Banner,
  never, // created as multipart (image + fields): see useCreateBanner
  Schemas['UpdateBannerRequest'],
  QueryOf<'/banners'>
>('/banners');

/** Largest image the server accepts (the admin uploads cropped pictures, well below it). */
export const BANNER_IMAGE_MAX_MB = 5;
/** Largest original the admin may pick; it is cropped in the browser before upload. */
export const BANNER_SOURCE_MAX_MB = 20;
export const BANNER_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export interface BannerShape {
  width: number;
  height: number;
}
/**
 * The carousel's two frames, and the size pictures are saved at: 2:1 on tablets and wider, the
 * taller 3:2 on phones. All slides share a frame, so they line up.
 */
export const BANNER_WIDE: BannerShape = { width: 1400, height: 700 };
export const BANNER_PHONE: BannerShape = { width: 1200, height: 800 };

/** Admin list: every banner, hidden ones included, in display order. */
export const useBanners = bannersResource.useList;

/** After any change: refresh banner lists in this tab and in app tabs open alongside. */
const refreshBanners = () => invalidateEverywhere(bannersResource.keys.all);

export interface BannerFields {
  title?: string;
  subtitle?: string;
  link?: string;
  /** Also on the desktop website's home page. */
  showOnDesktop?: boolean;
}

/** Adds a banner: the image file, an optional one for phones, and its caption and link, in one multipart request. */
export function useCreateBanner() {
  return useMutation({
    mutationFn: ({ image, mobileImage, ...fields }: BannerFields & { image: File; mobileImage?: File }) => {
      const form = new FormData();
      form.append('image', image);
      if (mobileImage) form.append('mobileImage', mobileImage);
      for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined && value !== '') form.append(key, String(value));
      }
      return http.post<Banner>('/banners', form);
    },
    onSuccess: refreshBanners,
  });
}

export function useUpdateBanner() {
  return useMutation({ mutationFn: bannersResource.api.update, onSuccess: refreshBanners });
}

/** Replaces a banner's picture. */
export function useSetBannerImage() {
  return useMutation({
    mutationFn: ({ id, image }: { id: string; image: File }) => {
      const form = new FormData();
      form.append('image', image);
      return http.put<Banner>(`/banners/${id}/image`, form);
    },
    onSuccess: refreshBanners,
  });
}

/** Sets the picture phones show, or removes it (null) so they show the main one. */
export function useSetBannerMobileImage() {
  return useMutation({
    mutationFn: ({ id, image }: { id: string; image: File | null }) => {
      const url = `/banners/${id}/mobile-image`;
      if (!image) return http.delete<Banner>(url);
      const form = new FormData();
      form.append('image', image);
      return http.put<Banner>(url, form);
    },
    onSuccess: refreshBanners,
  });
}

export function useDeleteBanner() {
  return useMutation({
    mutationFn: (id: string) => http.delete(`/banners/${id}`),
    onSuccess: refreshBanners,
  });
}

/** Saves a new display order: every banner id, first to last. */
export function useReorderBanners() {
  return useMutation({
    mutationFn: (ids: string[]) => http.put<Banner[]>('/banners/order', { ids }),
    onSettled: refreshBanners,
  });
}

/** The app's home-screen carousel: active banners, in display order. */
export function usePublicBanners() {
  return useQuery({
    queryKey: [...bannersResource.keys.all, 'public'],
    queryFn: () =>
      // Ask for active ones explicitly: an admin signed in on this browser would otherwise get hidden ones too.
      http.getPage<Banner>('/banners', { params: { page: 1, limit: 20, isActive: 'true' } }),
    select: (page) => page.items,
    staleTime: 5 * 60 * 1000,
  });
}
