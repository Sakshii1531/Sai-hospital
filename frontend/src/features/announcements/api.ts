import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';

import { http } from '@/lib/api-client';
import { invalidateEverywhere } from '@/lib/content-sync';
import type { Announcement, Schemas } from '@/types/api';

export type AnnouncementKind = Announcement['kind'];

const keys = {
  all: ['announcements'] as const,
  admin: (kind: AnnouncementKind) => ['announcements', 'admin', kind] as const,
  live: (kind: AnnouncementKind, branchId?: string) =>
    ['announcements', 'live', kind, branchId ?? ''] as const,
};

/** Largest image the server accepts (the admin uploads a cropped 1200×600 picture, well below it). */
export const ANNOUNCEMENT_IMAGE_MAX_MB = 5;
/** Largest original the admin may pick; it is cropped in the browser before upload. */
export const ANNOUNCEMENT_SOURCE_MAX_MB = 20;
export const ANNOUNCEMENT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** Offer cards show their picture in this 2:1 shape. */
export const ANNOUNCEMENT_IMAGE_OUTPUT = { width: 1200, height: 600 };

/** After any change: refresh every list in this tab and in site tabs open alongside. */
const refresh = () => invalidateEverywhere(keys.all);

/** Admin list of one kind: every item in any state, in display order. */
export function useAdminAnnouncements(kind: AnnouncementKind) {
  return useQuery({
    queryKey: keys.admin(kind),
    queryFn: () =>
      http.getPage<Announcement>('/announcements', { params: { page: 1, limit: 100, kind, scope: 'all' } }),
    placeholderData: keepPreviousData,
  });
}

/** What visitors see now (active, within its dates), for every branch and the one picked. */
export function useLiveAnnouncements(kind: AnnouncementKind, branchId?: string, limit = 12) {
  return useQuery({
    queryKey: keys.live(kind, branchId),
    queryFn: () =>
      http.getPage<Announcement>('/announcements', {
        params: { page: 1, limit, kind, scope: 'live', ...(branchId && { branchId }) },
      }),
    select: (page) => page.items,
    staleTime: 5 * 60 * 1000,
  });
}

export function useCreateAnnouncement() {
  return useMutation({
    mutationFn: (data: Schemas['CreateAnnouncementRequest']) =>
      http.post<Announcement>('/announcements', data),
    onSuccess: refresh,
  });
}

export function useUpdateAnnouncement() {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Schemas['UpdateAnnouncementRequest'] }) =>
      http.patch<Announcement>(`/announcements/${id}`, data),
    onSuccess: refresh,
  });
}

/** Adds or replaces the picture. */
export function useSetAnnouncementImage() {
  return useMutation({
    mutationFn: ({ id, image }: { id: string; image: File }) => {
      const form = new FormData();
      form.append('image', image);
      return http.put<Announcement>(`/announcements/${id}/image`, form);
    },
    onSuccess: refresh,
  });
}

export function useRemoveAnnouncementImage() {
  return useMutation({
    mutationFn: (id: string) => http.delete<Announcement>(`/announcements/${id}/image`),
    onSuccess: refresh,
  });
}

export function useDeleteAnnouncement() {
  return useMutation({
    mutationFn: (id: string) => http.delete(`/announcements/${id}`),
    onSuccess: refresh,
  });
}

/** Saves a new display order for one kind: every id of that kind, first to last. */
export function useReorderAnnouncements() {
  return useMutation({
    mutationFn: (body: { kind: AnnouncementKind; ids: string[] }) =>
      http.put<Announcement[]>('/announcements/order', body),
    onSettled: refresh,
  });
}
