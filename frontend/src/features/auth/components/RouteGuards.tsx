import { ShieldAlert } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { buttonStyles } from '@/components/ui';
import type { Role } from '@/types/api';

import { homePathFor } from '../home-path';
import { useAuth } from '../hooks/use-auth';

interface RequireAuthProps {
  /** Roles allowed in this area. Omit to allow any signed-in user. */
  roles?: Role[];
  /** Where to send signed-out visitors (each panel has its own login page). */
  loginPath?: string;
}

export function RequireAuth({ roles, loginPath = '/login' }: RequireAuthProps) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageLoader />;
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

  if (status === 'loading') return <PageLoader />;
  if (status === 'authenticated' && user) return <Navigate to={from ?? homePathFor(user.role)} replace />;
  return <Outlet />;
}

function AccessDenied({ homePath }: { homePath: string }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <ShieldAlert className="size-10 text-red-600" aria-hidden="true" />
      <h1 className="text-2xl font-semibold">Access denied</h1>
      <p className="max-w-sm text-slate-600">Your account doesn't have permission to open this area.</p>
      <Link to={homePath} className={buttonStyles({ variant: 'secondary' })}>
        Go to my dashboard
      </Link>
    </main>
  );
}
