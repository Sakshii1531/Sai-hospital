import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { PageLoader } from '@/components/feedback';
import { Alert, Button } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { useBranchPicked, useSelectedBranch } from '@/features/branches';
import { useFamily, type FamilyMember } from '@/features/family';
import { clearBookingDraft } from '@/lib/booking-draft';
import { cn } from '@/lib/cn';
import type { User } from '@/types/api';

import { emptyDraft, loadDraft, STEPS, storeDraft, type BookingDraft } from '../draft';
import { indianMobile, sameName, withBirthDate } from '../intake';
import { useSaveLead } from '../use-save-lead';
import { PatientStep } from './PatientStep';
import { ReviewStep } from './ReviewStep';
import { ScheduleStep } from './ScheduleStep';
import { ServiceStep } from './ServiceStep';
import { SignInStep } from './SignInStep';

/** Fills in what the account knows about a person; the rest is asked. */
function filledIn(draft: BookingDraft, person: User | FamilyMember, user: User): BookingDraft {
  const old = draft.patient;
  // Another person has another father and age: never carried over from the one before.
  const same = sameName(old.name, person.name);
  const dateOfBirth = person.dateOfBirth?.slice(0, 10);
  return {
    ...draft,
    prefilled: true,
    memberId: '',
    relation: '',
    gender: person.gender ?? '',
    patient: {
      ...old,
      name: person.name,
      fatherName: same || !old.name ? old.fatherName : '',
      ...(!same && { age: '', dateOfBirth: '' }),
      ...(dateOfBirth && withBirthDate(dateOfBirth)),
      // As the field takes it: the ten digits of a mobile (+91 or spaces on record are dropped).
      phone: ((p) => indianMobile(p) || p)(person.phone ?? user.phone ?? user.mobile ?? old.phone),
      address: old.address || (user.address ?? ''),
    },
  };
}

/**
 * Booking, step by step, for every service: the patient, the service, the time, then membership
 * and payment. Open to visitors: they sign in by a texted code only before paying. What is typed is
 * kept for the tab, and once there is a phone number the hospital can see it too (a lead), so it
 * can help those who stop half-way.
 */
