import { Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';

import { QueryState } from '@/components/feedback';
import { Alert, Button, PageHeader, Panel, Switch, TextAreaField } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { getErrorMessage } from '@/lib/api-error';
import { WEEKDAYS } from '@/lib/format';

import { useHomeCollectionSettings, useUpdateHcSettings, type HomeCollectionSettings } from '../../api';
import { activityLabel } from '../../status';

const input = 'h-9 rounded-md border border-slate-300 bg-white px-2 text-sm';

function NumberField({
  label,
  value,
  onChange,
  hint,
  min = 0,
  max,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  hint?: string;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium text-slate-700">{label}</span>
      <input
        type="number"
        className={`${input} w-full`}
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

const Grid = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
);

function SettingsForm({ initial }: { initial: HomeCollectionSettings }) {
  const save = useUpdateHcSettings();
  const branches = useBranchOptions();
  const [s, setS] = useState(initial);
  const [notice, setNotice] = useState<string>();
  const patch = (p: Partial<HomeCollectionSettings>) => setS((x) => ({ ...x, ...p }));

  const submit = () => {
    setNotice(undefined);
    save.mutate(
      {
        enabled: s.enabled,
        areas: s.areas.map(({ branchName: _ignored, ...a }) => a),
        collectionCharge: s.collectionCharge,
        freeCollectionAbove: s.freeCollectionAbove,
        taxPercent: s.taxPercent,
        slots: s.slots,
        slotCapacity: s.slotCapacity,
        workingDays: s.workingDays,
        holidays: s.holidays,
        maxDaysAhead: s.maxDaysAhead,
        minLeadMinutes: s.minLeadMinutes,
        paymentHoldMinutes: s.paymentHoldMinutes,
        allowOnlinePayment: s.allowOnlinePayment,
        allowCashOnCollection: s.allowCashOnCollection,
        freeCancellationHours: s.freeCancellationHours,
        lateCancellationFeePercent: s.lateCancellationFeePercent,
        rescheduleCutoffHours: s.rescheduleCutoffHours,
        maxReschedules: s.maxReschedules,
        refundPolicyText: s.refundPolicyText ?? '',
        channels: s.channels,
        templates: s.templates.map(({ event, title, body }) => ({ event, title, body })),
      },
      {
        onSuccess: (r) => {
          setS(r.settings);
          setNotice(
            r.bookingsNeedingReschedule
              ? `Saved. ${r.bookingsNeedingReschedule} booking${r.bookingsNeedingReschedule === 1 ? ' falls' : 's fall'} on a new holiday: the patients were asked to pick a new time.`
              : 'Saved.',
          );
        },
      },
    );
  };

  return (
    <div className="space-y-4">
      {save.isError && <Alert tone="error">{getErrorMessage(save.error)}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <Panel title="Service">
        <Switch checked={s.enabled} onChange={(enabled) => patch({ enabled })} label="Take home collection bookings" />
      </Panel>

      <Panel
        title="Serviceable areas"
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              patch({
                areas: [
                  ...s.areas,
                  { pincode: '', area: '', city: '', branchId: branches[0]?.value ?? '', branchName: '', extraCharge: 0, isActive: true },
                ],
              })
            }
          >
            <Plus className="size-4" aria-hidden="true" />
            Add PIN code
          </Button>
        }
      >
        {s.areas.length === 0 ? (
          <p className="text-sm text-slate-500">No areas yet: patients can't book until you add the PIN codes you serve.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1 font-medium">PIN code</th>
                  <th className="py-1 font-medium">Area</th>
                  <th className="py-1 font-medium">City</th>
                  <th className="py-1 font-medium">Branch (lab)</th>
                  <th className="py-1 font-medium">Extra charge ₹</th>
                  <th className="py-1 font-medium">Active</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {s.areas.map((a, i) => {
                  const set = (p: Partial<typeof a>) => patch({ areas: s.areas.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                  return (
                    <tr key={i}>
                      <td className="py-1 pr-2">
                        <input aria-label="PIN code" className={`${input} w-24`} maxLength={6} value={a.pincode} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, '') })} />
                      </td>
                      <td className="py-1 pr-2">
                        <input aria-label="Area" className={`${input} w-full`} value={a.area} onChange={(e) => set({ area: e.target.value })} />
                      </td>
                      <td className="py-1 pr-2">
                        <input aria-label="City" className={`${input} w-full`} value={a.city} onChange={(e) => set({ city: e.target.value })} />
                      </td>
                      <td className="py-1 pr-2">
                        <select aria-label="Branch" className={`${input} w-full`} value={a.branchId} onChange={(e) => set({ branchId: e.target.value })}>
                          <option value="">Choose</option>
                          {branches.map((b) => (
                            <option key={b.value} value={b.value}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1 pr-2">
                        <input aria-label="Extra charge" type="number" min={0} className={`${input} w-24`} value={a.extraCharge} onChange={(e) => set({ extraCharge: e.target.valueAsNumber || 0 })} />
                      </td>
                      <td className="py-1 pr-2">
                        <input aria-label="Active" type="checkbox" className="size-4 accent-brand-600" checked={a.isActive} onChange={(e) => set({ isActive: e.target.checked })} />
                      </td>
                      <td className="py-1">
                        <Button size="sm" variant="ghost" aria-label="Remove area" onClick={() => patch({ areas: s.areas.filter((_, j) => j !== i) })}>
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Charges">
        <Grid>
          <NumberField label="Home collection charge (₹)" value={s.collectionCharge} onChange={(collectionCharge) => patch({ collectionCharge })} />
          <NumberField
            label="Free collection above (₹)"
            value={s.freeCollectionAbove}
            onChange={(freeCollectionAbove) => patch({ freeCollectionAbove })}
            hint="Tests total at or above this: no visit charge. 0 = never free."
          />
          <NumberField label="Tax (%)" value={s.taxPercent} max={28} onChange={(taxPercent) => patch({ taxPercent })} />
        </Grid>
      </Panel>

      <Panel title="Collection times">
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Time windows</p>
            {s.slots.map((slot, i) => (
              <div key={i} className="flex items-center gap-2 text-sm">
                <input type="time" aria-label="Start" className={input} value={slot.start} onChange={(e) => patch({ slots: s.slots.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} />
                <span className="text-slate-500">to</span>
                <input type="time" aria-label="End" className={input} value={slot.end} onChange={(e) => patch({ slots: s.slots.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} />
                <Button size="sm" variant="ghost" aria-label="Remove window" onClick={() => patch({ slots: s.slots.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const last = s.slots.at(-1);
                const h = last ? Number(last.end.slice(0, 2)) : 7;
                const pad = (n: number) => `${String(Math.min(n, 23)).padStart(2, '0')}:00`;
                patch({ slots: [...s.slots, { start: pad(h), end: pad(h + 1) }] });
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add window
            </Button>
          </div>
          <Grid>
            <NumberField
              label="Bookings per window"
              min={1}
              value={s.slotCapacity}
              onChange={(slotCapacity) => patch({ slotCapacity })}
              hint="Per branch. Never more than the technicians on duty then."
            />
            <NumberField label="Book up to (days ahead)" min={1} value={s.maxDaysAhead} onChange={(maxDaysAhead) => patch({ maxDaysAhead })} />
            <NumberField
              label="Minimum notice (minutes)"
              value={s.minLeadMinutes}
              onChange={(minLeadMinutes) => patch({ minLeadMinutes })}
              hint="How soon before a window it can still be booked"
            />
          </Grid>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-slate-700">Working days</legend>
            <div className="flex flex-wrap gap-3 text-sm">
              {WEEKDAYS.map((label, day) => (
                <label key={label} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-600"
                    checked={s.workingDays.includes(day)}
                    onChange={(e) =>
                      patch({
                        workingDays: e.target.checked
                          ? [...s.workingDays, day].sort()
                          : s.workingDays.filter((d) => d !== day),
                      })
                    }
                  />
                  {label.slice(0, 3)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Holidays</p>
            <p className="text-xs text-slate-500">Bookings already on a new holiday are moved to "Needs a new time" and the patients are told.</p>
            {s.holidays.map((h, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="date" aria-label="Holiday date" className={input} value={h.date} onChange={(e) => patch({ holidays: s.holidays.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} />
                <input aria-label="Holiday name" placeholder="Reason, e.g. Diwali" className={`${input} flex-1`} value={h.reason} onChange={(e) => patch({ holidays: s.holidays.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)) })} />
                <Button size="sm" variant="ghost" aria-label="Remove holiday" onClick={() => patch({ holidays: s.holidays.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button size="sm" variant="secondary" onClick={() => patch({ holidays: [...s.holidays, { date: '', reason: '' }] })}>
              <Plus className="size-4" aria-hidden="true" />
              Add holiday
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Payment">
        <div className="space-y-3">
          <Switch checked={s.allowOnlinePayment} onChange={(allowOnlinePayment) => patch({ allowOnlinePayment })} label="Online payment (UPI, cards, net banking)" />
          <Switch checked={s.allowCashOnCollection} onChange={(allowCashOnCollection) => patch({ allowCashOnCollection })} label="Pay on collection (cash / UPI / card to the technician)" />
          <Grid>
            <NumberField
              label="Hold unpaid online bookings (minutes)"
              min={5}
              value={s.paymentHoldMinutes}
              onChange={(paymentHoldMinutes) => patch({ paymentHoldMinutes })}
              hint="After this the place is released"
            />
          </Grid>
        </div>
      </Panel>

      <Panel title="Cancellation, rescheduling & refunds">
        <div className="space-y-4">
          <Grid>
            <NumberField label="Free cancellation until (hours before)" value={s.freeCancellationHours} onChange={(freeCancellationHours) => patch({ freeCancellationHours })} />
            <NumberField label="Late cancellation fee (%)" max={100} value={s.lateCancellationFeePercent} onChange={(lateCancellationFeePercent) => patch({ lateCancellationFeePercent })} />
            <NumberField label="Reschedule until (hours before)" value={s.rescheduleCutoffHours} onChange={(rescheduleCutoffHours) => patch({ rescheduleCutoffHours })} />
            <NumberField label="Reschedules allowed" value={s.maxReschedules} onChange={(maxReschedules) => patch({ maxReschedules })} />
          </Grid>
          <TextAreaField
            label="Refund policy shown to patients (optional)"
            rows={2}
            maxLength={1000}
            value={s.refundPolicyText ?? ''}
            onChange={(e) => patch({ refundPolicyText: e.target.value })}
          />
        </div>
      </Panel>

      <Panel title="Notifications">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Messages always appear in the app. Also send them by:
          </p>
          <div className="flex flex-wrap gap-5">
            {(['email', 'sms', 'whatsapp'] as const).map((c) => (
              <Switch
                key={c}
                checked={s.channels[c]}
                onChange={(on) => patch({ channels: { ...s.channels, [c]: on } })}
                label={c === 'sms' ? 'SMS' : c === 'whatsapp' ? 'WhatsApp' : 'Email'}
              />
            ))}
          </div>
          <p className="text-xs text-slate-500">
            SMS and WhatsApp need a provider to be set up on the server; until then those messages are logged as skipped.
            Variables you can use: {s.templateVariables.map((v) => `{{${v}}}`).join(', ')}
          </p>
          <div className="space-y-3">
            {s.templates.map((t, i) => {
              const set = (p: Partial<typeof t>) => patch({ templates: s.templates.map((x, j) => (j === i ? { ...x, ...p, isDefault: false } : x)) });
              return (
                <details key={t.event} className="rounded-lg border border-slate-200 p-3">
                  <summary className="cursor-pointer text-sm font-medium text-slate-800">
                    {activityLabel(t.event)}
                    {!t.isDefault && <span className="ml-2 text-xs font-normal text-brand-700">customised</span>}
                  </summary>
                  <div className="mt-3 space-y-2">
                    <input aria-label="Title" className={`${input} w-full`} value={t.title} onChange={(e) => set({ title: e.target.value })} />
                    <textarea aria-label="Message" rows={3} className="w-full rounded-md border border-slate-300 p-2 text-sm" value={t.body} onChange={(e) => set({ body: e.target.value })} />
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      </Panel>

      <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white/90 py-3 backdrop-blur">
        <Button variant="secondary" onClick={() => setS(initial)}>
          Discard changes
        </Button>
        <Button isLoading={save.isPending} onClick={submit}>
          Save settings
        </Button>
      </div>
    </div>
  );
}

/** Admin: how home collection works — areas, charges, times, holidays, policies, messages. */
export function HomeCollectionSettingsPage() {
  const query = useHomeCollectionSettings();
  return (
    <div className="space-y-4">
      <PageHeader
        title="Home collection settings"
        actions={
          <Link to="/admin/home-collections" className="text-sm font-medium text-brand-700">
            Bookings
          </Link>
        }
      />
      <QueryState query={query}>{(s) => <SettingsForm key={s.updatedAt ?? 'new'} initial={s} />}</QueryState>
    </div>
  );
}
