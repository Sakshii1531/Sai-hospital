import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CalendarCheck,
  ClipboardList,
  House,
  LocateFixed,
  MapPin,
  UserRound,
  Video,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { EmptyState, PageLoader, QueryState } from '@/components/feedback';
import { Alert, Button, DateAndTimes, StickyActionBar, TextAreaField, TextField } from '@/components/ui';
import { BookingStep as Step, DayCalendar, DoctorOptions } from '@/features/appointments';
import { useAuth } from '@/features/auth';
import { useDoctors } from '@/features/doctors';
import { payPath } from '@/features/payments';
import { http } from '@/lib/api-client';
import { toApiError } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import type { Schemas } from '@/types/api';

import { useBookHomeVisit, useHomeQuote, useHomeServiceability, useHomeVisitConfig } from '../api';
import { PriceLines } from '../status';
import { HomeSlotGrid } from './HomeSlotGrid';

type SavedAddress = Schemas['PatientAddress'];
type NewAddress = NonNullable<Schemas['BookHomeVisitRequest']['address']>;

const EMPTY: NewAddress = { label: 'Home', houseNo: '', street: '', locality: '', city: '', pincode: '' };
const PIN = /^[1-9]\d{5}$/;

/**
 * Book a doctor's visit at home: where (the address is checked against the branches that make
 * home visits) → a doctor who makes them, from a branch serving that address → one of their
 * home-visit times → symptoms → the full price (consultation + home-visit fee) and the fees that
 * could apply later → pay online to confirm.
 */