export function BookingWizard() {
  const [search] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user, status } = useAuth();
  const family = useFamily({ enabled: Boolean(user) });
  const [draft, setDraft] = useState<BookingDraft>(() => loadDraft(search, state));
  const change = (patch: Partial<BookingDraft>) => setDraft((d) => ({ ...d, ...patch }));

  // Once, when the account is known: the person a link asked for, or the patient themselves,
  // unless the form was already started by hand.
  if (!draft.prefilled && user && (!draft.memberId || !family.isPending)) {
    const asked = family.data?.find((m) => m.id === draft.memberId);
    const untouched = !draft.patient.name && !draft.patient.phone;
    const person = asked ?? (untouched ? user : undefined);
    setDraft(person ? filledIn(draft, person, user) : { ...draft, prefilled: true, memberId: '' });
  }

  const selection = useSelectedBranch();
  const branchId = draft.branchId || selection.branchId;
  // Doctors, tests and times chosen at the old branch mean nothing at another.
  useBranchPicked(() => {
    // Nor the tests or doctor added to them, which are at the same branch; what is added at home
    // (tests collected there, a doctor's home visit) has no branch and stays.
    const atHome = draft.addOn.where === 'home';
    const addOn = atHome ? draft.addOn : { ...draft.addOn, tests: [], doctorId: '', time: '' };
    // No branch of their own: only what was added at the branch goes.
    if (draft.service === 'video' || draft.service === 'home_sample' || draft.service === 'home_visit') {
      if (draft.addOn.wanted && !atHome) change({ addOn, step: Math.min(draft.step, 1) });
      return;
    }
    change({ branchId: '', doctorId: '', tests: [], time: '', addOn, step: Math.min(draft.step, 1) });
  });

  const done = useRef(false);
  useEffect(() => {
    if (!done.current) storeDraft(draft);
  }, [draft]);
  useSaveLead(draft, branchId, done);

  const top = useRef<HTMLDivElement>(null);
  const goTo = (step: number, patch: Partial<BookingDraft> = {}) => {
    change({ ...patch, step });
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  };

  // Wait for the session: the last step differs for visitors and patients.
  if (status === 'loading' && draft.step === 3) return <PageLoader />;

  return (
    <div ref={top} tabIndex={-1} className="space-y-4 outline-none lg:space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <Stepper step={draft.step} onGo={goTo} />
      </div>
      {draft.againOf && draft.step <= 2 && (
        <Alert tone="info" title="Booking again">
          We&apos;ve filled in the details from your last booking. Pick a new time to continue.
        </Alert>
      )}
      {draft.replacesId && draft.step === 0 && (
        <Alert tone="info" title="Select another time">
          The time to pay for your last one ran out. Check your details, then pick a new date and time.
        </Alert>
      )}

      {draft.step === 0 && (
        <PatientStep
          draft={draft}
          onChange={change}
          onPickPerson={(id) => {
            const person = id ? family.data?.find((m) => m.id === id) : user;
            if (person && user) setDraft(filledIn(draft, person, user));
            // Just added, and the list is still on its way: filled in as soon as it arrives.
            else change({ memberId: id, prefilled: false });
          }}
          onNext={() => goTo(1)}
        />
      )}
      {draft.step === 1 && (
        <ServiceStep
          draft={draft}
          onChange={change}
          selection={selection}
          branchId={branchId}
          onBack={() => goTo(0)}
          onNext={() => goTo(2)}
        />
      )}
      {draft.step === 2 && (
        <ScheduleStep
          draft={draft}
          onChange={change}
          branchId={branchId}
          onBack={() => goTo(1)}
          onNext={() => goTo(3)}
        />
      )}
      {draft.step === 3 &&
        (user ? (
          <ReviewStep
            draft={draft}
            onChange={change}
            branchId={branchId}
            branchName={selection.branches.find((b) => b.id === branchId)?.name}
            onBack={() => goTo(2)}
            onPickTime={() => goTo(2, { time: '' })}
            onFixDetails={() => goTo(0)}
            onBooked={({ to, state: next }) => {
              done.current = true;
              clearBookingDraft();
              void navigate(to, { replace: true, state: next });
            }}
          />
        ) : (
          <SignInStep patient={draft.patient} onBack={() => goTo(2)} />
        ))}

      {draft.patient.name && draft.step === 0 && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setDraft({ ...emptyDraft(), from: draft.from, prefilled: true, againOf: '' })}
        >
          Clear the form
        </Button>
      )}
    </div>
  );
}

/** Where they are. Steps already done can be opened again. */
function Stepper({ step, onGo }: { step: number; onGo: (step: number) => void }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Booking steps">
      {STEPS.map((label, i) => {
        const done = i < step;
        const current = i === step;
        const last = i === STEPS.length - 1;
        return (
          <li
            key={label}
            className={cn('flex items-center gap-2', !last && 'flex-1')}
            aria-current={current ? 'step' : undefined}
          >
            <button
              type="button"
              disabled={!done}
              onClick={() => onGo(i)}
              className="relative flex items-center gap-2 rounded-full text-left disabled:cursor-default"
            >
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  done && 'bg-brand-600 text-white',
                  current && 'bg-brand-50 text-brand-700 ring-2 ring-brand-600',
                  !done && !current && 'bg-slate-100 text-slate-500',
                )}
              >
                {done ? <Check className="size-4" aria-hidden="true" /> : i + 1}
              </span>
              {/* Phones: only the step they are on is spelled out. */}
              <span
                className={cn(
                  'text-sm whitespace-nowrap',
                  current ? 'font-medium text-slate-900' : 'sr-only text-slate-500 lg:not-sr-only',
                )}
              >
                {label}
              </span>
            </button>
            {!last && (
              <span
                className={cn('h-px min-w-2 flex-1', done ? 'bg-brand-600' : 'bg-slate-200')}
                aria-hidden="true"
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
