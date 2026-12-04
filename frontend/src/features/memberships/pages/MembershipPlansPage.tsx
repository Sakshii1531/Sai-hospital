import { Eye, Plus } from 'lucide-react';
import { useState } from 'react';

import { ActiveToggle } from '@/components/data';
import { EmptyState, QueryState } from '@/components/feedback';
import { Button, Modal, PageHeader } from '@/components/ui';
import { useEditor } from '@/hooks/use-editor';
import type { MembershipPlan } from '@/types/api';

import { usePlans, useUpdatePlan } from '../api';
import { PlanCard } from '../components/PlanCard';
import { PatientViewPreview } from '../components/PatientViewPreview';
import { PlanForm } from '../components/PlanForm';

export function MembershipPlansPage() {
  const query = usePlans({ page: 1, limit: 100 });
  const update = useUpdatePlan();
  const editor = useEditor<MembershipPlan>();
  const [previewing, setPreviewing] = useState(false);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Membership plans"
        description="Paid plans patients can buy. Pick each plan’s benefits from the hospital’s benefit list."
        actions={
          <>
            <Button variant="secondary" onClick={() => setPreviewing(true)}>
              <Eye className="size-4" aria-hidden="true" />
              Patient view
            </Button>
            <Button onClick={editor.openNew}>
              <Plus className="size-4" aria-hidden="true" />
              Add plan
            </Button>
          </>
        }
      />
      <QueryState
        query={query}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyState title="No plans yet" description="Create a plan to offer memberships to patients." />
        }
      >
        {({ items }) => (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                footer={
                  <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                    <ActiveToggle
                      active={plan.isActive}
                      name={plan.name}
                      onChange={(isActive) => update.mutate({ id: plan.id, data: { isActive } })}
                    />
                    <Button size="sm" variant="secondary" onClick={() => editor.openEdit(plan)}>
                      Edit
                    </Button>
                  </div>
                }
              />
            ))}
          </div>
        )}
      </QueryState>
      <Modal
        open={editor.isOpen}
        onClose={editor.close}
        title={editor.item ? 'Edit plan' : 'Add plan'}
        size="lg"
      >
        <PlanForm plan={editor.item} onDone={editor.close} />
      </Modal>
      <Modal open={previewing} onClose={() => setPreviewing(false)} title="Patient view" size="lg">
        <PatientViewPreview />
      </Modal>
    </div>
  );
}
