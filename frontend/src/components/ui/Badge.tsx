import { CircleCheck, CircleDot, CircleX, Clock3, Info, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

const tones = {
  success: { text: 'text-emerald-700', icon: CircleCheck },
  warning: { text: 'text-amber-700', icon: Clock3 },
  info: { text: 'text-sky-700', icon: Info },
  danger: { text: 'text-red-700', icon: CircleX },
  neutral: { text: 'text-slate-600', icon: CircleDot },
} as const;

export type BadgeTone = keyof typeof tones;

/**
 * A status or label: a coloured icon followed by text (no pill or background), so it reads
 * like a sentence fragment and works for colour-blind users too. Pass `icon` to override the
 * tone's default.
 */
export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  const Icon = icon ?? tones[tone].icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap',
        tones[tone].text,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}
