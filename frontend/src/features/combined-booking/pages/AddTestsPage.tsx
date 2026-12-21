import { FlaskConical, X } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, DateField, PageHeader, StickyActionBar } from '@/components/ui';
import { useAppointment } from '@/features/appointments';
import { familyNotCovered, useActiveMembership } from '@/features/memberships';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import type { Appointment, CombinedBooking, DiagnosticTest } from '@/types/api';

import { useCreateBooking } from '../api';
import { AskStep } from '../components/AskStep';
import { TestPicker } from '../components/TestPicker';
import { bookingPath } from '../paths';
import { isDue, useContinueToBill, type BillItem } from '../use-continue-to-bill';

/**
 * After booking a doctor: "Would you also like lab tests?" Yes: pick tests at the doctor's branch,
 * which makes one booking of the two, then one bill for both. No: the bill for the visit alone.
 */
export function AddTestsPage() {
  const { appointmentId = '' } = useParams();
  const appointment = useAppointment(appointmentId);
  return (
    <QueryState query={appointment}>
      {(a) =>
        a.combinedBookingId ? (
          <Navigate to={bookingPath(a.combinedBookingId)} replace />
        ) : a.status === 'booked' || a.status === 'pending_payment' ? (
          <AddTests appointment={a} />
        ) : (
          <div className="mx-auto max-w-lg space-y-3">
            <Alert tone="info">This appointment is no longer open, so tests can&apos;t be added to it.</Alert>
            <Link to="/order-tests" className={cn(buttonStyles({ variant: 'secondary' }), 'w-full')}>
              Book lab tests on their own
            </Link>
          </div>
        )
      }
    </QueryState>
  );
}

