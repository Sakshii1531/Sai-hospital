import { useState } from 'react';

import { EmptyState } from '@/components/feedback';
import { Avatar, Badge, Panel } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatCurrencyCompact, formatTime } from '@/lib/format';

import { doctorState, queueStatus } from '../status';
import type { AdminKpis, DoctorOnDuty, QueueStatus, TodayAppointment, WardOccupancy } from '../types';

const pct = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 100));
const trend = (value: number) => `${value >= 0 ? '▲' : '▼'} ${Math.abs(value)}%`;

export function KpiCards({ kpis }: { kpis: AdminKpis }) {
  const occupancy = pct(kpis.bedsOccupied, kpis.bedsTotal);
  const cards = [
    {
      label: "Today's appointments",
      value: String(kpis.appointmentsToday),
      note: `${trend(kpis.appointmentsChangePct)} vs last week`,
      tone: kpis.appointmentsChangePct >= 0 ? 'text-green-700' : 'text-red-700',
    },
    {
      label: 'Admitted patients',
      value: String(kpis.admittedPatients),
      note: `${kpis.dischargesPending} discharges pending`,
      tone: 'text-slate-600',
    },
    {
      label: 'Bed occupancy',
      value: `${occupancy}%`,
      note: `${kpis.bedsOccupied} of ${kpis.bedsTotal} beds`,
      tone: occupancy >= 85 ? 'text-orange-700' : 'text-slate-600',
    },
    {
      label: 'Revenue today',
      value: formatCurrencyCompact(kpis.revenueToday),
      note: `${trend(kpis.revenueChangePct)} vs daily average`,
      tone: kpis.revenueChangePct >= 0 ? 'text-green-700' : 'text-red-700',
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {cards.map((c) => (
        <div key={c.label} className="rounded-2xl border border-slate-200 bg-white p-4 lg:p-5">
          <p className="text-[13px] font-medium text-slate-600">{c.label}</p>
          <p className="mt-1.5 text-2xl font-bold lg:text-3xl">{c.value}</p>
          <p className={cn('mt-1 text-xs font-medium lg:text-[13px]', c.tone)}>{c.note}</p>
        </div>
      ))}
    </div>
  );
}

const filters: Array<{ key: QueueStatus | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'in_consult', label: 'In consult' },
  { key: 'completed', label: 'Completed' },
];

export function TodayAppointments({ items }: { items: TodayAppointment[] }) {
  const [filter, setFilter] = useState<QueueStatus | 'all'>('all');
  const visible = [...(filter === 'all' ? items : items.filter((a) => a.status === filter))].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  );
  const count = (key: QueueStatus | 'all') =>
    key === 'all' ? items.length : items.filter((a) => a.status === key).length;

  return (
    <Panel title="Today's appointments">
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-[13px] font-semibold',
              filter === f.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200',
            )}
          >
            {f.label} {count(f.key)}
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <EmptyState title="No appointments with this status" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="text-xs tracking-wide text-slate-600 uppercase">
              <tr>
                <th className="px-2 py-2.5 font-semibold">Patient</th>
                <th className="px-2 py-2.5 font-semibold">Doctor</th>
                <th className="px-2 py-2.5 font-semibold">Department</th>
                <th className="px-2 py-2.5 font-semibold">Time</th>
                <th className="px-2 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.id} className="border-t border-slate-100">
                  <td className="px-2 py-3">
                    <p className="font-semibold">{a.patientName}</p>
                    <p className="text-xs text-slate-600">{a.patientCode}</p>
                  </td>
                  <td className="px-2 py-3">{a.doctorName}</td>
                  <td className="px-2 py-3 text-slate-600">{a.department}</td>
                  <td className="px-2 py-3 whitespace-nowrap">{formatTime(a.startsAt)}</td>
                  <td className="px-2 py-3">
                    <Badge tone={queueStatus[a.status].tone}>{queueStatus[a.status].label}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export function BedOccupancy({ wards }: { wards: WardOccupancy[] }) {
  const occupied = wards.reduce((sum, w) => sum + w.occupied, 0);
  const total = wards.reduce((sum, w) => sum + w.total, 0);
  return (
    <Panel
      title="Bed occupancy"
      action={
        <span className="text-[13px] text-slate-600">
          {occupied} / {total}
        </span>
      }
    >
      <div className="space-y-3.5 pt-1">
        {wards.map((w) => {
          const value = pct(w.occupied, w.total);
          return (
            <div key={w.name}>
              <div className="mb-1.5 flex justify-between text-[13px]">
                <span className="font-medium">{w.name}</span>
                <span className="text-slate-600">
                  {w.occupied} / {w.total}
                </span>
              </div>
              <div
                className="h-2 rounded-full bg-slate-200"
                role="meter"
                aria-label={`${w.name} occupancy`}
                aria-valuenow={value}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={cn('h-2 rounded-full', value >= 90 ? 'bg-orange-600' : 'bg-brand-600')}
                  style={{ width: `${value}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function DoctorsOnDuty({ doctors }: { doctors: DoctorOnDuty[] }) {
  return (
    <Panel title="Doctors on duty">
      {doctors.map((d) => (
        <div key={d.id} className="flex items-center gap-3 border-t border-slate-100 py-3">
          <Avatar name={d.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{d.name}</p>
            <p className="text-xs text-slate-600">
              {d.department} · {d.queue} in queue
            </p>
          </div>
          <span className={cn('text-xs font-semibold', doctorState[d.state].className)}>
            {doctorState[d.state].label}
          </span>
        </div>
      ))}
    </Panel>
  );
}
