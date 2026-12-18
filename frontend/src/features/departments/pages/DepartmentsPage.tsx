import { Plus } from 'lucide-react';

import { ActiveToggle, DataTable, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Button, Modal, PageHeader } from '@/components/ui';
import { useEditor } from '@/hooks/use-editor';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import type { Department } from '@/types/api';

import { useDepartments, useUpdateDepartment } from '../api';
import { DepartmentForm } from '../components/DepartmentForm';

export function DepartmentsPage() {
  const { page, get, set } = useListParams();
  const query = useDepartments({ page, limit: 20, search: orUndefined(get('search')) });
  const update = useUpdateDepartment();
  const editor = useEditor<Department>();

  const columns: Column<Department>[] = [
    { header: 'Department', cell: (d) => <p className="font-medium">{d.name}</p> },
    {
      header: 'Description',
      cell: (d) => <p className="line-clamp-2 text-slate-600">{d.description ?? '—'}</p>,
    },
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
        title="Departments"
        description="Medical specialities, shared by both branches."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add department
          </Button>
        }
      />
      <SearchInput
        value={get('search')}
        onChange={(search) => set({ search })}
        placeholder="Search departments"
      />
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No departments yet" />}
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Department', 'Description']}
            rowKey={(d) => d.id}
            minWidth={600}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="departments" />}
          />
        )}
      </QueryState>
      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={editor.item ? 'Edit department' : 'Add department'}
      >
        <DepartmentForm department={editor.item} onDone={editor.close} />
      </Modal>
    </div>
  );
}
