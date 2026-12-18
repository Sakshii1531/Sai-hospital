import { FlaskConical, Package, Plus } from 'lucide-react';

import {
  ActiveToggle,
  DataTable,
  FilterSelect,
  Pagination,
  SearchInput,
  type Column,
} from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Badge, Button, Modal, PageHeader, SegmentedTabs } from '@/components/ui';
import { useBranchOptions } from '@/features/branches';
import { useEditor } from '@/hooks/use-editor';
import { orUndefined, useListParams } from '@/hooks/use-list-params';
import { formatCurrency } from '@/lib/format';
import type { DiagnosticTest } from '@/types/api';

import { useDiagnosticCategories, useDiagnosticTests, useUpdateDiagnosticTest } from '../api';
import { DiagnosticTestForm } from '../components/DiagnosticTestForm';
import { PackageForm } from '../components/PackageForm';
import { formatTurnaround } from '../turnaround';

export function DiagnosticsPage() {
  const { page, get, set } = useListParams();
  // Single tests, or packages of them (e.g. a full body check-up).
  const kind = get('kind') === 'package' ? 'package' : 'test';
  const branches = useBranchOptions();
  const categories = useDiagnosticCategories();
  const query = useDiagnosticTests({
    page,
    limit: 20,
    search: orUndefined(get('search')),
    category: orUndefined(get('category')),
    branchId: orUndefined(get('branchId')),
    kind,
  });
  const update = useUpdateDiagnosticTest();
  const editor = useEditor<DiagnosticTest>();

  const columns: Column<DiagnosticTest>[] = [
    {
      header: kind === 'package' ? 'Package' : 'Test',
      cell: (t) => (
        <>
          <p className="font-medium">{t.name}</p>
          <p className="text-xs text-slate-500">
            {t.code}
            {t.sampleType && ` · ${t.sampleType}`}
            {t.homeCollection && ' · home collection'}
            {t.featured && ' · on home page'}
          </p>
          {t.includes && (
            <p className="mt-0.5 max-w-xs text-xs text-slate-500">
              {t.includes.length} tests: {t.includes.map((i) => i.name).join(', ')}
            </p>
          )}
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
        description="Pathology, radiology and other tests in one catalogue, offered per branch, and packages of them that patients book like one test."
        actions={
          <Button onClick={editor.openNew}>
            <Plus className="size-4" aria-hidden="true" />
            {kind === 'package' ? 'Add package' : 'Add test'}
          </Button>
        }
      />
      <SegmentedTabs
        label="Catalogue"
        tabs={[
          { value: 'test', label: 'Tests', icon: FlaskConical },
          { value: 'package', label: 'Packages', icon: Package },
        ]}
        value={kind}
        onChange={(value) => set({ kind: value === 'package' ? value : undefined })}
      />
      <div className="filter-bar flex flex-wrap gap-2">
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
        empty={
          kind === 'package' ? (
            <EmptyState
              title="No packages yet"
              description="Bundle tests into a package, like a full body check-up, with its own price."
            />
          ) : (
            <EmptyState title="No tests found" description="Add a test, or clear the filters." />
          )
        }
      >
        {({ items, meta }) => (
          <DataTable
            columns={columns}
            rows={items}
            phoneColumns={['Test', 'Package', 'Price']}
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
        title={
          (editor.item ? editor.item.isPackage : kind === 'package')
            ? editor.item
              ? 'Edit package'
              : 'Add package'
            : editor.item
              ? 'Edit test'
              : 'Add test'
        }
        size="lg"
      >
        {(editor.item ? editor.item.isPackage : kind === 'package') ? (
          <PackageForm key={editor.item?.id ?? 'new'} pkg={editor.item} onDone={editor.close} />
        ) : (
          <DiagnosticTestForm test={editor.item} onDone={editor.close} />
        )}
      </Modal>
    </div>
  );
}
