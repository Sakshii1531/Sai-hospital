import { Eye, EyeOff } from 'lucide-react';

/** Phones: tall, softly filled inputs that turn white when focused. Desktop: standard height. */
export const AUTH_FIELD =
  'h-12 rounded-xl border-slate-200 bg-slate-50 text-[15px] focus:bg-white lg:h-11 lg:border-slate-300 lg:bg-white lg:text-sm';

/** The eye button inside a password field. */
export function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? 'Hide password' : 'Show password'}
      aria-pressed={shown}
      className="flex size-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
    >
      {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );
}
