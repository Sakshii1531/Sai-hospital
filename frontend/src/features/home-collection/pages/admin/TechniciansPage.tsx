import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { DataTable, FilterSelect, Pagination, SearchInput, type Column } from '@/components/data';
import { QueryState } from '@/components/feedback';
import { Alert, Badge, Button, Modal, PageHeader, SelectField, Switch, TextField } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate, WEEKDAYS } from '@/lib/format';

import { useCreateTechnician, useTechnicians, useUpdateTechnician, type Technician } from '../../api';

type Hours = { day: number; start: string; end: string };
type Leave = { date: string; reason?: string };

const DEFAULT_SCHEDULE: Hours[] = [1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '07:00', end: '15:00' }));

function TechnicianForm({ technician: t, onClose }: { technician?: Technician; onClose: () => void }) {
  const branches = useBranchOptions();
  const create = useCreateTechnician();
  const update = useUpdateTechnician();
  const [name, setName] = useState(t?.name ?? '');
  const [phone, setPhone] = useState(t?.phone ?? '');
  const [employeeCode, setEmployeeCode] = useState(t?.employeeCode ?? '');
  const [branchId, setBranchId] = useState(t?.branch.id ?? '');
  const [schedule, setSchedule] = useState<Hours[]>(t?.schedule ?? DEFAULT_SCHEDULE);
  const [leaves, setLeaves] = useState<Leave[]>(t?.leaves ?? []);
  const [isActive, setIsActive] = useState(t?.isActive ?? true);
  const [result, setResult] = useState<string>();
  const mutation = t ? update : create;

  const hoursFor = (day: number) => schedule.find((h) => h.day === day);
  const setHours = (day: number, patch: Partial<Hours> | null) =>
    setSchedule((list) => {
      const rest = list.filter((h) => h.day !== day);
      if (patch === null) return rest;
      const current = list.find((h) => h.day === day) ?? { day, start: '07:00', end: '15:00' };
      return [...rest, { ...current, ...patch }].sort((a, b) => a.day - b.day);
    });

  return (
    <Modal open onClose={onClose} title={t ? `Edit ${t.name}` : 'New technician'} size="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const cleanLeaves = leaves.filter((l) => l.date).map((l) => ({ date: l.date, ...(l.reason?.trim() && { reason: l.reason.trim() }) }));
          if (t) {
            update.mutate(
              { id: t.id, name, phone, employeeCode, branchId, schedule, leaves: cleanLeaves, isActive },
              {
                onSuccess: (r) =>
                  r.unassignedBookings
                    ? setResult(
                        `${r.unassignedBookings} upcoming visit${r.unassignedBookings === 1 ? ' was' : 's were'} taken off ${r.technician.name}. Assign someone else from the bookings list ("No technician yet").`,
                      )
                    : onClose(),
              },
            );
          } else {
            create.mutate(
              { name, phone, employeeCode, branchId, schedule, leaves: cleanLeaves },
              { onSuccess: onClose },
            );
          }
        }}
      >
        {mutation.isError && <Alert tone="error">{getErrorMessage(mutation.error)}</Alert>}
        {result && (
          <Alert tone="info" action={<Button size="sm" onClick={onClose}>Done</Button>}>
            {result}
          </Alert>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <TextField label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <TextField label="Employee code" value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} />
          <SelectField
            label="Branch"
            placeholder="Choose branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            options={branches}
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Working hours</legend>
          {WEEKDAYS.map((label, day) => {
            const h = hoursFor(day);
            return (
              <div key={label} className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex w-32 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-600"
                    checked={Boolean(h)}
                    onChange={(e) => setHours(day, e.target.checked ? {} : null)}
                  />
                  {label}
                </label>
                {h ? (
                  <>
                    <input
                      type="time"
                      aria-label={`${label} start`}
                      value={h.start}
                      onChange={(e) => setHours(day, { start: e.target.value })}
                      className="h-9 rounded-md border border-slate-300 px-2"
                    />
                    <span className="text-slate-500">to</span>
                    <input
                      type="time"
                      aria-label={`${label} end`}
                      value={h.end}
                      onChange={(e) => setHours(day, { end: e.target.value })}
                      className="h-9 rounded-md border border-slate-300 px-2"
                    />
                  </>
                ) : (
                  <span className="text-slate-400">Off</span>
                )}
              </div>
            );
          })}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Leave days</legend>
          <p className="text-xs text-slate-500">Visits already assigned on a leave day are released for reassignment.</p>
          {leaves.map((l, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Leave date"
                value={l.date}
                onChange={(e) => setLeaves(leaves.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
                className="h-9 rounded-md border border-slate-300 px-2 text-sm"
              />
              <input
                aria-label="Reason"
                placeholder="Reason (optional)"
                value={l.reason ?? ''}
                onChange={(e) => setLeaves(leaves.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)))}
                className="h-9 flex-1 rounded-md border border-slate-300 px-2 text-sm"
              />
              <Button size="sm" variant="ghost" aria-label="Remove leave" onClick={() => setLeaves(leaves.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setLeaves([...leaves, { date: '' }])}>
            <Plus className="size-4" aria-hidden="true" />
            Add leave day
          </Button>
        </fieldset>

        {t && <Switch checked={isActive} onChange={setIsActive} label="Active (can be assigned visits)" />}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={mutation.isPending} disabled={Boolean(result)}>
            {t ? 'Save' : 'Add technician'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Admin: phlebotomists who go to patients' homes, their hours and leave. */
export function TechniciansPage() {
  const { page, get, set } = useListParams();
  const branches = useBranchOptions();
  const query = useTechnicians({
    page,
    limit: 20,
    search: orUndefined(get('search')),
    branchId: orUndefined(get('branchId')),
  });
  const [editing, setEditing] = useState<Technician | 'new' | null>(null);

  const columns: Column<Technician>[] = [
    {
      header: 'Technician',
      cell: (t) => (
        <button type="button" className="text-left" onClick={() => setEditing(t)}>
          <span className="block font-medium text-brand-700 hover:underline">{t.name}</span>
          <span className="text-xs text-slate-500">{t.employeeCode}</span>
        </button>
      ),
    },
    { header: 'Phone', cell: (t) => t.phone },
    { header: 'Branch', cell: (t) => t.branch.name },
    {
      header: 'Works',
      cell: (t) =>
        t.schedule.length ? t.schedule.map((h) => WEEKDAYS[h.day]?.slice(0, 3)).join(', ') : <span className="text-slate-400">No hours</span>,
    },
    {
      header: 'Next leave',
      cell: (t) => {
        const today = new Date().toISOString().slice(0, 10);
        const next = t.leaves.filter((l) => l.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
        return next ? formatDate(next.date, { day: 'numeric', month: 'short' }) : '—';
      },
    },
    { header: 'Status', cell: (t) => <Badge tone={t.isActive ? 'success' : 'neutral'}>{t.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Collection technicians"
        description="Staff who visit patients' homes. Admin assigns them to bookings; patients see who is coming."
        actions={
          <div className="flex gap-2">
            <Link to="/admin/home-collections" className="self-center text-sm font-medium text-brand-700">
              Bookings
            </Link>
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden="true" />
              Add technician
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap gap-2">
        <SearchInput value={get('search')} onChange={(search) => set({ search })} placeholder="Name, code or phone" />
        <FilterSelect label="All branches" value={get('branchId')} onChange={(branchId) => set({ branchId })} options={branches} />
      </div>
      <QueryState query={query} isEmpty={(d) => d.items.length === 0}>
        {({ items, meta }) => (
          <>
            <DataTable columns={columns} rows={items} rowKey={(t) => t.id} />
            {meta.totalPages > 1 && <Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="technicians" />}
          </>
        )}
      </QueryState>
      {editing && <TechnicianForm technician={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
