import { Navigate, Outlet, useLocation } from 'react-router';

import { AccessDenied, usePermissions } from '@/features/auth';

import { adminNav, findCurrentItem, navForPermissions } from './navigation';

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

  if (item?.permission && !permissions.includes(item.permission)) {
    // The dashboard is only the default landing page: without it, start at the first allowed section.
    if (pathname === '/admin' && first) return <Navigate to={first} replace />;
    return (
      <AccessDenied
        inline
        homePath={first}
        homeLabel={`Go to ${allowed[0]?.label ?? 'start'}`}
        message={
          first
            ? "Your role doesn't include this section. Ask a Super Admin if you need it."
            : "Your role doesn't include any section of the admin console yet. Ask a Super Admin to give it permissions."
        }
      />
    );
  }
  return <Outlet />;
}
