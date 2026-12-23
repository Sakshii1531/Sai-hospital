import { useState } from 'react';

import { QueryState } from '@/components/feedback';
import { Alert, Button, Switch, TextField } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import type { TeleconsultSettings } from '@/types/api';

import { useTeleconsultSettings, useUpdateTeleconsultSettings } from '../api';
import { NUMBER_FIELDS, settingsProblems, type NumberKey } from './settings-fields';

export function TeleconsultSettingsForm({ onDone }: { onDone: () => void }) {
  const settings = useTeleconsultSettings();
  return <QueryState query={settings}>{(s) => <Form initial={s} onDone={onDone} />}</QueryState>;
}

function Form({ initial, onDone }: { initial: TeleconsultSettings; onDone: () => void }) {
  const update = useUpdateTeleconsultSettings();
  const [values, setValues] = useState(initial);
  const problems = settingsProblems(values);
  const errorOf = (key: NumberKey) => problems.find((p) => p.key === key)?.message;

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (problems.length) return;
        const body = Object.fromEntries(
          Object.entries(values).filter(([k]) => k !== 'maxPatientReschedules'),
        );
        update.mutate(body, { onSuccess: onDone });
      }}
    >
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          <span className="font-medium text-slate-900">Online consultations open for booking</span>
          <span className="block text-xs text-slate-500">Booked ones still go ahead when switched off.</span>
        </span>
        <Switch
          label="Online consultations open"
          checked={values.enabled}
          onChange={(enabled) => setValues((v) => ({ ...v, enabled }))}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {NUMBER_FIELDS.map((f) => (
          <TextField
            key={f.key}
            type="number"
            label={f.label}
            hint={f.hint}
            min={f.min}
            max={f.max}
            value={Number.isNaN(values[f.key]) ? '' : values[f.key]}
            error={errorOf(f.key)}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.valueAsNumber }))}
          />
        ))}
      </div>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          <span className="font-medium text-slate-900">Let patients rebook a missed consultation</span>
          <span className="block text-xs text-slate-500">Within 7 days, as one of their reschedules.</span>
        </span>
        <Switch
          label="Rebook after missed"
          checked={values.rescheduleAfterMissed}
          onChange={(rescheduleAfterMissed) => setValues((v) => ({ ...v, rescheduleAfterMissed }))}
        />
      </label>
      {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" isLoading={update.isPending} disabled={problems.length > 0}>
          Save policy
        </Button>
      </div>
    </form>
  );
}
