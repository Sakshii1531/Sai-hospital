import { Button } from '@/components/ui';
import type { PaginationMeta } from '@/types/api';

export function Pagination({
  meta,
  onPageChange,
  noun = 'records',
}: {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
  noun?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
      <span className="tabular text-slate-500">
        {meta.total.toLocaleString('en-IN')} {noun} · page {meta.page} of {Math.max(meta.totalPages, 1)}
      </span>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={meta.page <= 1}
          onClick={() => onPageChange(meta.page - 1)}
        >
          Previous
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onPageChange(meta.page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
