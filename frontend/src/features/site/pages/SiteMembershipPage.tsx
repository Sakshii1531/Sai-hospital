import { BadgePercent } from 'lucide-react';
import { Link } from 'react-router';

import { buttonStyles } from '@/components/ui';
import { PatientPlanList } from '@/features/memberships';
import { cn } from '@/lib/cn';

import { AppPromo } from '../components/AppPromo';

/** Public: membership plans and their benefits. Joining happens in the patient app. */
export function SiteMembershipPage() {
  return (
    <div className="space-y-6">
      <div>
        <p className="hidden items-center gap-2 text-sm font-semibold text-brand-600 lg:flex">
          <BadgePercent className="size-4" aria-hidden="true" />
          Membership
        </p>
        <h1 className="sr-only mt-1 text-2xl lg:not-sr-only font-semibold tracking-tight text-slate-900 sm:text-3xl">
          Save on every visit
        </h1>
        <p className="text-sm text-slate-600 lg:mt-1.5 lg:text-base">
          One plan for discounts on consultations, tests and more at all our branches.
        </p>
      </div>
      <PatientPlanList
        footer={() => (
          <Link to="/app/membership" className={cn(buttonStyles(), 'w-full')}>
            Join in the app
          </Link>
        )}
      />
      <AppPromo
        title="Already a member?"
        text="See your benefits, free visits left and membership dates in the patient app."
        to="/app/membership"
        cta="Open the app"
      />
    </div>
  );
}
