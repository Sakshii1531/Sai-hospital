import { Construction } from 'lucide-react';

/** Placeholder for navigation entries whose module isn't built yet. */
export function ComingSoon({ title }: { title: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <Construction className="size-8 text-slate-400" aria-hidden="true" />
        <p className="font-medium text-slate-800">This section is coming soon</p>
        <p className="max-w-sm text-sm text-slate-600">
          It will appear here once its backend module is ready.
        </p>
      </div>
    </div>
  );
}
