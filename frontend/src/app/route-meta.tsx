import { Outlet, useLocation } from 'react-router';

import { useSiteName } from '@/features/settings';
import { usePageMeta } from '@/lib/page-meta';

import { routeMeta } from './page-titles';

/**
 * Root of every route: gives each page a title and description from its address (see `PUBLIC`
 * and the menus); pages with their own, like a blog article, set them with usePageMeta.
 */
export function RouteMeta() {
  const { pathname } = useLocation();
  const name = useSiteName();
  usePageMeta(routeMeta(pathname, name), 0);
  return <Outlet />;
}
