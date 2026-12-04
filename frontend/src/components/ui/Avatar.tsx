import { initials } from '@/lib/format';
import { cn } from '@/lib/cn';

const sizes = { sm: 'size-9 text-xs', md: 'size-11 text-sm', lg: 'size-14 text-lg' } as const;

export function Avatar({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700',
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
