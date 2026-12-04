import { NavLink, Outlet } from 'react-router';

import { Avatar } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { cn } from '@/lib/cn';

import { accountNav } from './navigation';

/** "My account": the signed-in patient's own pages, under one header with tabs. */
export function AccountLayout() {
  const { user } = useAuth();
  return (
    <div className="space-y-5 lg:space-y-6">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {user && (
          <div className="flex items-center gap-3.5 px-4 pt-4 sm:px-6 sm:pt-5">
            <Avatar name={user.name} size="lg" />
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-brand-700 uppercase">My account</p>
              <p className="truncate text-lg font-semibold text-slate-900">{user.name}</p>
              <p className="truncate text-sm text-slate-500">{user.email}</p>
            </div>
          </div>
        )}
        <nav
          aria-label="My account"
          className="mt-4 flex gap-1 overflow-x-auto border-t border-slate-100 px-2 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden"
        >
          {accountNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'relative inline-flex h-12 shrink-0 items-center gap-2 px-3 text-sm font-medium whitespace-nowrap transition-colors',
                  isActive
                    ? 'text-brand-700 after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand-600'
                    : 'text-slate-600 hover:text-slate-900',
                )
              }
            >
              <item.icon className="size-4" aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
