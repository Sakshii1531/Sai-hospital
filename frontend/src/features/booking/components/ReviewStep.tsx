import { ClipboardCheck, CreditCard, ListChecks, Receipt, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Alert, Button, SelectField, Spinner } from '@/components/ui';
import { BookingStep, priceNote, useAppointmentQuote } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { useDoctor } from '@/features/doctors';
import { RELATION_OPTIONS, useFamily } from '@/features/family';
import { PriceBreakdown, useCollectionQuote, useHomeCollectionConfig } from '@/features/home-collection';
import { SERVICE_LABEL } from '@/features/leads';
import { discountFor, findBenefit } from '@/features/memberships';
import { usePaymentConfig } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';

import type { BookingDraft } from '../draft';
import { patientSchema } from '../intake';
import { useMembershipChoice } from '../membership-choice';
import { whoIsIt } from '../person';
import { useSubmitBooking, type Booked } from '../use-submit-booking';
import { MembershipCheck } from './MembershipCheck';
import { StepActions } from './StepActions';

type PaymentMode = 'online' | 'cash_on_collection';

/** Step 4, signed in: membership, the price, and on to the payment. */
export function ReviewStep({
  draft,
  onChange,
  branchId,
  branchName,
  onBack,
  onPickTime,
  onFixDetails,
  onBooked,
}: {
  draft: BookingDraft;
  onChange: (patch: Partial<BookingDraft>) => void;
  branchId: string;
  branchName?: string;
  onBack: () => void;
  onPickTime: () => void;
  onFixDetails: () => void;
  onBooked: (booked: Booked) => void;
}) {
  const { user } = useAuth();
  const family = useFamily();
  const [tried, setTried] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>();

  const { service, patient: p } = draft;
  const isDoctor = service === 'doctor' || service === 'hospital' || service === 'video';
  const isHome = service === 'home_sample';
  const person = whoIsIt(draft, user?.name ?? '', family.data ?? []);
  const forFamily = person.kind === 'member' || person.kind === 'new';
  const memberId = person.kind === 'member' ? { familyMemberId: person.member.id } : {};
  const membership = useMembershipChoice(forFamily);
  const plan = membership.check.data?.plan;
  const choice = { membership: membership.choice ?? 'none' };

  const doctor = useDoctor(isDoctor ? draft.doctorId : undefined).data;
  // Someone not in the family yet has no earlier visit to follow up on: the doctor's fee.
  const quote = useAppointmentQuote(
    doctor && (person.kind === 'self' || person.kind === 'member')
      ? { doctorId: doctor.id, date: draft.date, ...memberId, ...choice }
      : undefined,
  );
  const collection = useCollectionQuote(
    { testIds: draft.tests.map((t) => t.id), pincode: draft.collectAt.pincode, ...memberId, ...choice },
    isHome,
  );
  const config = useHomeCollectionConfig().data;
  const payments = usePaymentConfig().data;

  const modes: PaymentMode[] = [
    ...(config?.allowOnlinePayment && payments?.onlineEnabled ? (['online'] as const) : []),
    ...(config?.allowCashOnCollection ? (['cash_on_collection'] as const) : []),
  ];
  const mode = paymentMode ?? modes[0];

  const subtotal = draft.tests.reduce((sum, t) => sum + t.price, 0);
  const labDiscount = discountFor(
    subtotal,
    findBenefit(membership.membership?.benefits, 'diagnostics_discount'),
  );
  // The server's price, except for lab tests, which have no quote: the same rule, and it has the last word.
  const total = isDoctor
    ? (quote.data?.fee ?? (quote.isLoading ? undefined : doctor?.consultationFee))
    : isHome
      ? collection.data?.pricing.total
      : subtotal - labDiscount;

  const submit = useSubmitBooking();
  const ready = family.isSuccess && total !== undefined && (!isHome || (acknowledged && Boolean(mode)));
  const book = () => {
    setTried(true);
    const intake = patientSchema.safeParse(p).data;
    if (!intake) return onFixDetails();
    if (!ready || person.kind === 'unknown' || !membership.choice) return;
    submit.mutate(
      { draft, intake, person, branchId, membership: membership.choice, paymentMode: mode ?? 'online' },
      { onSuccess: onBooked },
    );
  };
  const paysNow = total !== 0 && !(isHome && mode === 'cash_on_collection');
  // Nothing to ask when the name says it, unless the patient answered already (they may change it).
  const askWho = family.isSuccess && (person.kind === 'unknown' || draft.relation !== '');

  return (
    <div className="space-y-4 lg:space-y-5">
      <BookingStep icon={ClipboardCheck} title="Your booking">
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <Fact label="Patient">
            {p.name.trim()}, {p.age} y · {p.phone.trim()}
          </Fact>
          <Fact label="Service">{service && SERVICE_LABEL[service]}</Fact>
          {isDoctor ? (
            <Fact label="Doctor">{doctor && `${doctor.name} · ${doctor.department.name}`}</Fact>
          ) : (
            <Fact label="Tests">{draft.tests.map((t) => t.name).join(', ')}</Fact>
          )}
          <Fact label="When">
            {formatDate(draft.date, { weekday: 'short', day: 'numeric', month: 'short' })}
            {service !== 'lab_test' && `, ${formatTimeOfDay(draft.time)}`}
            {isHome && ' onwards'}
          </Fact>
          {isHome && (
            <Fact label="Where">
              {(['houseNo', 'street', 'locality', 'city', 'pincode'] as const)
                .map((key) => draft.collectAt[key].trim())
                .join(', ')}
            </Fact>
          )}
          {!isHome && service !== 'video' && branchName && <Fact label="Where">{branchName}</Fact>}
          <Fact label="Illness / symptoms">{p.illness.trim()}</Fact>
        </dl>
      </BookingStep>

      {askWho && (
        <BookingStep icon={Users} title={`Who is ${p.name.trim()}?`}>
          <p className="text-sm text-slate-600">
            You are signed in as {user?.name}. Each person&apos;s visits and reports are kept apart.
          </p>
          <div className="sm:max-w-md">
            <SelectField
              label="This booking is for"
              placeholder="Choose"
              value={draft.relation}
              onChange={(e) => onChange({ relation: e.target.value as BookingDraft['relation'] })}
              options={[
                { value: 'self', label: 'Me' },
                ...RELATION_OPTIONS.map((r) => ({ ...r, label: `My family: ${r.label.toLowerCase()}` })),
              ]}
              error={tried && person.kind === 'unknown' ? 'Choose who this booking is for' : undefined}
            />
          </div>
        </BookingStep>
      )}
      {family.isError && <Alert tone="error">{getErrorMessage(family.error)}</Alert>}

      <MembershipCheck
        state={membership}
        error={
          tried && !membership.choice
            ? membership.has === 'yes'
              ? 'Check the membership number, or continue without membership'
              : 'Choose yes or no'
            : undefined
        }
      />

      {isHome && collection.data && (
        <BookingStep icon={ListChecks} title="Before the technician arrives">
          {collection.data.fastingHours > 0 && (
            <Alert tone="info" title={`Fast for ${collection.data.fastingHours} hours`}>
              Nothing to eat or drink except plain water before your collection time.
            </Alert>
          )}
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
            {collection.data.preparation.map((x) => (
              <li key={x.test}>
                <span className="font-medium">{x.test}:</span> {x.instruction}
              </li>
            ))}
            {collection.data.generalInstructions.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-800">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-brand-600"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            I have read these instructions and will follow them.
          </label>
          {tried && !acknowledged && (
            <p role="alert" className="text-sm text-red-600">
              Tick the box to confirm you have read the instructions
            </p>
          )}
        </BookingStep>
      )}

      <BookingStep icon={Receipt} title="Amount to pay">
        {isDoctor &&
          (total === undefined || !doctor ? (
            <Spinner className="size-5 text-brand-600" />
          ) : (
            <Bill
              lines={[{ label: `Consultation · ${doctor.name}`, amount: doctor.consultationFee }]}
              discount={doctor.consultationFee - total}
              note={quote.data && priceNote(quote.data, plan)}
              total={total}
            />
          ))}
        {service === 'lab_test' && (
          <Bill
            lines={draft.tests.map((t) => ({ label: t.name, amount: t.price }))}
            discount={labDiscount}
            note={`${plan ?? 'Membership'} discount`}
            total={subtotal - labDiscount}
          />
        )}
        {isHome &&
          (collection.isError ? (
            <Alert tone="error">{getErrorMessage(collection.error)}</Alert>
          ) : collection.data ? (
            <PriceBreakdown items={collection.data.items} pricing={collection.data.pricing} />
          ) : (
            <Spinner className="size-5 text-brand-600" />
          ))}
        {isHome && modes.length === 0 && config && payments && (
          <Alert tone="error">No payment method is available right now. Please try later.</Alert>
        )}
        {isHome && modes.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium text-slate-700">How would you like to pay?</legend>
            {modes.map((m) => (
              <label
                key={m}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm font-medium',
                  mode === m ? 'border-brand-600 bg-brand-50' : 'border-slate-200',
                )}
              >
                <input
                  type="radio"
                  name="payment"
                  className="accent-brand-600"
                  checked={mode === m}
                  onChange={() => setPaymentMode(m)}
                />
                {m === 'online' ? 'Pay online now' : 'Pay the technician on collection'}
              </label>
            ))}
          </fieldset>
        )}
      </BookingStep>

      {submit.isError && (
        <Alert
          tone="error"
          action={
            <Button size="sm" variant="secondary" onClick={onPickTime}>
              Change time
            </Button>
          }
        >
          {getErrorMessage(submit.error)}
        </Alert>
      )}

      <StepActions
        onBack={onBack}
        onNext={book}
        isLoading={submit.isPending}
        next={
          paysNow ? (
            <>
              <CreditCard className="size-4" aria-hidden="true" />
              Continue to payment
            </>
          ) : (
            'Confirm booking'
          )
        }
        summary={
          total !== undefined && (
            <span className="text-base font-semibold text-slate-900">
              {total === 0 ? 'Free' : formatCurrency(total)}
            </span>
          )
        }
      />
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="font-medium break-words text-slate-900">{children}</dd>
    </div>
  );
}

function Bill({
  lines,
  discount,
  note,
  total,
}: {
  lines: Array<{ label: string; amount: number }>;
  discount: number;
  note?: string;
  total: number;
}) {
  const row = 'flex justify-between gap-3 px-3.5 py-2';
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm" aria-label="Price">
      {lines.map((l) => (
        <li key={l.label} className={cn(row, 'text-slate-700')}>
          <span>{l.label}</span>
          <span className="tabular-nums">{formatCurrency(l.amount)}</span>
        </li>
      ))}
      {discount > 0 && (
        <li className={cn(row, 'text-brand-700')}>
          <span>{note ?? 'Discount'}</span>
          <span className="tabular-nums">−{formatCurrency(discount)}</span>
        </li>
      )}
      <li className={cn(row, 'bg-slate-50 py-2.5 font-semibold text-slate-900')}>
        <span>Total</span>
        <span className="tabular-nums">{formatCurrency(total)}</span>
      </li>
    </ul>
  );
}
