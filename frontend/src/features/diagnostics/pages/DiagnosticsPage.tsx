import { Plus } from 'lucide-react';

import {
  ActiveToggle,
  DataTable,
  FilterSelect,
  Pagination,
  SearchInput,
  type Column,
} from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Badge, Button, Modal, PageHeader } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useEditor } from '@/hooks/use-editor';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatCurrency } from '@/lib/format';
import type { DiagnosticTest } from '@/types/api';

import { useDiagnosticCategories, useDiagnosticTests, useUpdateDiagnosticTest } from '../api';
import { DiagnosticTestForm } from '../components/DiagnosticTestForm';
import { formatTurnaround } from '../turnaround';

export function DiagnosticsPage() {
  const { page, get, set } = useListParams();
  const branches = useBranchOptions();
  const categories = useDiagnosticCategories();
  const query = useDiagnosticTests({
    page,
    limit: 20,
    search: orUndefined(get('search')),
    category: orUndefined(get('category')),
    branchId: orUndefined(get('branchId')),
  });
  const update = useUpdateDiagnosticTest();
  const editor = useEditor<DiagnosticTest>();

  const columns: Column<DiagnosticTest>[] = [
    {
      header: 'Test',
      cell: (t) => (
        <>
          <p className="font-medium">{t.name}</p>
          <p className="text-xs text-slate-500">
            {t.code}
            {t.sampleType && ` · ${t.sampleType}`}
          </p>
        </>
      ),
    },
    { header: 'Category', cell: (t) => <Badge tone="info">{t.category}</Badge> },
    { header: 'Branches', cell: (t) => t.branches.map((b) => b.name).join(', ') },
    { header: 'Report in', cell: (t) => formatTurnaround(t.turnaroundHours) },
    { header: 'Price', cell: (t) => formatCurrency(t.price) },
    {
      header: 'Status',
      cell: (t) => (
        <ActiveToggle
          active={t.isActive}
          name={t.name}
          onChange={(isActive) => update.mutate({ id: t.id, data: { isActive } })}
        />
      ),
    },
    {
      header: 'Actions',
      className: 'text-right',
      cell: (t) => (
        <Button size="sm" variant="ghost" onClick={() => editor.openEdit(t)}>
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Diagnostics"
        description="Pathology, radiology and other tests in one catalogue, offered per branch."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            Add test
          </Button>
        }
      />
      <div className="flex flex-wrap gap-2">
        <SearchInput
          value={get('search')}
          onChange={(search) => set({ search })}
          placeholder="Search name or code"
        />
        <FilterSelect
          label="All categories"
          value={get('category')}
          onChange={(category) => set({ category })}
          options={(categories.data ?? []).map((c) => ({ value: c, label: c }))}
        />
        <FilterSelect
          label="All branches"
          value={get('branchId')}
          onChange={(branchId) => set({ branchId })}
          options={branches}
        />
      </div>
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={<EmptyState title="No tests found" description="Add a test, or clear the filters." />}
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            rowKey={(t) => t.id}
            minWidth={960}
            dimmed={query.isPlaceholderData}
            footer={<Pagination meta={meta} onPageChange={(p) => set({ page: p })} noun="tests" />}
          />
        )}
      </QueryState>
      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={editor.item ? 'Edit test' : 'Add test'}
        size="lg"
      >
        <DiagnosticTestForm test={editor.item} onDone={editor.close} />
      </Modal>
    </div>
  );
}
