import { BriefcaseMedical, Building2, Video } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';

import { PageHeader } from '@/components/ui';
import { ForWhomPicker } from '@/features/family';
import { HomeVisitBooking, useHomeVisitConfig } from '@/features/home-visits';
import { draftFromState, useTeleconsultSettings, VideoBooking } from '@/features/teleconsult';
import { cn } from '@/lib/cn';

import { HospitalBooking } from '../components/HospitalBooking';

type BookingType = 'hospital' | 'online' | 'home';

const TYPES: Array<{ type: BookingType; icon: typeof Video; label: string; text: string }> = [
  { type: 'hospital', icon: Building2, label: 'Hospital visit', text: 'Meet the doctor in person' },
  { type: 'online', icon: Video, label: 'Online consultation', text: 'Video call from home' },
  { type: 'home', icon: BriefcaseMedical, label: 'Home visit', text: 'The doctor comes to you' },
];

/**
 * Book a doctor at the hospital, online or at home: one page with a switch. The choice is in the
 * address (?type=online, ?type=home), so links can open any side and Back works. Home visits are
 * offered only while the hospital has them on.
 */
export function BookAppointmentPage() {
  const [search, setSearch] = useSearchParams();
  const raw = search.get('type');
  const type: BookingType = raw === 'online' || raw === 'home' ? raw : 'hospital';
  const online = type === 'online';
  const { state } = useLocation();
  const [familyMemberId, setFamilyMemberId] = useState(
    () => draftFromState(state)?.familyMemberId ?? search.get('familyMemberId') ?? '',
  );
  const settings = useTeleconsultSettings();
  const homeConfig = useHomeVisitConfig();
  // Switched off by the hospital: not offered, unless a link led to that side (it explains).
  const shown = TYPES.filter(
    (t) =>
      t.type === type ||
      t.type === 'hospital' ||
      (t.type === 'online' && settings.data?.enabled !== false) ||
      (t.type === 'home' && homeConfig.data?.enabled === true),
  );
  const showSwitch = shown.length > 1;

  const choose = (next: BookingType) =>
    setSearch(
      (params) => {
        if (next === 'hospital') params.delete('type');
        else params.set('type', next);
        return params;
      },
      { replace: true, state },
    );

  return (
    <div className="space-y-4 pb-24 lg:space-y-5 lg:pb-0">
      <PageHeader
        title="Book appointment"
        description={
          online
            ? 'Choose a doctor and a time for your video call. Pay online to confirm.'
            : type === 'home'
              ? 'Tell us where, choose a doctor who makes home visits and a time. Pay online to confirm.'
              : 'Choose a speciality, a doctor and a time that suits you.'
        }
      />
      {showSwitch && (
        <div
          role="group"
          aria-label="Type of appointment"
          className={cn(
            'grid gap-1 rounded-xl bg-slate-200/60 p-1',
            shown.length > 2 ? 'grid-cols-3 lg:max-w-3xl' : 'grid-cols-2 lg:max-w-xl',
          )}
        >
          {shown.map(({ type: value, icon: Icon, label, text }) => {
            const selected = value === type;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={selected}
                onClick={() => choose(value)}
                className={cn(
                  'flex min-h-14 items-center justify-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors',
                  selected ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white/70',
                )}
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-sm leading-tight font-semibold">{label}</span>
                  <span
                    className={cn('hidden text-xs sm:block', selected ? 'text-brand-100' : 'text-slate-500')}
                  >
                    {text}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <ForWhomPicker
          value={familyMemberId}
          onChange={setFamilyMemberId}
          noun={online ? 'consultation' : type === 'home' ? 'home visit' : 'visit'}
        />
      </div>
      {online ? (
        <VideoBooking familyMemberId={familyMemberId} />
      ) : type === 'home' ? (
        <HomeVisitBooking familyMemberId={familyMemberId} />
      ) : (
        <HospitalBooking familyMemberId={familyMemberId} />
      )}
    </div>
  );
}
