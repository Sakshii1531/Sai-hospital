import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { QueryState } from '@/components/feedback';
import { Alert, Button, PageHeader, Panel, SelectField, Switch, TextField } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { getErrorMessage } from '@/lib/api-error';

import {
  useHomeVisitSettings,
  useUpdateHomeVisitSettings,
  type HomeVisitSettings,
  type HomeVisitSettingsInput,
} from '../../api';

type Area = NonNullable<HomeVisitSettingsInput['areas']>[number];
type Radius = NonNullable<HomeVisitSettingsInput['radii']>[number];

const NUMBERS: Array<{
  key: keyof HomeVisitSettingsInput & keyof HomeVisitSettings;
  label: string;
  hint?: string;
  step?: number;
}> = [
  {
    key: 'defaultFee',
    label: 'Default home-visit fee (₹)',
    hint: 'Used when neither the doctor nor the PIN code area has a custom fee',
  },
  {
    key: 'lateCancellationFee',
    label: 'Late-cancellation fee (₹)',
    hint: 'Charged if the patient cancels after the free-cancellation deadline',
  },
  {
    key: 'missedVisitFee',
    label: 'Missed-visit fee (₹)',
    hint: 'Charged if the doctor arrives and the patient is not home (applied at most once)',
  },
  {
    key: 'freeCancellationHours',
    label: 'Free cancellation deadline (hours before visit)',
    hint: 'Patient gets a full refund if they cancel at least this many hours before the visit',
    step: 0.5,
  },
  {
    key: 'visitMinutes',
    label: 'Consultation duration (minutes)',
    hint: 'How long the doctor spends with the patient at their home',
  },
  {
    key: 'travelBufferMinutes',
    label: 'Travel buffer (minutes)',
    hint: 'Extra gap blocked before and after each visit for doctor travel',
  },
  {
    key: 'minNoticeHours',
    label: 'Minimum booking notice (hours)',
    hint: 'Minimum hours before a slot that a patient can still book it',
    step: 0.5,
  },
  {
    key: 'maxDaysAhead',
    label: 'Advance booking window (days ahead)',
    hint: 'How many days into the future patients can book a home visit',
  },
  {
    key: 'validityDays',
    label: 'Missed-visit rebooking window (days)',
    hint: 'Days a patient has to pick a new time after missing a visit (reminders sent before expiry)',
  },
  {
    key: 'rescheduleCutoffHours',
    label: 'Reschedule deadline (hours before visit)',
    hint: 'Patient can change their visit time up until this many hours before the slot',
    step: 0.5,
  },
  {
    key: 'maxReschedules',
    label: 'Max reschedules allowed',
    hint: 'Maximum number of times a patient can reschedule the same booking',
  },
  {
    key: 'autoMissAfterMinutes',
    label: 'Auto-mark missed after (minutes)',
    hint: 'If a visit is not started within this many minutes after the slot, mark it as missed',
  },
];

/** Where doctors visit homes (PIN codes, or a radius around a branch), and the fees and rules. */
export function HomeVisitSettingsPage() {
  const settings = useHomeVisitSettings();
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Home-visit settings"
        description="Which addresses each branch serves, the home-visit fee, timings and the fair-use fees."
      />
      <QueryState query={settings}>{(s) => <Form key={s.updatedAt ?? 'new'} saved={s} />}</QueryState>
    </div>
  );
}

