import { ClipboardList, Receipt, Star } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, PageHeader, TextAreaField } from '@/components/ui';
import { ItemInvoiceButton, PayOnlineButton } from '@/features/payments';
import { PrescriptionView } from '@/features/teleconsult';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';
import type { Appointment, Visit } from '@/types/api';

import { appointmentsApi, useRateVisit, useVisit } from '../api';
import { AppointmentCard } from '../components/AppointmentCard';
import { FollowUpCard } from '../components/FollowUpCard';
import { StarPicker, Stars } from '../components/Stars';

/** A patient's hospital visit: afterwards the prescription, the follow-up, the bill and a rating. */
export function VisitPage() {
  const { id = '' } = useParams();
  const query = useVisit(id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Your visit" description="The prescription, follow-up and payment of this visit." />
      <QueryState query={query}>{(visit) => <VisitDetails visit={visit} />}</QueryState>
    </div>
  );
}

function VisitDetails({ visit }: { visit: Visit }) {
  const { appointment: a, prescription } = visit;
  const done = a.status === 'completed';
  return (
    <>
      <AppointmentCard appointment={a} />
      {done && <FollowUpCard appointment={a} />}
      {done && (
        <Card icon={ClipboardList} title="Prescription">
          {prescription ? (
            <PrescriptionView
              prescription={prescription}
              bookTests
              onDownload={() => appointmentsApi.downloadPrescription(a.id)}
            />
          ) : (
            <p className="text-sm text-slate-600">
              No prescription was written in the app for this visit. If the doctor adds one, we will tell you.
            </p>
          )}
        </Card>
      )}
      {a.fee > 0 && a.status !== 'cancelled' && a.status !== 'no_show' && (
        <Card icon={Receipt} title="Payment">
          {a.paymentStatus === 'unpaid' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-700">
                <span className="font-semibold text-slate-900">{formatCurrency(a.fee)}</span> is still to be
                paid.
              </p>
              <PayOnlineButton
                purpose="appointment"
                referenceId={a.id}
                amount={a.fee}
                offlineHint="Pay at the reception."
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-700">
                {a.paymentStatus === 'refunded' ? 'Refunded: ' : 'Paid: '}
                <span className="font-semibold text-slate-900">{formatCurrency(a.fee)}</span>
              </p>
              <ItemInvoiceButton purpose="appointment" referenceId={a.id} />
            </div>
          )}
        </Card>
      )}
      {done && <Feedback appointment={a} />}
    </>
  );
}

function Feedback({ appointment: a }: { appointment: Appointment }) {
  const rate = useRateVisit();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [problem, setProblem] = useState<string>();

  if (a.feedback)
    return (
      <Card icon={Star} title="Your rating">
        <Stars rating={a.feedback.rating} />
        {a.feedback.comment && (
          <p className="mt-1.5 text-sm break-words whitespace-pre-wrap text-slate-700">
            {a.feedback.comment}
          </p>
        )}
        <p className="mt-1.5 text-xs text-slate-500">Thank you. It helps the hospital improve.</p>
      </Card>
    );

  return (
    <Card icon={Star} title={`How was your visit to ${a.doctor.name}?`}>
      <form
        noValidate
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!rating) return setProblem('Choose 1 to 5 stars');
          rate.mutate({ id: a.id, rating, ...(comment.trim() && { comment: comment.trim() }) });
        }}
      >
        <StarPicker
          value={rating}
          onChange={(value) => {
            setRating(value);
            setProblem(undefined);
          }}
        />
        {problem && (
          <p role="alert" className="text-sm text-red-600">
            {problem}
          </p>
        )}
        <TextAreaField
          label="Anything to add? (optional)"
          hint="Only the hospital sees your rating. It is not published."
          rows={2}
          maxLength={500}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        {rate.isError && <Alert tone="error">{getErrorMessage(rate.error)}</Alert>}
        <Button type="submit" variant="secondary" isLoading={rate.isPending}>
          Send rating
        </Button>
      </form>
    </Card>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof Star; title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
        <Icon className="size-4 text-brand-600" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}
