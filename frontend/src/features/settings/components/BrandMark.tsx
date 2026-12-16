import { cn } from '@/lib/cn';

import { useSiteLogo, useSiteName } from '../api';

/**
 * The hospital's mark: its logo (Admin › Settings › Branding) at its own shape, or until one is
 * uploaded the first letter of its name in a tile (`className`). The logo carries the name, so
 * callers show the name beside it only without one (`useSiteLogo()`).
 */
export function BrandMark({
  className,
  logoClassName,
  onDark = false,
}: {
  /** The letter tile: size, rounding, colours. */
  className?: string;
  /** The logo's height (and limits); the width follows its shape. */
  logoClassName?: string;
  /** On a coloured background: the logo sits on a white plate so it stays readable. */
  onDark?: boolean;
}) {
  const name = useSiteName();
  const logo = useSiteLogo();
  if (logo)
    return (
      <img
        src={logo}
        alt={name}
        className={cn(
          'h-8 w-auto max-w-44 shrink-0 object-contain',
          onDark && 'rounded-lg bg-white px-1.5 py-1',
          logoClassName,
        )}
      />
    );
  return <span className={cn('shrink-0', className)}>{name.charAt(0)}</span>;
}
