import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Below this width the table scrolls sideways instead of squashing. */
  minWidth?: number;
  footer?: ReactNode;
  dimmed?: boolean;
}

export function DataTable<T>({ columns, rows, rowKey, minWidth = 720, footer, dimmed }: DataTableProps<T>) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-slate-200 bg-white transition-opacity',
        dimmed && 'opacity-60',
      )}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]" style={{ minWidth }}>
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              {columns.map((c) => (
                <th key={c.header} scope="col" className={cn('h-9 px-4 font-medium', c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="align-middle hover:bg-slate-50/70">
                {columns.map((c) => (
                  <td key={c.header} className={cn('px-4 py-2.5', c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer && <div className="border-t border-slate-200 px-4 py-2">{footer}</div>}
    </div>
  );
}
