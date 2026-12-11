import { Navigate, Outlet, useLocation } from 'react-router';

import { AccessDenied, usePermissions } from '@/features/auth';

import { adminNav, findCurrentItem, navForPermissions, navItemAllowed } from './navigation';

/**
 * Guards every admin page by the permission of its sidebar item (pages below an item's path, such
 * as /admin/home-collections/refunds, need the same one). The server checks every request as well;
 * this keeps staff from opening pages their role can't use.
 */
export function AdminPermissionGate() {
  const { pathname } = useLocation();
  const { permissions } = usePermissions();
  const allowed = navForPermissions(adminNav, permissions);
  const first = allowed[0]?.to;
  const item = findCurrentItem(adminNav, pathname);

  if (item && !navItemAllowed(item, permissions)) {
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
