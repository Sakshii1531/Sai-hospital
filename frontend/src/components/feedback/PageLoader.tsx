import { Spinner } from '@/components/ui';

export function PageLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-brand-600">
      <Spinner className="size-8" />
    </div>
  );
}
