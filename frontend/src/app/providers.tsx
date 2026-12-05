import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useEffect, type ReactNode } from 'react';

import { useRestoreSession } from '@/features/auth';
import { listenForContentChanges } from '@/lib/content-sync';
import { queryClient } from '@/lib/query-client';

function SessionRestorer() {
  useRestoreSession();
  // Admin edits in another tab (FAQs, settings) refresh this tab's cached copy.
  useEffect(listenForContentChanges, []);
  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionRestorer />
      {children}
      {import.meta.env.DEV && <ReactQueryDevtools buttonPosition="bottom-left" />}
    </QueryClientProvider>
  );
}
