import { ArrowRight, Smartphone } from 'lucide-react';
import { Link } from 'react-router';

/** Banner that sends website visitors to the patient app for anything personal. */
export function AppPromo({ title, text, to, cta }: { title: string; text: string; to: string; cta: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-brand-600 p-5 text-white sm:flex-row sm:items-center sm:p-6">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
        <Smartphone className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-brand-100">{text}</p>
      </div>
      <Link
        to={to}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
      >
        {cta}
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
