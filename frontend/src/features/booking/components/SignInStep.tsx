import { ArrowLeft, ShieldCheck } from 'lucide-react';

import { Button } from '@/components/ui';
import { BookingStep } from '@/features/appointments';
import { PatientSignIn } from '@/features/auth';

import { indianMobile, type PatientFields } from '../intake';

/** Before paying, the booking needs an account: a code on the mobile signs in, or makes one. */
export function SignInStep({ patient, onBack }: { patient: PatientFields; onBack: () => void }) {
  return (
    <div className="space-y-4">
      <BookingStep icon={ShieldCheck} title="Verify your mobile number">
        <p className="text-sm text-slate-600">
          One quick check before you pay. Everything you chose is kept. Your bookings and reports will be in
          your account under this number.
        </p>
        <div className="sm:max-w-md">
          <PatientSignIn initialMobile={indianMobile(patient.phone)} initialName={patient.name.trim()} />
        </div>
      </BookingStep>
      <Button variant="secondary" onClick={onBack}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back
      </Button>
    </div>
  );
}
