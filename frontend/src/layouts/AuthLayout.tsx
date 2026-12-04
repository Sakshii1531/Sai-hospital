import { Plus } from 'lucide-react';
import { Outlet } from 'react-router';

import { Card } from '@/components/ui';
import { site } from '@/config/site';
import { cn } from '@/lib/cn';

/** Centered card for sign-in pages. `admin` gives the admin console's dark look. */
export function AuthLayout({ variant = 'patient' }: { variant?: 'patient' | 'admin' }) {
  const isAdmin = variant === 'admin';
  return (
    <main className={cn('flex min-h-screen items-center justify-center p-4', isAdmin && 'bg-slate-900')}>
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Plus className="size-6" strokeWidth={3} aria-hidden="true" />
          </span>
          <div>
            <p className={cn('font-bold', isAdmin ? 'text-white' : 'text-slate-900')}>{site.name}</p>
            <p className={cn('text-xs', isAdmin ? 'text-slate-400' : 'text-slate-600')}>
              {isAdmin ? 'Admin console' : 'Patient portal'}
            </p>
          </div>
        </div>
        <Card>
          <Outlet />
        </Card>
      </div>
    </main>
  );
}
