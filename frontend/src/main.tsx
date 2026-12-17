// Montserrat, served from this site (no third-party font requests). One variable file, all weights.
import '@fontsource-variable/montserrat';
import './styles/index.css';
import './lib/zod-messages';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';

import { restoreBrandTheme } from '@/lib/brand-theme';
import { registerServiceWorker } from '@/lib/pwa';

import { AppProviders } from './app/providers';
import { router } from './app/router';

// The hospital's colour from the last visit, before the first paint (settings arrive later).
restoreBrandTheme();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);

/** Fades out the installed app's launch splash (index.html) once the first screen has painted. */
function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const MIN_VISIBLE_MS = 450; // long enough to read as a launch screen, not a flicker
  const wait = Math.max(0, MIN_VISIBLE_MS - performance.now());
  setTimeout(() => {
    requestAnimationFrame(() => {
      splash.classList.add('hide');
      setTimeout(() => splash.remove(), 400);
    });
  }, wait);
}
hideSplash();
