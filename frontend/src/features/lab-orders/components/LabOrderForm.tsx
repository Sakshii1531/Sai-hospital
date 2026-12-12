import { useState } from 'react';

import { FormActions, SearchInput } from '@/components/data';
import { Alert, SelectField, Spinner, TextAreaField, TextField } from '@/components/ui';
import { ForWhomPicker } from '@/features/family';
import { BranchBar, useBranchOptions, useSelectedBranch } from '@/features/branches';
import { useDiagnosticTests } from '@/features/diagnostics';
import { PatientPicker } from '@/features/users';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatCurrency } from '@/lib/format';
import { addDays, hospitalToday } from '@/lib/hospital-date';
import type { DiagnosticTest, LabOrder } from '@/types/api';

import { useCreateLabOrder } from '../api';

const offeredAt = (test: DiagnosticTest, branchId: string) => test.branches.some((b) => b.id === branchId);

/**
 * Order tests at a branch for a visit date. Patients arrive with tests already picked from the
 * catalogue, at the branch the site works with for them; the front desk picks branch and patient.
 */
export function LabOrderForm({
  forPatient,
  initialTests = [],
  onDone,
  onCancel,
}: {
  /** true: the signed-in patient orders for themselves. false: front desk picks the patient. */
  forPatient: boolean;
  initialTests?: DiagnosticTest[];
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
  const [familyMemberId, setFamilyMemberId] = useState('');
  const create = useCreateLabOrder();

  const branchId = forPatient ? selection.branchId : branchChoice || commonBranch;
  const tests = useDiagnosticTests(
    { page: 1, limit: 100, isActive: 'true', branchId, search: search || undefined },
    { enabled: Boolean(branchId) },
  );
  const chosen = selected.filter((t) => offeredAt(t, branchId));
  const unavailable = selected.filter((t) => !offeredAt(t, branchId));
  const subtotal = chosen.reduce((sum, t) => sum + t.price, 0);

  const toggle = (test: DiagnosticTest) =>
    setSelected((list) =>
      list.some((t) => t.id === test.id) ? list.filter((t) => t.id !== test.id) : [...list, test],
    );

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!branchId || chosen.length === 0 || (!forPatient && !patientId)) return;
        create.mutate(
          {
            branchId,
            testIds: chosen.map((t) => t.id),
            date,
            notes: notes.trim() || undefined,
            ...(!forPatient && { patientId }),
            ...(forPatient && familyMemberId && { familyMemberId }),
          },
          { onSuccess: onDone },
        );
      }}
    >
      {create.isError && <Alert tone="error">{getErrorMessage(create.error)}</Alert>}
      {!forPatient && <PatientPicker value={patientId} onChange={setPatientId} />}
      {forPatient && <ForWhomPicker value={familyMemberId} onChange={setFamilyMemberId} noun="test order" />}
      {forPatient && <BranchBar selection={selection} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!forPatient && (
          <SelectField
            label="Branch"
            placeholder="Choose branch"
            value={branchId}
            onChange={(e) => setBranchChoice(e.target.value)}
            options={branches}
          />
        )}
        <TextField
          label="Visit date"
          type="date"
          min={today}
          max={addDays(today, 60)}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          hint="When you'll come for the sample or scan"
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
                    </span>
                    <span className="font-medium">{formatCurrency(t.price)}</span>
                  </label>
                );
              })
            )}
          </div>
          {unavailable.length > 0 && (
            <p className="text-sm text-amber-700">
              Not available at this branch, so left out: {unavailable.map((t) => t.name).join(', ')}
            </p>
          )}
        </fieldset>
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
      <FormActions onCancel={onCancel} isPending={create.isPending} submitLabel="Place order" />
    </form>
  );
}
