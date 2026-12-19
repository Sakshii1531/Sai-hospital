import { FlaskConical, Search, Stethoscope, UserRound, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { buttonStyles } from '@/components/ui';
import { useSelectedBranch } from '@/features/branches';
import { useDepartments } from '@/features/departments';
import { useDiagnosticTests } from '@/features/diagnostics';
import { useDoctors } from '@/features/doctors';
import { useDismiss } from '@/hooks/use-dismiss';
import { cn } from '@/lib/cn';

const LABEL = 'Search doctors, specialities or lab tests';
const PER_GROUP = 4;
const searchPath = (path: string, text: string) => `${path}?${new URLSearchParams({ search: text })}`;

type Hit = { id: string; name: string; note?: string; to: string };

/**
 * The home page's search: matching specialities, doctors and lab tests appear while typing.
 * Enter opens the doctors found, or the lab tests when only those match.
 */
export function HomeSearch() {
  const navigate = useNavigate();
  const box = useRef<HTMLFormElement>(null);
  const [text, setText] = useState('');
  /** The text being searched: follows `text` after a short pause in typing. */
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  /** Enter pressed before the results arrived: go as soon as they do. */
  const [going, setGoing] = useState(false);
  useDismiss(box, open, setOpen);

  const typed = text.trim();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  // The pages these lead to list the selected branch, so the suggestions do too.
  const selection = useSelectedBranch();
  const params = { page: 1, limit: PER_GROUP, search };
  const atBranch = { ...params, branchId: selection.branchId || undefined };
  const enabled = search !== '' && selection.ready;
  const departments = useDepartments(params, { enabled: search !== '' });
  const doctors = useDoctors(atBranch, { enabled });
  const tests = useDiagnosticTests(atBranch, { enabled });

  const queries = [departments, doctors, tests];
  const settled = enabled && search === typed && queries.every((q) => !q.isPending && !q.isPlaceholderData);
  const failed = queries.some((q) => q.isError);
  const onlyTests = !doctors.data?.meta.total && Boolean(tests.data?.meta.total);
  const target = searchPath(onlyTests ? '/tests' : '/doctors', typed);

  useEffect(() => {
    if (going && settled) navigate(target);
  }, [going, settled, target, navigate]);

  const groups: Array<{ label: string; icon: LucideIcon; hits: Hit[] }> = [
    {
      label: 'Specialities',
      icon: Stethoscope,
      hits: (departments.data?.items ?? []).map((d) => ({
        id: d.id,
        name: d.name,
        to: `/doctors?departmentId=${d.id}`,
      })),
    },
    {
      label: 'Doctors',
      icon: UserRound,
      hits: (doctors.data?.items ?? []).map((d) => ({
        id: d.id,
        name: d.name,
        note: d.department.name,
        to: searchPath('/doctors', d.name),
      })),
    },
    {
      label: 'Lab tests',
      icon: FlaskConical,
      hits: (tests.data?.items ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        note: t.category,
        to: searchPath('/tests', t.name),
      })),
    },
  ].filter((g) => g.hits.length > 0);

  return (
    <form
      ref={box}
      role="search"
      className="relative z-20 mx-auto mb-3 max-w-3xl sm:mb-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!typed) return navigate('/doctors');
        setSearch(typed);
        setGoing(true);
      }}
      onBlur={(e) => {
        // Tabbed past the last suggestion. A click on nothing focusable is useDismiss's job.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white p-1 pl-4 shadow-sm shadow-slate-900/5 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100 sm:pl-5">
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={LABEL}
          placeholder={`${LABEL}…`}
          maxLength={100}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setGoing(false);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          className="h-8 min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-500"
        />
        <button
          type="submit"
          aria-label="Search"
          title="Search"
          className={cn(buttonStyles({ size: 'md' }), 'size-8 shrink-0 rounded-full p-0 lg:size-8')}
        >
          <Search className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {open && typed && (
        <div className="absolute inset-x-0 top-full mt-2 max-h-96 overflow-y-auto rounded-2xl border border-slate-200 bg-white py-2 shadow-xl shadow-slate-900/10">
          {settled && groups.length > 0 ? (
            groups.map(({ label, icon: Icon, hits }) => (
              <section key={label} aria-label={label}>
                <p className="px-5 pt-2 pb-1 text-xs font-semibold text-slate-500">{label}</p>
                <ul>
                  {hits.map((hit) => (
                    <li key={hit.id}>
                      <Link
                        to={hit.to}
                        className="flex items-center gap-3 px-5 py-2 text-sm text-slate-800 hover:bg-brand-50 focus-visible:bg-brand-50 focus-visible:outline-none"
                      >
                        <Icon className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{hit.name}</span>
                        {hit.note && <span className="shrink-0 text-xs text-slate-500">{hit.note}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p role="status" className="px-5 py-2 text-sm text-slate-500">
              {!settled
                ? 'Searching…'
                : failed
                  ? 'Suggestions could not be loaded. Press Enter to search.'
                  : `Nothing found for “${typed}”.`}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
