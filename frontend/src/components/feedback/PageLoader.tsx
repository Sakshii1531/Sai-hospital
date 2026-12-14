import { Spinner } from '@/components/ui';

export function PageLoader({ message }: { message?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-6 text-brand-600">
      <Spinner className="size-8" />
      <p role="status" className="text-center text-sm text-slate-600 empty:hidden">
        {message}
      </p>
    </div>
  );
}
