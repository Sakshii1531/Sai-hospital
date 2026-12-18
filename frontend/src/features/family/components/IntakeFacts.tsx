import { formatDate } from '@/lib/format';
import type { Appointment } from '@/types/api';

type Intake = NonNullable<Appointment['intake']>;

/** The patient as described in the booking form: for staff preparing the visit or the sample. */
export function IntakeFacts({ intake: i }: { intake: Intake }) {
  const facts: Array<[label: string, value: string, wide?: boolean]> = [
    ['Name', i.name],
    ["Father's name", i.fatherName],
    ['Age', `${i.age} years${i.dateOfBirth ? ` (born ${formatDate(i.dateOfBirth)})` : ''}`],
    ['Contact no.', i.phone],
    ['Address', i.address, true],
    ['Illness / symptoms', i.illness, true],
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 text-sm sm:grid-cols-2">
      {facts.map(([label, value, wide]) => (
        <div key={label} className={wide ? 'min-w-0 sm:col-span-2' : 'min-w-0'}>
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="font-medium break-words whitespace-pre-wrap text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
