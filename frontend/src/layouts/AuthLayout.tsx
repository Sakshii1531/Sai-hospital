import { Outlet } from 'react-router';

import { Card } from '@/components/ui';
import { useSiteName } from '@/features/settings';

import { BackButton } from './BackButton';

/** Sign-in page of the admin console. (Patients sign in through the patient app's AppAuthLayout.) */
export function AuthLayout() {
  const siteName = useSiteName();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm">
        <BackButton fallback="/" label="Back" className="-ml-2 mb-3" />
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
            {siteName.charAt(0)}
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-900">{siteName}</p>
            <p className="text-xs text-slate-500">Admin console</p>
          </div>
        </div>
        <Card className="shadow-sm">
          <Outlet />
        </Card>
      </div>
    </main>
  );
}
