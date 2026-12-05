import { Outlet } from 'react-router';

import { Card } from '@/components/ui';
import { site } from '@/config/site';

/** Sign-in page of the admin console. (Patients sign in through the patient app's AppAuthLayout.) */
export function AuthLayout() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center justify-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
            {site.name.charAt(0)}
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-slate-900">{site.name}</p>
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
