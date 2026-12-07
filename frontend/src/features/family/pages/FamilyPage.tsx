import { Cake, Pencil, Phone, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';

import { QueryState } from '@/components/feedback';
import { Alert, Button, Modal, PageHeader } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate } from '@/lib/format';

import { useDeleteFamilyMember, useFamily, type FamilyMember } from '../api';
import { FamilyMemberForm } from '../components/FamilyMemberForm';
import { ageFrom, GENDER_OPTIONS, RELATION_LABEL } from '../labels';

const MAX_MEMBERS = 10;

/** Patient: the people they book visits and tests for (children, parents...). */
export function FamilyPage() {
  const family = useFamily();
  const remove = useDeleteFamilyMember();
  // undefined: closed; null: adding; a member: editing.
  const [editing, setEditing] = useState<FamilyMember | null | undefined>(undefined);
  const count = family.data?.length ?? 0;

  const onRemove = (m: FamilyMember) => {
    if (window.confirm(`Remove ${m.name}? Past visits and orders for them are kept.`)) remove.mutate(m.id);
  };

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageHeader
        title="Family members"
        description="Book visits and lab tests for your family from your account."
        actions={
          count < MAX_MEMBERS && (
            <Button onClick={() => setEditing(null)}>
              <Plus className="size-4" aria-hidden="true" />
              Add member
            </Button>
          )
        }
      />
      {remove.isError && <Alert tone="error">{getErrorMessage(remove.error)}</Alert>}

      <QueryState
        query={family}
        isEmpty={(d) => d.length === 0}
        empty={
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-violet-50 text-violet-600">
              <Users className="size-6" aria-hidden="true" />
            </span>
            <div>
              <p className="font-medium text-slate-800">No family members yet</p>
              <p className="mt-0.5 text-sm text-slate-500">
                Add your children, parents or spouse to book for them.
              </p>
            </div>
            <Button onClick={() => setEditing(null)}>
              <Plus className="size-4" aria-hidden="true" />
              Add family member
            </Button>
          </div>
        }
      >
        {(members) => (
          <>
            <ul className="grid gap-3 sm:grid-cols-2">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-50 text-base font-semibold text-violet-700">
                    {m.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{m.name}</p>
                    <p className="text-sm text-slate-500">
                      {RELATION_LABEL[m.relation]}
                      {m.gender && ` · ${GENDER_OPTIONS.find((g) => g.value === m.gender)?.label}`}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                      {m.dateOfBirth && (
                        <span className="inline-flex items-center gap-1">
                          <Cake className="size-3.5" aria-hidden="true" />
                          {formatDate(m.dateOfBirth)} · {ageFrom(m.dateOfBirth)} yrs
                        </span>
                      )}
                      {m.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="size-3.5" aria-hidden="true" />
                          {m.phone}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-0.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Edit ${m.name}`}
                      onClick={() => setEditing(m)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${m.name}`}
                      className="text-red-600 hover:bg-red-50"
                      onClick={() => onRemove(m)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">
              {members.length} of {MAX_MEMBERS} · Membership discounts apply to your own visits and tests
              only.
            </p>
          </>
        )}
      </QueryState>

      <Modal
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        title={editing ? `Edit ${editing.name}` : 'Add family member'}
      >
        {editing !== undefined && (
          <FamilyMemberForm
            key={editing?.id ?? 'new'}
            member={editing ?? undefined}
            onCancel={() => setEditing(undefined)}
            onDone={() => setEditing(undefined)}
          />
        )}
      </Modal>
    </div>
  );
}
