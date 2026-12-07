import { Plus, User, Users } from 'lucide-react';
import { useState } from 'react';

import { Modal } from '@/components/ui';
import { useAuth } from '@/features/auth';
import { cn } from '@/lib/cn';

import { useFamily } from '../api';
import { RELATION_LABEL } from '../labels';
import { FamilyMemberForm } from './FamilyMemberForm';

const chip = (selected: boolean) =>
  cn(
    'inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
    selected
      ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
      : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/40',
  );

/**
 * "Who is this for?": the signed-in patient (value "") or one of their family members (its id).
 * Members can be added on the spot.
 */
export function ForWhomPicker({
  value,
  onChange,
  noun = 'visit',
}: {
  value: string;
  onChange: (memberId: string) => void;
  noun?: string;
}) {
  const { user } = useAuth();
  const family = useFamily();
  const [adding, setAdding] = useState(false);
  const members = family.data ?? [];

  return (
    <fieldset className="space-y-2">
      <legend className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
        <Users className="size-4 text-slate-400" aria-hidden="true" />
        Who is this {noun} for?
      </legend>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={value === ''}
          onClick={() => onChange('')}
          className={chip(value === '')}
        >
          <User className="size-4" aria-hidden="true" />
          Me{user ? ` (${user.name.split(' ')[0]})` : ''}
        </button>
        {members.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={value === m.id}
            onClick={() => onChange(m.id)}
            className={chip(value === m.id)}
          >
            {m.name.split(' ')[0]}
            <span className={cn('text-xs', value === m.id ? 'text-brand-100' : 'text-slate-400')}>
              {RELATION_LABEL[m.relation]}
            </span>
          </button>
        ))}
        {members.length < 10 && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-slate-300 px-3.5 py-1.5 text-sm font-medium text-brand-700 hover:border-brand-400 hover:bg-brand-50/40"
          >
            <Plus className="size-4" aria-hidden="true" />
            Add family member
          </button>
        )}
      </div>
      {value !== '' && (
        <p className="text-xs text-slate-500">Membership discounts apply to your own {noun}s only.</p>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Add family member">
        {adding && (
          <FamilyMemberForm
            onCancel={() => setAdding(false)}
            onDone={(saved) => {
              setAdding(false);
              onChange(saved.id);
            }}
          />
        )}
      </Modal>
    </fieldset>
  );
}
