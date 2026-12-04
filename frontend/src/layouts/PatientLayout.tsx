import { Phone } from 'lucide-react';

import { site } from '@/config/site';

import { patientNav } from './navigation';
import { PanelLayout } from './PanelLayout';

export function PatientLayout() {
  return (
    <PanelLayout
      variant="patient"
      subtitle="Patient portal"
      nav={patientNav}
      sidebarFooter={
        <div className="rounded-xl border border-orange-200 bg-orange-50 p-4">
          <p className="text-sm font-semibold text-orange-800">Emergency · 24×7</p>
          <a
            href={`tel:${site.emergencyPhone}`}
            className="mt-2 flex items-center gap-2 text-lg font-bold text-orange-700 hover:text-orange-800"
          >
            <Phone className="size-4" aria-hidden="true" />
            {site.emergencyPhone}
          </a>
        </div>
      }
    />
  );
}
