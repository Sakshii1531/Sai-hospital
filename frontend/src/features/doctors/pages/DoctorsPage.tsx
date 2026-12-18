import { Plus } from 'lucide-react';
import { useState } from 'react';

import {
  ActiveToggle,
  DataTable,
  FilterSelect,
  Pagination,
  SearchInput,
  type Column,
} from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Avatar, Button, Modal, PageHeader } from '@/components/ui';
import { mediaUrl } from '@/lib/media';
import { usePermissions } from '@/features/auth';
import { useBranchOptions } from '@/features/branches';
import { useDepartmentOptions } from '@/features/departments';
import { useEditor } from '@/hooks/use-editor';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatCurrency } from '@/lib/format';
import type { Doctor } from '@/types/api';

import { useDoctorRatingsSummary, useDoctors, useUpdateDoctor } from '../api';
import { DoctorForm } from '../components/DoctorForm';
import { DoctorRatingsModal, RatingCell } from '../components/DoctorRatings';
import { workingDays } from '../schedule';

const STATUS_OPTIONS = [
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
];

export function DoctorsPage() {
  const { page, get, set } = useListParams();
  const branches = useBranchOptions();
  const departments = useDepartmentOptions();
  const query = useDoctors({
    page,
    limit: 20,
    search: orUndefined(get('search')),
    branchId: orUndefined(get('branchId')),
    departmentId: orUndefined(get('departmentId')),
    isActive: orUndefined(get('isActive')),
  });
  const update = useUpdateDoctor();
  const editor = useEditor<Doctor>();
  // Patients' ratings: for staff who see appointments.
  const canSeeRatings = usePermissions().can('appointments.view');
  const ratings = useDoctorRatingsSummary({ enabled: canSeeRatings });
  const [rated, setRated] = useState<Doctor>();

  const columns: Column<Doctor>[] = [
    {
      header: 'Doctor',
      cell: (d) => (
        <div className="flex items-center gap-3">
          <Avatar name={d.name} src={mediaUrl(d.photoUrl)} size="sm" />
          <div>
            <p className="font-medium">{d.name}</p>
            <p className="text-xs text-slate-500">
              {d.qualification} · {d.experienceYears} yrs
            </p>
          </div>
        </div>
      ),
    },
    {
      header: 'Department',
      cell: (d) => (
        <>
          <p>{d.department.name}</p>
          <p className="text-xs text-slate-500">{d.branch.name}</p>
        </>
      ),
    },
    {
      header: 'OPD days',
      cell: (d) => (
        <>
          <p>{workingDays(d.schedule)}</p>
          <p className="text-xs text-slate-500">{d.slotMinutes} min slots</p>
        </>
      ),
    },
    { header: 'Fee', cell: (d) => formatCurrency(d.consultationFee) },
    ...(canSeeRatings
      ? [
          {
            header: 'Rating',
            cell: (d: Doctor) => <RatingCell summary={ratings.data?.get(d.id)} onOpen={() => setRated(d)} />,
          },
        ]
      : []),
    {
      header: 'Status',
      cell: (d) => (
        <ActiveToggle
          active={d.isActive}
          name={d.name}
          onChange={(isActive) => update.mutate({ id: d.id, data: { isActive } })}
        />
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (d) => (
        <Button size="sm" variant="ghost" onClick={() => editor.openEdit(d)}>
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Doctors"
        description="Doctors, their branch, fees and weekly OPD hours. Patients book from these hours."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add doctor
          </Button>
        }
      />
      <div className="filter-bar flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Search doctors"
        />
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(branchId) => set({ branchId })}
          options={branches}
        />
        <FilterSelect
          label="All departments"
          value={get('departmentId')}
          onChange={(departmentId) => set({ departmentId })}
          options={departments}
        />
        <FilterSelect
          label="Any status"
          value={get('isActive')}
          onChange={(isActive) => set({ isActive })}
          options={STATUS_OPTIONS}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No doctors found" description="Add a doctor, or clear the filters." />}
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Doctor']}
            rowKey={(d) => d.id}
            minWidth={900}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="doctors" />}
          />
        )}
      </QueryState>
      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={editor.item ? 'Edit doctor' : 'Add doctor'}
        size="lg"
      >
        <DoctorForm doctor={editor.item} onDone={editor.close} />
      </Modal>
      <DoctorRatingsModal doctor={rated} onClose={() => setRated(undefined)} />
    </div>
  );
}
