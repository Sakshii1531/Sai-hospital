import { ShieldAlert } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import { activePanel, panelForPath } from '@/lib/panel';
import { useAuthStore } from '@/stores/auth-store';
import type { Role } from '@/types/api';

import { homePathFor } from '../home-path';
import { useAuth } from '../hooks/use-auth';

/**
 * True while the tab moves between the website and the admin panel and this page is the one being
 * left: the session is already the other panel's, so it must not decide anything here.
 */
const isSwitchingPanel = (pathname: string) => panelForPath(pathname) !== activePanel();

/** Finding out who is signed in. Says so when the server can't be reached, instead of spinning silently. */
function SessionLoader() {
  const unreachable = useAuthStore((s) => s.unreachable);
  return (
    <PageLoader message={unreachable ? "We can't reach the server right now. Trying again…" : undefined} />
  );
}

interface RequireAuthProps {
  /** Roles allowed in this area. Omit to allow any signed-in user. */
  roles?: Role[];
  /** Where to send signed-out visitors (each panel has its own login page). */
  loginPath?: string;
}

export function RequireAuth({ roles, loginPath = '/login' }: RequireAuthProps) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading' || isSwitchingPanel(location.pathname)) return <SessionLoader />;
  if (status === 'unauthenticated' || !user) {
    // Keep the query too (e.g. /app/book?doctorId=…), so the visitor returns to the same choice.
    return <Navigate to={loginPath} replace state={{ from: location.pathname + location.search }} />;
  }
  if (roles && !roles.includes(user.role)) return <AccessDenied homePath={homePathFor(user.role)} />;
  return <Outlet />;
}

/** Keeps signed-in users off the login/register pages. */
export function GuestOnly() {
  const { status, user } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  if (status === 'loading' || isSwitchingPanel(location.pathname)) return <SessionLoader />;
  if (status === 'authenticated' && user) return <Navigate to={from ?? homePathFor(user.role)} replace />;
  return <Outlet />;
}

interface AccessDeniedProps {
  /** Where the button goes; no button without one. */
  homePath?: string;
  homeLabel?: string;
  message?: string;
  /** Inside a panel (under its header and sidebar) instead of a full page. */
  inline?: boolean;
}

export function AccessDenied({
  homePath,
  homeLabel = 'Go to my dashboard',
  message = "Your account doesn't have permission to open this area.",
  inline,
}: AccessDeniedProps) {
  const Wrapper = inline ? 'section' : 'main';
  return (
    <Wrapper
      className={`flex flex-col items-center justify-center gap-4 p-6 text-center ${inline ? 'py-20' : 'min-h-screen'}`}
    >
      <ShieldAlert className="size-10 text-red-600" aria-hidden="true" />
      <h1 className="text-2xl font-semibold">Access denied</h1>
      <p className="max-w-sm text-slate-600">{message}</p>
      {homePath && (
        <Link to={homePath} className={buttonStyles({ variant: 'secondary' })}>
          {homeLabel}
        </Link>
      )}
    </Wrapper>
  );
}
