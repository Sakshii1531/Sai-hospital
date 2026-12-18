import { Fragment, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui';
import { useIsDesktop } from '@/hooks/use-media-query';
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
  /** Below this width the table scrolls sideways instead of squashing (desktop). */
  minWidth?: number;
  footer?: ReactNode;
  dimmed?: boolean;
  /**
   * Phones: the headers of the (one or two) columns in the row itself; "View" opens the others
   * under it. Default: the first column. `'all'`: the columns already fit a phone.
   */
  phoneColumns?: string[] | 'all';
}

const isActions = <T,>(column: Column<T>) => column.header === '' || column.header === 'Actions';

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  minWidth = 720,
  footer,
  dimmed,
  phoneColumns,
}: DataTableProps<T>) {
  const isDesktop = useIsDesktop();
  return (
    <div
      className={cn(
        'overflow-hidden rounded-lg border border-slate-200 bg-white transition-opacity',
        dimmed && 'opacity-60',
      )}
    >
      {isDesktop || phoneColumns === 'all' ? (
        <div className="overflow-x-auto">
          <table
            className="w-full text-left text-[13px]"
            style={{ minWidth: isDesktop ? minWidth : undefined }}
          >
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
      ) : (
        <PhoneTable columns={columns} rows={rows} rowKey={rowKey} shown={phoneColumns} />
      )}
      {footer && <div className="border-t border-slate-200 px-4 py-2">{footer}</div>}
    </div>
  );
}

/** Nothing to scroll sideways for: a few columns, and "View" for the rest of the row. */
function PhoneTable<T>({
  columns,
  rows,
  rowKey,
  shown,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  shown?: string[];
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const picked = (shown ?? []).flatMap((header) => columns.find((c) => c.header === header) ?? []);
  const main = picked.length > 0 ? picked : columns.slice(0, 1);
  const rest = columns.filter((c) => !main.includes(c));
  const fields = rest.filter((c) => !isActions(c));
  const actions = rest.filter(isActions);
  const toggle = (key: string) =>
    setOpen((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <table className="w-full table-fixed text-left text-[13px]">
      <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
        <tr>
          {main.map((c) => (
            <th key={c.header} scope="col" className="h-9 px-2 font-medium first:pl-3">
              {c.header}
            </th>
          ))}
          {rest.length > 0 && (
            <th scope="col" className="h-9 w-20 pr-3 text-right font-medium">
              Details
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const key = rowKey(row);
          const isOpen = open.has(key);
          return (
            <Fragment key={key}>
              <tr className="border-t border-slate-100 align-middle first:border-t-0">
                {main.map((c) => (
                  <td
                    key={c.header}
                    className="px-2 py-2.5 wrap-anywhere first:pl-3 [&_:is(.truncate,.whitespace-nowrap)]:whitespace-normal"
                  >
                    {c.cell(row)}
                  </td>
                ))}
                {rest.length > 0 && (
                  <td className="py-2.5 pr-3 text-right">
                    <Button size="sm" variant="secondary" aria-expanded={isOpen} onClick={() => toggle(key)}>
                      {isOpen ? 'Hide' : 'View'}
                    </Button>
                  </td>
                )}
              </tr>
              {isOpen && (
                <tr>
                  <td colSpan={main.length + 1} className="bg-slate-50/70 px-3 py-3">
                    <dl className="space-y-2.5">
                      {fields.map((c) => (
                        <div
                          key={c.header}
                          className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-3"
                        >
                          <dt className="text-xs leading-5 text-slate-500">{c.header}</dt>
                          <dd className="min-w-0 wrap-anywhere text-slate-900">{c.cell(row) ?? '—'}</dd>
                        </div>
                      ))}
                    </dl>
                    {actions.map((c) => (
                      <div
                        key={c.header}
                        className="mt-3 border-t border-slate-200 pt-3 empty:hidden [&>div]:flex-wrap [&>div]:justify-start"
                      >
                        {c.cell(row)}
                      </div>
                    ))}
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
