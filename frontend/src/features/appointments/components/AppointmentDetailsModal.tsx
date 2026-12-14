import {
  Building2,
  CalendarDays,
  CalendarPlus,
  CircleCheck,
  Clock,
  Droplet,
  House,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  Receipt,
  Repeat,
  Siren,
  Stethoscope,
  Ticket,
  UserRound,
  UserX,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { Alert, Avatar, Button, buttonStyles, Modal, Spinner } from '@/components/ui';
import { usePermissions } from '@/features/auth';
import { ageFrom, forMemberLabel } from '@/features/family';
import { PAYMENT_METHOD_LABEL, PaymentStatusBadge, ReceiptButton, usePayments } from '@/features/payments';
import {
  ConsultationStatusBadge,
  PrescriptionView,
  refundLabel,
  useConsultations,
} from '@/features/teleconsult';
import { useUser } from '@/features/users';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatMobile, formatTimeOfDay, slotLength } from '@/lib/format';
import type { Appointment } from '@/types/api';

import { appointmentsApi, useAppointment, useUpdateVisit, useVisit } from '../api';
import { AppointmentPayment } from './AppointmentPayment';
import { AppointmentStatusBadge } from './AppointmentStatusBadge';
import { PatientHistory } from './PatientHistory';
import { PriorityBadge } from './PriorityBadge';
import { Stars } from './Stars';
import { VisitEditor } from './VisitEditor';

