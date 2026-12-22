import { Car, Clock, FlaskConical, MapPin, TestTube, Utensils, XCircle } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';

import { Alert, Button, Modal, Panel, SelectField, TextAreaField, TextField } from '@/components/ui';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { formatCurrency } from '@/lib/format';

import {
  newEventId,
  useVisitAction,
  type FailureReason,
  type HomeCollection,
  type IdProofType,
} from '../api';
import { FAILURE_REASON, ID_PROOF } from '../status';

const options = <K extends string>(labels: Record<K, string>) =>
  (Object.entries(labels) as Array<[K, string]>).map(([value, label]) => ({ value, label }));

type SampleCheck = { collected: boolean; labelled: boolean; reason: string };

const collectSchema = z.object({
  identity: z.literal(true, { error: "Confirm the patient's identity was checked" }),
  otp: z.union([
    z.literal(null),
    z.string().regex(/^\d{4}$/, "Enter the 4-digit code from the patient's app"),
  ]),
  prepared: z.boolean({ error: 'Say whether the preparation was followed' }),
  checks: z.record(
    z.string(),
    z.object({ collected: z.boolean(), labelled: z.boolean(), reason: z.string() }).superRefine((c, ctx) => {
      if (c.collected && !c.labelled)
        ctx.addIssue({ code: 'custom', path: ['labelled'], message: 'Confirm the container is labelled' });
      if (!c.collected && c.reason.trim().length < 3)
        ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Say why it was not collected' });
    }),
  ),
});

const failSchema = z
  .object({ reason: z.string().min(1, 'Choose what happened'), note: z.string().trim().max(300) })
  .refine((v) => v.reason !== 'other' || v.note.length >= 3, {
    path: ['note'],
    message: 'Say what happened',
  });

const FieldError = ({ children }: { children?: string }) =>
  children ? <p className="text-sm text-red-600">{children}</p> : null;

