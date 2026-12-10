import { Link } from 'react-router';

import { DataTable, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Avatar, Badge, PageHeader } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { contactLine, formatDate } from '@/lib/format';
import type { User } from '@/types/api';

import { useUsers } from '../hooks/use-users';

/** Registered patients: shared across both branches. */
export function PatientsPage() {
  const { page, get, set } = useListParams();
  const query = useUsers({ role: 'patient', page, limit: 20, search: orUndefined(get('search')) });

  const columns: Column<User>[] = [
    {
      header: 'Patient',
      cell: (u) => (
        <div className="flex items-center gap-3">
          <Avatar name={u.name} size="sm" />
          <div>
            <p className="font-semibold">{u.name}</p>
            <p className="text-xs text-slate-600">{contactLine(u)}</p>
          </div>
        </div>
      ),
    },
    { header: 'Registered', cell: (u) => formatDate(u.createdAt) },
    {
      header: 'Status',
      cell: (u) => (
        <Badge tone={u.isActive ? 'success' : 'neutral'}>{u.isActive ? 'Active' : 'Disabled'}</Badge>
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (u) => (
        <div className="flex justify-end gap-4">
          <Link to={`/admin/appointments?patientId=${u.id}`} className="text-sm font-semibold">
            Appointments
          </Link>
          <Link to={`/admin/lab-orders?patientId=${u.id}`} className="text-sm font-semibold">
            Lab orders
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Patients"
        description="Everyone registered in the patient app, across both branches."
      />
      <SearchInput
        value={get('search')}
        onChange={(search) => set({ search })}
        placeholder="Search name or email"
      />
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No patients found" description="Patients appear here after they register." />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(u) => u.id}
            minWidth={640}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="patients" />}
          />
        )}
      </QueryState>
    </div>
  );
}
