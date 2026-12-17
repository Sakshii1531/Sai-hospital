import {
  ArrowLeft,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Droplet,
  House,
  MapPin,
  Plus,
  Utensils,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';

import { SearchInput } from '@/components/data';
import {
  Alert,
  BirthDateField,
  Button,
  PageHeader,
  SelectField,
  Spinner,
  TextAreaField,
  TextField,
} from '@/components/ui';
import { useAuth } from '@/features/auth';
import { formatTurnaround, useDiagnosticTests } from '@/features/diagnostics';
import { ForWhomPicker, useFamily } from '@/features/family';
import { familyNotCovered, useActiveMembership } from '@/features/memberships';
import { payPath, usePaymentConfig } from '@/features/payments';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency, formatDate, formatTimeOfDay } from '@/lib/format';
import { birthDate, personName, phoneNumber, pincodeText, titleText } from '@/lib/schemas';
import type { DiagnosticTest } from '@/types/api';

import {
  newEventId,
  useAddresses,
  useCreateHomeCollection,
  useHomeCollectionConfig,
  useQuote,
  useServiceability,
  type AddressInput,
} from '../api';
import { PriceBreakdown } from '../components/parts';
import { SlotPicker } from '../components/SlotPicker';
import { addressText } from '../status';

const STEPS = ['Tests', 'Patient', 'Address', 'Preparation', 'Date & time', 'Review & pay'] as const;

const GENDERS = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
];

const MAX_TESTS = 30;

const detailsSchema = z.object({
  name: personName,
  phone: phoneNumber,
  gender: z.enum(['male', 'female', 'other'], 'Choose the gender'),
  dateOfBirth: birthDate,
});

const addressSchema = z.object({
  pincode: pincodeText,
  label: z.string().trim().min(1, 'Give this address a name').max(30),
  houseNo: z.string().trim().min(1, 'Enter the house or flat number').max(60),
  street: z.string().trim().min(1, 'Enter the street').max(120),
  locality: titleText(2, 80),
  city: titleText(2, 60),
  landmark: z.string().trim().max(120).optional(),
});

/** Why "Continue" is off, for the steps without fields of their own. */
const STEP_HINTS: Partial<Record<number, string>> = {
  0: `Choose 1 to ${MAX_TESTS} tests to continue`,
  3: 'Tick the box to confirm you have read the instructions',
  4: 'Pick a date and time to continue',
  5: 'Choose how to pay',
};

const EMPTY_ADDRESS: AddressInput = {
  label: 'Home',
  houseNo: '',
  street: '',
  locality: '',
  city: '',
  pincode: '',
  landmark: '',
};

type Details = { name: string; phone: string; gender: '' | 'male' | 'female' | 'other'; dateOfBirth: string };

