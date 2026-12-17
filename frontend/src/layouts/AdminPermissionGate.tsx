import { Navigate, Outlet, useLocation } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { useMyDay } from '@/features/appointments';
import { AccessDenied, usePermissions } from '@/features/auth';

import { adminNav, findCurrentItem, navForPermissions, navItemAllowed, OPEN_ADMIN_PAGES } from './navigation';

/**
 * Guards every admin page (except OPEN_ADMIN_PAGES) by the permission of its sidebar item (pages below an item's path, such
 * as /admin/home-collections/refunds, need the same one). The server checks every request as well;
 * this keeps staff from opening pages their role can't use.
 */
export function AdminPermissionGate() {
  const { pathname } = useLocation();
  const { permissions, canAny } = usePermissions();
  const mayBeDoctor = canAny('appointments.view', 'teleconsult.conduct');
  const myDay = useMyDay(undefined, { enabled: mayBeDoctor });
  const allowed = navForPermissions(adminNav, permissions, { isDoctor: Boolean(myDay.data?.doctor) });
  const first = allowed[0]?.to;
  // Pages open to every staff account (their notifications) need no permission.
  const item = findCurrentItem([...adminNav, ...OPEN_ADMIN_PAGES], pathname);

  if (item && !navItemAllowed(item, permissions)) {
    // A doctor's first section is their own patients: wait to know whether this is a doctor.
    if (mayBeDoctor && myDay.isPending) return <PageLoader />;
    // A section the role can't use (a typed or old link, a bookmark): go to its first allowed
    // section instead of a dead end. Only a role with no section at all is told so.
    if (first) return <Navigate to={first} replace />;
    return (
      <AccessDenied
        inline
        message="Your role doesn't include any section of the admin console yet. Ask a Super Admin to give it permissions."
      />
    );
  }
  return <Outlet />;
}
