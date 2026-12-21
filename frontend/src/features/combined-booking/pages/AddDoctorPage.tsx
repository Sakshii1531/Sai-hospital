import { CalendarCheck, Stethoscope } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, buttonStyles, DateAndTimes, PageHeader, StickyActionBar } from '@/components/ui';
import { APP_BOOKING_NOTICE_MINUTES, DayCalendar, SlotGrid, useBookingPrice } from '@/features/appointments';
import { useLabOrder } from '@/features/lab-orders';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import type { CombinedBooking, Doctor, LabOrder } from '@/types/api';

import { useCreateBooking } from '../api';
import { AskStep } from '../components/AskStep';
import { DoctorPicker } from '../components/DoctorPicker';
import { bookingPath } from '../paths';
import { isDue, useContinueToBill, type BillItem } from '../use-continue-to-bill';

/** The date strip shows two weeks: start on the sample day when it falls inside them. */
const firstDate = (orderDate: string) => {
  const today = hospitalToday();
  return orderDate >= today && orderDate < addDays(today, 14) ? orderDate : today;
};

/**
 * After ordering lab tests: "Would you like to see a doctor too?" Yes: every doctor of the
 * same branch, narrowed by one or more specialities, then a slot, which makes one booking of the
 * two, then one bill for both. No: the bill for the tests alone.
 */
export function AddDoctorPage() {
  const { orderId = '' } = useParams();
  const order = useLabOrder(orderId);
  return (
    <QueryState query={order}>
      {(o) =>
        o.combinedBookingId ? (
          <Navigate to={bookingPath(o.combinedBookingId)} replace />
        ) : o.status !== 'ordered' && o.status !== 'pending_payment' ? (
          <div className="mx-auto max-w-lg space-y-3">
            <Alert tone="info">
              This lab order is no longer open, so a doctor visit can&apos;t be added to it.
            </Alert>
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
  const book = useCreateBooking();
  const bill = useContinueToBill({ to: '/my-reports', state: { ordered: true } }, 'Lab tests ordered!');
  const tests: BillItem = { purpose: 'lab_order', referenceId: o.id, due: isDue(o, o.total) };
  const forWhom = o.forMember ? ` for ${o.forMember.name}` : '';
  const price = useBookingPrice(doctor, date, o.forMember?.id);

  const billFor = ({ id, appointment: a }: CombinedBooking) =>
    bill.go([tests, { purpose: 'appointment', referenceId: a.id, due: isDue(a, a.fee) }], bookingPath(id));
  const bookAndBill = () => {
    // Already booked, only the bill didn't work: try that again.
    if (book.data) return billFor(book.data);
    if (!doctor || !time) return;
    book.mutate(
      { labOrderId: o.id, branchId: o.branch.id, appointment: { doctorId: doctor.id, date, time } },
      {
        onSuccess: billFor,
        // The slot may have just been taken: let the patient pick another.
        onError: () => setTime(''),
      },
    );
  };

  const summary = (
    <>
      <p>
        {o.items.length} lab test{o.items.length === 1 ? '' : 's'} · {o.branch.name}
      </p>
      <p>
        {formatDate(o.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatCurrency(o.total)}{' '}
        · {o.orderNo}
        {forWhom}
      </p>
    </>
  );

  if (step === 'ask') {
    return (
      <div className="space-y-3">
        <AskStep
          done="Lab tests ordered!"
          held={
            o.status === 'pending_payment' && o.holdExpiresAt
              ? {
                  what: 'Tests',
                  until: o.holdExpiresAt,
                  note: 'Complete online payment to confirm your lab tests.',
                }
              : undefined
          }
          summary={summary}
          icon={Stethoscope}
          question="Would you like to book a doctor appointment too?"
          hint="See a doctor about your tests or anything else, and pay for both together."
          yesLabel="Yes, book a doctor"
          noLabel={
            o.status === 'pending_payment'
              ? 'No, continue to payment'
              : tests.due
                ? 'No, go to my bill'
                : 'No, I’m done'
          }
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
      <PageHeader
        title="Book a doctor"
        description={`Doctors at ${o.branch.name}, where your tests are${forWhom}. Narrow them down by speciality.`}
      />

      <DoctorPicker
        branch={o.branch}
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
          <DateAndTimes>
            <DayCalendar
              value={date}
              onChange={(d) => {
                setDate(d);
                setTime('');
              }}
            />
            <div className="space-y-3">
              {price?.hint && <p className="text-sm text-amber-800">{price.hint}</p>}
              <SlotGrid
                doctorId={doctor.id}
                date={date}
                value={time}
                onChange={setTime}
                noticeMinutes={APP_BOOKING_NOTICE_MINUTES}
              />
            </div>
          </DateAndTimes>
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