/** Patient: book a home sample collection, step by step. */
export function BookHomeCollectionPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const config = useHomeCollectionConfig();
  const paymentConfig = usePaymentConfig();
  const family = useFamily();
  const addresses = useAddresses();
  const create = useCreateHomeCollection();
  // One key per booking attempt: a double tap or a retried request can't book twice.
  const idempotencyKey = useRef(newEventId());

  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<string[]>(
    () => params.get('tests')?.split(',').filter(Boolean) ?? [],
  );
  const [picked, setPicked] = useState<Record<string, DiagnosticTest>>({});
  const [search, setSearch] = useState('');
  const [memberId, setMemberId] = useState('');
  const [details, setDetails] = useState<Details | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [newAddress, setNewAddress] = useState<AddressInput>(EMPTY_ADDRESS);
  const [saveAddress, setSaveAddress] = useState(true);
  const [acknowledged, setAcknowledged] = useState(false);
  const [slot, setSlot] = useState({ date: '', slotStart: '' });
  const [paymentMode, setPaymentMode] = useState<'online' | 'cash_on_collection' | ''>('');
  const [notes, setNotes] = useState('');

  const tests = useDiagnosticTests({
    page: 1,
    limit: 100,
    isActive: 'true',
    homeCollection: 'true',
    search: search || undefined,
  });

  // Default address: the saved default, else the first one, else a new one.
  const savedList = addresses.data ?? [];
  const chosenAddressId = addressId ?? savedList.find((a) => a.isDefault)?.id ?? savedList[0]?.id ?? 'new';
  const saved = savedList.find((a) => a.id === chosenAddressId);
  const address = saved ?? newAddress;
  const pincode = address.pincode;
  const area = useServiceability(saved ? '' : newAddress.pincode);
  const serviceable = saved ? saved.serviceable : area.data?.serviceable;

  const quote = useQuote(
    { testIds: selected, pincode, ...(memberId && { familyMemberId: memberId }) },
    step >= 3 && Boolean(serviceable),
  );

  // Patient details default to the account holder's or the family member's profile.
  const member = family.data?.find((m) => m.id === memberId);
  const membership = useActiveMembership();
  const notCovered = memberId ? familyNotCovered(membership, 'tests') : undefined;
  const profile: Details = member
    ? {
        name: member.name,
        phone: member.phone ?? user?.phone ?? '',
        gender: member.gender ?? '',
        dateOfBirth: member.dateOfBirth ?? '',
      }
    : {
        name: user?.name ?? '',
        phone: user?.phone ?? '',
        gender: user?.gender ?? '',
        dateOfBirth: user?.dateOfBirth?.slice(0, 10) ?? '',
      };
  const d = details ?? profile;
  const setDetail = (patch: Partial<Details>) => setDetails({ ...d, ...patch });

  const paymentOptions = useMemo(() => {
    const c = config.data;
    const options: Array<{ value: 'online' | 'cash_on_collection'; label: string; hint: string }> = [];
    if (c?.allowOnlinePayment && paymentConfig.data?.onlineEnabled)
      options.push({ value: 'online', label: 'Pay online now', hint: 'UPI, cards, net banking or wallets' });
    if (c?.allowCashOnCollection)
      options.push({
        value: 'cash_on_collection',
        label: 'Pay on collection',
        hint: 'Cash, UPI or card to the technician',
      });
    return options;
  }, [config.data, paymentConfig.data]);
  const mode = paymentMode || paymentOptions[0]?.value || '';

  const detailsForm = useFieldErrors(detailsSchema, d);
  const addressForm = useFieldErrors(addressSchema, newAddress);
  const canContinue = [
    selected.length > 0 && selected.length <= MAX_TESTS,
    // Steps with fields: "Continue" stays on and shows what is missing.
    true,
    saved ? saved.serviceable : serviceable !== false,
    acknowledged && quote.isSuccess,
    Boolean(slot.date && slot.slotStart),
    Boolean(mode),
  ][step];

  if (config.data && !config.data.enabled) {
    return (
      <div className="space-y-4">
        <PageHeader title="Home sample collection" />
        <Alert tone="info">
          Home sample collection is paused for now. Please visit the lab, or check back later.
        </Alert>
      </div>
    );
  }

  const toggle = (t: DiagnosticTest) => {
    setPicked((p) => ({ ...p, [t.id]: t }));
    setSelected((list) => (list.includes(t.id) ? list.filter((id) => id !== t.id) : [...list, t.id]));
  };

  const next = () => {
    if (step === 1 && !detailsForm.validate()) return;
    if (step === 2 && !saved && (!addressForm.validate() || !serviceable)) return;
    setStep(step + 1);
  };

  const submit = () => {
    if (!mode || !slot.slotStart) return;
    create.mutate(
      {
        idempotencyKey: idempotencyKey.current,
        testIds: selected,
        ...(memberId && { familyMemberId: memberId }),
        patientDetails: {
          name: d.name.trim(),
          phone: d.phone.trim(),
          gender: d.gender as 'male' | 'female' | 'other',
          dateOfBirth: d.dateOfBirth,
        },
        ...(saved
          ? { addressId: saved.id }
          : {
              address: {
                ...newAddress,
                landmark: newAddress.landmark?.trim() || undefined,
                state: newAddress.state?.trim() || undefined,
              },
              saveAddress,
            }),
        date: slot.date,
        slotStart: slot.slotStart,
        paymentMode: mode,
        preparationAcknowledged: true,
        ...(notes.trim() && { notes: notes.trim() }),
      },
      {
        onSuccess: (b) => {
          if (b.status === 'pending_payment') void navigate(payPath('home_collection', b.id));
          else void navigate(`/my-home-collections/${b.id}`, { state: { booked: true } });
        },
        // A refused booking (e.g. the place was just taken) needs a new key for the next try.
        onError: () => {
          idempotencyKey.current = newEventId();
        },
      },
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        title="Book home sample collection"
        description="A trained technician collects your sample at home. Reports arrive in your account."
      />

      <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li
            key={label}
            aria-current={i === step ? 'step' : undefined}
            className={cn(
              'flex items-center gap-1.5',
              i === step ? 'font-semibold text-brand-700' : i < step ? 'text-slate-700' : 'text-slate-400',
            )}
          >
            <span
              className={cn(
                'flex size-5 items-center justify-center rounded-full text-[11px]',
                i <= step ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-500',
              )}
            >
              {i + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        {step === 0 && (
          <>
            <h2 className="font-semibold text-slate-900">Choose your tests</h2>
            <p className="text-sm text-slate-500">Only tests that can be collected at home are listed.</p>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search tests (CBC, thyroid, lipid…)"
            />
            <div className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              {tests.isPending ? (
                <div className="p-4">
                  <Spinner className="size-5 text-brand-600" />
                </div>
              ) : tests.data?.items.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">No home-collection tests match.</p>
              ) : (
                tests.data?.items.map((t) => {
                  const checked = selected.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={cn('flex cursor-pointer gap-3 px-4 py-3 text-sm', checked && 'bg-brand-50')}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 accent-brand-600"
                        checked={checked}
                        onChange={() => toggle(t)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex justify-between gap-3">
                          <span className="font-medium text-slate-900">
                            {t.name}
                            {t.isPackage && (
                            <span className="ml-1.5 rounded-full bg-violet-100 px-1.5 py-px text-[11px] font-semibold text-violet-700">
                              Package · {t.includes?.length ?? 0} tests
                            </span>
                      )}
                          </span>
                          <span className="font-semibold tabular-nums">{formatCurrency(t.price)}</span>
                        </span>
                        {t.includes && (
                          <span className="mt-0.5 block text-xs text-slate-600">
                            Includes: {t.includes.map((i) => i.name).join(', ')}
                          </span>
                        )}
                        {t.description && (
                          <span className="mt-0.5 block text-xs text-slate-500">{t.description}</span>
                        )}
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                          {t.sampleType && (
                            <span className="inline-flex items-center gap-1">
                              <Droplet className="size-3 text-red-500" aria-hidden="true" />
                              {t.sampleType}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3" aria-hidden="true" />
                            Report in {formatTurnaround(t.turnaroundHours)}
                          </span>
                          {t.fastingHours ? (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <Utensils className="size-3" aria-hidden="true" />
                              {t.fastingHours} h fasting
                            </span>
                          ) : null}
                        </span>
                        {t.preparation && (
                          <span className="mt-1 block text-xs text-amber-800">{t.preparation}</span>
                        )}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
            <p className="text-sm text-slate-600">
              {selected.length} test{selected.length === 1 ? '' : 's'} selected
              {selected.length > 0 && Object.keys(picked).length > 0 && (
                <>
                  {' · '}
                  {formatCurrency(selected.reduce((sum, id) => sum + (picked[id]?.price ?? 0), 0))} before
                  charges
                </>
              )}
            </p>
          </>
        )}

        {step === 1 && (
          <>
            <ForWhomPicker
              value={memberId}
              onChange={(id) => {
                setMemberId(id);
                setDetails(null);
              }}
              noun="collection"
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextField
                label="Patient name"
                maxLength={100}
                error={detailsForm.errors.name}
                value={d.name}
                onChange={(e) => setDetail({ name: e.target.value })}
              />
              <TextField
                label="Phone"
                type="tel"
                maxLength={20}
                error={detailsForm.errors.phone}
                value={d.phone}
                onChange={(e) => setDetail({ phone: e.target.value })}
                hint="The technician calls this number"
              />
              <SelectField
                label="Gender"
                placeholder="Choose"
                value={d.gender}
                onChange={(e) => setDetail({ gender: e.target.value as Details['gender'] })}
                options={GENDERS}
                error={detailsForm.errors.gender}
              />
              <BirthDateField
                label="Date of birth"
                error={detailsForm.errors.dateOfBirth}
                value={d.dateOfBirth}
                onChange={(dateOfBirth) => setDetail({ dateOfBirth })}
              />
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="font-semibold text-slate-900">Where should we collect?</h2>
            <div className="space-y-2" role="radiogroup" aria-label="Address">
              {savedList.map((a) => (
                <label
                  key={a.id}
                  className={cn(
                    'flex cursor-pointer gap-3 rounded-lg border p-3 text-sm',
                    chosenAddressId === a.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200',
                  )}
                >
                  <input
                    type="radio"
                    name="address"
                    className="mt-0.5 accent-brand-600"
                    checked={chosenAddressId === a.id}
                    onChange={() => setAddressId(a.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-slate-900">{a.label}</span>
                    <span className="block text-slate-600">{addressText(a)}</span>
                    {!a.serviceable && (
                      <span className="mt-1 flex items-center gap-1 text-xs text-red-700">
                        <CircleAlert className="size-3.5" aria-hidden="true" />
                        We don't collect from this PIN code yet
                      </span>
                    )}
                  </span>
                </label>
              ))}
              <label
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm',
                  chosenAddressId === 'new' ? 'border-brand-600 bg-brand-50' : 'border-slate-200',
                )}
              >
                <input
                  type="radio"
                  name="address"
                  className="accent-brand-600"
                  checked={chosenAddressId === 'new'}
                  onChange={() => setAddressId('new')}
                />
                <Plus className="size-4 text-slate-500" aria-hidden="true" />A new address
              </label>
            </div>

            {chosenAddressId === 'new' && (
              <div className="space-y-4 rounded-lg border border-slate-200 p-3 sm:p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <TextField
                    label="PIN code"
                    inputMode="numeric"
                    maxLength={6}
                    value={newAddress.pincode}
                    onChange={(e) =>
                      setNewAddress({ ...newAddress, pincode: e.target.value.replace(/\D/g, '') })
                    }
                    error={
                      addressForm.errors.pincode ??
                      (area.data && !area.data.serviceable
                        ? (area.data.message ?? 'We do not collect from this PIN code yet')
                        : area.isError
                          ? getErrorMessage(area.error)
                          : undefined)
                    }
                    hint={
                      area.data?.serviceable
                        ? `We collect in ${area.data.area}, ${area.data.city}`
                        : 'We check if we collect there'
                    }
                  />
                  <TextField
                    label="Save as"
                    error={addressForm.errors.label}
                    value={newAddress.label}
                    maxLength={30}
                    onChange={(e) => setNewAddress({ ...newAddress, label: e.target.value })}
                    hint="Home, Office, Parents…"
                  />
                  <TextField
                    label="House / flat no."
                    maxLength={60}
                    error={addressForm.errors.houseNo}
                    value={newAddress.houseNo}
                    onChange={(e) => setNewAddress({ ...newAddress, houseNo: e.target.value })}
                  />
                  <TextField
                    label="Street"
                    maxLength={120}
                    error={addressForm.errors.street}
                    value={newAddress.street}
                    onChange={(e) => setNewAddress({ ...newAddress, street: e.target.value })}
                  />
                  <TextField
                    label="Locality / area"
                    maxLength={80}
                    error={addressForm.errors.locality}
                    value={newAddress.locality}
                    onChange={(e) => setNewAddress({ ...newAddress, locality: e.target.value })}
                  />
                  <TextField
                    label="City"
                    maxLength={60}
                    error={addressForm.errors.city}
                    value={newAddress.city}
                    onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                  />
                  <TextField
                    label="Landmark (optional)"
                    maxLength={120}
                    error={addressForm.errors.landmark}
                    value={newAddress.landmark ?? ''}
                    onChange={(e) => setNewAddress({ ...newAddress, landmark: e.target.value })}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-600"
                    checked={saveAddress}
                    onChange={(e) => setSaveAddress(e.target.checked)}
                  />
                  Save this address for next time
                </label>
              </div>
            )}
            {config.data?.cities.length ? (
              <p className="text-xs text-slate-500">
                We currently collect in {config.data.cities.join(', ')}.
              </p>
            ) : null}
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="font-semibold text-slate-900">Before the technician arrives</h2>
            {quote.isPending ? (
              <Spinner className="size-5 text-brand-600" />
            ) : quote.isError ? (
              <Alert tone="error">{getErrorMessage(quote.error)}</Alert>
            ) : (
              quote.data && (
                <div className="space-y-3">
                  {quote.data.fastingHours > 0 && (
                    <Alert tone="info" title={`Fast for ${quote.data.fastingHours} hours`}>
                      Nothing to eat or drink except plain water for {quote.data.fastingHours} hours before
                      your collection time. Pick an early morning slot to make this easier.
                    </Alert>
                  )}
                  {quote.data.preparation.length > 0 && (
                    <ul className="space-y-1.5 text-sm">
                      {quote.data.preparation.map((p) => (
                        <li key={p.test} className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                          <span className="font-semibold">{p.test}: </span>
                          {p.instruction}
                        </li>
                      ))}
                    </ul>
                  )}
                  <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                    {quote.data.generalInstructions.map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                  <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-brand-600"
                      checked={acknowledged}
                      onChange={(e) => setAcknowledged(e.target.checked)}
                    />
                    I have read these instructions and will follow them. I understand the sample may not be
                    taken if they are not followed.
                  </label>
                </div>
              )
            )}
          </>
        )}

        {step === 4 && (
          <>
            <h2 className="font-semibold text-slate-900">Pick a collection time</h2>
            {(quote.data?.fastingHours ?? 0) > 0 && (
              <p className="text-sm text-amber-800">Fasting tests: morning times are best.</p>
            )}
            <SlotPicker
              pincode={pincode}
              days={config.data?.maxDaysAhead ?? 14}
              date={slot.date}
              slotStart={slot.slotStart}
              onChange={setSlot}
            />
          </>
        )}

        {step === 5 && quote.data && (
          <>
            <h2 className="font-semibold text-slate-900">Review your booking</h2>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Patient</dt>
                <dd className="font-medium text-slate-900">
                  {d.name} · {d.phone}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">When</dt>
                <dd className="font-medium text-slate-900">
                  {formatDate(slot.date, { weekday: 'short', day: 'numeric', month: 'short' })},{' '}
                  {formatTimeOfDay(slot.slotStart)} onwards
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Address</dt>
                <dd className="flex items-start gap-1.5 font-medium text-slate-900">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                  {addressText(address)}
                </dd>
              </div>
            </dl>
            <PriceBreakdown items={quote.data.items} pricing={quote.data.pricing} />
            {notCovered && <p className="text-sm text-amber-800">{notCovered}</p>}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-700">How would you like to pay?</legend>
              {paymentOptions.length === 0 && (
                <Alert tone="error">No payment method is available right now. Please try later.</Alert>
              )}
              {paymentOptions.map((o) => (
                <label
                  key={o.value}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm',
                    mode === o.value ? 'border-brand-600 bg-brand-50' : 'border-slate-200',
                  )}
                >
                  <input
                    type="radio"
                    name="payment"
                    className="mt-0.5 accent-brand-600"
                    checked={mode === o.value}
                    onChange={() => setPaymentMode(o.value)}
                  />
                  <span>
                    <span className="font-medium text-slate-900">{o.label}</span>
                    <span className="block text-xs text-slate-500">{o.hint}</span>
                  </span>
                </label>
              ))}
              {mode === 'online' && config.data && (
                <p className="text-xs text-slate-500">
                  Your time is held for {config.data.paymentHoldMinutes} minutes while you pay.
                </p>
              )}
            </fieldset>

            <TextAreaField
              label="Notes for the technician (optional)"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Gate code, floor, best number to call…"
            />

            {config.data && (
              <p className="text-xs text-slate-500">
                Free cancellation up to {config.data.freeCancellationHours} hours before the visit
                {config.data.lateCancellationFeePercent > 0 &&
                  `; later cancellations keep ${config.data.lateCancellationFeePercent}% as a fee`}
                . Reschedule up to {config.data.rescheduleCutoffHours} hours before.
                {config.data.refundPolicyText && ` ${config.data.refundPolicyText}`}
              </p>
            )}
            {create.isError && <Alert tone="error">{getErrorMessage(create.error)}</Alert>}
          </>
        )}
      </section>

      {!canContinue && STEP_HINTS[step] && (
        <p className="text-right text-sm text-slate-500">{STEP_HINTS[step]}</p>
      )}
      <div className="flex items-center justify-between gap-2">
        {step > 0 ? (
          <Button variant="secondary" onClick={() => setStep(step - 1)}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => void navigate(-1)}>
            Cancel
          </Button>
        )}
        {step < STEPS.length - 1 ? (
          <Button disabled={!canContinue} isLoading={step === 2 && !saved && area.isFetching} onClick={next}>
            Continue
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <Button disabled={!canContinue || !quote.data} isLoading={create.isPending} onClick={submit}>
            {mode === 'online' ? (
              <>Continue to payment</>
            ) : (
              <>
                <CircleCheck className="size-4" aria-hidden="true" />
                Confirm booking
              </>
            )}
          </Button>
        )}
      </div>
      {step === 0 && (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <House className="size-3.5" aria-hidden="true" />
          Prefer to come in?{' '}
          <Link className="font-medium text-brand-700" to="/order-tests">
            Book a lab visit instead
          </Link>
          .
        </p>
      )}
    </div>
  );
}