export function HomeVisitBooking({ familyMemberId }: { familyMemberId: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const config = useHomeVisitConfig();
  const saved = useQuery({
    queryKey: ['home-collection', 'addresses'],
    queryFn: () => http.get<SavedAddress[]>('/home-collection/addresses'),
  });
  const [addressId, setAddressId] = useState<string | 'new' | ''>('');
  const [address, setAddress] = useState<NewAddress>(EMPTY);
  const [location, setLocation] = useState<{ latitude: number; longitude: number }>();
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [contactPhone, setContactPhone] = useState(user?.mobile ?? user?.phone ?? '');
  const [picked, setPicked] = useState({ doctorId: '', date: addDays(hospitalToday(), 1), time: '' });
  const [symptoms, setSymptoms] = useState('');
  const [notes, setNotes] = useState('');
  const pick = (next: Partial<typeof picked>) => setPicked((p) => ({ ...p, ...next }));
  const book = useBookHomeVisit();

  // The saved address chosen, or the one typed in; the first saved one until they choose.
  const addresses = saved.data ?? [];
  const chosenId = addressId || (addresses[0]?.id ?? 'new');
  const savedChoice = addresses.find((a) => a.id === chosenId);
  const pincode = savedChoice ? savedChoice.pincode : address.pincode.trim();
  const where = PIN.test(pincode) ? { pincode, ...(location && location) } : undefined;
  const coverage = useHomeServiceability(where);
  const branchIds = coverage.data?.serviceable ? coverage.data.branches.map((b) => b.id) : [];

  const doctors = useDoctors({ page: 1, limit: 100, isActive: 'true', offersHomeVisit: 'true' });
  const shown = (doctors.data?.items ?? []).filter((d) => branchIds.includes(d.branch.id));
  const doctor = shown.find((d) => d.id === picked.doctorId);
  const quote = useHomeQuote(
    doctor && where
      ? { doctorId: doctor.id, date: picked.date, ...where, ...(familyMemberId && { familyMemberId }) }
      : undefined,
  );

  const newAddressOk =
    savedChoice !== undefined ||
    (address.houseNo.trim() &&
      address.street.trim() &&
      address.locality.trim().length >= 2 &&
      address.city.trim().length >= 2 &&
      PIN.test(address.pincode));
  const phoneOk = /^[+\d][\d\s-]{6,}$/.test(contactPhone.trim());
  const symptomsOk = symptoms.trim().length >= 3;
  const ready = Boolean(doctor && picked.time && newAddressOk && phoneOk && symptomsOk && quote.data);

  if (config.isPending) return <PageLoader />;
  if (config.data && !config.data.enabled)
    return (
      <EmptyState
        title="Home visits are not available right now"
        description="Please book a visit to the hospital or an online video consultation instead."
      />
    );

  const locate = () => {
    if (!navigator.geolocation) return setLocating('failed');
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocation({ latitude: p.coords.latitude, longitude: p.coords.longitude });
        setLocating('idle');
      },
      () => setLocating('failed'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const confirm = () =>
    book.mutate(
      {
        doctorId: picked.doctorId,
        date: picked.date,
        time: picked.time,
        ...(familyMemberId && { familyMemberId }),
        ...(savedChoice
          ? { addressId: savedChoice.id }
          : {
              address: {
                ...address,
                ...(address.landmark?.trim()
                  ? { landmark: address.landmark.trim() }
                  : { landmark: undefined }),
              },
            }),
        ...(location && { location }),
        contactPhone: contactPhone.trim(),
        symptoms: symptoms.trim(),
        ...(notes.trim() && { notes: notes.trim() }),
      },
      { onSuccess: (v) => navigate(payPath('home_visit', v.id), { replace: true }) },
    );

  const field = (key: keyof NewAddress) => ({
    value: address[key] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setAddress((a) => ({ ...a, [key]: e.target.value })),
  });

  return (
    <>
      <Step icon={MapPin} title="Where should the doctor come?">
        {addresses.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Address">
            {[...addresses, { id: 'new' as const }].map((a) => {
              const selected = chosenId === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setAddressId(a.id);
                    pick({ doctorId: '', time: '' });
                  }}
                  className={cn(
                    'rounded-lg border p-3 text-left text-sm transition-colors',
                    selected
                      ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600'
                      : 'border-slate-200 bg-white hover:border-brand-300',
                  )}
                >
                  {'label' in a ? (
                    <>
                      <span className="font-semibold text-slate-900">{a.label}</span>
                      <span className="block text-slate-600">
                        {a.houseNo}, {a.street}, {a.locality}, {a.city} {a.pincode}
                      </span>
                    </>
                  ) : (
                    <span className="font-semibold text-slate-900">+ A different address</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {!savedChoice && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="House / flat no." autoComplete="address-line1" {...field('houseNo')} />
            <TextField label="Street" autoComplete="address-line2" {...field('street')} />
            <TextField label="Locality / area" {...field('locality')} />
            <TextField label="City" autoComplete="address-level2" {...field('city')} />
            <TextField
              label="PIN code"
              inputMode="numeric"
              maxLength={6}
              autoComplete="postal-code"
              {...field('pincode')}
              onChange={(e) => {
                setAddress((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, '') }));
                pick({ doctorId: '', time: '' });
              }}
              error={
                address.pincode.length === 6 && !PIN.test(address.pincode)
                  ? 'Enter a valid PIN code'
                  : undefined
              }
            />
            <TextField label="Landmark (optional)" {...field('landmark')} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button variant="secondary" size="sm" onClick={locate} isLoading={locating === 'busy'}>
            <LocateFixed className="size-4" aria-hidden="true" />
            {location ? 'Location shared' : 'Share my location'}
          </Button>
          <span className="text-xs text-slate-500">
            {locating === 'failed'
              ? "Couldn't get your location: the PIN code will be used."
              : 'Optional: helps the doctor find you, and checks the distance.'}
          </span>
        </div>
        <TextField
          label="Phone number for the doctor"
          type="tel"
          autoComplete="tel"
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
          error={contactPhone && !phoneOk ? 'Enter a phone number the doctor can call' : undefined}
        />

        {coverage.data && !coverage.data.serviceable && (
          <Alert tone="info" title="We can't visit this address">
            <p>{coverage.data.message}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link
                to="/book-appointment"
                className="inline-flex items-center gap-1.5 font-semibold underline"
              >
                <Building2 className="size-4" aria-hidden="true" /> Book a hospital visit
              </Link>
              <Link
                to="/book-appointment?type=online"
                className="inline-flex items-center gap-1.5 font-semibold underline"
              >
                <Video className="size-4" aria-hidden="true" /> Online video consultation
              </Link>
            </div>
          </Alert>
        )}
        {coverage.data?.serviceable && <p className="text-sm text-emerald-700">{coverage.data.message}</p>}
      </Step>

      {coverage.data?.serviceable && (
        <Step icon={UserRound} title="Doctor">
          <QueryState query={doctors}>
            {() =>
              shown.length ? (
                <DoctorOptions
                  doctors={shown}
                  value={picked.doctorId}
                  onChange={(doctorId) => pick({ doctorId, time: '' })}
                  feeNote="consultation, plus the home-visit fee"
                  showBranch
                />
              ) : (
                <EmptyState
                  title="No doctor makes home visits here right now"
                  description="Please book a hospital visit or an online video consultation instead."
                />
              )
            }
          </QueryState>
        </Step>
      )}

      {doctor && (
        <Step icon={CalendarCheck} title="Date & time">
          <DateAndTimes>
            <DayCalendar
              value={picked.date}
              onChange={(date) => pick({ date, time: '' })}
              until={addDays(hospitalToday(), config.data?.maxDaysAhead ?? 14)}
            />
            <div>
              <HomeSlotGrid
                doctorId={doctor.id}
                date={picked.date}
                value={picked.time}
                onChange={(time) => pick({ time })}
              />
            </div>
          </DateAndTimes>
        </Step>
      )}

      {doctor && picked.time && (
        <Step icon={ClipboardList} title="Tell the doctor about it">
          <TextAreaField
            label="Symptoms"
            rows={3}
            maxLength={2000}
            value={symptoms}
            onChange={(e) => setSymptoms(e.target.value)}
            placeholder="Fever and weakness for 3 days, unable to travel…"
            error={symptoms && !symptomsOk ? 'Describe the symptoms (at least 3 characters)' : undefined}
            hint="Required, so the doctor can bring what is needed."
          />
          <TextAreaField
            label="Anything else (optional)"
            rows={2}
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            hint="Medicines taken, allergies, how to reach the door…"
          />
        </Step>
      )}

      {doctor && picked.time && quote.data && (
        <Step icon={House} title="Price and policy">
          <PriceLines pricing={quote.data} discountReason={quote.data.discountReason} />
          <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
            <li>Paid online now to confirm. You get a 4-digit code to tell the doctor at the door.</li>
            <li>
              Cancel up to {quote.data.policy.freeCancellationHours} hours before for a full refund; later, a
              late-cancellation fee of {formatCurrency(quote.data.policy.lateCancellationFee)} is kept.
            </li>
            <li>
              If the doctor comes and you're not home, a missed-visit fee of{' '}
              {formatCurrency(quote.data.policy.missedVisitFee)} applies; the rest stays as credit for a new
              time within {quote.data.policy.validityDays} days. Only one fee is ever kept.
            </li>
            <li>
              If we have to miss or move it, you choose a free new time or a full refund, home-visit fee
              included.
            </li>
          </ul>
        </Step>
      )}

      {book.isError && <Alert tone="error">{toApiError(book.error).message}</Alert>}

      <StickyActionBar>
        <div className="min-w-0 flex-1">
          {doctor && picked.time ? (
            <>
              <p className="truncate text-xs text-slate-500">
                {doctor.name} · at home ·{' '}
                {formatDate(picked.date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
                {formatTimeOfDay(picked.time)}
              </p>
              <p className="font-semibold text-slate-900">
                {quote.data ? formatCurrency(quote.data.total) : '…'}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              {!coverage.data?.serviceable
                ? 'Enter the address for the visit'
                : doctor
                  ? 'Pick a time'
                  : 'Pick a doctor to continue'}
            </p>
          )}
        </div>
        <Button disabled={!ready} isLoading={book.isPending} onClick={confirm}>
          <House className="size-4" aria-hidden="true" />
          Continue to pay
        </Button>
      </StickyActionBar>
    </>
  );
}