function AddTests({ appointment: a }: { appointment: Appointment }) {
  const [step, setStep] = useState<'ask' | 'pick'>('ask');
  const [tests, setTests] = useState<DiagnosticTest[]>([]);
  const [date, setDate] = useState(a.date < hospitalToday() ? hospitalToday() : a.date);
  const combine = useCreateBooking();
  const bill = useContinueToBill({ to: '/my-appointments', state: { booked: true } }, 'Appointment booked!');
  const visit: BillItem = { purpose: 'appointment', referenceId: a.id, due: isDue(a, a.fee) };
  const testsTotal = tests.reduce((sum, t) => sum + t.price, 0);
  const forWhom = a.forMember ? ` for ${a.forMember.name}` : '';
  const membership = useActiveMembership();
  const notCovered = a.forMember ? familyNotCovered(membership, 'tests') : undefined;
  const awaitingPayment = a.status === 'pending_payment';
  // If they miss it, the booking stays usable this many days after the visit date (Settings).
  const validDays = a.checkInUntil
    ? Math.round((Date.parse(a.checkInUntil) - Date.parse(a.date)) / 86_400_000)
    : 0;

  const toggle = (test: DiagnosticTest) =>
    setTests((list) =>
      list.some((t) => t.id === test.id) ? list.filter((t) => t.id !== test.id) : [...list, test],
    );

  // Booked with tests at the lab, so it has a lab order.
  const billFor = ({ id, labOrder: o }: CombinedBooking) =>
    bill.go([visit, { purpose: 'lab_order', referenceId: o!.id, due: isDue(o!, o!.total) }], bookingPath(id));
  const orderAndBill = () => {
    // Already booked, only the bill didn't work: try that again.
    if (combine.data) return billFor(combine.data);
    combine.mutate(
      { appointmentId: a.id, branchId: a.branch.id, lab: { testIds: tests.map((t) => t.id), date } },
      { onSuccess: billFor },
    );
  };

  const summary = (
    <>
      <p>
        {a.doctor.name} · {a.branch.name}
      </p>
      <p>
        {formatDate(a.date, { weekday: 'short', day: 'numeric', month: 'short' })}, {formatTimeOfDay(a.time)}{' '}
        · {a.fee === 0 ? 'Free' : formatCurrency(a.fee)}
        {forWhom}
      </p>
    </>
  );

  if (step === 'ask') {
    return (
      <div className="space-y-3">
        <AskStep
          done="Appointment booked!"
          held={
            awaitingPayment && a.holdExpiresAt
              ? {
                  what: 'Slot',
                  until: a.holdExpiresAt,
                  note: `Complete online payment to confirm your appointment.${
                    validDays > 0
                      ? ` (Valid for ${validDays} day${validDays === 1 ? '' : 's'} from visit date)`
                      : ''
                  }`,
                }
              : undefined
          }
          summary={summary}
          icon={FlaskConical}
          question="Would you also like to book lab tests?"
          hint={`Give your sample at ${a.branch.name} on the day of your visit, and pay for both together.`}
          yesLabel="Yes, add lab tests"
          noLabel={
            awaitingPayment ? 'No, continue to payment' : visit.due ? 'No, go to my bill' : 'No, I’m done'
          }
          onYes={() => setStep('pick')}
          onNo={() => bill.go([visit])}
          isPending={bill.isPending}
        />
        {bill.error && <BillError error={bill.error} />}
      </div>
    );
  }

  const busy = combine.isPending || bill.isPending;
  return (
    <div className="space-y-4 pb-28 lg:pb-0">
      <PageHeader
        title="Add lab tests"
        description={`Tests at ${a.branch.name}${forWhom}. Choose as many as you need.`}
      />
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div className="text-sm">
          <p className="font-medium text-slate-900">Your appointment</p>
          <div className="text-slate-600">{summary}</div>
        </div>
        <DateField
          label="Sample date"
          min={hospitalToday()}
          max={addDays(hospitalToday(), 60)}
          value={date}
          onChange={setDate}
          hint={date === a.date ? 'Same day as your appointment' : 'A different day from your appointment'}
        />
      </div>

      <TestPicker
        branchId={a.branch.id}
        selected={tests}
        onToggle={toggle}
        emptyAction={
          <Button variant="secondary" size="sm" onClick={() => bill.go([visit])} isLoading={bill.isPending}>
            Continue without tests
          </Button>
        }
      />

      {tests.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Selected tests">
          {tests.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => toggle(t)}
                className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800 hover:bg-brand-100"
                aria-label={`Remove ${t.name}`}
              >
                {t.name}
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {combine.isError && <Alert tone="error">{getErrorMessage(combine.error)}</Alert>}
      {bill.error && <BillError error={bill.error} />}

      <StickyActionBar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-slate-500">
            Visit {a.fee === 0 ? 'free' : formatCurrency(a.fee)}
            {tests.length > 0 &&
              ` + ${tests.length} test${tests.length === 1 ? '' : 's'} ${formatCurrency(testsTotal)}`}
          </p>
          <p className="font-semibold text-slate-900">
            {formatCurrency(a.fee + testsTotal)}
            {tests.length > 0 && !a.forMember && (
              <span className="ml-2 text-xs font-medium text-slate-500">before any membership discount</span>
            )}
          </p>
          {tests.length > 0 && notCovered && <p className="text-xs text-amber-800">{notCovered}</p>}
        </div>
        <Button variant="ghost" onClick={() => bill.go([visit])} disabled={busy}>
          Skip
        </Button>
        <Button onClick={orderAndBill} disabled={tests.length === 0} isLoading={busy}>
          See total bill
        </Button>
      </StickyActionBar>
    </div>
  );
}

/** The bill couldn't be made: the bookings stand, so each can still be paid from its page. */
function BillError({ error }: { error: unknown }) {
  return (
    <Alert tone="error">
      {getErrorMessage(error)} Your bookings are saved: pay for them from{' '}
      <Link to="/my-appointments" className="font-medium underline">
        My appointments
      </Link>{' '}
      and{' '}
      <Link to="/my-reports" className="font-medium underline">
        My reports
      </Link>
      .
    </Alert>
  );
}
