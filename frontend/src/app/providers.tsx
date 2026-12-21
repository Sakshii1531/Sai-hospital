import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, type ReactNode } from 'react';

import { FileViewerHost } from '@/components/file-viewer/FileViewerHost';
import { PwaToasts } from '@/components/pwa/PwaToasts';
import { useRestoreSession } from '@/features/auth';
import { usePushNotifications } from '@/features/inbox';
import { useSiteLogo, useSiteName, useSiteSettings } from '@/features/settings';
import { applyBrandTheme } from '@/lib/brand-theme';
import { listenForContentChanges } from '@/lib/content-sync';
import { useCurrentPageMeta } from '@/lib/page-meta';
import { runLiveUpdates } from '@/lib/live-updates';
import { useAuthStore } from '@/stores/auth-store';
import { queryClient } from '@/lib/query-client';

function SessionRestorer() {
  useRestoreSession();
  usePushNotifications();
  // Admin edits in another tab (FAQs, settings) refresh this tab's cached copy.
  useEffect(listenForContentChanges, []);
  return null;
}

/**
 * While signed in, the server's live-update stream: changes the hospital makes (a home visit's
 * status, a new notification) show without a refresh. Restarted for another account.
 */
function LiveUpdates() {
  const userId = useAuthStore((s) => s.user?.id);
  useEffect(() => {
    if (!userId || import.meta.env.MODE === 'test') return;
    const controller = new AbortController();
    void runLiveUpdates(controller.signal);
    return () => controller.abort();
  }, [userId]);
  return null;
}

/** Sets a <meta> tag's content, adding the tag if the page has none. */
function setMeta(attribute: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.append(tag);
  }
  tag.content = content;
}

/** index.html's description, for pages without their own. */
const defaultDescription =
  typeof document === 'undefined'
    ? ''
    : (document.head.querySelector<HTMLMetaElement>('meta[name="description"]')?.content ?? '');

/**
 * The browser tab shows the page's title and the hospital's name from Admin › Settings (keeping
 * any unread count); the description and share previews follow the page (see usePageMeta).
 */
function DocumentTitle() {
  const name = useSiteName();
  const { title, description } = useCurrentPageMeta();
  useEffect(() => {
    const full = title ? `${title} | ${name}` : name;
    const count = /^\(\d+\+?\)\s/.exec(document.title)?.[0] ?? '';
    document.title = `${count}${full}`;
    setMeta('name', 'description', description ?? defaultDescription);
    setMeta('property', 'og:title', full);
    setMeta('property', 'og:description', description ?? defaultDescription);
    setMeta('property', 'og:site_name', name);
  }, [name, title, description]);
  return null;
}

/** The website's built-in tab icons, to put back when the logo is removed. */
const builtInIcons = new Map<HTMLLinkElement, string>();

/**
 * Branding from Admin › Settings: the colour theme everywhere, and the logo as the tab icon.
 * Until settings load, the colour remembered from the last visit stays (see main.tsx).
 */
function Branding() {
  const settings = useSiteSettings();
  const themeColor = settings.data?.themeColor;
  const logo = useSiteLogo();
  useEffect(() => {
    if (settings.isSuccess) applyBrandTheme(themeColor);
  }, [settings.isSuccess, themeColor]);
  useEffect(() => {
    for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
      if (!builtInIcons.has(link)) builtInIcons.set(link, link.href);
      link.href = logo ?? builtInIcons.get(link)!;
      if (logo) link.removeAttribute('type');
    }
  }, [logo]);
  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionRestorer />
      <DocumentTitle />
      <LiveUpdates />
      <Branding />
      {children}
      <PwaToasts />
      {/* Files (prescriptions, reports, attachments) open here, over the page. */}
      <FileViewerHost />
      {import.meta.env.DEV && <ReactQueryDevtools buttonPosition="bottom-left" />}
    </QueryClientProvider>
  );
}
