import { CalendarCheck, Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, PageHeader, StickyActionBar } from '@/components/ui';
import { DateStrip, SlotGrid, useBookAppointment } from '@/features/appointments';
import { useLabOrder } from '@/features/lab-orders';
import { consultationPrice, useActiveMembership } from '@/features/memberships';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import type { Doctor, LabOrder } from '@/types/api';

import { AskStep } from '../components/AskStep';
import { DoctorPicker } from '../components/DoctorPicker';
import { isDue, useContinueToBill, type BillItem } from '../use-continue-to-bill';

/** The date strip shows two weeks: start on the sample day when it falls inside them. */
const firstDate = (orderDate: string) => {
  const today = hospitalToday();
  return orderDate >= today && orderDate < addDays(today, 14) ? orderDate : today;
};

/**
 * After ordering lab tests: "Would you like to see a doctor too?" Yes: every doctor, narrowed by
 * one or more specialities, then a slot, then one bill for both. No: the bill for the tests alone.
 */
export function AddDoctorPage() {
  const { orderId = '' } = useParams();
  const order = useLabOrder(orderId);
  return (
    <QueryState query={order}>
      {(o) =>
        o.status === 'cancelled' ? (
          <div className="mx-auto max-w-lg space-y-3">
            <Alert tone="info">This lab order was cancelled.</Alert>
            <Link to="/book-appointment" className={cn(buttonStyles({ variant: 'secondary' }), 'w-full')}>
              Book a doctor on its own
            </Link>
          </div>
        ) : (
          <AddDoctor order={o} />
        )
      }
    </QueryState>
  );
}

function AddDoctor({ order: o }: { order: LabOrder }) {
  const [step, setStep] = useState<'ask' | 'pick'>('ask');
  const [doctor, setDoctor] = useState<Doctor>();
  const [date, setDate] = useState(firstDate(o.date));
  const [time, setTime] = useState('');
  const book = useBookAppointment();
  const membership = useActiveMembership();
  const bill = useContinueToBill({ to: '/my-reports', state: { ordered: true } }, 'Lab tests ordered!');
  const tests: BillItem = { purpose: 'lab_order', referenceId: o.id, due: isDue(o, o.total) };
  const forWhom = o.forMember ? ` for ${o.forMember.name}` : '';
  // Membership benefits are the account holder's: family members' visits are full price.
  const price =
    doctor &&
    (o.forMember ? { fee: doctor.consultationFee, note: undefined } : consultationPrice(doctor.consultationFee, membership));

  const bookAndBill = () => {
    if (!doctor || !time) return;
    book.mutate(
      { doctorId: doctor.id, date, time, ...(o.forMember && { familyMemberId: o.forMember.id }) },
      {
        onSuccess: (appointment) =>
          bill.go([tests, { purpose: 'appointment', referenceId: appointment.id, due: isDue(appointment, appointment.fee) }]),
        // The slot may have just been taken: let the patient pick another.
        onError: () => setTime(''),
      },
    );
  };

  const summary = (
    <p>
      {o.orderNo} · {o.items.length} test{o.items.length === 1 ? '' : 's'} at {o.branch.name},{' '}
      {formatDate(o.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatCurrency(o.total)}
      {forWhom}
    </p>
  );

  if (step === 'ask') {
    return (
      <div className="space-y-3">
        <AskStep
          done="Lab tests ordered!"
          summary={summary}
          icon={Stethoscope}
          question="Would you like to book a doctor appointment too?"
          hint="See a doctor about your tests or anything else, and pay for both together."
          yesLabel="Yes, book a doctor"
          noLabel={tests.due ? 'No, go to my bill' : 'No, I’m done'}
          onYes={() => setStep('pick')}
          onNo={() => bill.go([tests])}
          isPending={bill.isPending}
        />
        {bill.error && <Alert tone="error">{getErrorMessage(bill.error)}</Alert>}
      </div>
    );
  }

  const busy = book.isPending || bill.isPending;
  return (
    <div className="space-y-4 pb-28 lg:pb-0">
      <PageHeader title="Book a doctor" description={`All our doctors${forWhom}. Narrow them down by speciality.`} />

      <DoctorPicker
        value={doctor}
        onChange={(d) => {
          setDoctor(d);
          setTime('');
        }}
      />

      {doctor && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
            <CalendarCheck className="size-[18px] text-brand-600" aria-hidden="true" />
            Date &amp; time with {doctor.name}
          </h2>
          {doctor.branch.id !== o.branch.id && (
            <p className="text-sm text-amber-800">
              {doctor.name} sees patients at {doctor.branch.name}; your tests are at {o.branch.name}.
            </p>
          )}
          <DateStrip
            value={date}
            onChange={(d) => {
              setDate(d);
              setTime('');
            }}
          />
          <SlotGrid doctorId={doctor.id} date={date} value={time} onChange={setTime} />
        </section>
      )}

      {book.isError && <Alert tone="error">{getErrorMessage(book.error)}</Alert>}
      {bill.error && <Alert tone="error">{getErrorMessage(bill.error)}</Alert>}

      <StickyActionBar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-slate-500">
            Tests {formatCurrency(o.total)}
            {doctor && time
              ? ` + ${doctor.name}, ${formatDate(date, { day: 'numeric', month: 'short' })} ${formatTimeOfDay(time)}`
              : doctor
                ? ' · pick a time'
                : ' · pick a doctor'}
          </p>
          <p className="font-semibold text-slate-900">
            {formatCurrency(o.total + (doctor && time ? (price?.fee ?? 0) : 0))}
            {doctor && time && price?.note && (
              <span className="ml-2 text-xs font-medium text-brand-700">{price.note}</span>
            )}
          </p>
        </div>
        <Button variant="ghost" onClick={() => bill.go([tests])} disabled={busy}>
          Skip
        </Button>
        <Button onClick={bookAndBill} disabled={!doctor || !time} isLoading={busy}>
          See total bill
        </Button>
      </StickyActionBar>
    </div>
  );
}
