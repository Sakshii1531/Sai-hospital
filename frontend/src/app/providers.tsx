import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, type ReactNode } from 'react';

import { PwaToasts } from '@/components/pwa/PwaToasts';
import { useRestoreSession } from '@/features/auth';
import { usePushNotifications } from '@/features/inbox';
import { useSiteName } from '@/features/settings';
import { listenForContentChanges } from '@/lib/content-sync';
import { queryClient } from '@/lib/query-client';

function SessionRestorer() {
  useRestoreSession();
  usePushNotifications();
  // Admin edits in another tab (FAQs, settings) refresh this tab's cached copy.
  useEffect(listenForContentChanges, []);
  return null;
}

/** The browser tab shows the hospital's name from Admin › Settings (keeping any unread count). */
function DocumentTitle() {
  const name = useSiteName();
  useEffect(() => {
    const count = /^\(\d+\+?\)\s/.exec(document.title)?.[0] ?? '';
    document.title = `${count}${name}`;
  }, [name]);
  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionRestorer />
      <DocumentTitle />
      {children}
      <PwaToasts />
      {import.meta.env.DEV && <ReactQueryDevtools buttonPosition="bottom-left" />}
    </QueryClientProvider>
  );
}
