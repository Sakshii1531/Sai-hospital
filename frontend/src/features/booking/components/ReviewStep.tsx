import { ClipboardCheck, CreditCard, ListChecks, Receipt, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Alert, Button, SelectField, Spinner } from '@/components/ui';
import { BookingStep, priceNote, useAppointmentQuote } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { useDoctor } from '@/features/doctors';
import { RELATION_OPTIONS, useFamily } from '@/features/family';
import { PriceBreakdown, useCollectionQuote, useHomeCollectionConfig } from '@/features/home-collection';
import { useHomeQuote } from '@/features/home-visits';
import { SERVICE_LABEL } from '@/features/leads';
import { discountFor, findBenefit } from '@/features/memberships';
import { usePaymentConfig } from '@/features/payments';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';

import { addOnAtHome, addOnCollectedAtHome, addOnDate, chosenAddOn, type BookingDraft } from '../draft';
import { patientSchema } from '../intake';
import { useMembershipChoice } from '../membership-choice';
import { whoIsIt } from '../person';
import { useSubmitBooking, type Booked } from '../use-submit-booking';
import { MembershipCheck } from './MembershipCheck';
import { StepActions } from './StepActions';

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

  const { service, patient: p } = draft;
  const isDoctor = service === 'doctor' || service === 'hospital' || service === 'video';
  const isHome = service === 'home_sample';
  // A doctor's home visit: priced with its home-visit fee, at the address given.
  const isVisit = service === 'home_visit';
  const person = whoIsIt(draft, user?.name ?? '', family.data ?? []);
  const forFamily = person.kind === 'member' || person.kind === 'new';
  const memberId = person.kind === 'member' ? { familyMemberId: person.member.id } : {};
  const membership = useMembershipChoice(forFamily);
  const plan = membership.check.data?.plan;
  const choice = { membership: membership.choice ?? 'none' };

  const doctor = useDoctor(isDoctor || isVisit ? draft.doctorId : undefined).data;
  // Someone not in the family yet has no earlier visit to follow up on: the doctor's fee.
  const quote = useAppointmentQuote(
    doctor && (person.kind === 'self' || person.kind === 'member')
      ? { doctorId: doctor.id, date: draft.date, ...memberId, ...choice }
      : undefined,
  );
  // Someone not in the family yet: no membership of theirs, nor an earlier visit.
  const visitQuote = useHomeQuote(
    doctor && isVisit
      ? {
          doctorId: doctor.id,
          date: draft.date,
          pincode: draft.collectAt.pincode,
          ...memberId,
          ...(person.kind === 'new' ? { membership: 'none' } : choice),
        }
      : undefined,
  );
  // A home collection, booked as the service or added to a doctor: one of the two at most.
  const extraCollected = addOnCollectedAtHome(draft);
  const collects = isHome || extraCollected;
  const collected = isHome ? draft.tests : draft.addOn.tests;
  const collection = useCollectionQuote(
    { testIds: collected.map((t) => t.id), pincode: draft.collectAt.pincode, ...memberId, ...choice },
    collects,
  );
  const config = useHomeCollectionConfig().data;
  const payments = usePaymentConfig().data;

  // Everything is paid online, in one payment: a home collection too (no cash at the door).
  const online = Boolean(payments?.onlineEnabled && (!collects || config?.allowOnlinePayment));

  const labBenefit = findBenefit(membership.membership?.benefits, 'diagnostics_discount');
  const subtotal = draft.tests.reduce((sum, t) => sum + t.price, 0);
  const labDiscount = discountFor(subtotal, labBenefit);

  // The service added to it: priced on its own, with its own membership benefit.
  const extra = chosenAddOn(draft);
  const extraDate = addOnDate(draft);
  const extraDoctor = useDoctor(extra === 'doctor' ? draft.addOn.doctorId : undefined).data;
  const extraHome = addOnAtHome(draft);
  const extraQuote = useAppointmentQuote(
    extraDoctor && !extraHome && (person.kind === 'self' || person.kind === 'member')
      ? { doctorId: extraDoctor.id, date: extraDate, ...memberId, ...choice }
      : undefined,
  );
  // A home visit: the consultation and the home-visit fee, with the patient's membership applied.
  const homeQuote = useHomeQuote(
    extraDoctor && extraHome
      ? {
          doctorId: extraDoctor.id,
          date: extraDate,
          pincode: draft.collectAt.pincode,
          ...memberId,
          ...choice,
        }
      : undefined,
  );
  const extraTests = extra === 'lab' ? draft.addOn.tests : [];
  const extraSubtotal = extraTests.reduce((sum, t) => sum + t.price, 0);
  const extraLabDiscount = discountFor(extraSubtotal, labBenefit);
  const extraTotal =
    extra === 'lab'
      ? extraCollected
        ? collection.data?.pricing.total
        : extraSubtotal - extraLabDiscount
      : extraHome
        ? homeQuote.data?.total
        : extra === 'doctor'
          ? (extraQuote.data?.fee ?? (extraQuote.isLoading ? undefined : extraDoctor?.consultationFee))
          : 0;
  // The server's price, except for lab tests, which have no quote: the same rule, and it has the last word.
  const total = isDoctor
    ? (quote.data?.fee ?? (quote.isLoading ? undefined : doctor?.consultationFee))
    : isVisit
      ? visitQuote.data?.total
      : isHome
        ? collection.data?.pricing.total
        : subtotal - labDiscount;

  const submit = useSubmitBooking();
  // Each service's own price, under its name, when two are paid together. Any free doctor is still a
  // hospital visit (the doctor is named on the line once a time is picked).
  const primaryTitle =
    extra && service ? (service === 'hospital' ? 'Hospital Visit' : SERVICE_LABEL[service]) : undefined;
  const grandTotal = total !== undefined && extraTotal !== undefined ? total + extraTotal : undefined;
  const ready =
    family.isSuccess &&
    grandTotal !== undefined &&
    (!(collects || isVisit || extraHome) || online) &&
    (!collects || acknowledged);
  const book = () => {
    setTried(true);
    const intake = patientSchema.safeParse(p).data;
    if (!intake) return onFixDetails();
    if (!ready || person.kind === 'unknown' || !membership.choice) return;
    submit.mutate(
      { draft, intake, person, branchId, membership: membership.choice },
      { onSuccess: onBooked },
    );
  };
  const paysNow = (grandTotal ?? 0) > 0;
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
          {isDoctor || isVisit ? (
            <Fact label="Doctor">{doctor && `${doctor.name} · ${doctor.department.name}`}</Fact>
          ) : (
            <Fact label="Tests">{draft.tests.map((t) => t.name).join(', ')}</Fact>
          )}
          <Fact label="When">
            {formatDate(draft.date, { weekday: 'short', day: 'numeric', month: 'short' })}
            {service !== 'lab_test' && `, ${formatTimeOfDay(draft.time)}`}
            {isHome && ' onwards'}
          </Fact>
          {(collects || isVisit) && (
            <Fact label={isHome || isVisit ? 'Where' : 'Collected at'}>
              {(['houseNo', 'street', 'locality', 'city', 'pincode'] as const)
                .map((key) => draft.collectAt[key].trim())
                .join(', ')}
            </Fact>
          )}
          {!isHome && !isVisit && service !== 'video' && branchName && (
            <Fact label="Where">{branchName}</Fact>
          )}
          {extra === 'lab' && (
            <Fact label={extraCollected ? 'Added: home sample collection' : 'Added: lab tests'}>
              {draft.addOn.tests.map((t) => t.name).join(', ')} ·{' '}
              {formatDate(extraDate, { weekday: 'short', day: 'numeric', month: 'short' })}
              {extraCollected && `, ${formatTimeOfDay(draft.addOn.time)} onwards`}
            </Fact>
          )}
          {extra === 'doctor' && (
            <Fact label={extraHome ? 'Added: doctor home visit' : 'Added: doctor consultation'}>
              {extraDoctor && `${extraDoctor.name} · ${extraDoctor.department.name} · `}
              {formatDate(extraDate, { weekday: 'short', day: 'numeric', month: 'short' })},{' '}
              {formatTimeOfDay(draft.addOn.time)}
            </Fact>
          )}
          {extra && (isHome || isVisit || service === 'video') && !extraCollected && branchName && (
            <Fact label={extra === 'lab' ? 'Lab tests at' : 'Doctor at'}>{branchName}</Fact>
          )}
          <Fact label="Illness / symptoms">{p.illness.trim()}</Fact>
        </dl>
        {extra && (
          <p className="text-sm text-slate-600">
            Saved as two linked bookings, paid together. Each can be moved or cancelled on its own.
          </p>
        )}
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

      {collects && collection.data && (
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
              title={primaryTitle}
              lines={[{ label: `Consultation · ${doctor.name}`, amount: doctor.consultationFee }]}
              discount={doctor.consultationFee - total}
              note={quote.data && priceNote(quote.data, plan)}
              total={total}
            />
          ))}
        {isVisit &&
          (visitQuote.isError ? (
            <Alert tone="error">{getErrorMessage(visitQuote.error)}</Alert>
          ) : !visitQuote.data || !doctor ? (
            <Spinner className="size-5 text-brand-600" />
          ) : (
            <Bill
              title={primaryTitle}
              lines={[
                { label: `Consultation · ${doctor.name}`, amount: visitQuote.data.consultationBase },
                { label: 'Home-visit fee', amount: visitQuote.data.homeVisitFee },
              ]}
              discount={visitQuote.data.discount}
              note={visitQuote.data.discountReason}
              total={visitQuote.data.total}
            />
          ))}
        {service === 'lab_test' && (
          <Bill
            title={primaryTitle}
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
        {extraCollected &&
          (collection.isError ? (
            <Alert tone="error">{getErrorMessage(collection.error)}</Alert>
          ) : collection.data ? (
            <div className="space-y-2">
              <PartTitle>Home Sample Collection</PartTitle>
              <PriceBreakdown items={collection.data.items} pricing={collection.data.pricing} />
            </div>
          ) : (
            <Spinner className="size-5 text-brand-600" />
          ))}
        {extra === 'lab' && !extraCollected && (
          <Bill
            title={branchName ? `Lab Test · ${branchName}` : 'Lab Test'}
            lines={extraTests.map((t) => ({ label: t.name, amount: t.price }))}
            discount={extraLabDiscount}
            note={`${plan ?? 'Membership'} discount`}
            total={extraSubtotal - extraLabDiscount}
          />
        )}
        {extraHome &&
          (homeQuote.isError ? (
            <Alert tone="error">{getErrorMessage(homeQuote.error)}</Alert>
          ) : !homeQuote.data || !extraDoctor ? (
            <Spinner className="size-5 text-brand-600" />
          ) : (
            <Bill
              title="Doctor Home Visit"
              lines={[
                { label: `Consultation · ${extraDoctor.name}`, amount: homeQuote.data.consultationBase },
                { label: 'Home-visit fee', amount: homeQuote.data.homeVisitFee },
              ]}
              discount={homeQuote.data.discount}
              note={homeQuote.data.discountReason}
              total={homeQuote.data.total}
            />
          ))}
        {extra === 'doctor' &&
          !extraHome &&
          (extraTotal === undefined || !extraDoctor ? (
            <Spinner className="size-5 text-brand-600" />
          ) : (
            <Bill
              title="Hospital Visit"
              lines={[{ label: `Consultation · ${extraDoctor.name}`, amount: extraDoctor.consultationFee }]}
              discount={extraDoctor.consultationFee - extraTotal}
              note={extraQuote.data && priceNote(extraQuote.data, plan)}
              total={extraTotal}
            />
          ))}
        {extra && grandTotal !== undefined && (
          <p className="flex items-baseline justify-between gap-3 rounded-lg border border-brand-200 bg-brand-50 px-3.5 py-3 text-brand-900">
            <span className="text-sm font-semibold">Total to pay</span>
            <span className="text-lg font-semibold tabular-nums">{formatCurrency(grandTotal)}</span>
          </p>
        )}
        {(collects || isVisit || extraHome) && payments && (!collects || config) && !online && (
          <Alert tone="error">
            Online payment isn&apos;t available right now, so this can&apos;t be booked. Please try later.
          </Alert>
        )}
        {(grandTotal ?? 0) > 0 && (
          <p className="text-sm text-slate-600">
            {extra
              ? 'Paid online in one payment. Each booking can still be moved or cancelled on its own.'
              : 'Paid online in one payment to confirm the booking.'}
          </p>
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
          grandTotal !== undefined && (
            <span className="text-base font-semibold text-slate-900">
              {grandTotal === 0 ? 'Free' : formatCurrency(grandTotal)}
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

/** The name of one service's price, when two are paid together. */
function PartTitle({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{children}</p>;
}

function Bill({
  title,
  lines,
  discount,
  note,
  total,
}: {
  /** One of two services paid together: its name above its price. */
  title?: string;
  lines: Array<{ label: string; amount: number }>;
  discount: number;
  note?: string;
  total: number;
}) {
  const row = 'flex justify-between gap-3 px-3.5 py-2';
  // Alone, the total always shows. As part of two, its own subtotal only when it adds something
  // (several lines, or a discount): the total to pay follows below.
  const sumRow = !title || lines.length > 1 || discount > 0;
  const list = (
    <ul
      className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm"
      aria-label={title ?? 'Price'}
    >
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
      {sumRow && (
        <li className={cn(row, 'bg-slate-50 py-2.5 font-semibold text-slate-900')}>
          <span>{title ? 'Subtotal' : 'Total to pay'}</span>
          <span className="tabular-nums">{formatCurrency(total)}</span>
        </li>
      )}
    </ul>
  );
  if (!title) return list;
  return (
    <div className="space-y-2">
      <PartTitle>{title}</PartTitle>
      {list}
    </div>
  );
}
