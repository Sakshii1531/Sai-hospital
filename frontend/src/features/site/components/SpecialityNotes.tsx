import { Link } from 'react-router';

import { cn } from '@/lib/cn';
import type { Department } from '@/types/api';

/** Pin and note colours, used in turn. */
const PALETTE = [
  { pin: '#f97316', panel: '#fff4ec', border: '#fed7c0', number: '#ea580c' }, // orange
  { pin: '#3b82f6', panel: '#eef3ff', border: '#cddcff', number: '#2563eb' }, // blue
  { pin: '#8b5cf6', panel: '#f5efff', border: '#e0d2ff', number: '#7c3aed' }, // violet
  { pin: '#f2644a', panel: '#fff1ed', border: '#ffd2c7', number: '#e0533a' }, // coral
  { pin: '#0d9488', panel: '#ebf8f6', border: '#c3ebe5', number: '#0f766e' }, // teal
  { pin: '#6366f1', panel: '#f0f0ff', border: '#d6d7ff', number: '#4f46e5' }, // indigo
];

/** Slight, varied tilts so the notes look pinned by hand. */
const TILTS = ['-rotate-2', 'rotate-2', '-rotate-1', 'rotate-[2.5deg]', 'rotate-1', '-rotate-[2.5deg]'];

/** A glossy pushpin head with its shadow. */
function Pin({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className="absolute -top-3.5 left-1/2 z-10 -translate-x-1/2">
      <span
        className="block size-7 rounded-full shadow-[0_6px_8px_-2px_rgba(15,23,42,0.35)]"
        style={{
          background: `radial-gradient(circle at 35% 30%, rgb(255 255 255 / 0.75) 0, rgb(255 255 255 / 0) 38%), radial-gradient(circle at 50% 60%, ${color} 0, color-mix(in srgb, ${color} 70%, black) 100%)`,
        }}
      />
    </span>
  );
}

/**
 * Where a note sits in its row, for the zigzag (every other note lower) and the dashed line to
 * the next one. Rows hold 3 notes on large screens and 4 on extra-large ones.
 */
function placement(index: number, total: number) {
  const lowerAt = (perRow: number) => (index % perRow) % 2 === 1;
  const linkedAt = (perRow: number) => index < total - 1 && index % perRow !== perRow - 1;
  return {
    offset: cn(
      lowerAt(3) ? 'lg:translate-y-14' : 'lg:translate-y-0',
      lowerAt(4) ? 'xl:translate-y-14' : 'xl:translate-y-0',
    ),
    connector: cn(
      'hidden',
      linkedAt(3) ? 'lg:block' : 'lg:hidden',
      linkedAt(4) ? 'xl:block' : 'xl:hidden',
      // The line is drawn going down; from a lower note it is flipped to go up.
      lowerAt(3) ? 'lg:-scale-y-100' : 'lg:scale-y-100',
      lowerAt(4) ? 'xl:-scale-y-100' : 'xl:scale-y-100',
    ),
  };
}

/**
 * Departments as pinned notes: numbered, tilted, in a zigzag joined by dashed
 * lines. Each note opens the doctors of that department.
 */
export function SpecialityNotes({ departments }: { departments: Department[] }) {
  return (
    <div className="pt-4 pb-16">
      {/* Wrapping flex rather than grid, so a short last row sits in the middle. */}
      <ol className="flex flex-wrap justify-center gap-x-14 gap-y-12">
        {departments.map((d, i) => {
          const colors = PALETTE[i % PALETTE.length]!;
          const { offset, connector } = placement(i, departments.length);
          return (
            <li
              key={d.id}
              className={cn(
                'relative w-full sm:w-[calc((100%-3.5rem)/2)] lg:w-[calc((100%-7rem)/3)] xl:w-[calc((100%-10.5rem)/4)]',
                offset,
              )}
            >
              {/* Dashed line to the next note, across the gap. */}
              <svg
                aria-hidden="true"
                viewBox="0 0 56 56"
                fill="none"
                className={cn('absolute top-1/2 left-full h-14 w-14', connector)}
              >
                <path
                  d="M2 2 C 30 2, 26 54, 54 54"
                  stroke="#94a3b8"
                  strokeWidth="1.5"
                  strokeDasharray="4 5"
                />
              </svg>

              <Link
                to={`/doctors?departmentId=${d.id}`}
                className={cn(
                  'relative block rounded-2xl bg-white p-2.5 shadow-[0_18px_35px_-15px_rgba(15,23,42,0.3)] ring-1 ring-slate-200/70 transition duration-300 hover:-translate-y-1 hover:rotate-0 hover:shadow-[0_26px_45px_-15px_rgba(15,23,42,0.35)] focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-500 motion-reduce:transition-none',
                  TILTS[i % TILTS.length],
                )}
              >
                <Pin color={colors.pin} />
                <span
                  className="flex min-h-48 flex-col rounded-xl border px-4 pt-5 pb-5"
                  style={{ backgroundColor: colors.panel, borderColor: colors.border }}
                >
                  <span
                    className="text-3xl leading-none font-light tracking-tight"
                    style={{ color: colors.number }}
                  >
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="mt-3 text-lg leading-snug font-semibold text-slate-900">{d.name}</span>
                  {d.description && (
                    <span className="mt-1.5 line-clamp-4 text-sm leading-relaxed text-slate-600">
                      {d.description}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
