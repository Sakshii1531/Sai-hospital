import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** A call-to-action: a page of this site in the app's router, a web address in a new tab. */
export function CtaLink({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: ReactNode;
}) {
  if (/^https?:\/\//i.test(to))
    return (
      <a href={to} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  return (
    <Link to={to} className={className}>
      {children}
    </Link>
  );
}
