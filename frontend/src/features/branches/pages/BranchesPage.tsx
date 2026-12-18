import { MapPinOff, Plus, Star } from 'lucide-react';

import { ActiveToggle, DataTable, Pagination, SearchInput, type Column } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Badge, Button, Modal, PageHeader } from '@/components/ui';
import { useEditor } from '@/hooks/use-editor';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import type { Branch } from '@/types/api';

import { useBranches, useUpdateBranch } from '../api';
import { BranchForm } from '../components/BranchForm';

export function BranchesPage() {
  const { page, get, set } = useListParams();
  const query = useBranches({ page, limit: 20, search: orUndefined(get('search')) });
  const update = useUpdateBranch();
  const editor = useEditor<Branch>();

  const columns: Column<Branch>[] = [
    {
      header: 'Branch',
      cell: (b) => (
        <>
          <p className="font-medium">{b.name}</p>
          <p className="text-xs text-slate-500">{b.code}</p>
          {b.isPrimary && (
            <Badge tone="info" icon={Star}>
              Main branch
            </Badge>
          )}
        </>
      ),
    },
    {
      header: 'Address',
      cell: (b) => (
        <>
          <p>{b.address}</p>
          <p className="text-xs text-slate-500">{b.city}</p>
          {b.latitude === null && (
            <Badge tone="warning" icon={MapPinOff}>
              Location not set
            </Badge>
          )}
        </>
      ),
    },
    { header: 'Phone', cell: (b) => b.phone },
    {
      header: 'Status',
      cell: (b) => (
        <ActiveToggle
          active={b.isActive}
          name={b.name}
          onChange={(isActive) => update.mutate({ id: b.id, data: { isActive } })}
        />
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (b) => (
        <Button size="sm" variant="ghost" onClick={() => editor.openEdit(b)}>
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Branches"
        description="Hospital locations. Doctors, tests and appointments belong to a branch."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add branch
          </Button>
        }
      />
      <SearchInput
        value={get('search')}
        onChange={(search) => set({ search })}
        placeholder="Search branches"
      />
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No branches yet" description="Add your first branch to start adding doctors." />
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Branch', 'Phone']}
            rowKey={(b) => b.id}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="branches" />}
          />
        )}
      </QueryState>
      <Modal open={editor.isOpen} onClose={editor.close} title={editor.item ? 'Edit branch' : 'Add branch'}>
        <BranchForm branch={editor.item} onDone={editor.close} />
      </Modal>
    </div>
  );
}