function Form({ saved }: { saved: HomeVisitSettings }) {
  const update = useUpdateHomeVisitSettings();
  const branches = useBranchOptions();
  const [enabled, setEnabled] = useState(saved.enabled);
  const [numbers, setNumbers] = useState(() =>
    Object.fromEntries(NUMBERS.map(({ key }) => [key, String(saved[key])])),
  );
  const [areas, setAreas] = useState<Area[]>(
    saved.areas.map(({ pincode, area, branchId, fee, isActive }) => ({
      pincode,
      area,
      branchId,
      fee,
      isActive,
    })),
  );
  const [radii, setRadii] = useState<Radius[]>(saved.radii.map(({ branchId, km }) => ({ branchId, km })));
  const setArea = (i: number, patch: Partial<Area>) =>
    setAreas((list) => list.map((a, n) => (n === i ? { ...a, ...patch } : a)));
  const setRadius = (i: number, patch: Partial<Radius>) =>
    setRadii((list) => list.map((r, n) => (n === i ? { ...r, ...patch } : r)));

  const save = () =>
    update.mutate({
      enabled,
      ...Object.fromEntries(NUMBERS.map(({ key }) => [key, Number(numbers[key])])),
      areas: areas.map((a) => ({ ...a, pincode: a.pincode.trim(), area: a.area.trim() })),
      radii,
    });

  return (
    <div className="space-y-4">
      <Panel title="Home visits">
        <div className="flex items-center gap-3">
          <Switch checked={enabled} onChange={setEnabled} label="Home visits are open for booking" />
          <span className="text-sm text-slate-700">
            {enabled
              ? 'Patients can book home visits with doctors enabled for house calls.'
              : 'Switched off: patients are offered hospital and video visits.'}
          </span>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Which doctors make home visits, their home-visit hours and their own fee are set on each doctor
          (Doctors › Edit).
        </p>
      </Panel>

      <Panel
        title="Areas served (by PIN code)"
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setAreas((list) => [
                ...list,
                { pincode: '', area: '', branchId: branches[0]?.value ?? '', fee: null, isActive: true },
              ])
            }
          >
            <Plus className="size-4" aria-hidden="true" />
            Add PIN code
          </Button>
        }
      >
        {areas.length === 0 && (
          <p className="text-sm text-slate-500">
            No PIN codes yet: only the radius below (if any) is served.
          </p>
        )}
        <div className="space-y-2">
          {areas.map((a, i) => (
            <div
              key={i}
              className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[7rem_1fr_1fr_7rem_auto_auto]"
            >
              <TextField
                label="PIN code"
                inputMode="numeric"
                maxLength={6}
                value={a.pincode}
                onChange={(e) => setArea(i, { pincode: e.target.value.replace(/\D/g, '') })}
              />
              <TextField label="Area" value={a.area} onChange={(e) => setArea(i, { area: e.target.value })} />
              <SelectField
                label="Branch"
                value={a.branchId}
                onChange={(e) => setArea(i, { branchId: e.target.value })}
                options={branches}
              />
              <TextField
                label="Area fee (₹)"
                inputMode="numeric"
                placeholder="Default"
                value={a.fee ?? ''}
                onChange={(e) =>
                  setArea(i, {
                    fee: e.target.value === '' ? null : Number(e.target.value.replace(/\D/g, '')),
                  })
                }
              />
              <div className="flex h-10 items-center gap-2 text-xs text-slate-600">
                <Switch
                  checked={a.isActive ?? true}
                  onChange={(isActive) => setArea(i, { isActive })}
                  label={`PIN code ${a.pincode} served`}
                />
                Active
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${a.pincode}`}
                onClick={() => setAreas((list) => list.filter((_, n) => n !== i))}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Distance from a branch"
        action={
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setRadii((list) => [...list, { branchId: branches[0]?.value ?? '', km: 5 }])}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add radius
          </Button>
        }
      >
        <p className="mb-2 text-xs text-slate-500">
          Addresses within this distance of the branch are served too, when the patient shares their location.
          The branch needs its map location (Branches › Edit).
        </p>
        <div className="space-y-2">
          {radii.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
              <SelectField
                label="Branch"
                value={r.branchId}
                onChange={(e) => setRadius(i, { branchId: e.target.value })}
                options={branches}
              />
              <TextField
                label="Radius (km)"
                inputMode="decimal"
                value={r.km}
                onChange={(e) => setRadius(i, { km: Number(e.target.value) || 0 })}
              />
              <Button
                variant="ghost"
                size="sm"
                aria-label="Remove radius"
                onClick={() => setRadii((list) => list.filter((_, n) => n !== i))}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Fees and timings">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {NUMBERS.map(({ key, label, hint, step }) => (
            <TextField
              key={key}
              label={label}
              hint={hint}
              type="number"
              min={0}
              step={step ?? 1}
              value={numbers[key]}
              onChange={(e) => setNumbers((n) => ({ ...n, [key]: e.target.value }))}
            />
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Only one fee is ever kept per visit. A miss or change on the hospital&apos;s side is never charged:
          the patient gets a free new time or a full refund, the home-visit fee included.
        </p>
      </Panel>

      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      {update.isSuccess && <Alert tone="success">Saved.</Alert>}
      <div className="flex justify-end">
        <Button isLoading={update.isPending} onClick={save}>
          Save settings
        </Button>
      </div>
    </div>
  );
}
