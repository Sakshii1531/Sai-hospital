import { useState } from 'react';
import { z } from 'zod';

import { FormActions, SearchInput } from '@/components/data';
import { Alert, SelectField, Spinner, TextAreaField, TextField } from '@/components/ui';
import { ForWhomPicker } from '@/features/family';
import { BranchBar, useBranchOptions, useSelectedBranch } from '@/features/branches';
import { useDiagnosticTests } from '@/features/diagnostics';
import { familyNotCovered, useActiveMembership } from '@/features/memberships';
import { PatientPicker } from '@/features/users';
import { useFieldErrors } from '@/hooks/use-field-errors';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import { dateText } from '@/lib/schemas';
import type { DiagnosticTest, LabOrder } from '@/types/api';

import { useCreateLabOrder } from '../api';
import { CollectionWindowPicker, type CollectionWindow } from './CollectionWindow';

/** How far ahead a visit can be booked: the same as the API. */
const MAX_DAYS_AHEAD = 60;

const schema = z.object({
  patientId: z.string().min(1, 'Choose the patient'),
  branchId: z.string().min(1, 'Choose the branch'),
  date: dateText.refine(
    (v) => v >= hospitalToday() && v <= addDays(hospitalToday(), MAX_DAYS_AHEAD),
    `Pick a date between today and ${MAX_DAYS_AHEAD} days ahead`,
  ),
  testIds: z.array(z.string()).min(1, 'Choose at least one test').max(30, 'At most 30 tests in one order'),
});

const offeredAt = (test: DiagnosticTest, branchId: string) => test.branches.some((b) => b.id === branchId);

/**
 * Order tests at a branch for a visit date. Patients arrive with tests already picked from the
 * catalogue, at the branch the site works with for them; the front desk picks branch and patient.
 */
