import { useMutation } from '@tanstack/react-query';
import { ChevronDown, FileText, History, House, Video } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Alert, Button, Spinner } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { linkedFile, viewFile } from '@/lib/file-viewer';
import type { VisitHistory } from '@/types/api';

import { appointmentsApi, useVisitHistory } from '../api';

const FIRST = 3;
type PastVisit = VisitHistory['visits'][number];

/**
 * For the visit's own doctor (the server refuses everyone else): who the patient is, what they were
 * seen and treated for before, and their lab reports.
 */
export function PatientHistory({ visitId, className }: { visitId: string; className?: string }) {
  const query = useVisitHistory(visitId);
  const [all, setAll] = useState(false);
  const open = useMutation({
    mutationFn: async (ids: { orderId: string; reportId: string }) =>
      viewFile({
        title: 'Lab report',
        load: linkedFile(async () => (await appointmentsApi.historyReportLink({ id: visitId, ...ids })).url),
      }),
  });
  const h = query.data;
  const facts = h && [
    h.patient.age !== undefined && `${h.patient.age} years`,
    h.patient.gender && h.patient.gender.charAt(0).toUpperCase() + h.patient.gender.slice(1),
    h.patient.bloodGroup && `Blood group ${h.patient.bloodGroup}`,
  ];
  const visits = h ? (all ? h.visits : h.visits.slice(0, FIRST)) : [];

  return (
    <section
      aria-label="Medical history"
      className={cn('overflow-hidden rounded-xl border border-slate-200 bg-white text-sm', className)}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
        <History className="size-4 text-slate-500" aria-hidden="true" />
        <h3 className="font-semibold text-slate-900">Medical history</h3>
        {h && (
          <span className="text-slate-600">
            {[h.patient.name, ...(facts ?? [])].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      <div className="space-y-4 p-4">
        {query.isPending && <Spinner className="size-5 text-brand-600" />}
        {query.isError && <Alert tone="error">{getErrorMessage(query.error)}</Alert>}
        {h && h.visits.length + h.reports.length === 0 && (
          <p className="text-slate-500">First visit: there are no earlier visits or lab reports here.</p>
        )}
        {visits.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {visits.map((v) => (
              <PastVisitItem key={v.id} visit={v} />
            ))}
          </ul>
        )}
        {h && h.visits.length > FIRST && (
          <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${h.visits.length} visits`}
          </Button>
        )}
        {h && h.reports.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-slate-500">Lab reports</p>
            <ul className="space-y-2">
              {h.reports.map((r) => (
                <li key={r.orderId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="w-24 shrink-0 text-slate-500">{formatDate(r.date)}</span>
                  <span className="min-w-0 flex-1 basis-40 break-words text-slate-800">
                    {r.tests.join(', ')}
                  </span>
                  {r.files.map((f, i) => (
                    <Button
                      key={f.id}
                      size="sm"
                      variant="secondary"
                      disabled={open.isPending}
                      title={f.fileName}
                      onClick={() => open.mutate({ orderId: r.orderId, reportId: f.id })}
                    >
                      <FileText className="size-4" aria-hidden="true" />
                      Report{r.files.length > 1 ? ` ${i + 1}` : ''}
                    </Button>
                  ))}
                </li>
              ))}
            </ul>
            {open.isError && (
              <p role="alert" className="mt-2 text-red-700">
                {getErrorMessage(open.error)}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** One line per visit; its prescription unfolds. */
function PastVisitItem({ visit: v }: { visit: PastVisit }) {
  const p = v.prescription;
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-2.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <p className="font-medium break-words text-slate-900">
              {p?.diagnosis ?? v.reason ?? 'Visit without a prescription'}
            </p>
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
              {v.mode === 'video' && <Video className="size-3.5" aria-label="Video call" />}
              {v.mode === 'home_visit' && <House className="size-3.5" aria-label="Home visit" />}
              {formatDate(v.date)} · {v.doctor.name} · {v.department.name}
            </p>
          </div>
          <ChevronDown
            className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <dl className="space-y-2.5 border-t border-slate-100 bg-slate-50/60 px-3.5 py-3 break-words">
          {v.reason && <Line label="Reason for the visit">{v.reason}</Line>}
          {p?.complaints && <Line label="Complaints">{p.complaints}</Line>}
          {p && p.medicines.length > 0 && (
            <Line label="Medicines">
              {p.medicines.map((m, i) => (
                <span key={i} className="block">
                  <strong className="font-medium text-slate-900">{m.name}</strong> · {m.dosage} ·{' '}
                  {m.frequency} · {m.duration}
                  {m.instructions && ` · ${m.instructions}`}
                </span>
              ))}
            </Line>
          )}
          {p && p.tests.length > 0 && (
            <Line label="Tests advised">{p.tests.map((t) => t.name).join(', ')}</Line>
          )}
          {p?.advice && <Line label="Advice">{p.advice}</Line>}
          {p?.followUpDate && <Line label="Follow-up advised">{formatDate(p.followUpDate)}</Line>}
          {v.doctorNotes && <Line label="Your private notes">{v.doctorNotes}</Line>}
          {!p && !v.reason && !v.doctorNotes && (
            <p className="text-slate-500">Nothing was written for this visit.</p>
          )}
        </dl>
      </details>
    </li>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="whitespace-pre-wrap text-slate-800">{children}</dd>
    </div>
  );
}
