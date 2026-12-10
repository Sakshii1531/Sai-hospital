import { useState } from 'react';

import { SearchInput } from '@/components/data';
import { SelectField } from '@/components/ui';
import { contactLine } from '@/lib/format';

import { useUsers } from '../hooks/use-users';

/** Front-desk patient search + select, used wherever staff act for a patient. */
export function PatientPicker({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (patientId: string) => void;
  error?: string;
}) {
  const [search, setSearch] = useState('');
  const patients = useUsers({ role: 'patient', search: search || undefined, page: 1, limit: 20 });
  const items = patients.data?.items ?? [];

  return (
    <div className="space-y-2">
      <SearchInput value={search} onChange={setSearch} placeholder="Find patient by name or email" />
      <SelectField
        label="Patient"
        placeholder={items.length ? 'Choose patient' : 'No matching patients'}
        value={value}
        error={error}
        onChange={(e) => onChange(e.target.value)}
        options={items.map((p) => ({ value: p.id, label: `${p.name} · ${contactLine(p)}` }))}
      />
    </div>
  );
}
