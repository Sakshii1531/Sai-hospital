import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * The heading banner at the top of every inner website page (Find a doctor, Lab tests,
 * Membership, Contact): a brand gradient with the page title, a short intro and optional
 * extras (chips, a search box…) below it. The icon is drawn faintly on the right.
 */
export function PageBanner({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-800 px-5 py-7 text-white sm:rounded-3xl sm:px-10 sm:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-24 -right-16 size-72 rounded-full bg-white/10" />
        <div className="absolute -right-10 -bottom-28 size-64 rounded-full border border-white/15" />
        <Icon
          className="absolute top-1/2 right-12 hidden size-32 -translate-y-1/2 rotate-12 text-white/10 md:block"
          strokeWidth={1.1}
        />
      </div>
      <div className="relative max-w-2xl">
        <h1 className="text-xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-brand-100 sm:mt-3 sm:text-lg">{text}</p>
        {children && <div className="mt-4 sm:mt-5">{children}</div>}
      </div>
    </section>
  );
}

/** A small translucent label for use inside the banner. */
export function BannerChip({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-50 ring-1 ring-white/20 sm:text-sm">
      <Icon className="size-3.5 sm:size-4" aria-hidden="true" />
      {children}
    </span>
  );
}
