import { FileText, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { PrivacyPolicy, TermsOfUse } from '../documents';
import { LEGAL_PROSE, LEGAL_UPDATED } from '../legal';

function LegalPage({
  icon: Icon,
  title,
  other,
  children,
}: {
  icon: LucideIcon;
  title: string;
  other: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <article className="mx-auto max-w-3xl">
      <header className="mb-6 flex items-start gap-3.5 border-b border-slate-200 pb-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">Last updated {LEGAL_UPDATED}</p>
        </div>
      </header>
      <div className={LEGAL_PROSE}>{children}</div>
      <p className="mt-8 border-t border-slate-200 pt-5 text-sm text-slate-500">
        See also our{' '}
        <Link to={other.to} className="font-medium text-brand-700 underline underline-offset-2">
          {other.label}
        </Link>
        .
      </p>
    </article>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage icon={ShieldCheck} title="Privacy policy" other={{ to: '/terms', label: 'Terms of use' }}>
      <PrivacyPolicy />
    </LegalPage>
  );
}

export function TermsPage() {
  return (
    <LegalPage icon={FileText} title="Terms of use" other={{ to: '/privacy', label: 'Privacy policy' }}>
      <TermsOfUse />
    </LegalPage>
  );
}