const day = (value: string) =>
  formatDate(value, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** "Mon, 14 Dec 2026, 9:20 am" */
const moment = (iso: string) =>
  formatDate(iso, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const telLink = (phone: string) => `tel:${phone.replace(/[\s-]/g, '')}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Front desk: everything about one appointment. Closed when `appointment` is null. */
export function AppointmentDetailsModal({
  appointment,
  onClose,
  withHistory = false,
}: {
  /** The list's copy, shown at once while the latest one loads. */
  appointment: Appointment | null;
  onClose: () => void;
  /** For the visit's own doctor: the patient's medical history too. */
  withHistory?: boolean;
}) {
  return (
    <Modal open={appointment !== null} onClose={onClose} title="Appointment details" size="lg">
      {appointment && <Details initial={appointment} onClose={onClose} withHistory={withHistory} />}
    </Modal>
  );
}

function Details({
  initial,
  onClose,
  withHistory,
}: {
  initial: Appointment;
  onClose: () => void;
  withHistory: boolean;
}) {
  const latest = useAppointment(initial.id);
  const a = latest.data ?? initial;
  const isVideo = a.mode === 'video';
  const name = a.forMember?.name ?? a.patient.name;

  return (
    <div className="space-y-4 text-sm">
      {latest.isError && (
        <Alert tone="error">Could not load the latest details. {getErrorMessage(latest.error)}</Alert>
      )}

      {/* Who and when: what the front desk looks for first. */}
      <div className="overflow-hidden rounded-xl border border-brand-100">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-brand-50/70 px-4 py-4">
          <Avatar name={name} size="lg" className="bg-brand-600 text-white" />
          <div className="min-w-0 flex-1">
            <p className="text-lg leading-tight font-semibold break-words text-slate-900">
              {name}
              <PriorityBadge priority={a.priority} />
            </p>
            {a.forMember && <p className="mt-0.5 text-slate-600">Booked by {a.patient.name}</p>}
            <div className="mt-1.5">
              <AppointmentStatusBadge appointment={a} />
            </div>
          </div>
          {a.patient.phone && (
            <a
              href={telLink(a.patient.phone)}
              aria-label={`Call ${a.patient.name}`}
              className={buttonStyles({ variant: 'secondary' })}
            >
              <Phone className="size-4" aria-hidden="true" />
              Call
            </a>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-px border-t border-brand-100 bg-slate-100 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
          <Fact icon={CalendarDays} label="Date" note={formatDate(a.date, { weekday: 'long' })}>
            {formatDate(a.date)}
          </Fact>
          <Fact icon={Clock} label="Time" note={slotLength(a)}>
            {formatTimeOfDay(a.time)}
          </Fact>
          {!isVideo && (
            <Fact icon={Ticket} label="Token">
              #{a.token}
            </Fact>
          )}
          <Fact icon={isVideo ? Video : Building2} label="Type">
            {isVideo ? 'Video call' : 'Hospital visit'}
          </Fact>
        </dl>
      </div>

      {a.status === 'no_show' && <MissedNote appointment={a} />}
      {a.checkInUntil && a.status === 'booked' && !isVideo && (
        <Note icon={Clock}>
          Can be checked in until <strong className="font-semibold">{day(a.checkInUntil)}</strong>
        </Note>
      )}
      {a.holdExpiresAt && (
        <Note icon={Clock}>
          Slot held for payment until <strong className="font-semibold">{moment(a.holdExpiresAt)}</strong>
        </Note>
      )}
      {a.cancelReason && (
        <Note icon={Siren} tone="red">
          <strong className="font-semibold">Cancelled:</strong> {a.cancelReason}
        </Note>
      )}

      <div className="grid items-start gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <Card title="Visit">
            <Row icon={Stethoscope} label="Doctor" note={a.department.name}>
              {a.doctor.name}
            </Row>
            <Row icon={Ticket} label="Booking ID">
              {a.bookingNo}
            </Row>
            <Row icon={MapPin} label={isVideo ? "Doctor's branch" : 'Branch'}>
              {a.branch.name}
            </Row>
            {a.notes && (
              <div className="rounded-lg bg-slate-50 px-3 py-2.5">
                <p className="text-xs text-slate-500">Notes</p>
                <p className="mt-0.5 break-words whitespace-pre-wrap text-slate-900">{a.notes}</p>
              </div>
            )}
          </Card>
          {isVideo && <VideoCard appointment={a} />}
          <PatientCard appointment={a} />
        </div>
        <div className="space-y-4">
          <PaymentCard appointment={a} />
          <ActivityCard appointment={a} />
          {a.feedback && (
            <Card title="Patient's rating" aside={<Stars rating={a.feedback.rating} />}>
              <p className="break-words whitespace-pre-wrap text-slate-700">
                {a.feedback.comment ?? 'No comment.'}
              </p>
            </Card>
          )}
        </div>
      </div>
      {!isVideo && (a.status === 'completed' || a.status === 'checked_in') && <RecordCard appointment={a} />}
      {withHistory && !isVideo && a.status !== 'cancelled' && <PatientHistory visitId={a.id} />}

      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

/** Why a missed appointment did not take place, and what that means for the money. */
function MissedNote({ appointment: a }: { appointment: Appointment }) {
  const { canAny } = usePermissions();
  const isVideo = a.mode === 'video';
  // The same request as VideoCard's: it is sent once. It knows about refunds.
  const query = useConsultations(
    { appointmentId: a.id, page: 1, limit: 1 },
    { enabled: isVideo && canAny('teleconsult.view', 'teleconsult.conduct') },
  );
  const consultation = query.data?.items[0];
  const refund = consultation && refundLabel(consultation.refund);
  const fee = formatCurrency(a.fee);
  const money =
    a.paymentStatus === 'refunded'
      ? `The ${fee} fee was refunded.`
      : a.paymentStatus !== 'paid'
        ? null
        : refund
          ? `The ${fee} fee was paid: ${refund}.`
          : consultation
            ? `The ${fee} fee was paid and has not been refunded.`
            : `The ${fee} fee was paid.`;
  return (
    <Note icon={UserX} tone="red">
      {isVideo
        ? 'The patient did not join the video call, so the consultation did not take place.'
        : 'The patient did not come, so the visit did not take place.'}
      {money && ` ${money}`}
    </Note>
  );
}

/** Who joined the video call, with the way to its own page (for staff who may see it). */
function VideoCard({ appointment: a }: { appointment: Appointment }) {
  const { canAny } = usePermissions();
  const mayOpen = canAny('teleconsult.view', 'teleconsult.conduct');
  const query = useConsultations({ appointmentId: a.id, page: 1, limit: 1 }, { enabled: mayOpen });
  if (!mayOpen) return null;
  const c = query.data?.items[0];
  const over = c && ['completed', 'missed', 'cancelled', 'expired', 'doctor_unavailable'].includes(c.status);
  const joined = (at?: string) => (at ? `Joined ${moment(at)}` : over ? 'Did not join' : 'Not joined yet');
  const refund = c && refundLabel(c.refund);
  return (
    <Card title="Video call" aside={c && <ConsultationStatusBadge consultation={c} />}>
      {query.isPending && <Spinner className="size-5 text-brand-600" />}
      {query.isError && <p className="text-slate-500">{getErrorMessage(query.error)}</p>}
      {c && (
        <>
          <Row icon={UserRound} label="Patient">
            {joined(c.patientJoinedAt)}
          </Row>
          <Row icon={Stethoscope} label="Doctor">
            {joined(c.doctorJoinedAt)}
          </Row>
          {refund && (
            <Row icon={Receipt} label="Refund">
              {refund}
            </Row>
          )}
          <Link
            to={`/admin/consultations/${c.id}`}
            className={cn(buttonStyles({ variant: 'secondary', size: 'sm' }), 'w-full')}
          >
            <Video className="size-4" aria-hidden="true" />
            Open video consultation
          </Link>
        </>
      )}
    </Card>
  );
}

/** Who it is for and how to reach them; the full profile for staff who may look patients up. */
function PatientCard({ appointment: a }: { appointment: Appointment }) {
  const { canAny } = usePermissions();
  // The permissions the API accepts for opening a patient account.
  const mayLookUp = canAny(
    'patients.view',
    'appointments.manage',
    'lab_orders.manage',
    'memberships.manage',
    'payments.manage',
    'home_collection.manage',
  );
  const query = useUser(a.patient.id, { enabled: mayLookUp });
  const p = query.data;
  const phones = [...new Set([p?.mobile && formatMobile(p.mobile), p?.phone ?? a.patient.phone])].filter(
    (phone): phone is string => Boolean(phone),
  );
  const emergency = p && [p.emergencyContactName, p.emergencyContactPhone].filter(Boolean).join(' · ');
  const personal =
    p &&
    [p.dateOfBirth && `${ageFrom(p.dateOfBirth)} years`, p.gender && capital(p.gender)]
      .filter(Boolean)
      .join(' · ');

  // One quiet line instead of a "Not given" row for each.
  const missing = [
    !phones.length && 'phone',
    !a.patient.email && 'email',
    // The profile describes the account holder: never shown as a family member's.
    ...(p && !a.forMember
      ? [!p.dateOfBirth && 'date of birth', !p.gender && 'gender', !p.bloodGroup && 'blood group']
      : []),
    ...(p ? [!emergency && 'emergency contact', !p.address && 'address'] : []),
  ].filter(Boolean);

  return (
    <Card title={a.forMember ? 'Patient & account holder' : 'Patient'}>
      {a.forMember && (
        <Row icon={UserRound} label="Patient" note={`Account holder: ${a.patient.name}`}>
          {forMemberLabel(a.forMember)}
        </Row>
      )}
      {phones.length > 0 && (
        <Row icon={Phone} label="Phone">
          {phones.map((phone) => (
            <a key={phone} href={telLink(phone)} className="block text-brand-700 hover:underline">
              {phone}
            </a>
          ))}
        </Row>
      )}
      {a.patient.email && (
        <Row icon={Mail} label="Email">
          <a href={`mailto:${a.patient.email}`} className="text-brand-700 hover:underline">
            {a.patient.email}
          </a>
        </Row>
      )}
      {!a.forMember && personal && (
        <Row
          icon={UserRound}
          label="Age & gender"
          note={p?.dateOfBirth && `Born ${formatDate(p.dateOfBirth)}`}
        >
          {personal}
        </Row>
      )}
      {!a.forMember && p?.bloodGroup && (
        <Row icon={Droplet} label="Blood group">
          {p.bloodGroup}
        </Row>
      )}
      {emergency && (
        <Row icon={Siren} label="Emergency contact">
          {emergency}
        </Row>
      )}
      {p?.address && (
        <Row icon={House} label="Address">
          {p.address}
        </Row>
      )}
      {query.isLoading && <Spinner className="size-5 text-brand-600" />}
      {query.isError && (
        <p className="text-slate-500">
          The rest of the profile could not be loaded. {getErrorMessage(query.error)}
        </p>
      )}
      {!query.isLoading && missing.length > 0 && (
        <p className="border-t border-dashed border-slate-200 pt-3 text-xs text-slate-500">
          Not given: {missing.join(', ')}
        </p>
      )}
    </Card>
  );
}

/** What the visit costs, and the payments recorded for it (for staff who may see payments). */
function PaymentCard({ appointment: a }: { appointment: Appointment }) {
  const { can } = usePermissions();
  const query = usePayments(
    { patientId: a.patient.id, page: 1, limit: 100 },
    { enabled: can('payments.view') },
  );
  // Its own payment, or a combined one that also covers lab tests. Unfinished checkouts are noise.
  const payments = (query.data?.items ?? []).filter(
    (p) =>
      p.status !== 'pending' &&
      (p.referenceId === a.id || p.parts?.some((part) => part.referenceId === a.id)),
  );

  return (
    <Card title="Fee & payment" aside={<AppointmentPayment appointment={a} />}>
      <dl className="space-y-2">
        <div className="flex justify-between gap-4 text-slate-600">
          <dt>Consultation fee</dt>
          <dd className="tabular-nums">{formatCurrency(a.baseFee)}</dd>
        </div>
        {a.discount > 0 && (
          <div className="flex justify-between gap-4 text-emerald-700">
            <dt>{a.followUpPrice
                ? 'Follow-up discount'
                : a.freeConsultation
                  ? 'Free consultation (membership)'
                  : 'Membership discount'}</dt>
            <dd className="tabular-nums">− {formatCurrency(a.discount)}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-4 border-t border-dashed border-slate-200 pt-2 font-semibold text-slate-900">
          <dt>Total</dt>
          <dd className="text-lg tabular-nums">{formatCurrency(a.fee)}</dd>
        </div>
      </dl>
      {query.isError && (
        <p className="text-slate-500">Payment records could not be loaded. {getErrorMessage(query.error)}</p>
      )}
      {payments.map((p) => (
        <div key={p.id} className="rounded-lg bg-slate-50 p-3">
          <div className="flex items-start gap-3">
            <Receipt className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">
                {formatCurrency(p.amount)} · {PAYMENT_METHOD_LABEL[p.method]}
                {p.purpose === 'combined' && ' · with lab tests'}
              </p>
              <p className="text-xs text-slate-500">{moment(p.paidAt ?? p.createdAt)}</p>
              <p className="text-xs break-words text-slate-500">
                {[p.receiptNo, p.recordedBy && `taken by ${p.recordedBy.name}`, p.note]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <PaymentStatusBadge status={p.status} />
          </div>
          <ReceiptButton payment={p} label="Download invoice" className="mt-2.5 ml-7 items-start" />
        </div>
      ))}
    </Card>
  );
}

/** The prescription, for staff; its doctor can also write or change it, with their private notes. */
function RecordCard({ appointment: a }: { appointment: Appointment }) {
  const visit = useVisit(a.id);
  const update = useUpdateVisit();
  const [editing, setEditing] = useState(false);
  const v = visit.data;
  if (visit.isPending) return <Spinner className="size-5 text-brand-600" />;
  if (!v)
    return <Alert tone="error">The prescription could not be loaded. {getErrorMessage(visit.error)}</Alert>;
  // Nothing to see, and nothing this person could add.
  if (!v.prescription && !v.canEdit && a.status !== 'completed') return null;

  return (
    <Card
      title={v.canEdit || v.doctorNotes ? 'Prescription & notes' : 'Prescription'}
      aside={
        v.canEdit &&
        !editing && (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            {v.prescription ? 'Edit' : 'Write prescription'}
          </Button>
        )
      }
    >
      {editing ? (
        <VisitEditor
          saved={v.prescription}
          savedNotes={v.doctorNotes}
          symptoms={a.notes}
          branchId={a.branch.id}
          pending={update.isPending}
          error={update.isError ? getErrorMessage(update.error) : null}
          onCancel={() => setEditing(false)}
          actions={[
            {
              label: 'Save',
              run: (input) => update.mutate({ id: a.id, ...input }, { onSuccess: () => setEditing(false) }),
            },
          ]}
        />
      ) : (
        <>
          {v.prescription ? (
            <PrescriptionView
              prescription={v.prescription}
              onDownload={() => appointmentsApi.downloadPrescription(a.id)}
            />
          ) : (
            <p className="text-slate-600">No prescription has been written for this visit.</p>
          )}
          {v.doctorNotes && (
            <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-amber-950">
              <p className="text-xs font-medium text-amber-800">Private notes: only you see these</p>
              <p className="mt-0.5 break-words whitespace-pre-wrap">{v.doctorNotes}</p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

/** What happened to the booking, oldest first. */
function ActivityCard({ appointment: a }: { appointment: Appointment }) {
  const steps = [
    {
      icon: CalendarPlus,
      title: a.bookedBy === 'patient' ? 'Booked by the patient' : 'Booked by staff',
      at: a.createdAt,
    },
    a.missedSlotAt && { icon: Clock, title: 'Missed the slot, came later', at: a.missedSlotAt },
    a.followedUpAt && { icon: PhoneCall, title: 'Called about the missed slot', at: a.followedUpAt },
    a.calledAt && { icon: Stethoscope, title: 'Called in to the doctor', at: a.calledAt },
    a.completedAt && { icon: CircleCheck, title: 'Visit completed', at: a.completedAt },
  ]
    .filter((step) => typeof step === 'object')
    .sort((x, y) => Date.parse(x.at) - Date.parse(y.at));

  return (
    <Card title="Activity">
      <ol>
        {steps.map(({ icon: Icon, title, at }, i) => (
          <li key={title} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && (
              <span aria-hidden="true" className="absolute top-7 bottom-0 left-3.5 w-px bg-slate-200" />
            )}
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-medium text-slate-900">{title}</p>
              <p className="text-xs text-slate-500">{moment(at)}</p>
            </div>
          </li>
        ))}
      </ol>
      {a.rescheduleCount > 0 && (
        <p className="flex items-start gap-2 border-t border-dashed border-slate-200 pt-3 text-xs text-slate-600">
          <Repeat className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            Rescheduled {a.rescheduleCount} time{a.rescheduleCount === 1 ? '' : 's'}
            {a.originalStartsAt && `. First booked for ${moment(a.originalStartsAt)}`}
          </span>
        </p>
      )}
    </Card>
  );
}

function Fact({
  icon: Icon,
  label,
  note,
  children,
}: {
  icon: LucideIcon;
  label: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs text-slate-500">
        <Icon className="size-3.5 text-brand-600" aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-1 font-semibold text-slate-900">
        {children}
        {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
      </dd>
    </div>
  );
}

function Note({
  icon: Icon,
  tone = 'amber',
  children,
}: {
  icon: LucideIcon;
  tone?: 'amber' | 'red';
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-lg px-3.5 py-2.5',
        tone === 'red' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900',
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{title}</h3>
        {aside}
      </div>
      <div className="space-y-3.5">{children}</div>
    </section>
  );
}

function Row({
  icon: Icon,
  label,
  note,
  children,
}: {
  icon: LucideIcon;
  label: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500">{label}</p>
        <div className="font-medium break-words text-slate-900">{children}</div>
        {note && <p className="text-xs text-slate-500">{note}</p>}
      </div>
    </div>
  );
}