/** What the technician reports from the patient's home: identity, preparation, each container, payment. */
function CollectDialog({ b, onClose }: { b: HomeCollection; onClose: () => void }) {
  const visit = useVisitAction();
  const toCollect = b.samples.filter((s) => s.status === 'pending_collection');
  const fasting = Math.max(0, ...b.items.map((i) => i.fastingHours ?? 0));
  const collectPayment = b.paymentStatus === 'unpaid' && b.paymentMode === 'cash_on_collection';
  const [identity, setIdentity] = useState(false);
  const [idProof, setIdProof] = useState<IdProofType | ''>('');
  const [prepared, setPrepared] = useState<boolean | null>(null);
  const [checks, setChecks] = useState<Record<string, SampleCheck>>(() =>
    Object.fromEntries(toCollect.map((s) => [s.id, { collected: true, labelled: false, reason: '' }])),
  );
  const [method, setMethod] = useState<'cash' | 'upi' | 'card' | ''>(collectPayment ? 'cash' : '');
  const [note, setNote] = useState('');
  const [otp, setOtp] = useState('');
  const anyCollected = Object.values(checks).some((c) => c.collected);
  const { errors, validate } = useFieldErrors(collectSchema, {
    identity,
    otp: b.otpRequired ? otp.trim() : null,
    prepared,
    checks,
  });

  return (
    <Modal open onClose={onClose} title="Record sample collection" size="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!validate()) return;
          visit.mutate(
            {
              id: b.id,
              action: 'collect',
              body: {
                clientEventId: newEventId(),
                identityVerified: true,
                ...(idProof && { idProofType: idProof }),
                ...(b.otpRequired && { otp: otp.trim() }),
                preparationFollowed: prepared === true,
                samples: toCollect.map((s) => {
                  const c = checks[s.id]!;
                  return c.collected
                    ? { sampleId: s.id, collected: true, labelled: true }
                    : { sampleId: s.id, collected: false, reason: c.reason.trim() };
                }),
                ...(collectPayment && anyCollected && method && { payment: { method } }),
                ...(note.trim() && { note: note.trim() }),
              },
            },
            { onSuccess: onClose },
          );
        }}
      >
        {visit.isError && <Alert tone="error">{getErrorMessage(visit.error)}</Alert>}

        <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-800">1. Patient identity</legend>
          <p className="text-sm text-slate-600">
            {b.patientDetails.name}, {b.patientDetails.age} y, {b.patientDetails.gender}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={identity}
              onChange={(e) => setIdentity(e.target.checked)}
            />
            The technician checked the patient's name and age against an ID
          </label>
          <FieldError>{errors.identity}</FieldError>
          <SelectField
            label="ID seen (optional)"
            placeholder="Choose"
            value={idProof}
            onChange={(e) => setIdProof(e.target.value as IdProofType)}
            options={options(ID_PROOF)}
          />
          {b.otpRequired && (
            <TextField
              label="Collection code from the patient's app"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={4}
              className="max-w-40 font-mono tracking-[0.3em]"
              hint="The patient sees a 4-digit code on their booking. It confirms the sample was taken from them."
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              error={errors.otp}
            />
          )}
        </fieldset>

        <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-800">2. Preparation</legend>
          {fasting > 0 && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800">
              <Utensils className="size-4" aria-hidden="true" />
              Needs {fasting} hours of fasting
            </p>
          )}
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="prep"
                className="accent-brand-600"
                checked={prepared === true}
                onChange={() => setPrepared(true)}
              />
              Followed
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="prep"
                className="accent-brand-600"
                checked={prepared === false}
                onChange={() => setPrepared(false)}
              />
              Not followed
            </label>
          </div>
          <FieldError>{errors.prepared}</FieldError>
          {prepared === false && fasting > 0 && (
            <p className="text-xs text-red-700">
              Fasting tests can't be collected. Close this and use "Visit unsuccessful → Fasting not
              followed".
            </p>
          )}
        </fieldset>

        <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-800">
            3. Samples (each container labelled with its code)
          </legend>
          {toCollect.map((s) => {
            const c = checks[s.id]!;
            const set = (p: Partial<SampleCheck>) => setChecks({ ...checks, [s.id]: { ...c, ...p } });
            return (
              <div key={s.id} className="space-y-2 rounded-md bg-slate-50 p-2.5">
                <p className="flex items-center gap-2 text-sm">
                  <TestTube className="size-4 text-red-500" aria-hidden="true" />
                  <span className="font-medium">{s.sampleType}</span>
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-xs ring-1 ring-slate-200">
                    {s.sampleCode}
                  </span>
                  <span className="text-xs text-slate-500">{s.tests.join(', ')}</span>
                </p>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name={`c-${s.id}`}
                      className="accent-brand-600"
                      checked={c.collected}
                      onChange={() => set({ collected: true })}
                    />
                    Collected
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name={`c-${s.id}`}
                      className="accent-brand-600"
                      checked={!c.collected}
                      onChange={() => set({ collected: false })}
                    />
                    Not collected
                  </label>
                </div>
                {c.collected ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={c.labelled}
                      onChange={(e) => set({ labelled: e.target.checked })}
                    />
                    Labelled with {s.sampleCode}
                  </label>
                ) : (
                  <input
                    aria-label="Why not collected"
                    placeholder="Why not? (e.g. vein collapsed)"
                    maxLength={200}
                    aria-invalid={errors[`checks.${s.id}.reason`] ? true : undefined}
                    value={c.reason}
                    onChange={(e) => set({ reason: e.target.value })}
                    className="h-9 w-full rounded-md border border-slate-300 px-2 text-sm"
                  />
                )}
                <FieldError>
                  {errors[`checks.${s.id}.labelled`] ?? errors[`checks.${s.id}.reason`]}
                </FieldError>
              </div>
            );
          })}
        </fieldset>

        {collectPayment && anyCollected && (
          <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">
              4. Payment taken: {formatCurrency(b.pricing.total)}
            </legend>
            <SelectField
              label="Paid by"
              value={method}
              onChange={(e) => setMethod(e.target.value as 'cash' | 'upi' | 'card')}
              options={[
                { value: 'cash', label: 'Cash' },
                { value: 'upi', label: 'UPI' },
                { value: 'card', label: 'Card' },
              ]}
            />
          </fieldset>
        )}

        <TextAreaField
          label="Note (optional)"
          rows={2}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={visit.isPending}>
            Save collection
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function FailDialog({ b, onClose }: { b: HomeCollection; onClose: () => void }) {
  const visit = useVisitAction();
  const [reason, setReason] = useState<FailureReason | ''>('');
  const [note, setNote] = useState('');
  const { errors, validate } = useFieldErrors(failSchema, { reason, note });
  return (
    <Modal open onClose={onClose} title="Visit unsuccessful">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!validate() || !reason) return;
          visit.mutate(
            {
              id: b.id,
              action: 'fail',
              body: { clientEventId: newEventId(), reason, ...(note.trim() && { note: note.trim() }) },
            },
            { onSuccess: onClose },
          );
        }}
      >
        {visit.isError && <Alert tone="error">{getErrorMessage(visit.error)}</Alert>}
        <SelectField
          label="What happened?"
          placeholder="Choose"
          value={reason}
          onChange={(e) => setReason(e.target.value as FailureReason)}
          error={errors.reason}
          options={options(FAILURE_REASON)}
        />
        <TextAreaField
          label={reason === 'other' ? 'Details' : 'Details (optional)'}
          rows={2}
          error={errors.note}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="text-xs text-slate-500">
          The patient is told and can pick a new time; you can also reschedule it here.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button type="submit" variant="danger" isLoading={visit.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DelayDialog({ b, onClose }: { b: HomeCollection; onClose: () => void }) {
  const visit = useVisitAction();
  const [minutes, setMinutes] = useState(15);
  const [note, setNote] = useState('');
  return (
    <Modal open onClose={onClose} title="Technician running late">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          visit.mutate(
            {
              id: b.id,
              action: 'delay',
              body: {
                clientEventId: newEventId(),
                etaMinutes: minutes,
                ...(note.trim() && { note: note.trim() }),
              },
            },
            { onSuccess: onClose },
          );
        }}
      >
        {visit.isError && <Alert tone="error">{getErrorMessage(visit.error)}</Alert>}
        <div className="flex flex-wrap gap-2">
          {[10, 15, 30, 45, 60].map((m) => (
            <Button
              key={m}
              size="sm"
              variant={minutes === m ? 'primary' : 'secondary'}
              onClick={() => setMinutes(m)}
            >
              {m} min
            </Button>
          ))}
        </div>
        <TextAreaField
          label="Message to the patient (optional)"
          rows={2}
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Back
          </Button>
          <Button type="submit" isLoading={visit.isPending}>
            Tell the patient
          </Button>
        </div>
      </form>
    </Modal>
  );
}

