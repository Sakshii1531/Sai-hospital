import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

import { buttonStyles } from '@/components/ui';

/** Router-level error boundary: render crashes and unknown routes land here. */
export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold tracking-tight">
        {notFound ? 'Page not found' : 'Something went wrong'}
      </h1>
      <p className="text-slate-600">
        {notFound
          ? "The page you're looking for doesn't exist."
          : 'An unexpected error occurred. Please try again.'}
      </p>
      <Link to="/" className={buttonStyles({ variant: 'secondary' })}>
        Back to home
      </Link>
    </div>
  );
}