export function LabOrderForm({
  forPatient,
  initialTests = [],
  initialFamilyMemberId = '',
  onDone,
  onCancel,
}: {
  /** true: the signed-in patient orders for themselves. false: front desk picks the patient. */
  forPatient: boolean;
  initialTests?: DiagnosticTest[];
  initialFamilyMemberId?: string;
  onDone: (order: LabOrder) => void;
  onCancel: () => void;
}) {
  const branches = useBranchOptions();
  const selection = useSelectedBranch({ enabled: forPatient });
  const today = hospitalToday();
  const commonBranch = branches.find((b) => initialTests.every((t) => offeredAt(t, b.value)))?.value ?? '';
  const [patientId, setPatientId] = useState('');
  const [branchChoice, setBranchChoice] = useState('');
  const [selected, setSelected] = useState<DiagnosticTest[]>(initialTests);
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [familyMemberId, setFamilyMemberId] = useState(initialFamilyMemberId);
  const membership = useActiveMembership({ enabled: forPatient });
  const notCovered = forPatient && familyMemberId ? familyNotCovered(membership, 'tests') : undefined;
  // Until the patient chooses, it follows the tests: the fasting morning if one needs it.
  const [windowChoice, setWindowChoice] = useState<CollectionWindow | null>(null);
  const create = useCreateLabOrder();

  const branchId = forPatient ? selection.branchId : branchChoice || commonBranch;
  const tests = useDiagnosticTests(
    { page: 1, limit: 100, isActive: 'true', branchId, search: search || undefined },
    { enabled: Boolean(branchId) },
  );
  const chosen = selected.filter((t) => offeredAt(t, branchId));
  const unavailable = selected.filter((t) => !offeredAt(t, branchId));
  const subtotal = chosen.reduce((sum, t) => sum + t.price, 0);
  const needsFasting = chosen.some((t) => (t.fastingHours ?? 0) > 0);
  const collectionWindow = windowChoice ?? (needsFasting ? 'fasting_morning' : 'anytime');

  const { errors, validate } = useFieldErrors(schema, {
    // Patients order for themselves: nobody to pick.
    patientId: forPatient ? 'me' : patientId,
    branchId,
    date,
    testIds: chosen.map((t) => t.id),
  });

  const toggle = (test: DiagnosticTest) =>
    setSelected((list) =>
      list.some((t) => t.id === test.id) ? list.filter((t) => t.id !== test.id) : [...list, test],
    );

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!validate()) return;
        create.mutate(
          {
            branchId,
            testIds: chosen.map((t) => t.id),
            date,
            collectionWindow,
            notes: notes.trim() || undefined,
            ...(!forPatient && { patientId }),
            ...(forPatient && familyMemberId && { familyMemberId }),
          },
          { onSuccess: onDone },
        );
      }}
    >
      {create.isError && <Alert tone="error">{getErrorMessage(create.error)}</Alert>}
      {!forPatient && <PatientPicker value={patientId} onChange={setPatientId} error={errors.patientId} />}
      {forPatient && <ForWhomPicker value={familyMemberId} onChange={setFamilyMemberId} noun="test order" />}
      {forPatient && <BranchBar selection={selection} />}
      {forPatient && errors.branchId && <p className="text-sm text-red-600">{errors.branchId}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!forPatient && (
          <SelectField
            label="Branch"
            placeholder="Choose branch"
            value={branchId}
            onChange={(e) => setBranchChoice(e.target.value)}
            options={branches}
            error={errors.branchId}
          />
        )}
        <TextField
          label="Visit date"
          type="date"
          min={today}
          max={addDays(today, MAX_DAYS_AHEAD)}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          hint="When you'll come for the sample or scan"
          error={errors.date}
        />
      </div>

      {branchId && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Tests</legend>
          <SearchInput value={search} onChange={setSearch} placeholder="Search tests" />
          <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
            {tests.isPending ? (
              <div className="p-4">
                <Spinner className="size-5 text-brand-600" />
              </div>
            ) : (
              tests.data?.items.map((t) => {
                const checked = selected.some((s) => s.id === t.id);
                return (
                  <label
                    key={t.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-sm last:border-0',
                      checked && 'bg-brand-50',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={checked}
                      onChange={() => toggle(t)}
                    />
                    <span className="flex-1">
                      {t.name} <span className="text-xs text-slate-500">· {t.category}</span>
                      {t.isPackage && (
                        <span className="ml-1.5 rounded-full bg-violet-100 px-1.5 py-px text-[11px] font-semibold text-violet-700">
                          Package · {t.includes?.length ?? 0} tests
                        </span>
                      )}
                      {t.includes && (
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {t.includes.map((i) => i.name).join(', ')}
                        </span>
                      )}
                    </span>
                    <span className="font-medium">{formatCurrency(t.price)}</span>
                  </label>
                );
              })
            )}
          </div>
          {errors.testIds && <p className="text-sm text-red-600">{errors.testIds}</p>}
          {unavailable.length > 0 && (
            <p className="text-sm text-amber-700">
              Not available at this branch, so left out: {unavailable.map((t) => t.name).join(', ')}
            </p>
          )}
        </fieldset>
      )}

      {chosen.length > 0 && (
        <CollectionWindowPicker
          value={collectionWindow}
          onChange={setWindowChoice}
          needsFasting={needsFasting}
        />
      )}

      <TextAreaField
        label="Notes (optional)"
        rows={2}
        maxLength={500}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <div className="flex items-baseline justify-between rounded-lg bg-slate-50 px-4 py-3">
        <span className="text-sm text-slate-600">
          {chosen.length} test{chosen.length === 1 ? '' : 's'}
          {forPatient && !familyMemberId && ' · membership discounts apply at checkout'}
        </span>
        <span className="tabular text-lg font-semibold">{formatCurrency(subtotal)}</span>
      </div>
      {notCovered && chosen.length > 0 && <p className="text-sm text-amber-800">{notCovered}</p>}
      <FormActions
        onCancel={onCancel}
        isPending={create.isPending}
        submitLabel={forPatient ? `Book ${chosen.length === 1 ? 'test' : 'tests'}` : 'Create lab order'}
      />
    </form>
  );
}
