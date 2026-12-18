import { ExternalLink, MapPin, Phone, Utensils } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Badge, Modal } from '@/components/ui';
import { formatDate, telLink } from '@/lib/format';

import { useHomeCollection, type HomeCollection, type LabSample } from '../api';
import {
  BOOKING_STATUS,
  FAILURE_REASON,
  ID_PROOF,
  REJECTION_REASON,
  SAMPLE_STATUS,
  addressText,
  formatSlot,
  mapsLink,
} from '../status';
import { SampleActions } from './SampleActions';

const moment = (iso: string) =>
  formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-lg border border-slate-200 p-3 text-sm sm:grid-cols-2">
        {children}
      </dl>
    </section>
  );
}

function Item({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

/** The lab's view of one sample: what it is for, where it stands, and who it was taken from. */
export function SampleDetailsDialog({ sample: s, onClose }: { sample: LabSample; onClose: () => void }) {
  const booking = useHomeCollection(s.booking.id);
  return (
    <Modal open onClose={onClose} size="lg" title={`Sample ${s.sampleCode}`}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={SAMPLE_STATUS[s.status].tone}>{SAMPLE_STATUS[s.status].label}</Badge>
            <span className="text-sm text-slate-600">
              {s.sampleType}
              {s.attempt > 1 && ` · visit ${s.attempt}`}
            </span>
            {s.replaced && <span className="text-xs text-slate-500">Replaced by a new sample</span>}
          </div>
          <SampleActions sample={s} />
        </div>

        <Section title="Sample">
          <Item label="Tests" wide>
            {s.tests.join(', ')}
          </Item>
          <Item label="Collected">{s.collectedAt ? moment(s.collectedAt) : '—'}</Item>
          <Item label="Received at lab">{s.receivedAt ? moment(s.receivedAt) : '—'}</Item>
          {s.notCollectedReason && (
            <Item label="Not collected because" wide>
              {s.notCollectedReason}
            </Item>
          )}
          {s.rejection && (
            <Item label="Rejected" wide>
              <span className="text-red-700">
                {REJECTION_REASON[s.rejection.reason]}
                {s.rejection.note && ` — ${s.rejection.note}`}
              </span>
              <span className="block text-xs text-slate-500">
                {moment(s.rejection.at)} · {s.rejection.recollect ? 'New sample requested' : 'Tests dropped'}
              </span>
            </Item>
          )}
        </Section>

        <QueryState query={booking}>{(b) => <BookingDetails b={b} sample={s} />}</QueryState>
      </div>
    </Modal>
  );
}

function BookingDetails({ b, sample }: { b: HomeCollection; sample: LabSample }) {
  const phone = b.patientDetails.phone ?? b.patient.phone;
  const prep = b.items.filter((i) => sample.testIds.includes(i.testId) && (i.preparation || i.fastingHours));
  return (
    <>
      <Section title="Patient">
        <Item label="Name">{b.patientDetails.name}</Item>
        <Item label="Age & gender">
          {b.patientDetails.age} y, {capitalise(b.patientDetails.gender)}
        </Item>
        {b.patientDetails.dateOfBirth && (
          <Item label="Date of birth">{formatDate(b.patientDetails.dateOfBirth)}</Item>
        )}
        <Item label="Phone">
          {phone ? (
            <a
              href={telLink(phone)}
              className="inline-flex items-center gap-1 text-brand-700 hover:underline"
            >
              <Phone className="size-3.5" aria-hidden="true" />
              {phone}
            </a>
          ) : (
            '—'
          )}
        </Item>
        {b.forMember && (
          <Item label="Booked by" wide>
            {b.patient.name} ({b.forMember.relation})
          </Item>
        )}
      </Section>

      <Section title="Collection">
        <Item label="Booking">
          <Link to={`/admin/home-collections/${b.id}`} className="text-brand-700 hover:underline">
            {b.bookingNo}
          </Link>{' '}
          <span className="text-xs text-slate-500">· {BOOKING_STATUS[b.status].label}</span>
        </Item>
        <Item label="Branch">{b.branch.name}</Item>
        <Item label="Visit">
          {formatDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' })}, {formatSlot(b.slot)}
        </Item>
        <Item label="Technician">
          {b.technician ? `${b.technician.name} · ${b.technician.employeeCode}` : '—'}
        </Item>
        {b.collection && (
          <>
            <Item label="Identity checked">
              {b.collection.identityVerified ? 'Yes' : 'No'}
              {b.collection.idProofType &&
                ` · ${ID_PROOF[b.collection.idProofType as keyof typeof ID_PROOF] ?? b.collection.idProofType}`}
            </Item>
            <Item label="Preparation followed">{b.collection.preparationFollowed ? 'Yes' : 'No'}</Item>
          </>
        )}
        {b.failure && (
          <Item label="Visit unsuccessful" wide>
            {FAILURE_REASON[b.failure.reason]}
            {b.failure.note && ` — ${b.failure.note}`}
          </Item>
        )}
        {b.address && (
          <Item label="Address" wide>
            <a
              href={mapsLink(b.address)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex gap-1.5 text-slate-800 hover:text-brand-700"
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              {addressText(b.address)}
            </a>
          </Item>
        )}
        {prep.length > 0 && (
          <Item label="Preparation" wide>
            <ul className="space-y-1">
              {prep.map((i) => (
                <li key={i.testId} className="flex gap-1.5">
                  <Utensils className="mt-0.5 size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>
                    <span className="font-medium">{i.name}:</span>{' '}
                    {[i.fastingHours && `${i.fastingHours} h fasting`, i.preparation]
                      .filter(Boolean)
                      .join('. ')}
                  </span>
                </li>
              ))}
            </ul>
          </Item>
        )}
      </Section>

      <div className="flex justify-end">
        <Link
          to={`/admin/home-collections/${b.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
        >
          Open the full booking (reports, payment, history)
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}
