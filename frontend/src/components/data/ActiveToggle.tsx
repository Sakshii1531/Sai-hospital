import { Switch } from '@/components/ui';

/** Table cell to activate/deactivate a record (records are never hard-deleted). */
export function ActiveToggle({
  active,
  name,
  onChange,
  pending,
}: {
  active: boolean;
  name: string;
  onChange: (active: boolean) => void;
  pending?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Switch checked={active} onChange={onChange} disabled={pending} label={`${name} active`} />
      <span className="text-xs font-medium text-slate-600">{active ? 'Active' : 'Inactive'}</span>
    </div>
  );
}
