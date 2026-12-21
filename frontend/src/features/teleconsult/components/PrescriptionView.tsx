import { useMutation } from '@tanstack/react-query';
import { Download, Eye, MapPin, Pill } from 'lucide-react';
import type { ReactNode } from 'react';

import { Alert, Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/api-error';
import { formatDate } from '@/lib/format';
import type { Prescription } from '@/types/api';

import { PrescribedTests } from './PrescribedTests';

/** The digital prescription as the patient (and the doctor, before editing) reads it. */
export function PrescriptionView({
  prescription: p,
  bookTests,
  onDownload,
  onView,
  actions,
}: {
  prescription: Omit<Prescription, 'consultationId'>;
  /** The patient's own view: the hospital's tests can be booked from here. */
  bookTests?: boolean;
  onDownload: () => Promise<void>;
  /** Shows the PDF in the file viewer, as it is printed. */
  onView?: () => void;
  /** More buttons for this prescription (e.g. Edit), in the same row as View and Download. */
  actions?: ReactNode;
}) {
  const download = useMutation({ mutationFn: onDownload });
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            {p.doctor.name} · {formatDate(p.consultedAt, { day: 'numeric', month: 'short', year: 'numeric' })}
            {p.version > 1 && ` · revised (v${p.version})`}
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Branch: </span>
            {p.branch.name}
          </p>
          <p className="mt-1 text-xs text-slate-500">For {p.patientName}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onView && (
            <Button variant="secondary" size="sm" onClick={onView}>
              <Eye className="size-4" aria-hidden="true" />
              View prescription
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            isLoading={download.isPending}
            onClick={() => download.mutate()}
          >
            <Download className="size-4" aria-hidden="true" />
            Download PDF
          </Button>
          {actions}
        </div>
      </div>
      {download.isError && <Alert tone="error">{getErrorMessage(download.error)}</Alert>}

      <div>
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Diagnosis</p>
        <p className="mt-0.5 whitespace-pre-line text-slate-900">{p.diagnosis}</p>
      </div>
      {p.complaints && (
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Complaints</p>
          <p className="mt-0.5 whitespace-pre-line text-slate-800">{p.complaints}</p>
        </div>
      )}

      {p.medicines.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Medicines</p>
          <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
            {p.medicines.map((m, i) => (
              <li key={i} className="flex gap-3 px-3 py-2.5">
                <Pill className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {m.name} <span className="font-normal text-slate-600">· {m.dosage}</span>
                  </p>
                  <p className="text-slate-600">
                    {m.frequency} · {m.duration}
                  </p>
                  {m.instructions && <p className="text-xs text-slate-500">{m.instructions}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {p.tests.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Tests</p>
          <PrescribedTests prescription={p} bookable={bookTests} />
        </div>
      )}

      {p.advice && (
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Advice</p>
          <p className="mt-0.5 whitespace-pre-line text-slate-800">{p.advice}</p>
        </div>
      )}
      {p.followUpDate && (
        <p className="text-slate-700">
          Follow-up on{' '}
          <span className="font-medium">
            {formatDate(p.followUpDate, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </span>
        </p>
      )}
    </div>
  );
}
