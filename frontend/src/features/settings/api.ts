import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { site } from '@/config/site';
import { http } from '@/lib/api-client';
import { invalidateEverywhere } from '@/lib/content-sync';
import { mediaUrl } from '@/lib/media';
import type { Schemas, SiteSettings } from '@/types/api';

const settingsKey = ['settings'] as const;

/** Public hospital settings: contacts, chat availability and the home banner picture. */
export function useSiteSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => http.get<SiteSettings>('/settings'),
    staleTime: 5 * 60 * 1000,
  });
}

/** Largest home banner picture the server accepts. */
export const HERO_IMAGE_MAX_MB = 5;
/** Largest file the banner cropper opens; the cropped result must still fit HERO_IMAGE_MAX_MB. */
export const HERO_IMAGE_SOURCE_MAX_MB = 20;
export const HERO_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Largest logo the server accepts. */
export const LOGO_MAX_MB = 2;

/** Upload or replace (file) or remove (null) a picture: the logo, the home banner or the FAQ section's. */
export function useSetSiteImage(slot: 'logo' | 'hero-image' | 'faq-image') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File | null) => {
      if (!file) return http.delete<SiteSettings>(`/settings/${slot}`);
      const form = new FormData();
      form.append('image', file);
      return http.put<SiteSettings>(`/settings/${slot}`, form);
    },
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKey, settings);
      void invalidateEverywhere(settingsKey);
    },
  });
}

export const useSetHeroImage = () => useSetSiteImage('hero-image');

/** The hospital's logo from Admin › Settings (a full URL), or undefined: the name's first letter is shown. */
export function useSiteLogo() {
  return mediaUrl(useSiteSettings().data?.logoUrl);
}

/** The hospital's name from Admin › Settings, or the built-in one until settings load. */
export function useSiteName() {
  return useSiteSettings().data?.hospitalName ?? site.name;
}

/**
 * Phone numbers and chat availability to show visitors (from Admin › Settings). Falls back to
 * the static site config until settings load, or if a number was never set.
 */
export function useContacts() {
  const { data } = useSiteSettings();
  const emergencyPhone = data?.emergencyPhone ?? site.emergencyPhone;
  return {
    emergencyPhone,
    supportPhone: data?.supportPhone ?? emergencyPhone,
    supportEmail: data?.supportEmail,
    supportHours: data?.supportHours,
    chatEnabled: data?.chatEnabled ?? true,
  };
}

/** Admin: save contacts and the chat switch. "" clears a field. */
export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['UpdateSettingsRequest']) => http.patch<SiteSettings>('/settings', body),
    onSuccess: (saved) => {
      queryClient.setQueryData(settingsKey, saved);
      void invalidateEverywhere(settingsKey);
    },
  });
}
