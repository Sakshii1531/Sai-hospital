import { Users } from 'lucide-react';

import { cn } from '@/lib/cn';
import type { Schemas } from '@/types/api';

import { RELATION_LABEL } from '../labels';

/** "For Aarav Rao · Child" on a visit or order booked for a family member. */
export function ForMemberTag({
  member,
  className,
}: {
  member: Schemas['FamilyMember'] | { name: string; relation: Schemas['FamilyMember']['relation'] };
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 ring-1 ring-violet-200/70',
        className,
      )}
    >
      <Users className="size-3 shrink-0" aria-hidden="true" />
      <span className="truncate">
        For {member.name} · {RELATION_LABEL[member.relation]}
      </span>
    </span>
  );
}
