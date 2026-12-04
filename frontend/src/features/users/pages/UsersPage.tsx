import { DataTable, FilterSelect, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Badge, PageHeader } from '@/components/ui';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatDate } from '@/lib/format';
import type { Role, User } from '@/types/api';

import { useUsers } from '../hooks/use-users';

const ROLE_OPTIONS: Array<{ value: Role; label: string }> = [
  { value: 'admin', label: 'Admin' },
  { value: 'staff', label: 'Staff' },
  { value: 'doctor', label: 'Doctor' },
  { value: 'patient', label: 'Patient' },
];

/** Login accounts of every role (who can sign in to which panel). */
export function UsersPage() {
  const { page, get, set } = useListParams();
  const query = useUsers({
    page,
    limit: 20,
    search: orUndefined(get('search')),
    role: orUndefined(get('role')) as Role | undefined,
  });

  const columns: Column<User>[] = [
    { header: 'Name', cell: (u) => <p className="font-medium">{u.name}</p> },
    { header: 'Email', cell: (u) => <span className="text-slate-600">{u.email}</span> },
    { header: 'Role', cell: (u) => <span className="capitalize">{u.role}</span> },
    { header: 'Created', cell: (u) => formatDate(u.createdAt) },
    {
      header: 'Status',
      cell: (u) => (
        <Badge tone={u.isActive ? 'success' : 'neutral'}>{u.isActive ? 'Active' : 'Disabled'}</Badge>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="User accounts" description="Everyone who can sign in, by role." />
      <div className="flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Search name or email"
        />
        <FilterSelect
          label="All roles"
          value={get('role')}
          onChange={(role) => set({ role })}
          options={ROLE_OPTIONS}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No users found" />}
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(u) => u.id}
            minWidth={640}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="users" />}
          />
        )}
      </QueryState>
    </div>
  );
}
