import { CheckCircle2, Home } from 'lucide-react';
import { Link, useLocation } from 'react-router';

import { buttonStyles } from '@/components/ui';
import { useSiteName } from '@/features/settings';
import { cn } from '@/lib/cn';

import { useFinishAccountDeletion, type AccountDeletedState } from '../api';

/** Shown once after a patient deletes their account (they're already signed out). */
export function AccountDeletedPage() {
  const siteName = useSiteName();
  const state = useLocation().state as AccountDeletedState | null;
  useFinishAccountDeletion(state?.deleted === true);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
        <CheckCircle2 className="size-8" aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">Your account has been deleted</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your personal details have been erased and you&apos;ve been signed out on every device. Thank you for
        choosing {siteName}. You&apos;re always welcome back.
      </p>
      <Link to="/" className={cn(buttonStyles(), 'mt-6')}>
        <Home className="size-4" aria-hidden="true" />
        Back to home
      </Link>
    </div>
  );
}
