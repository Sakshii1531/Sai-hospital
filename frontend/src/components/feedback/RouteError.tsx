import { useEffect } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

import { buttonStyles } from '@/components/ui';

const RELOADED = 'route-error-reloaded';

/**
 * A page's code could not be loaded: the app was updated (a new deploy, or the dev server rebuilt)
 * while this tab still had the old version. Reloading once fetches the new one.
 */
const isStaleChunk = (error: unknown) =>
  error instanceof Error &&
  /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(
    error.message,
  );

/** Router-level error boundary: render crashes and unknown routes land here. */
export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const stale = isStaleChunk(error);

  useEffect(() => {
    // Only once per tab: if the reload doesn't help, show the error instead of looping.
    if (stale && !sessionStorage.getItem(RELOADED)) {
      sessionStorage.setItem(RELOADED, '1');
      window.location.reload();
    } else if (!stale) sessionStorage.removeItem(RELOADED);
  }, [stale]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold tracking-tight">
        {notFound ? 'Page not found' : stale ? 'The app was updated' : 'Something went wrong'}
      </h1>
      <p className="text-slate-600">
        {notFound
          ? "The page you're looking for doesn't exist."
          : stale
            ? 'Reload the page to get the latest version.'
            : 'An unexpected error occurred. Please try again.'}
      </p>
      {/* While developing, say what broke instead of guessing. */}
      {import.meta.env.DEV && !notFound && error instanceof Error && (
        <pre className="max-w-2xl overflow-auto rounded-lg bg-slate-100 p-3 text-left text-xs whitespace-pre-wrap text-red-800">
          {error.message}
        </pre>
      )}
      <div className="flex gap-2">
        {!notFound && (
          <button type="button" className={buttonStyles()} onClick={() => window.location.reload()}>
            Reload
          </button>
        )}
        <Link to="/" className={buttonStyles({ variant: 'secondary' })}>
          Back to home
        </Link>
      </div>
    </div>
  );
}