const ACTIVE = ['assigned', 'on_the_way', 'reached', 'collected', 'partially_collected'];

/**
 * Admin: the home visit, step by step, as the assigned technician reports it (by phone or in
 * person). Each step updates the patient's tracker and notifies them.
 */
export function VisitPanel({ booking: b }: { booking: HomeCollection }) {
  const visit = useVisitAction();
  const [dialog, setDialog] = useState<'collect' | 'fail' | 'delay' | null>(null);
  if (!ACTIVE.includes(b.status)) return null;
  const step = (action: 'on_the_way' | 'reached') =>
    visit.mutate({ id: b.id, action: 'status', body: { status: action, clientEventId: newEventId() } });

  return (
    <Panel title="Visit progress">
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Update this as {b.technician?.name ?? 'the technician'} reports in. The patient sees each step.
        </p>
        {visit.isError && <Alert tone="error">{getErrorMessage(visit.error)}</Alert>}
        <div className="flex flex-wrap gap-2">
          {b.status === 'assigned' && (
            <Button isLoading={visit.isPending} onClick={() => step('on_the_way')}>
              <Car className="size-4" aria-hidden="true" />
              On the way
            </Button>
          )}
          {(b.status === 'assigned' || b.status === 'on_the_way') && (
            <>
              {b.status === 'on_the_way' && (
                <Button isLoading={visit.isPending} onClick={() => step('reached')}>
                  <MapPin className="size-4" aria-hidden="true" />
                  Reached
                </Button>
              )}
              <Button variant="secondary" onClick={() => setDialog('delay')}>
                <Clock className="size-4" aria-hidden="true" />
                Running late
              </Button>
            </>
          )}
          {(b.status === 'reached' || b.status === 'on_the_way') && (
            <Button onClick={() => setDialog('collect')}>
              <TestTube className="size-4" aria-hidden="true" />
              Samples collected…
            </Button>
          )}
          {['assigned', 'on_the_way', 'reached'].includes(b.status) && (
            <Button
              variant="ghost"
              className="text-red-700 hover:bg-red-50"
              onClick={() => setDialog('fail')}
            >
              <XCircle className="size-4" aria-hidden="true" />
              Visit unsuccessful…
            </Button>
          )}
          {(b.status === 'collected' || b.status === 'partially_collected') && (
            <Button
              isLoading={visit.isPending}
              onClick={() =>
                visit.mutate({ id: b.id, action: 'handover', body: { clientEventId: newEventId() } })
              }
            >
              <FlaskConical className="size-4" aria-hidden="true" />
              Samples received at lab
            </Button>
          )}
        </div>
      </div>
      {dialog === 'collect' && <CollectDialog b={b} onClose={() => setDialog(null)} />}
      {dialog === 'fail' && <FailDialog b={b} onClose={() => setDialog(null)} />}
      {dialog === 'delay' && <DelayDialog b={b} onClose={() => setDialog(null)} />}
    </Panel>
  );
}
